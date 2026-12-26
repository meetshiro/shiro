import { expect, test, type Page, type Route } from '@playwright/test'

// Sending while Shiro writes: the arrow always sends, a message sent meanwhile waits in the
// conversation and is read at the reply's next step (or is the next turn), Send now cuts the
// reply short, Stop ends it and hands what waited back to the box, and a reply goes on when the
// writer opens another conversation.

const GUIDED = 'gemma-4-26b-a4b'
const AGENT = 'claude-sonnet-5-5'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

type Body = { tools?: unknown[]; messages: { role: string; content: unknown }[] }
type Reply = { text?: string; edit?: Record<string, string> }

const chunk = (model: string, delta: object, finish: string | null = null) =>
  `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`

function sse(model: string, r: Reply): string {
  const parts = (r.text ?? '').match(/[\s\S]{1,24}/g) ?? []
  const words = parts.map((p) => chunk(model, { content: p })).join('')
  if (!r.edit) return `${words}${chunk(model, {}, 'stop')}data: [DONE]\n\n`
  const call = chunk(model, {
    tool_calls: [
      {
        index: 0,
        id: 'call_0',
        type: 'function',
        function: { name: 'edit', arguments: JSON.stringify(r.edit) },
      },
    ],
  })
  return `${words}${call}${chunk(model, {}, 'tool_calls')}data: [DONE]\n\n`
}

/**
 * A model on the Ollama port whose every answer waits for its gate: `open(n)` lets the nth
 * request through. `reply` gets the request and how many came before it.
 */
async function gatedModel(page: Page, model: string, reply: (b: Body, n: number) => Reply) {
  const calls: Body[] = []
  const gates: (() => void)[] = []
  const opened = new Set<number>()
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: model }] } })
    const body = req.postDataJSON() as Body
    const event = { ...CORS, 'content-type': 'text/event-stream' }
    // The suggested questions and the conversation's title are their own small calls.
    if (
      /might ask their writing assistant next|You name conversations|pick up their book/.test(
        JSON.stringify(body),
      )
    )
      return r.fulfill({ status: 200, headers: event, body: sse(model, {}) })
    const n = calls.push(body) - 1
    if (!opened.has(n)) await new Promise<void>((go) => (gates[n] = go))
    // A reply the writer cut short has no one left to answer.
    await r
      .fulfill({ status: 200, headers: event, body: sse(model, reply(body, n)) })
      .catch(() => {})
  })
  return {
    calls,
    open(n: number) {
      opened.add(n)
      gates[n]?.()
    },
  }
}

function seed(page: Page, model: string, mode = 'auto') {
  return page.addInitScript(
    ([model, mode]) => {
      if (sessionStorage.getItem('seeded')) return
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
          mode,
        }),
      )
      sessionStorage.setItem('seeded', '1')
    },
    [model, mode],
  )
}

const panel = (page: Page) => page.getByRole('complementary', { name: 'Shiro' })
const box = (page: Page) => panel(page).getByRole('textbox', { name: /^Ask Shiro/ })
const queued = (page: Page) => panel(page).getByTestId('shiro-queued').locator('.bubble')
const guided = (answer: string): Reply => ({
  text: JSON.stringify({ answer, action: 'none', instruction: '' }),
})
const said = (b: Body) => JSON.stringify(b.messages)

async function ask(page: Page, text: string) {
  await box(page).fill(text)
  await box(page).press('Enter')
}

test('the arrow always sends: a message sent while Shiro writes waits, then is answered', async ({
  page,
}) => {
  await seed(page, GUIDED)
  const model = await gatedModel(page, GUIDED, (_b, n) =>
    guided(n === 0 ? 'Rousse runs the ferry.' : 'Marta keeps the lighthouse.'),
  )
  await page.goto('/#/p/sample/write')
  await ask(page, 'Who is Rousse?')
  await expect(panel(page).getByTestId('shiro-busy')).toBeVisible()
  // No square takes the arrow's place: Send stays Send, and the ensō stands alone.
  const send = panel(page).getByRole('button', { name: 'Send', exact: true })
  await expect(send).toBeVisible()
  await expect(send).toBeEnabled()
  await expect(panel(page).getByTestId('shiro-busy').getByRole('button')).toHaveCount(0)

  await ask(page, 'And Marta?')
  await expect(box(page)).toHaveValue('')
  await expect(queued(page)).toHaveText(['And Marta?'])
  await expect(panel(page).getByTestId('shiro-queued')).toContainText('Waiting')
  // A command waits in the box instead: it would pull the conversation from under the reply.
  await ask(page, '/undo')
  await expect(box(page)).toHaveValue('/undo')
  await box(page).fill('')
  await expect.poll(() => model.calls.length).toBe(1)

  model.open(0)
  await expect(panel(page)).toContainText('Rousse runs the ferry.')
  // With no step left to read it at, the waiting message is the next turn.
  await expect(panel(page).getByTestId('shiro-queued')).toHaveCount(0)
  await expect.poll(() => model.calls.length).toBe(2)
  expect(said(model.calls[1]!)).toContain('And Marta?')
  expect(said(model.calls[1]!)).toContain('Rousse runs the ferry.')
  model.open(1)
  await expect(panel(page)).toContainText('Marta keeps the lighthouse.')
  await expect(panel(page).getByTestId('shiro-busy')).toHaveCount(0)
  await expect(panel(page).locator('.conversation .user .bubble')).toHaveText([
    'Who is Rousse?',
    'And Marta?',
  ])
})

