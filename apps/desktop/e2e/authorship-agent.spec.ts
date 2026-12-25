import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'

// The authorship record for an outside agent's words (over MCP): a scene it wrote from nothing, and
// an edit that lands in the scene the writer has open, both count as AI text under its name, and
// stay so once the writer types and saves.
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

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })

test('a scene an agent wrote from nothing counts as written by AI', async ({ page }) => {
  const token = await connect(page)
  // On the Board: the book is open, the new scene is not.
  await page.goto('/#/p/sample/board')
  await expect(page.getByText('Night Crossing').first()).toBeVisible()
  const made = await mcp(page, token, 'structure', {
    action: 'create',
    after: 'SAMPLE0102',
    title: 'Sam showers',
  })
  expect(made.status).toBe(200)
  const wrote = await mcp(page, token, 'edit', {
    action: 'full',
    scene: 'Sam showers',
    text: 'Mint comes out in the pink towel with her hair wrapped up in a second one.\n\nWithout the lashes and the stage face she looks younger.',
  })
  expect(wrote.status).toBe(200)
  expect(wrote.body).not.toContain('isError":true')

  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await page
    .getByRole('link', { name: /^Sam showers/ })
    .first()
    .click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Sam showers')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'authorship')
  const dock = page.getByTestId('authorship-panel')
  await expect(dock.locator('[data-kind="generated"]')).toBeVisible()
  await expect(dock).not.toContainText('Nothing recorded here yet')
  await expect(text(page).locator('.au[data-o="generated"]').first()).toContainText(
    'Mint comes out',
  )
  await text(page).locator('.au[data-o="generated"]').first().hover()
  await expect(page.getByTestId('authorship-card')).toContainText('Claude')
})

test('an agent edit that lands in the open scene keeps its origin through a save', async ({
  page,
}) => {
  const token = await connect(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'authorship')

  const passage = 'The gulls rose all at once, and the whole quay seemed to lift with them.'
  const body = await text(page).innerText()
  const anchor = body.trim().split('\n')[0]!.slice(0, 30)
  const edit = await mcp(page, token, 'edit', {
    action: 'insert',
    scene: 'SAMPLE0102',
    anchor,
    position: 'after',
    text: passage,
  })
  expect(edit.status).toBe(200)
  expect(edit.body).not.toContain('isError":true')

  const ai = text(page).locator('.au[data-o="generated"]')
  await expect(ai.first()).toContainText('The gulls rose all at once', { timeout: 10000 })

  // The writer types elsewhere and the scene saves: the agent's words stay the agent's.
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Mara waved.')
  await saved(page)
  // Away and back: the scene loads again from its record (the sample book lives in memory).
  await page.getByRole('button', { name: /^Next scene/ }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).not.toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Previous scene: The Ferry' }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await expect(text(page)).toContainText('Mara waved.')
  await expect(text(page).locator('.au[data-o="generated"]').first()).toContainText(
    'The gulls rose all at once',
  )
})
