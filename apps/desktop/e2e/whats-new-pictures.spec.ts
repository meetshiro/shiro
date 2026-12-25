import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page, type Route } from '@playwright/test'

// The pictures of What's new (packages/ui/src/whatsNew/updates.ts), taken from the app on its
// sample projects at 1600 by 900 and written as WebP into packages/ui/src/assets/whats-new/. Not
// part of the suite: an entry's picture is remade on purpose, with
//
//   SHIRO_PICTURES=1 pnpm --filter @shiro/desktop e2e whats-new-pictures [-g <id>]
//
// A new entry adds its own test here, named after its id.

test.skip(!process.env.SHIRO_PICTURES, 'makes pictures only when asked (SHIRO_PICTURES=1)')
// A microphone that plays a tone, for talk-to-shiro.
test.use({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 1,
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
  permissions: ['microphone'],
})

const OUT = fileURLToPath(new URL('../../../packages/ui/src/assets/whats-new/', import.meta.url))
// sharp comes with the site's Astro, in the private repository this one is checked out into
// (as `public/`). Asked for when a picture is made, not when the file loads: a checkout without
// the site would otherwise stop Playwright from listing any spec at all.
type Sharp = (input: Buffer) => {
  webp(o: { quality: number }): { toFile(path: string): Promise<unknown> }
}
function loadSharp(): Sharp {
  return createRequire(new URL('../../../../apps/site/package.json', import.meta.url))('sharp')
}

async function shoot(page: Page, id: string) {
  await page.mouse.move(1, 1)
  await page.waitForTimeout(600)
  const png = await page.screenshot({ type: 'png' })
  await loadSharp()(png).webp({ quality: 78 }).toFile(`${OUT}${id}.webp`)
}

/** Paper, English, the sample books, and the panel that shows nothing useful closed. */
function seed(page: Page, extra: Record<string, string> = {}) {
  return page.addInitScript((extra) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ locale: 'en', theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
    )
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v)
    sessionStorage.setItem('seeded', '1')
  }, extra)
}

test('guided-first-run', async ({ page }) => {
  await seed(page, { 'shiro.firstRun': 'show' })
  await page.goto('/#/')
  const run = page.getByTestId('first-run')
  await run.getByTestId('first-run-name').fill('Ines')
  await run.getByTestId('first-run-next').click()
  await run.getByTestId('first-run-level-some').hover()
  await shoot(page, 'guided-first-run')
})

test('board-cards', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/board')
  await page.waitForLoadState('networkidle')
  // The empty chat only takes room from the cards.
  const chat = page.getByRole('complementary', { name: 'Shiro' })
  await chat
    .getByRole('button', { name: /^Hide Shiro/ })
    .first()
    .click()
  await expect(chat).toHaveCount(0)
  await shoot(page, 'board-cards')
})

test('import-a-series', async ({ page }) => {
  await seed(page)
  await page.goto('/#/')
  // A cover's ribbon starts selecting.
  const cover = page.getByRole('button', { name: 'Open The Long Shift' })
  await cover.hover()
  await cover.locator('.ribbon').click({ position: { x: 12, y: 8 } })
  await page.getByRole('button', { name: 'Select The Tide Keepers' }).first().click()
  await page.getByRole('button', { name: 'Select The Long Shift' }).click()
  const saving = page.waitForEvent('download')
  await page.getByTestId('export-selected').click()
  const zip = test.info().outputPath('Tide.zip')
  await (await saving).saveAs(zip)
  await page.keyboard.press('Escape')
  await page.getByTestId('new').click()
  await page.getByTestId('import').click()
  const dialog = page.getByTestId('import-dialog')
  await dialog.getByTestId('import-file-input').setInputFiles(zip)
  await expect(dialog.getByTestId('import-project')).toContainText(/the whole series/)
  await shoot(page, 'import-a-series')
})

