import { expect, test, type Page, type Route } from '@playwright/test'

// Scan for World: Shiro reads the changed scenes (a model server on this computer stands in) and
// its proposals wait in the review queue, and on the entry, until the writer accepts or rejects.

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

test('Scan for World fills the review queue; the writer edits, accepts and rejects', async ({
  page,
}) => {
  await seed(page, withModel())
  let scans = 0
  await mockModel(page, (b) => {
    if (b.response_format?.json_schema?.name !== 'world_scan') return '{}'
    scans++
    return JSON.stringify({
      proposals: [
        {
          kind: 'item',
          name: 'The letter',
          fields: [{ key: 'description', value: 'In her mother’s hand' }],
          scene: 'SAMPLE0203',
          quote: "The handwriting was her mother's.",
        },
        {
          kind: 'character',
          name: 'Mara',
          fields: [{ key: 'fears', value: 'Deep water' }],
          scene: 'SAMPLE0301',
          quote: 'Mara reached the harbour as the storm broke.',
        },
      ],
    })
  })
  await page.goto('/#/p/sample/world')
  await page.getByTestId('world-scan').click()
  await expect(page.getByRole('heading', { name: 'Review queue' })).toBeVisible()
  const cards = page.getByTestId('world-proposal')
  await expect(cards).toHaveCount(2)
  await expect(page.getByRole('link', { name: 'Review queue 2' })).toBeVisible()

  const letter = cards.filter({ hasText: 'New entry: Item' })
  await letter.getByRole('button', { name: 'Edit' }).click()
  await letter.getByRole('textbox', { name: 'Name' }).fill('Mother’s letter')
  await letter.getByRole('button', { name: 'Keep' }).click()
  await expect(cards).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Mother’s letter' }).first()).toBeVisible()

  await page.getByRole('link', { name: 'Mara Vey' }).first().click()
  const onEntry = page.getByTestId('world-proposal')
  await expect(onEntry).toContainText('Deep water')
  await onEntry.getByRole('button', { name: 'Discard' }).click()
  await expect(onEntry).toHaveCount(0)

  await page.getByTestId('world-scan').click()
  await expect(page.getByRole('status')).toHaveText('Nothing new since the last scan.')
  expect(scans).toBe(1)
})
