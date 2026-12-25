import { expect, test, type Page, type Route } from '@playwright/test'

// Blurb kit in Publish › Details, against a model server on this computer (an Ollama stand-in):
// Shiro drafts a blurb, hooks, a pitch and keywords, and the writer picks what to use.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

type Body = {
  messages: { role: string; content: unknown }[]
  response_format?: { json_schema?: { name?: string } }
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
  const parts = text.match(/[\s\S]{1,24}/g) ?? ['']
  return `${parts.map((p) => chunk({ content: p })).join('')}${chunk({}, 'stop')}data: [DONE]\n\n`
}

/** Routes the Ollama port to `reply`, which gets the request body and returns the model's text. */
async function mockModel(page: Page, reply: (b: Body) => string, calls: Body[] = []) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    // The panel's suggested questions and the conversation's title are their own small calls.
    if (
      /might ask their writing assistant next|You name conversations|pick up their book/.test(
        JSON.stringify(body),
      )
    )
      return r.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: sse(''),
      })
    calls.push(body)
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(reply(body)),
    })
  })
}

function seed(page: Page, ai: object | null) {
  return page.addInitScript((ai) => {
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
      if (ai) localStorage.setItem('shiro.ai', JSON.stringify(ai))
      sessionStorage.setItem('seeded', '1')
    }
  }, ai)
}
const withModel = (mode = 'manual') =>
  ({
    setups: [
      {
        id: 'balanced',
        kind: 'balanced',
        chains: {},
        leads: {
          write: { route: 'local', provider: 'ollama', modelId: MODEL },
          ask: { route: 'local', provider: 'ollama', modelId: MODEL },
        },
      },
    ],
    mode,
  }) as const

const KIT = {
  blurb:
    'Mara Vey keeps the last lighthouse on the island. When the ferry fails to come back through the storm, she has one night to learn who sent it out, before the sea cuts the island off for good.',
  hooks: ['One night. One ferry. No way back.'],
  pitch: 'A lighthouse keeper hunts for a missing ferry on a storm-bound island.',
  keywords: ['lighthouse mystery', 'island thriller'],
}

test('the Blurb kit drafts copy, and the writer uses the blurb and keywords', async ({ page }) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(page, () => JSON.stringify(KIT), calls)
  await page.goto('/#/p/sample/publish?section=details')
  const kit = page.getByTestId('blurb-kit')
  await kit.getByRole('button', { name: 'Draft with Shiro' }).click()
  await expect(kit.getByTestId('blurb-text')).toHaveText(KIT.blurb)
  await expect(kit).toContainText('One night. One ferry. No way back.')
  expect(JSON.stringify(calls.at(-1)!.messages)).toContain('Outline to the midpoint')

  await kit.getByRole('button', { name: 'Use as description' }).click()
  await expect(page.getByTestId('publish-description-value')).toHaveText(KIT.blurb)
  await expect(kit).toContainText('In the description')
  await kit.getByRole('button', { name: 'Use these keywords' }).click()
  await expect(page.getByTestId('publish-keywords')).toContainText('lighthouse mystery')
  await expect(page.getByTestId('publish-keywords')).toContainText('island thriller')
})

test('with AI off, there is no Blurb kit', async ({ page }) => {
  await seed(page, { ...withModel(), off: true })
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/p/sample/publish?section=details')
  await expect(page.getByTestId('publish-add-description')).toBeVisible()
  await expect(page.getByTestId('blurb-kit')).toHaveCount(0)
})