test('Send now cuts the reply short and answers what was waiting', async ({ page }) => {
  await seed(page, GUIDED)
  const model = await gatedModel(page, GUIDED, () => guided('Marta keeps the lighthouse.'))
  await page.goto('/#/p/sample/write')
  await ask(page, 'Tell me everything about the ferry.')
  await expect(panel(page).getByTestId('shiro-busy')).toBeVisible()
  await ask(page, 'Never mind. Who is Marta?')
  await expect(queued(page)).toHaveCount(1)
  await expect.poll(() => model.calls.length).toBe(1)
  await panel(page).getByTestId('shiro-send-now').click()
  // The reply ends where it was, said quietly: not a failure.
  await expect(panel(page).getByTestId('turn-interrupted')).toHaveText('Interrupted.')
  await expect(panel(page).getByRole('alert')).toHaveCount(0)
  await expect.poll(() => model.calls.length).toBe(2)
  expect(said(model.calls[1]!)).toContain('The writer stopped this reply before its end.')
  model.open(1)
  await expect(panel(page)).toContainText('Marta keeps the lighthouse.')
  await expect(panel(page).getByTestId('shiro-queued')).toHaveCount(0)
})

test('Enter on the empty box sends what waits now', async ({ page }) => {
  await seed(page, GUIDED)
  const model = await gatedModel(page, GUIDED, () => guided('Marta keeps the lighthouse.'))
  await page.goto('/#/p/sample/write')
  await ask(page, 'Tell me everything about the ferry.')
  await ask(page, 'Who is Marta?')
  await expect(queued(page)).toHaveCount(1)
  await expect.poll(() => model.calls.length).toBe(1)
  await box(page).press('Enter')
  await expect(panel(page).getByTestId('turn-interrupted')).toBeVisible()
  await expect.poll(() => model.calls.length).toBe(2)
  model.open(1)
  await expect(panel(page)).toContainText('Marta keeps the lighthouse.')
})

test('Stop ends the reply and hands what waited back to the box', async ({ page }) => {
  await seed(page, GUIDED)
  const model = await gatedModel(page, GUIDED, () => guided('Never shown.'))
  await page.goto('/#/p/sample/write')
  await ask(page, 'Tell me everything about the ferry.')
  await ask(page, 'And the lighthouse?')
  await ask(page, 'And Marta?')
  await expect(queued(page)).toHaveText(['And the lighthouse?', 'And Marta?'])
  // The pencil takes one back to change it.
  await panel(page).getByTestId('shiro-queued-edit').first().click()
  await expect(box(page)).toHaveValue('And the lighthouse?')
  await expect(queued(page)).toHaveText(['And Marta?'])
  await box(page).fill('')
  await expect.poll(() => model.calls.length).toBe(1)

  await box(page).press('Escape')
  await expect(panel(page).getByTestId('turn-interrupted')).toBeVisible()
  await expect(panel(page).getByTestId('shiro-busy')).toHaveCount(0)
  await expect(panel(page).getByTestId('shiro-queued')).toHaveCount(0)
  // Nothing else starts: the message is the writer's to send again, or not.
  await expect(box(page)).toHaveValue('And Marta?')
  expect(model.calls).toHaveLength(1)

  // Escape in the box stops the next reply the same way.
  await box(page).press('Enter')
  await expect(panel(page).getByTestId('shiro-busy')).toBeVisible()
  await box(page).press('Escape')
  await expect(panel(page).getByTestId('shiro-busy')).toHaveCount(0)
  await expect(panel(page).getByTestId('turn-interrupted')).toHaveCount(2)
  await expect(panel(page)).toBeVisible()
})

