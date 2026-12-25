import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'
import { pickOption } from './select'

// Outside agents (spec section 13): the writer turns the local server on and connects a client
// in Settings; the client's edits land at once, in the history, and a change it chooses to suggest
// waits in Comments until the writer applies it. Set to suggest only, it has no tool that changes
// the book.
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

interface Answer {
  status: number
  body: string
}

function call(
  page: Page,
  token: string,
  kind: 'mcp' | 'api',
  method: string,
  path: string,
  body = '',
) {
  return page.evaluate(
    ({ token, kind, method, path, body }) =>
      (
        window as unknown as {
          __shiroLocalApi: {
            request(t: string, r: unknown): Promise<{ status: number; body: string }>
          }
        }
      ).__shiroLocalApi.request(token, {
        kind,
        method,
        path,
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-06-18',
        },
        body,
      }),
    { token, kind, method, path, body },
  ) as Promise<Answer>
}

test('an agent connected in Settings edits at once, or suggests a change that waits in Comments', async ({
  page,
}) => {
  await page.goto('/#/settings/agents')
  await expect(page.getByRole('heading', { name: 'MCP' })).toBeVisible()
  // One row per tool, opening on a numbered checklist. Signed out, it starts on this computer,
  // where step 1 turns the local server on.
  const card = page.getByTestId('agent-connect-card')
  await expect(page.locator('#agent-head-claude-desktop')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#agent-head-codex')).toContainText('In a terminal · 1 min')
  const toggle = page.getByTestId('local-api')
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByTestId('agent-make-key')).toBeDisabled()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')

  // Cloud projects need no key: Claude adds Shiro Cloud from its directory and signs in.
  const where = page.getByTestId('mcp-where')
  await where.getByRole('radio', { name: 'On Shiro Cloud' }).click()
  // The button opens Shiro's page in Claude's directory; the address to paste stays below it.
  await expect(page.locator('#agent-head-claude-desktop')).toContainText('One button in Claude')
  await page.evaluate(() => {
    const w = window as unknown as { opened: string[] }
    w.opened = []
    window.open = (url) => (w.opened.push(String(url)), null)
  })
  await expect(card).toContainText('Shiro’s page in Claude’s directory opens')
  await card.getByRole('button', { name: 'Add to Claude' }).click()
  await card.getByTestId('agent-alt-claude-desktop').click()
  expect(await page.evaluate(() => (window as unknown as { opened: string[] }).opened)).toEqual([
    'https://claude.ai/directory/connectors/shiro',
    'https://claude.ai/admin-settings/connectors?modal=add-custom-connector&connectorName=Shiro&connectorUrl=https%3A%2F%2Fapi.meetshiro.com%2Fmcp',
  ])
  await expect(card).toContainText('Customize › Connectors')
  await expect(card.getByTestId('agent-alt-claude-desktop')).toContainText(
    'Add it for your organization',
  )
  await expect(card.getByTestId('agent-field').last()).toContainText(
    'https://api.meetshiro.com/mcp',
  )
  await expect(page.getByTestId('agent-check')).toContainText('You’re done.')
  await page.locator('#agent-head-codex').click()
  await expect(card).toContainText('codex mcp login shiro')
  // Cline: its Remote Servers tab, Streamable HTTP, then Shiro's sign-in in the browser.
  await expect(page.locator('#agent-head-cline')).toContainText('In your editor or a terminal')
  await page.locator('#agent-head-cline').click()
  const cline = page.getByTestId('agent-row-cline')
  await expect(cline).toContainText('Remote Servers')
  await expect(cline.getByTestId('agent-field').last()).toContainText(
    'https://api.meetshiro.com/mcp',
  )
  await expect(cline).toContainText('Streamable HTTP')
  await expect(cline).toContainText('choose OAuth for Authentication')
  await expect(cline).toContainText('Shiro opens in your browser')
  await where.getByRole('radio', { name: 'On this computer' }).click()
  // On this computer, the key is in the address: no sign-in.
  await expect(cline).toContainText('skip Authentication')
  await expect(cline).not.toContainText('Shiro opens in your browser')

  await page.locator('#agent-head-cursor').click()
  await expect(page.locator('#agent-head-cursor')).toHaveAttribute('aria-expanded', 'true')
  const install = page.getByTestId('agent-install-cursor')
  await expect(install).toBeDisabled()
  await page.getByTestId('agent-make-key').click()
  await expect(card).toContainText('Key made for Cursor')
  await expect(install).toBeEnabled()
  // The key shows as its start and end until asked for whole.
  const address = card.getByTestId('agent-field').filter({ hasText: 'mcp.json' })
  await expect(address).toContainText(/127\.0\.0\.1:7341\/mcp\/shiro_[a-z0-9]{4}…/)
  await address.getByRole('button', { name: 'Show the key' }).click()
  const token = /shiro_[a-z0-9]{20,}/.exec((await address.textContent()) ?? '')![0]
  await expect(page.getByTestId('agent-client')).toContainText('Cursor')
  await expect(page.getByTestId('agent-client')).toContainText('Not used yet')

  // The last step waits for Cursor, and says so once it calls.
  const check = page.getByTestId('agent-check')
  await expect(check).toContainText('Waiting for Cursor')
  const hello = await call(
    page,
    token,
    'mcp',
    'POST',
    '/mcp',
    JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'tools/list', params: {} }),
  )
  expect(hello.status).toBe(200)
  await expect(check).toContainText('Cursor connected')
  await expect(page.getByTestId('agent-client')).toContainText('Last used just now')

  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toBeVisible()
  await expect(page.locator('.ProseMirror')).toContainText(/\w/)
  expect((await call(page, 'wrong', 'mcp', 'POST', '/mcp')).status).toBe(401)
  const edit = await call(
    page,
    token,
    'mcp',
    'POST',
    '/mcp',
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'edit',
        arguments: {
          action: 'replace',
          scene: 'SAMPLE0301',
          old: 'as the storm broke',
          new: 'as the first storm broke',
        },
      },
    }),
  )
  expect(edit.status).toBe(200)
  // Nothing waits for the writer: the edit lands, in the history and as a new version.
  expect(edit.body).not.toContain('proposal')
  await expect(page.getByTestId('agent-proposals')).toHaveCount(0)
  await expect(page.locator('.ProseMirror')).toContainText('as the first storm broke')

  const scene = await call(page, token, 'api', 'GET', '/scenes/SAMPLE0301')
  expect(scene.status).toBe(200)
  expect(JSON.parse(scene.body).body).toContain('as the first storm broke')

  // The agent chooses to suggest its next change: it waits in Comments until the writer applies it.
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(page.locator('.ProseMirror')).toContainText('as the first storm broke')
  const proposed = await call(
    page,
    token,
    'mcp',
    'POST',
    '/mcp',
    JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'suggest',
        arguments: {
          action: 'replace',
          scene: 'SAMPLE0301',
          old: 'as the first storm broke',
          new: 'as the first squall broke',
          note: 'A squall comes without warning.',
        },
      },
    }),
  )
  expect(proposed.status).toBe(200)
  expect(proposed.body).toContain('proposal from Cursor')
  await expect(page.locator('.ProseMirror')).not.toContainText('first squall')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'comments')
  const proposal = page.getByTestId('proposal-comment')
  await expect(proposal).toContainText('Cursor')
  await expect(proposal.getByTestId('proposal-why')).toHaveText('A squall comes without warning.')
  await proposal.getByTestId('proposal-apply').click()
  await expect(proposal).toHaveCount(0)
  await expect(page.locator('.ProseMirror')).toContainText('as the first squall broke')

  // The writer sets Cursor to suggest only: it is offered suggest, and no tool that changes the
  // book.
  await page.goto('/#/settings/agents')
  // Back on the page, Cursor's steps agree with its row: connected, every step done, no waiting.
  await page.locator('#agent-head-cursor').click()
  await expect(page.locator('#agent-head-cursor')).toContainText('Connected')
  await expect(page.getByTestId('agent-check')).toContainText('Cursor connected')
  await expect(page.getByTestId('agent-check')).not.toContainText('Waiting')
  await expect(page.getByTestId('agent-steps').locator('li:not(.done)')).toHaveCount(0)
  const row = page.getByTestId('agent-client')
  await pickOption(row.getByRole('combobox', { name: 'Role of Cursor' }), {
    label: 'Suggests only',
  })
  await expect(row).toContainText('Suggests only')
  const list = await call(
    page,
    token,
    'mcp',
    'POST',
    '/mcp',
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }),
  )
  expect(list.status).toBe(200)
  const json = list.body.startsWith('event:')
    ? list.body
        .split('\n')
        .find((l) => l.startsWith('data:'))!
        .slice(5)
    : list.body
  const names = (JSON.parse(json) as { result: { tools: { name: string }[] } }).result.tools.map(
    (t) => t.name,
  )
  expect(names).toContain('suggest')
  expect(names).toContain('read')
  expect(names).not.toContain('edit')
  expect(names).not.toContain('structure')
  // Over the HTTP API too, a write is refused with what to call instead.
  const refused = await call(
    page,
    token,
    'api',
    'POST',
    '/tools/edit',
    JSON.stringify({
      action: 'replace',
      scene: 'SAMPLE0301',
      old: 'as the first squall broke',
      new: 'as the storm broke',
    }),
  )
  expect(refused.status).toBe(403)
  expect(refused.body).toContain('Call suggest')
})
