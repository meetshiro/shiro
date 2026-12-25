import { expect, test, type Page, type Route } from '@playwright/test'
import { pickOption } from './select'

// World › Threads: threads across the books of a series, added by hand or found by Shiro (with a
// model server on this computer standing in), and the count still open at the end of each book.
// Threads are the series' own, not a property of any scene: they are a page of World, not a view of
// the Board.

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

const board = (page: Page) => page.getByRole('table', { name: 'Threads across the series' })

test('threads across the series: add, pay off, and accept one Shiro found', async ({ page }) => {
  await seed(page, withModel())
  await mockModel(page, () =>
    JSON.stringify({
      opened: [
        {
          name: 'Who cut the ferry loose',
          kind: 'mystery',
          scene: 'SAMPLE0301',
          quote: 'Mara reached the harbour as the storm broke.',
        },
        { name: 'Made up', kind: 'promise', scene: 'SAMPLE0301', quote: 'Not in the book.' },
      ],
      paid: [],
    }),
  )
  // Not on the Board: its views read the scenes' properties.
  await page.goto('/#/p/sample/board')
  await page.getByTestId('board-more').click()
  await expect(page.getByRole('menuitemradio', { name: 'Series' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  // World lists the page in a series, and opens it.
  await page.goto('/#/p/sample/world')
  await page.getByRole('link', { name: 'Threads' }).first().click()
  await expect(page).toHaveURL(/view=threads/)
  await expect(board(page)).toContainText('No threads yet')

  await page.getByRole('textbox', { name: 'New thread' }).fill('Mara’s promise to Joss')
  await pickOption(page.getByRole('combobox', { name: 'Kind' }), 'promise')
  await pickOption(page.getByRole('combobox', { name: 'Opened in' }), { label: 'The Harbour' })
  await page.getByRole('button', { name: 'Add thread' }).click()
  const row = page.getByTestId('thread-Mara’s promise to Joss')
  await expect(row).toContainText('Promise')
  await expect(row).toContainText('Opened: The Harbour')
  await expect(page.getByTestId('open-1')).toHaveText('0')
  await expect(page.getByTestId('open-2')).toHaveText('1')
  await expect(page.getByTestId('open-3')).toHaveText('1')

  await pickOption(
    row.getByRole('combobox', { name: 'Where Mara’s promise to Joss is paid off' }),
    { label: 'The Harbour' },
  )
  await expect(row).toContainText('Paid off: The Harbour')
  await expect(page.getByTestId('open-2')).toHaveText('0')

  await page.getByRole('button', { name: 'Find threads with Shiro' }).click()
  const proposal = page.getByTestId('thread-proposal')
  await expect(proposal).toHaveCount(1)
  await expect(proposal).toContainText('Who cut the ferry loose')
  await expect(proposal).toContainText('“Mara reached the harbour as the storm broke.”')
  await proposal.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByTestId('thread-Who cut the ferry loose')).toContainText('Mystery')
  await expect(page.getByTestId('open-2')).toHaveText('1')
})
