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
  const site = createRequire(new URL('../../../../apps/site/package.json', import.meta.url))
  return createRequire(site.resolve('astro/package.json'))('sharp')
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

/** A new project in the writer's language, open on its first scene. */
async function newBook(page: Page, locale: string, title: string, vertical = false) {
  await page.addInitScript(
    (ui) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify(ui))
      sessionStorage.setItem('seeded', '1')
    },
    { locale, theme: 'paper', editor: { view: 'scene', viewChosen: true, vertical } },
  )
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const form = page.getByTestId('new-project-page')
  await form.getByRole('textbox').first().fill(title)
  await form.getByTestId('create-go').click()
  await page.waitForTimeout(500)
  await form.getByTestId('create-go').click()
  await page.waitForURL(/board|write/)
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  const text = page.locator('.manuscript').first()
  await expect(text).toBeVisible()
  await text.locator('p').first().click()
  return text
}

const paste = (page: Page, text: string) =>
  page.evaluate((t) => {
    const data = new DataTransfer()
    data.setData('text/plain', t)
    document
      .querySelector('.manuscript')!
      .dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
  }, text)

test('write-in-japanese', async ({ page }) => {
  const text = await newBook(page, 'ja', '灯台の夜', true)
  await paste(
    page,
    [
      '　灯台の灯りが消えたのは、三日つづいた雨がようやく上がった晩のことだった。',
      '「誰か、上にいるのか」',
      '　返事はなかった。澪は濡れた手すりに手をかけ、暗い螺旋階段を見上げた。',
      '　祖父が最後にここを降りてきたのは、もう十年も前になる。それなのに、階段には新しい足跡があった。',
      '　海の匂いがした。',
      '「おじいちゃん？」',
      '　上のほうで、古い扉がひとつ、ゆっくりと閉まった。',
      '　澪は息をひそめて耳をすませた。波の音と、自分の鼓動のほかには何も聞こえない。港の人たちは、この灯台にはもう誰もいないと言う。鍵を持っているのは澪だけだった。',
      '「帰ったほうがいい」',
      '　そう口に出してみたが、足は動かなかった。',
    ].join('\n'),
  )
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('澪は｜灯《あか》りを持たずに、一段目に足をのせた。')
  await expect(text).toHaveCSS('writing-mode', 'vertical-rl')
  await expect(text.locator('ruby, .ruby').first()).toBeVisible()
  await shoot(page, 'write-in-japanese')
})

test('write-in-hindi', async ({ page }) => {
  const text = await newBook(page, 'hi', 'बनारस की शाम')
  await paste(
    page,
    [
      'घाट पर शाम उतर रही थी। मीरा ने आख़िरी सीढ़ी पर बैठकर चिट्ठी फिर से खोली।',
      'नाव वाले ने दूर से आवाज़ दी, लेकिन मीरा ने सिर नहीं उठाया। चिट्ठी में सिर्फ़ एक पंक्ति थी, और वह भी अधूरी।',
    ].join('\n'),
  )
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ControlOrMeta+Alt+g')
  await page.waitForTimeout(800)
  await page.keyboard.type('vah chup thi. ')
  await expect(text).toContainText('वह चुप थी।')
  // The note that typing changed goes by itself; the card about reminders is sent away.
  await page.waitForTimeout(7000)
  const card = page.getByRole('button', { name: 'नहीं, धन्यवाद' })
  if (await card.isVisible()) {
    await card.click()
    await text.locator('p').last().click()
    await page.keyboard.press('End')
  }
  await page.keyboard.type('ghar')
  await expect(page.getByTestId('hindi-words').getByRole('option').first()).toContainText('घर')
  await shoot(page, 'write-in-hindi')
})

test('covers-in-your-world', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const article = page.locator('article.entry')
  await expect(article).toBeVisible({ timeout: 30_000 })
  const chat = page.getByRole('complementary', { name: 'Shiro' })
  if (await chat.isVisible())
    await chat
      .getByRole('button', { name: /^Hide Shiro/ })
      .first()
      .click()
  await article.locator('.title').hover()
  const chooser = page.waitForEvent('filechooser')
  await article.getByTestId('cover-add').click()
  await page.getByTestId('cover-upload').click()
  // A public domain painting the app already carries.
  await (
    await chooser
  ).setFiles(
    fileURLToPath(
      new URL('../../../packages/ui/src/assets/focus/monet/parliament.webp', import.meta.url),
    ),
  )
  await expect(article.getByTestId('entry-cover-image')).toBeVisible()
  // Setting it moved the page: back to its top.
  await page.locator('.world .page').evaluate((e) => e.scrollTo(0, 0))
  await shoot(page, 'covers-in-your-world')
})

test('lighter-local-models', async ({ page }) => {
  await seed(page)
  await page.route(/127\.0\.0\.1:(8737|8738|1234|11434)\//, (r) => r.abort())
  await page.goto('/#/')
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  // The preview has no shell behind it: a computer with one model in memory.
  await page.evaluate(() => {
    const root = [...document.querySelectorAll('*')].find((e) => '__vue_app__' in e) as unknown as {
      __vue_app__: { _context: { provides: Record<symbol, unknown> } }
    }
    const provides = root.__vue_app__._context.provides
    const backend = Object.getOwnPropertySymbols(provides)
      .map((k) => provides[k])
      .find((v) => !!v && typeof v === 'object' && 'secrets' in v) as Record<string, unknown>
    const GB = 1024 ** 3
    const file = 'gemma-4-E4B-it-Q4_0.gguf'
    backend.hardware = async () => ({
      machine: 'Apple M3',
      gpu: 'Apple M3',
      memory: 16,
      availableBytes: 7.2 * GB,
      appleSilicon: true,
    })
    backend.local = {
      installed: async () => [{ file, size: 4.3 * GB }],
      downloads: async () => [],
      start: async () => 8192,
      startSearch: async () => {},
      stop: async () => {},
      running: async () => file,
      pause: async () => {},
      cancel: async () => {},
      remove: async () => {},
      addFile: async () => null,
      download: async () => {},
    }
    location.hash = '#/settings/models'
  })
  await expect(page.getByTestId('local-speed')).toBeVisible({ timeout: 15_000 })
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await shoot(page, 'lighter-local-models')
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