test('a message sent while Shiro works is read at its next step', async ({ page }) => {
  await seed(page, AGENT)
  const OLD = 'Rousse raised one hand from the wheel when he saw her'
  const NEW = 'Rousse lifted two fingers from the wheel without looking up'
  const model = await gatedModel(page, AGENT, (_b, n) =>
    n === 0
      ? {
          text: 'Changing the greeting.',
          edit: { action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW },
        }
      : { text: 'Kept it short, as you asked.' },
  )
  await page.goto('/#/p/sample/write')
  const scene = page.getByRole('textbox', { name: /^Text of/ })
  await expect(scene).toContainText(OLD)
  await ask(page, 'Make his greeting colder.')
  await expect(panel(page).getByTestId('shiro-busy')).toBeVisible()
  await ask(page, 'Keep it short.')
  await expect(queued(page)).toHaveText(['Keep it short.'])
  model.open(0)
  // The edit lands, then the message is read with its result: one more request, not a new turn.
  await expect.poll(() => model.calls.length, { timeout: 15_000 }).toBe(2)
  await expect(panel(page).getByTestId('shiro-queued')).toHaveCount(0)
  const second = model.calls[1]!
  expect(second.messages.some((m) => m.role === 'tool')).toBe(true)
  expect(said(second)).toContain('Keep it short.')
  expect(said(second)).toContain('The writer sent this while you were working.')
  model.open(1)
  await expect(panel(page)).toContainText('Kept it short, as you asked.')
  await expect(scene).toContainText(NEW)
  // In the conversation the message sits between the two replies, where it was read.
  const turns = panel(page).locator('.conversation > .user .bubble, .conversation > .reply')
  await expect(turns).toHaveCount(4)
  await expect(turns.nth(0)).toHaveText('Make his greeting colder.')
  await expect(turns.nth(1)).toContainText('Changing the greeting.')
  await expect(turns.nth(2)).toHaveText('Keep it short.')
  await expect(turns.nth(3)).toContainText('Kept it short, as you asked.')
})

test('a reply goes on when the writer opens another conversation', async ({ page }) => {
  await seed(page, GUIDED)
  const model = await gatedModel(page, GUIDED, (_b, n) =>
    guided(n === 0 ? 'Rousse runs the ferry.' : 'Marta keeps the lighthouse.'),
  )
  await page.goto('/#/p/sample/write')
  await ask(page, 'Who is Rousse?')
  await expect(panel(page).getByTestId('shiro-busy')).toBeVisible()
  await panel(page).getByRole('button', { name: 'New conversation' }).click()
  // The new conversation is free: Shiro answers here while the other reply is still on its way.
  await expect(panel(page).getByTestId('shiro-busy')).toHaveCount(0)
  await expect(panel(page).locator('.conversation .bubble')).toHaveCount(0)
  await expect(page.getByTestId('conversations-dot')).toHaveAccessibleName('Shiro is answering')
  await ask(page, 'Who is Marta?')
  await expect.poll(() => model.calls.length).toBe(2)
  model.open(1)
  await expect(panel(page)).toContainText('Marta keeps the lighthouse.')

  model.open(0)
  await expect(page.getByTestId('conversations-dot')).toHaveAccessibleName('New reply')
  await page.getByTestId('conversation-title').click()
  const item = page.getByRole('menuitem').filter({ hasText: 'Who is Rousse?' })
  await expect(item.getByRole('img', { name: 'New reply' })).toBeVisible()
  await item.click()
  await expect(panel(page)).toContainText('Rousse runs the ferry.')
  await expect(page.getByTestId('conversations-dot')).toHaveCount(0)
})

test('scrolled up, a pill goes back to the latest message', async ({ page }) => {
  await seed(page, GUIDED)
  const long = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} about the ferry.`).join('\n\n')
  const model = await gatedModel(page, GUIDED, () => guided(long))
  model.open(0)
  await page.goto('/#/p/sample/write')
  await ask(page, 'Tell me everything about the ferry.')
  await expect(panel(page)).toContainText('Line 60 about the ferry.')
  const pill = panel(page).getByTestId('shiro-latest')
  await expect(pill).toHaveCount(0)
  const conversation = panel(page).locator('.conversation')
  await conversation.evaluate((el) => (el.scrollTop = 0))
  await expect(pill).toBeVisible()
  await pill.click()
  await expect(pill).toHaveCount(0)
  await expect
    .poll(() =>
      conversation.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 48),
    )
    .toBe(true)
})

test('words picked in a reply are quoted above the box, and sent as from the reply', async ({
  page,
}) => {
  await seed(page, GUIDED)
  const model = await gatedModel(page, GUIDED, (_b, n) =>
    guided(n === 0 ? 'Rousse runs the ferry.' : 'He took it over from his father.'),
  )
  model.open(0)
  model.open(1)
  await page.goto('/#/p/sample/write')
  await ask(page, 'Who is Rousse?')
  const reply = panel(page).locator('.conversation .chat-text')
  await expect(reply).toHaveText(/Rousse runs the ferry\./)
  await reply.getByText('Rousse runs the ferry.').dblclick({ position: { x: 4, y: 8 } })
  const askAbout = panel(page).getByTestId('shiro-ask-about')
  await expect(askAbout).toHaveText('Ask about this')
  await askAbout.click()
  const quotes = panel(page).getByTestId('composer-quotes')
  await expect(quotes).toContainText('From Shiro’s reply')
  await expect(quotes.locator('.quote-text')).toHaveText('Rousse')
  await expect(askAbout).toHaveCount(0)
  await expect(box(page)).toBeFocused()
  await ask(page, 'Since when?')
  await expect(panel(page)).toContainText('He took it over from his father.')
  expect(said(model.calls[1]!)).toContain('The writer quotes this from one of your replies above:')
  await expect(panel(page).getByTestId('sent-quotes')).toContainText('From Shiro’s reply')
})
