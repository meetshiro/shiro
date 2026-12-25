import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

// A model on this computer (an Ollama stand-in) for Make it easier to read.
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

test.beforeEach(async ({ page }) => {
  await page.addInitScript((model) => {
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
      sessionStorage.setItem('seeded', '1')
    }
  }, MODEL)
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const card = (page: Page, rule: string) =>
  page.getByTestId('prose-panel').locator(`[data-card="${rule}"]`)

const HARD =
  'Notwithstanding the considerable institutional reluctance surrounding the reorganisation, the administrative committee, comprising representatives from numerous interdependent departments, unanimously authorised the comprehensive implementation of the controversial infrastructural modernisation programme.'
const EASY = 'The committee said yes to the big plan. Some people did not like it.'

test('a very hard sentence of the prose report, made easier to read by Shiro', async ({ page }) => {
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
      body: sse(EASY),
    })
  })

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('The flats ran white')
  await text(page).click()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.press('Backspace')
  await page.keyboard.insertText('The sun rose. ')
  await page.keyboard.insertText(HARD)

  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await page.getByTestId('prose-panel').locator('[data-chip="veryHard"]').click()
  await expect(card(page, 'veryHard')).toBeVisible()
  // Offered only on the sentence being looked at.
  await expect(page.getByTestId('prose-easier')).toHaveCount(0)
  await card(page, 'veryHard').getByRole('button', { name: 'Next: very hard sentences' }).click()
  await card(page, 'veryHard').getByTestId('prose-easier').click()

  // A tracked change on the sentence, as any Rewrite: the writer accepts it.
  await expect(text(page).locator('.ai-new')).toContainText('The committee said yes')
  expect(prompts.at(-1)).toContain('US school grade')
  expect(prompts.at(-1)).toContain('unanimously authorised')
  await page
    .getByRole('dialog', { name: 'Shiro’s rewrite' })
    .getByRole('button', { name: 'Keep', exact: true })
    .click()
  await expect(text(page)).toContainText(`The sun rose. ${EASY}`)
  await expect(text(page)).not.toContainText('Notwithstanding')

  // The report reads the text again: nothing very hard is left.
  await expect(page.getByTestId('prose-panel').locator('[data-chip="veryHard"]')).toHaveCount(0)
  await expect(card(page, 'veryHard')).toHaveCount(0)
})
