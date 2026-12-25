import { expect, test, type Page, type Route } from '@playwright/test'

// World › Continuity: checks without a model (one character in two places at once) and Shiro's
// pass over the text (a model server on this computer stands in); findings link to the scene and
// can be dismissed for good.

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

test('continuity: a clash found without a model, one found by Shiro, and dismissing', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(
    page,
    () =>
      JSON.stringify({
        findings: [
          {
            message: 'The letter is in her mother’s hand here, but unsigned and unknown earlier.',
            scene: 'SAMPLE0203',
            quote: "The handwriting was her mother's.",
            other_scene: '',
            other_quote: '',
          },
          {
            message: 'Invented',
            scene: 'SAMPLE0203',
            quote: 'Never in the book.',
            other_scene: '',
            other_quote: '',
          },
        ],
      }),
    calls,
  )
  await page.goto('/#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  const findings = page.getByTestId('continuity-finding')
  await expect(findings).toHaveCount(1)
  await expect(findings.first()).toContainText('in Open water and in Cabin at Day 2, night.')

  await page.getByRole('button', { name: 'Check with Shiro' }).click()
  await expect(findings).toHaveCount(2)
  const found = findings.filter({ hasText: 'her mother’s hand' })
  await expect(found).toContainText("“The handwriting was her mother's.”")
  expect(JSON.stringify(calls.at(-1)!.messages)).toContain('Earlier books:')

  await found.getByRole('button', { name: 'Dismiss' }).click()
  await expect(findings).toHaveCount(1)
  await page.getByRole('button', { name: 'Dismissed (1)' }).click()
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(findings).toHaveCount(2)

  await findings.first().getByRole('button').first().click()
  await expect(page).toHaveURL(/write\?scene=SAMPLE/)
})

test('each check’s tick box sits beside its word, and “All books” stays on one line', async ({
  page,
}) => {
  await seed(page, null)
  await page.goto('/#/p/sample/world?view=continuity')
  const on = page.getByRole('checkbox', { name: 'Run One place at a time in this project' })
  await expect(on).toBeChecked()
  // The label once shared its name with the switch control, which drew its knob under the word
  // and held the label to the switch's width.
  for (const box of [on, page.getByRole('checkbox', { name: 'All books' })]) {
    const label = box.locator('xpath=ancestor::label')
    const tick = (await box.boundingBox())!
    const word = (await label.locator('span').boundingBox())!
    expect(word.x).toBeGreaterThanOrEqual(tick.x + tick.width)
    expect(word.height).toBeLessThan(30)
    expect((await label.boundingBox())!.width).toBeGreaterThanOrEqual(word.width + tick.width)
    await expect(label).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  }
})
