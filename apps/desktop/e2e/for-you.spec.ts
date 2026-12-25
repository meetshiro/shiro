import { expect, test, type Page } from '@playwright/test'

// The Inbox's For you tab (notifications): what asks something of the writer, counted on the
// rail in vermilion (an agent tagging them, a change waiting for their OK), what happened in the
// book below it, each marked read on its own or by acting on it; and @ offers names to tag.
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
        'shiro.onboarding',
        JSON.stringify({
          answers: {
            name: 'Quentin Cot',
            locale: 'en',
            ai: true,
            level: 'some',
            at: '2026-11-01T00:00:00.000Z',
          },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

function mcp(page: Page, token: string, name: string, args: Record<string, unknown>) {
  return page.evaluate(
    ({ token, body }) =>
      (
        window as unknown as {
          __shiroLocalApi: {
            request(t: string, r: unknown): Promise<{ status: number; body: string }>
          }
        }
      ).__shiroLocalApi.request(token, {
        kind: 'mcp',
        method: 'POST',
        path: '/mcp',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-06-18',
        },
        body,
      }),
    {
      token,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    },
  )
}

async function connect(page: Page) {
  await page.goto('/#/settings/agents')
  await expect(page.getByRole('heading', { name: 'MCP' })).toBeVisible()
  const card = page.getByTestId('agent-connect-card')
  const toggle = card.getByRole('switch', { name: 'Let agents on this computer connect' })
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
  const make = page.getByTestId('agent-make-key')
  if (await make.isEnabled()) await make.click()
  const field = card.getByTestId('agent-field').first()
  await field.getByRole('button', { name: 'Show the key' }).click()
  return /shiro_[a-z0-9]{20,}/.exec((await field.textContent()) ?? '')![0]
}

/** A change proposed for the writer's OK, as one synced from a co-author's agent would arrive. */
function propose(page: Page) {
  const at = new Date().toISOString()
  const change = {
    id: 'p1',
    title: 'Claude: The Harbour',
    ops: [
      {
        kind: 'text',
        scene: 'SAMPLE0301',
        title: 'The Harbour',
        old: 'as the storm broke',
        new: 'as the first storm broke',
        origin: 'ai',
      },
    ],
    opState: ['waiting'],
    state: 'proposed',
    model: 'Claude',
    skills: [],
    at,
    findings: [],
    snapshots: [],
    source: 'agent',
  }
  return page.evaluate(
    (text) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: string) => Promise<void>
        }
      ).__shiroOutside('sample', '.shiro/proposals/p1.json', text),
    JSON.stringify({ client: 'Claude', at, change }),
  )
}

test('an agent tagging the writer and a waiting change land in For you, counted on the rail', async ({
  page,
}) => {
  const token = await connect(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(page.locator('.ProseMirror')).toContainText('as the storm broke')

  const said = await mcp(page, token, 'comments', {
    action: 'add',
    scene: 'SAMPLE0301',
    quote: 'as the storm broke',
    text: '@Quentin this contradicts chapter 2',
  })
  expect(said.status).toBe(200)
  await propose(page)

  const count = page.getByTestId('inbox-count')
  await expect(count).toHaveText('2')
  await page.getByTestId('inbox-button').click()
  await expect(page.getByTestId('inbox-tab-you')).toHaveAttribute('aria-pressed', 'true')
  const items = page.getByTestId('for-you-item')
  await expect(items).toHaveCount(2)
  await expect(items.first()).toContainText('Claude')
  await expect(page.getByTestId('for-you')).toContainText('Claude tagged you in The Harbour')
  await expect(page.getByTestId('for-you')).toContainText('this contradicts chapter 2')
  await expect(page.getByTestId('for-you')).toContainText('Claude suggests a change to The Harbour')
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'test-results/for-you.png' })

  // Marked read on its own: the rail counts one fewer, the item stays.
  const tag = items.filter({ hasText: 'tagged you' })
  await tag.getByTestId('for-you-read').click()
  await expect(count).toHaveText('1')
  await expect(tag.getByTestId('for-you-read')).toHaveCount(0)

  // Opening the change goes to its comment in the scene's Comments.
  await items.filter({ hasText: 'suggests' }).getByTestId('for-you-open').click()
  await expect(page.getByTestId('proposal-comment')).toBeVisible()
  await expect(count).toHaveCount(0)

  // Acting on it takes it off the list.
  await page.getByTestId('proposal-apply').click()
  await page.getByTestId('inbox-button').click()
  await expect(items.filter({ hasText: 'suggests' })).toHaveCount(0)

  // Captured is still there, one tab away.
  await page.getByTestId('inbox-tab-captured').click()
  await expect(page.getByTestId('inbox-field')).toBeVisible()
})

test('@ in a reply offers who can be tagged', async ({ page }) => {
  const token = await connect(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(page.locator('.ProseMirror')).toContainText('as the storm broke')
  await mcp(page, token, 'comments', {
    action: 'add',
    scene: 'SAMPLE0301',
    quote: 'as the storm broke',
    text: '@Quentin is the storm too early?',
  })
  await page.getByTestId('inbox-button').click()
  await page.getByTestId('for-you-open').first().click()
  const thread = page.getByTestId('comments').getByRole('article').first()
  await thread.getByRole('button', { name: 'Reply' }).click()
  const box = page.getByTestId('comments').getByRole('textbox', { name: 'Reply' })
  await box.pressSequentially('Asking @Sh')
  await expect(page.getByTestId('mention-menu')).toContainText('Shiro')
  await box.press('Enter')
  await expect(box).toHaveText('Asking @shiro')
  await expect(page.getByTestId('mention-menu')).toHaveCount(0)
})
