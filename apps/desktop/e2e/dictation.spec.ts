import { expect, test, type Page } from '@playwright/test'
import { cloudDictation, FAKE_MICROPHONE, type Dictations } from './cloudDictation'
import { TEXT_END } from './keys'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

test.use(FAKE_MICROPHONE)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Dictation' })
const hear = (d: Dictations, words: string, final = true) =>
  expect.poll(() => d.hear(words, final)).toBe(true)

test('dictates at the caret through Shiro Cloud, primed with the World’s names', async ({
  page,
}) => {
  const d = await cloudDictation(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(text(page)).toContainText('Mara reached the harbour')
  await text(page).click()
  await page.keyboard.press(TEXT_END)
  await page.keyboard.press(`${mod}+Shift+D`)
  await expect(bar(page)).toContainText('Listening through Shiro Cloud')

  const started = d.hellos[0]!
  expect(started.lang).toBe('en')
  // The World's names, the ones in this scene among the first.
  expect(started.terms.slice(0, 8)).toContain('Mara')
  expect(started.terms).toContain('Rousse')
  // The microphone's sound goes with it.
  await expect.poll(() => d.bytes()).toBeGreaterThan(0)

  // Still being heard: greyed at the caret, not yet in the text.
  await hear(d, 'Rousey waited', false)
  await expect(page.locator('.dictation-interim')).toHaveText(' Rousey waited')
  // A near miss the dictionary does not know becomes the World's spelling.
  await hear(d, 'Rousey waited comma then left full stop new paragraph she ran')
  await expect(page.locator('.dictation-interim')).toHaveCount(0)
  await expect(text(page)).toContainText('Rousse waited, then left.')
  await expect(text(page).locator('p', { hasText: /^She ran$/ })).toHaveCount(1)

  // Scratch that takes the last words back out.
  await hear(d, 'into the dark')
  await expect(text(page)).toContainText('She ran into the dark')
  await hear(d, 'scratch that')
  await expect(text(page)).not.toContainText('into the dark')

  await bar(page).getByRole('button', { name: 'Stop listening' }).click()
  await expect(bar(page)).toContainText('Not listening')
  await expect(bar(page).getByRole('button', { name: 'Tidy into prose' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(bar(page)).toBeHidden()
})

test('the scene menu and Cmd+K start dictation', async ({ page }) => {
  await cloudDictation(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('The flats ran white')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: /^Dictate/ }).click()
  await expect(bar(page)).toContainText('Listening')
  await bar(page).getByRole('button', { name: 'Close dictation' }).click()
  await expect(bar(page)).toBeHidden()

  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('Dictate')
  await page.getByRole('option', { name: /^Dictate/ }).click()
  await expect(bar(page)).toContainText('Listening')
})

test('Settings says dictation goes through Shiro Cloud, and has the spoken commands', async ({
  page,
}) => {
  await page.goto('/#/settings/editor?from=sample')
  await expect(page.getByTestId('dictation-cloud')).toContainText('10 AI credits a minute')
  const commands = page.getByRole('switch', { name: 'Spoken commands' })
  await expect(commands).toHaveAttribute('aria-checked', 'true')
  await commands.click()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('shiro.ui')!).dictation)
  expect(saved.commands).toBe(false)
})

// A model on this computer (an Ollama stand-in) for Tidy dictation.
const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
function sse(text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model: MODEL,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  return `${chunk({ content: text })}${chunk({}, 'stop')}data: [DONE]\n\n`
}

test('Tidy into prose is a tracked change, counted as AI-assisted in the AI report', async ({
  page,
}) => {
  const d = await cloudDictation(page)
  await page.addInitScript((model) => {
    if (!localStorage.getItem('shiro.ai'))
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
          mode: 'manual',
        }),
      )
  }, MODEL)
  const prompts: string[] = []
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    prompts.push(JSON.stringify(req.postDataJSON()))
    return r.fulfill({
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse('She waited by the gate until the tide turned.'),
    })
  })

  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(text(page)).toContainText('Mara reached the harbour')
  await text(page).click()
  await page.keyboard.press(TEXT_END)
  await page.keyboard.press(`${mod}+Shift+D`)
  await hear(d, 'new paragraph um she waited by the the gate until uh the tide turned')
  await expect(text(page)).toContainText('Um she waited by the the gate')
  await bar(page).getByRole('button', { name: 'Tidy into prose' }).click()

  await expect(text(page).locator('.ai-new')).toContainText('She waited by the gate until')
  expect(prompts.at(-1)).toContain('The passage was dictated')
  expect(prompts.at(-1)).toContain('Um she waited by the the gate')
  await page
    .getByRole('dialog', { name: 'Shiro’s rewrite' })
    .getByRole('button', { name: 'Keep', exact: true })
    .click()
  await expect(text(page)).toContainText('She waited by the gate until the tide turned.')

  await page.goto('/#/p/sample/publish?section=aiReport')
  await expect(page.getByTestId('ai-assisted')).toContainText('9 words')
  await expect(page.getByTestId('ai-generated')).toContainText('0 words')
})
