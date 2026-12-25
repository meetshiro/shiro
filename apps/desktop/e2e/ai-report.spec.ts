import { expect, test, type Page } from '@playwright/test'

// AI use report (AI System section 10): text an outside agent wrote counts as AI-generated, and
// the report's answer can fill the KDP checklist.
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

test('the AI use report counts text an agent wrote and sets the KDP answer', async ({ page }) => {
  await page.goto('/#/settings/agents')
  await page.getByTestId('local-api').click()
  // Settings › Agents connects tool by tool: Cursor's tab, make its key, show it whole.
  const card = page.getByTestId('agent-connect-card')
  await page.locator('#agent-head-cursor').click()
  await page.getByTestId('agent-make-key').click()
  await expect(card).toContainText('Key made for Cursor')
  const address = card.getByTestId('agent-field').filter({ hasText: 'mcp.json' })
  await address.getByRole('button', { name: 'Show the key' }).click()
  const token = /shiro_[a-z0-9]{20,}/.exec((await address.textContent()) ?? '')![0]

  await page.goto('/#/p/sample/publish?section=aiReport')
  await expect(page.getByTestId('ai-answer')).toHaveText('None')

  await page.goto('/#/p/sample/write')
  await expect(page.locator('.ProseMirror')).toContainText(/\w/)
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
          action: 'insert',
          scene: 'SAMPLE0301',
          anchor: 'as the storm broke.',
          position: 'after',
          text: 'Rain came sideways off the grey water and stung her face.',
        },
      },
    }),
  )
  expect(edit.status).toBe(200)
  await expect(page.locator('.ProseMirror')).toContainText('Rain came sideways')

  // Today's words tell Shiro's from the writer's own: they are shown, not counted.
  await page.goto('/#/p/sample/publish?section=goals')
  await expect(page.getByTestId('goals-today')).toHaveText('0')
  await expect(page.locator('.tile').first()).toContainText('11 from Shiro')

  await page.goto('/#/p/sample/publish?section=aiReport')
  await expect(page.getByTestId('ai-generated')).toContainText('11 words')
  await expect(page.getByTestId('ai-answer')).toHaveText(
    'Some sections, with minimal or no editing',
  )
  await page.getByRole('button', { name: 'Use this answer' }).click()
  await expect(page.getByText('In the KDP checklist')).toBeVisible()

  await page.goto('/#/p/sample/publish?section=kdp')
  await expect(page.getByRole('radio', { name: 'AI-generated' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  const saved = page.waitForEvent('download')
  await page.goto('/#/p/sample/publish?section=aiReport')
  await page.getByRole('button', { name: 'Save as Markdown' }).click()
  expect((await saved).suggestedFilename()).toMatch(/AI use report\.md$/)
  const pdf = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as PDF' }).click()
  expect((await pdf).suggestedFilename()).toMatch(/AI use report\.pdf$/)
})