test('far-waters', async ({ page }) => {
  test.slow()
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('button', { name: 'Focus mode' }).click()
  const enso = page.getByTestId('focus-enso')
  await enso.click()
  await page.getByTestId('focus-enso-nook').click()
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-nook-far-waters').click()
  await expect(page.getByTestId('focus-waiting')).toHaveCount(0, { timeout: 60_000 })
  // A sentence goes by on the water.
  await page.locator('.ProseMirror p').last().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('The boat went on, and the lanterns with it. ')
  await page.waitForTimeout(4000)
  await shoot(page, 'far-waters')
})

// ---- talk-to-shiro: a local model, a recogniser and a voice that stay on this page ----

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
function sse(text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  const parts = text.match(/[\s\S]{1,24}/g) ?? []
  return `${parts.map((p) => chunk({ content: p })).join('')}${chunk({}, 'stop')}data: [DONE]\n\n`
}

test.describe('talk-to-shiro', () => {
  test('talk-to-shiro', async ({ page }) => {
    await page.addInitScript((model) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: 'en',
            theme: 'paper',
            editor: { view: 'scene', viewChosen: true },
            dictation: { model: 'ggml-base.bin' },
          }),
        )
        localStorage.setItem(
          'shiro.ai',
          JSON.stringify({
            setups: [
              {
                id: 'balanced',
                kind: 'balanced',
                chains: {},
                leads: {
                  write: { route: 'local', provider: 'ollama', modelId: model },
                  ask: { route: 'local', provider: 'ollama', modelId: model },
                },
              },
            ],
            mode: 'auto',
          }),
        )
        sessionStorage.setItem('seeded', '1')
      }
      const w = window as unknown as Record<string, unknown>
      type U = {
        text: string
        onboundary: ((e: object) => void) | null
        onend: (() => void) | null
      }
      w.SpeechSynthesisUtterance = class {
        onboundary = null
        onend = null
        onerror = null
        constructor(public text: string) {}
      }
      const voice = {
        voiceURI: 'v',
        name: 'Voice',
        lang: 'en-US',
        localService: true,
        default: true,
      }
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [voice],
          addEventListener() {},
          removeEventListener() {},
          speak(u: U) {
            const second = u.text.indexOf(' ') + 1
            setTimeout(
              () =>
                u.onboundary?.({
                  name: 'word',
                  charIndex: second,
                  charLength: u.text.slice(second).split(/\s/)[0]!.length,
                }),
              20,
            )
          },
          cancel() {},
        },
      })
      w.__shiroTranscribe = async () =>
        'Who could Mara trust with the letter, now that Rousse has gone?'
      w.SpeechRecognition = undefined
      w.webkitSpeechRecognition = undefined
    }, MODEL)
    await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
    await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
      const req = r.request()
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
      if (req.url().endsWith('/models'))
        return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
      const body = JSON.stringify(req.postDataJSON())
      const event = { ...CORS, 'content-type': 'text/event-stream' }
      if (
        /might ask their writing assistant next|You name conversations|pick up their book/.test(
          body,
        )
      )
        return r.fulfill({ status: 200, headers: event, body: sse('') })
      const answer =
        'Not the ferry crew. They talk at every port. The lighthouse keeper owes Mara a favour from chapter 4, and he has never once opened someone else’s post.'
      return r.fulfill({
        status: 200,
        headers: event,
        body: sse(JSON.stringify({ answer, action: 'none', instruction: '' })),
      })
    })
    await page.goto('/#/p/sample/write')
    const panel = page.getByRole('complementary', { name: 'Shiro' })
    const mic = panel.getByTestId('shiro-mic')
    const at = (await mic.boundingBox())!
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
    await page.mouse.down()
    await expect(panel.getByTestId('voice-recording')).toContainText('Recording 0:03', {
      timeout: 8000,
    })
    await page.mouse.up()
    await expect(panel).toContainText('never once opened', { timeout: 15_000 })
    await page.waitForTimeout(400)
    await shoot(page, 'talk-to-shiro')
  })
})
