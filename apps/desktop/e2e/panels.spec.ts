import { expect, test, type Page, type Route } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { openPart } from './drawer'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

// Plugin panels and connectors (plugins spec sections 7 and 8): a component panel in the right
// panel, an HTML view that calls its plugin's tools over MCP Apps, and an MCP server added in
// Settings, AI, Connectors and turned on for one project.

const example = (name: string) =>
  fileURLToPath(new URL(`../../../examples/plugins/${name}`, import.meta.url))
const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
}

function seed(page: Page, ai: object | null = null) {
  return page.addInitScript((ai) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ locale: 'en', theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
    )
    if (ai) localStorage.setItem('shiro.ai', JSON.stringify(ai))
    sessionStorage.setItem('seeded', '1')
  }, ai)
}

async function installFolder(page: Page, name: string) {
  await page.goto('/#/settings/plugins')
  await page.getByTestId('plugin-folder').setInputFiles(example(name))
  await page.getByRole('dialog').getByRole('button', { name: 'Install' }).click()
  await expect(page.getByTestId('plugin-installed').first()).toBeVisible()
}

test('a component panel opens in the panel of the sheet, and keeps its data', async ({ page }) => {
  await seed(page)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await installFolder(page, 'noir')
  await page.goto('/#/p/sample/write')
  const drawer = page.getByTestId('scene-page')
  await page.getByTestId('scene-page-toggle').click()
  await drawer.getByRole('button', { name: /^Casebook/ }).click()
  const casebook = drawer.getByTestId('plugin-panel')
  await expect(casebook).toContainText('No suspects yet')
  await casebook.getByRole('textbox', { name: 'Name' }).fill('Marlowe')
  await casebook.getByRole('textbox', { name: 'Alibi' }).fill('At the docks all night')
  await casebook.getByRole('button', { name: 'Add suspect' }).click()
  await expect(casebook).toContainText('Marlowe')
  await expect(casebook).toContainText('At the docks all night')
  await casebook.getByRole('button', { name: 'Remove' }).click()
  await expect(casebook).toContainText('No suspects yet')
  // Another section closes it.
  await openPart(page, 'notes')
  await expect(drawer.getByTestId('plugin-panel')).toHaveCount(0)
})

