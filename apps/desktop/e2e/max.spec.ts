import { expect, test, type Page } from '@playwright/test'
import { claudeSse, CLAUDE_PATH, isChat, openAiBody } from './cloudClaude'

// Max conversations (AI System section 7). Max sizes the work: a small change is made at once,
// with no plan; anything bigger is a plan with a checklist and an estimate, the writer's OK when
// it spans chapters, checkpoints as Shiro goes, one task per book, a word to the running task,
// Pause and Resume, the cost in the header, and the Review view with roll back to a checkpoint.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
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
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 120e6, limit: 50e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

type Call = { name: string; args: object }
type Body = {
  tools?: { function: { name: string } }[]
  messages: { role: string; content: unknown }[]
}

/** An OpenAI-style stream: text, then tool calls, then usage. */
function sse(text: string, calls: Call[] = []) {
  const chunk = (o: object) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'm', ...o })}\n\n`
  const out: string[] = []
  if (text)
    out.push(chunk({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] }))
  calls.forEach((c, i) =>
    out.push(
      chunk({
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: i,
                  id: `call_${i}_${c.name}`,
                  type: 'function',
                  function: { name: c.name, arguments: JSON.stringify(c.args) },
                },
              ],
            },
            finish_reason: null,
          },
        ],
      }),
    ),
  )
  out.push(
    chunk({
      choices: [{ index: 0, delta: {}, finish_reason: calls.length ? 'tool_calls' : 'stop' }],
    }),
  )
  // A step's real size, so the task stays under its limit of three times the estimate.
  out.push(chunk({ choices: [], usage: { prompt_tokens: 9000, completion_tokens: 600 } }))
  return `${out.join('')}data: [DONE]\n\n`
}

const EDITS: Record<string, { scene: string; old: string; new: string }> = {
  '1': { scene: 'SAMPLE0102', old: 'tar and wet rope', new: 'tar and rope' },
  '2': { scene: 'SAMPLE0201', old: 'one by one', new: 'in turn' },
}

/**
 * Shiro Cloud with a scripted model. The opening (the plan tool, no helpers) renames the book when
 * asked to, and plans anything else; then per item an edit and a tick, then a review.
 */
async function cloud(page: Page, hold: Promise<void>, asked: string[] = []) {
  const tasks: string[] = []
  let polls = 0
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects' || path === '/v1/reviews') return json([])
    if (path === '/v1/billing')
      return json({
        plan: 'cloud',
        interval: 'month',
        status: 'active',
        allowance: 6000,
        used: 10,
        credits: 0,
        fairUse: { limit: 1900, used: 0 },
        renewsAt: '2026-11-12T10:00:00Z',
      })
    if (!isChat(path)) return json({ code: 'missing', message: path }, 404)

    // Claude runs on Anthropic's format: read it as an OpenAI call, answer in its own stream.
    const claude = path === CLAUDE_PATH
    const stream = (s: string) => (claude ? claudeSse(s) : s)
    const body = (claude ? openAiBody(r.postDataJSON()) : r.postDataJSON()) as Body
    // The panel's suggested questions and the conversation's title are small background calls.
    if (
      /might ask their writing assistant next|You name conversations|pick up their book/.test(
        JSON.stringify(body),
      )
    )
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: stream('data: [DONE]\n\n'),
      })
    tasks.push(r.headers()['x-shiro-task'] ?? '')
    const tools = (body.tools ?? []).map((t) => t.function.name)
    const first = JSON.stringify(body.messages.find((m) => m.role === 'user')?.content ?? '')
    const last = body.messages[body.messages.length - 1]!
    let reply: string
    asked.push(first)
    const said = JSON.stringify(
      body.messages.filter((m) => m.role === 'user').at(-1)?.content ?? '',
    )
    if (tools.includes('plan') && !tools.includes('subagent') && last.role === 'tool')
      reply = sse('The book is now “Phet Nit Noi”.')
    else if (tools.includes('plan') && !tools.includes('subagent') && /phet nit noi/i.test(said))
      reply = sse('', [
        {
          name: 'book',
          args: { action: 'set', title: 'Phet Nit Noi', subtitle: 'A little bit spicy' },
        },
      ])
    else if (!tools.includes('plan') && /elsewhere-ask/.test(said)) reply = sse('Still here.')
    else if (tools.includes('plan') && !tools.includes('subagent'))
      reply = sse('I will go chapter by chapter.', [
        {
          name: 'plan',
          args: {
            action: 'write',
            goal: 'Tighten chapters 1 and 2',
            approach: 'Cut filler words, keep the voice',
            items: ['Chapter 1', 'Chapter 2'],
            chapters: ['Chapter 1', 'Chapter 2'],
            skills: [],
          },
        },
      ])
    else if (tools.includes('subagent')) {
      const item = /Work on item (\d+)/.exec(first)?.[1] ?? '1'
      if (last.role === 'tool')
        reply = sse('', [
          { name: 'plan', args: { action: 'tick', recap: `Chapter ${item} **tightened**.` } },
        ])
      else {
        if (item === '2') await hold
        const e = EDITS[item]!
        reply = sse('', [{ name: 'edit', args: { action: 'replace', ...e } }])
      }
    } else
      reply = sse(
        "Both chapters are **tighter**.\n\n**Still to check**\n- The *ferry* scene\n- The captain's name",
      )
    try {
      await route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: stream(reply),
      })
    } catch {
      // The writer paused: the request was cancelled.
    }
  })
  return tasks
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
}

const panel = (page: Page) => page.getByRole('complementary', { name: 'Shiro' })
const box = (page: Page) => panel(page).getByRole('textbox', { name: /^Ask Shiro/ })

test('a Max task plans, waits for the OK, checkpoints, pauses for another conversation and rolls back', async ({
  page,
}) => {
  let release = () => {}
  const hold = new Promise<void>((r) => (release = r))
  const asked: string[] = []
  const tasks = await cloud(page, hold, asked)
  await signIn(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')

  await panel(page).getByTestId('mode').click()
  await page.getByRole('menuitem', { name: /^Max/ }).click()
  await expect(panel(page).getByTestId('mode')).toHaveText('Max')
  // The slider keeps the menu open so the scene can change.
  await page.keyboard.press('Escape')
  await box(page).fill('Tighten chapters 1 and 2')
  await box(page).press('Enter')

  const task = panel(page).getByTestId('task')
  await expect(task).toContainText('Tighten chapters 1 and 2')
  await expect(task).toContainText('Waiting for your OK')
  await expect(task).toContainText(/Est\. [\d,]+ credits · \d+ min/)
  await expect(task).toContainText('This plan edits more than one chapter')
  // The writer edits the plan before starting.
  await task.getByRole('textbox', { name: 'Step 2' }).fill('Chapter 2, the captain')
  await task.getByRole('textbox', { name: 'Step 2' }).press('Enter')
  await task.getByRole('button', { name: 'Start' }).click()

  await expect(task).toContainText('Working on Chapter 2, the captain')
  await expect(task).toContainText('Checkpoint · Chapter 1')
  await expect(panel(page).getByTestId('task-cost')).toHaveText(/credits$/)
  await expect(panel(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  expect(tasks.every((t) => t === 'max')).toBe(true)
  // A word to the running task: it stays in the conversation and waits for the next step.
  await expect(box(page)).toBeEnabled()
  await expect(box(page)).toHaveAttribute('placeholder', 'Tell Shiro something for its next step')
  await box(page).fill('Keep the captain’s name as it is')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Keep the captain’s name as it is')
  await expect(task).toContainText('Working on Chapter 2, the captain')

  // One task per book: another conversation still answers, and can pause the task.
  await panel(page).getByRole('button', { name: 'New conversation' }).click()
  await expect(panel(page)).toContainText('Shiro is running a task in another conversation.')
  await box(page).fill('elsewhere-ask: are you there')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Still here.')
  await panel(page).getByRole('button', { name: 'Pause the task' }).click()
  await expect(panel(page)).not.toContainText('Shiro is running a task in another conversation.')
  await expect(box(page)).toBeEnabled()

  // Back to the task: it is paused after one of two steps, and resumes.
  release()
  await panel(page).getByTitle('Conversations').click()
  await page.getByRole('menuitem', { name: /Tighten chapters 1 and 2/ }).click()
  await expect(task).toContainText('Paused, 1 of 2 done.')
  await task.getByRole('button', { name: 'Resume' }).click()
  await expect(task).toContainText('Both chapters are tighter.')
  // The step that started again read what the writer said while it ran.
  expect(asked.some((a) => a.includes('Keep the captain’s name as it is'))).toBe(true)
  await expect(task).toContainText('Done')
  // The final review is Markdown like any reply: bold, italics and a list, never the marks.
  const final = task.getByTestId('final-review')
  await expect(final.locator('strong').first()).toHaveText('tighter')
  await expect(final.getByRole('listitem')).toHaveCount(2)
  await expect(final.locator('em')).toHaveText('ferry')
  await expect(final).not.toContainText('*')
  await expect(final).not.toContainText('- The')
  await final.locator('..').screenshot({ path: test.info().outputPath('final-review.png') })

  // Review: roll back to the first checkpoint; chapter 2 gets its text back.
  await task.getByRole('button', { name: 'Review' }).click()
  const review = task.getByRole('region', { name: 'Review' })
  await expect(review.getByRole('article')).toHaveCount(2)
  await expect(review.locator('.recap strong').first()).toHaveText('tightened')
  await expect(review).not.toContainText('**')
  await review
    .getByRole('article', { name: 'Checkpoint · Chapter 1' })
    .getByRole('button', { name: 'Roll back to here' })
    .click()
  await expect(
    review.getByRole('article', { name: 'Checkpoint · Chapter 2, the captain' }),
  ).toContainText('Undone')
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText('one by one')
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText('tar and rope')
})

test('Max makes a small change at once: the book takes its title with no plan', async ({
  page,
}) => {
  await cloud(page, Promise.resolve())
  await signIn(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await panel(page).getByTestId('mode').click()
  await page.getByRole('menuitem', { name: /^Max/ }).click()
  await page.keyboard.press('Escape')
  await box(page).fill('OK for phet nit noi')
  await box(page).press('Enter')

  await expect(panel(page)).toContainText('The book is now “Phet Nit Noi”.')
  await expect(panel(page).getByTestId('task')).toHaveCount(0)
  await expect(box(page)).toBeEnabled()
  // The title is the book's own, on its Publish details with the subtitle.
  await page.goto('/#/p/sample/publish')
  const details = page.getByRole('region', { name: 'Details' })
  await expect(details.getByRole('button', { name: 'Title: Phet Nit Noi' })).toBeVisible()
  await expect(details).toContainText('A little bit spicy')
})

test('Max on a model that cannot run long tasks moves to one that can, and back on leaving', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('ai-seeded')) return
    sessionStorage.setItem('ai-seeded', '1')
    localStorage.setItem(
      'shiro.ai',
      JSON.stringify({
        setups: [
          {
            id: 'balanced',
            kind: 'balanced',
            chains: {},
            leads: {
              write: { route: 'cloud', provider: 'shiro', modelId: 'claude-haiku-5-5' },
              ask: { route: 'cloud', provider: 'shiro', modelId: 'claude-haiku-5-5' },
            },
          },
        ],
        mode: 'manual',
      }),
    )
  })
  await cloud(page, Promise.resolve())
  await signIn(page)
  await page.goto('/#/p/sample/write')
  await panel(page).getByTestId('mode').click()
  // Max stays open to pick: it moves the conversation to a model that can run it.
  await expect(page.getByText(/^Max uses .*\.$/)).toBeVisible()
  await page.getByRole('menuitem', { name: /^Max/ }).click()
  await expect(panel(page).getByTestId('mode')).toHaveText('Max')
  await expect(panel(page).getByTestId('model')).not.toHaveText(/Haiku/)
  // Leaving Max gives the conversation its model back.
  await page.getByRole('menuitem', { name: 'Manual', exact: true }).click()
  await expect(panel(page).getByTestId('mode')).toHaveText('Manual')
  await expect(panel(page).getByTestId('model')).toHaveText(/Haiku/)
})
