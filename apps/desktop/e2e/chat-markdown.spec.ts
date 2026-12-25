import { expect, test, type Page } from '@playwright/test'

const MODEL = 'gemma-4-26b-a4b'
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }

async function localModel(page: Page, reply: string) {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    if (r.request().url().endsWith('/models'))
      return r.fulfill({ headers: cors, json: { object: 'list', data: [{ id: MODEL }] } })
    return r.fulfill({
      headers: { ...cors, 'content-type': 'text/event-stream' },
      body: `${chunk({ content: reply })}${chunk({}, 'stop')}data: [DONE]\n\n`,
    })
  })
}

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
      localStorage.setItem(
        'shiro.ai',
        JSON.stringify({
          setups: [
            {
              id: 'balanced',
              kind: 'balanced',
              chains: {},
              leads: {
                write: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
                ask: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
              },
            },
          ],
          mode: 'manual',
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('a reply in Markdown shows its lists and emphasis, not the marks', async ({ page }) => {
  const answer = [
    'Hi! Scene 1 is **empty** right now.',
    '',
    'I can help you get started in a few ways:',
    '- Brainstorm ideas for *Intelligence On Tap* and how it opens.',
    '- Draft an opening section.',
    '',
    'Where would you like to begin?',
  ].join('\n')
  await localModel(page, JSON.stringify({ answer, action: '', instruction: '' }))
  await page.goto('/#/p/sample/write')
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  const box = panel.getByRole('textbox', { name: /^Ask Shiro/ })
  await box.fill('Hey there, how is it going?')
  await box.press('Enter')
  const reply = panel.locator('.reply').last()
  await expect(reply.getByRole('listitem')).toHaveCount(2)
  await expect(reply.getByRole('listitem').first()).toHaveText(
    'Brainstorm ideas for Intelligence On Tap and how it opens.',
  )
  await expect(reply.locator('em')).toHaveText('Intelligence On Tap')
  await expect(reply.locator('strong')).toHaveText('empty')
  await expect(reply).not.toContainText('*')
  await expect(reply).not.toContainText('- Draft')
  await reply.screenshot({ path: test.info().outputPath('reply.png') })
})