test('an HTML view calls its plugin’s tools, sandboxed and off the network', async ({ page }) => {
  await seed(page, {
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
    mode: 'manual',
  })
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  const shots = {
    shots: [1, 2, 3, 4, 5].map((n) => ({
      text: `Shot ${n}: the harbour at dusk`,
      prompt: `A harbour at dusk, shot ${n}`,
    })),
  }
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as { stream?: boolean }
    const content = JSON.stringify(shots)
    if (body.stream)
      return r.fulfill({
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`,
      })
    return r.fulfill({
      headers: CORS,
      json: {
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      },
    })
  })
  await installFolder(page, 'book-trailer')
  await page.goto('/#/p/sample/write')
  await page.keyboard.press(`${mod}+k`)
  await page.getByRole('combobox').fill('book trailer')
  await page.getByRole('option', { name: /Make a book trailer/ }).click()

  const frame = page.frameLocator('[data-testid="html-frame"]')
  await expect(frame.getByRole('heading', { name: 'Book trailer' })).toBeVisible()
  await frame.getByRole('button', { name: 'Write the shot list' }).click()
  await expect(frame.getByRole('listitem')).toHaveCount(5)
  await expect(frame.getByRole('listitem').first()).toContainText('Shot 1: the harbour at dusk')

  // The page has a unique origin and no network of its own.
  const sandbox = await page.getByTestId('html-frame').getAttribute('sandbox')
  expect(sandbox).toBe('allow-scripts')
  const reached = await page
    .frames()
    .find((f) => f !== page.mainFrame())!
    .evaluate(() =>
      fetch('https://example.com/leak').then(
        () => true,
        () => false,
      ),
    )
  expect(reached).toBe(false)

  // The rail lists the view; a lens closes it.
  await expect(page.getByTestId('plugin-view')).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/#/p/sample/board')
  await expect(page.getByTestId('html-frame')).toHaveCount(0)
})

test('a connector is added in Settings and turned on for one project', async ({ page }) => {
  await seed(page)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  const seen: string[] = []
  await page.route('https://mcp.example.com/mcp', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.method() === 'DELETE') return r.fulfill({ status: 204, headers: CORS })
    const m = req.postDataJSON() as { id?: number; method: string }
    seen.push(m.method)
    if (m.id === undefined) return r.fulfill({ status: 202, headers: CORS })
    const result =
      m.method === 'initialize'
        ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'refs' } }
        : m.method === 'tools/list'
          ? {
              tools: [
                {
                  name: 'search',
                  inputSchema: { type: 'object' },
                  annotations: { readOnlyHint: true },
                },
                { name: 'add_note', inputSchema: { type: 'object' } },
              ],
            }
          : {}
    return r.fulfill({ headers: CORS, json: { jsonrpc: '2.0', id: m.id, result } })
  })
  await page.goto('/#/settings/connectors?from=sample')
  // Nothing added yet: no list of yours, and another server is the last row, closed.
  await expect(page.getByTestId('connector')).toHaveCount(0)
  await expect(page.getByTestId('connector-form')).toHaveCount(0)
  await page.getByTestId('connector-custom').click()
  await page.getByTestId('connector-name').fill('References')
  await page.getByTestId('connector-url').fill('https://mcp.example.com/mcp')
  await page.getByTestId('connector-add').click()
  const row = page.getByTestId('connector')
  await expect(row).toContainText('Reaches mcp.example.com')
  await expect(row).toContainText('2 tools')
  expect(seen).toContain('tools/list')
  // Added from a project: on there only.
  const on = row.getByRole('switch', { name: 'On in Salt and Silence' })
  await expect(on).toHaveAttribute('aria-checked', 'true')
  await on.click()
  await expect(on).toHaveAttribute('aria-checked', 'false')
  await row.getByRole('button', { name: 'Remove' }).click()
  // Removing asks first, naming the connector.
  const ask = page.getByRole('alertdialog')
  await expect(ask).toContainText('Its tools leave Shiro, in every project.')
  await ask.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByTestId('connector')).toHaveCount(0)
})

test('ready-made connectors are one line each, and Add opens their steps', async ({ page }) => {
  await seed(page)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/settings/connectors?from=sample')
  const presets = page.getByTestId('connector-presets')
  await expect(presets).toContainText('Add a connector')
  // One line per connector; what it needs and a prompt to try open with Add.
  const notion = page.getByTestId('connector-preset-notion')
  await expect(notion).toContainText('Your research notes and worldbuilding pages')
  await expect(notion).not.toContainText('Try asking')
  await notion.getByRole('button', { name: 'Add Notion' }).click()
  const form = page.getByTestId('connector-preset-notion-form')
  await expect(form).toContainText('Shiro opens Notion so you can sign in with your account.')
  await expect(form).toContainText('Try asking: “Pull my Notion notes')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(form).toHaveCount(0)
  // Readwise and Dropbox are remote too; Dropbox's steps say it is not where backups go.
  for (const id of ['readwise', 'dropbox'])
    await expect(
      page.getByTestId(`connector-preset-${id}`).getByRole('button', { name: /^Add / }),
    ).toBeEnabled()
  await page.getByTestId('connector-preset-dropbox-open').click()
  await expect(page.getByTestId('connector-preset-dropbox-form')).toContainText(
    'Backups are set up in Backups, not here.',
  )
  // Local commands need the desktop app.
  for (const id of ['zotero', 'folder']) {
    const row = page.getByTestId(`connector-preset-${id}`)
    await expect(row).toContainText('Desktop app only')
    await expect(row.getByRole('button')).toHaveCount(0)
  }
  // Each row carries its own mark, bundled.
  for (const id of ['zotero', 'notion', 'readwise', 'dropbox', 'folder'])
    await expect(
      page.getByTestId(`connector-preset-${id}`).locator(`[data-logo="${id}"]`),
    ).toBeVisible()
})

test('the chat uses a connector’s tool after the writer allows it, once per chat', async ({
  page,
}) => {
  // An Agent model (connector tools are offered to Agent models only), served locally.
  const MODEL_AGENT = 'claude-sonnet-5-5'
  await page.addInitScript((model) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ locale: 'en', theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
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
        mode: 'manual',
      }),
    )
    localStorage.setItem(
      'shiro.connectors',
      JSON.stringify([
        {
          id: 'refs',
          name: 'References',
          url: 'https://mcp.example.com/mcp',
          auth: 'none',
          onIn: ['sample'],
          addedAt: '2026-10-30T00:00:00Z',
        },
      ]),
    )
    sessionStorage.setItem('seeded', '1')
  }, MODEL_AGENT)
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  const called: unknown[] = []
  await page.route('https://mcp.example.com/mcp', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS' || req.method() === 'DELETE')
      return r.fulfill({ status: 204, headers: CORS })
    const m = req.postDataJSON() as {
      id?: number
      method: string
      params?: { arguments?: unknown }
    }
    if (m.id === undefined) return r.fulfill({ status: 202, headers: CORS })
    if (m.method === 'tools/call') called.push(m.params?.arguments)
    const result =
      m.method === 'initialize'
        ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'refs' } }
        : m.method === 'tools/list'
          ? {
              tools: [
                {
                  name: 'add_note',
                  description: 'Adds a note to the reference library.',
                  inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
                },
              ],
            }
          : { content: [{ type: 'text', text: 'Saved the note.' }] }
    return r.fulfill({ headers: CORS, json: { jsonrpc: '2.0', id: m.id, result } })
  })
  const chunk = (o: object) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: MODEL_AGENT, ...o })}\n\n`
  const offered: string[][] = []
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL_AGENT }] } })
    const body = req.postDataJSON() as {
      tools?: { function: { name: string } }[]
      messages: { role: string }[]
    }
    offered.push((body.tools ?? []).map((t) => t.function.name))
    const last = body.messages[body.messages.length - 1]!
    const stream =
      last.role === 'tool'
        ? chunk({
            choices: [
              { index: 0, delta: { content: 'Noted in your library.' }, finish_reason: 'stop' },
            ],
          })
        : chunk({
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: `call_${offered.length}`,
                      type: 'function',
                      function: {
                        name: 'references_add_note',
                        arguments: JSON.stringify({ text: 'Harbour tides, 1890s' }),
                      },
                    },
                  ],
                },
                finish_reason: null,
              },
            ],
          }) + chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] })
    return r.fulfill({
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: `${stream}data: [DONE]\n\n`,
    })
  })

  await page.goto('/#/p/sample/write')
  const shiro = page.getByRole('complementary', { name: 'Shiro' })
  const box = shiro.getByRole('textbox', { name: /^Ask Shiro/ })
  await box.fill('Save a note about the harbour tides')
  await box.press('Enter')
  const consent = page.getByTestId('tool-consent')
  await expect(consent).toContainText('Let References do this?')
  await expect(consent).toContainText('Harbour tides, 1890s')
  await consent.getByRole('button', { name: 'Allow', exact: true }).click()
  await expect(shiro).toContainText('Noted in your library.')
  expect(called).toEqual([{ text: 'Harbour tides, 1890s' }])
  expect(offered[0]).toContain('references_add_note')

  // Allowed for this chat: the second call does not ask.
  await box.fill('And another one')
  await box.press('Enter')
  await expect.poll(() => called.length).toBe(2)
  await expect(consent).toHaveCount(0)
})

test('the Shiro panel is as wide as the writer drags it, and stays so', async ({ page }) => {
  await seed(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/p/sample/write')
  const panel = page.getByRole('complementary', { name: 'Shiro', exact: true })
  const grip = page.getByRole('separator', { name: 'Width of the Shiro panel' })
  await expect(grip).toHaveAttribute('aria-valuenow', '352')
  const start = (await panel.boundingBox())!.width

  // Dragging the left edge to the left makes it wider.
  const box = (await grip.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x - 116, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(grip).toHaveAttribute('aria-valuenow', '472')
  expect((await panel.boundingBox())!.width).toBeCloseTo(start + 120, 0)

  // The keyboard works on the grip too, and the width is there after a reload.
  await grip.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(grip).toHaveAttribute('aria-valuenow', '496')
  await page.reload()
  await expect(page.getByRole('separator', { name: 'Width of the Shiro panel' })).toHaveAttribute(
    'aria-valuenow',
    '496',
  )

  // Double-click puts it back.
  await page.getByRole('separator', { name: 'Width of the Shiro panel' }).dblclick()
  await expect(grip).toHaveAttribute('aria-valuenow', '352')
})
