import { expect, test, type Page } from '@playwright/test'

// Models Shiro does not know (docs/ai, section 7.3): one the writer turns on is tested on their
// key, and the writer can choose how Shiro drives it. The provider is mocked; nothing leaves.

const SHOTS = process.env.SHIRO_SHOTS
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const NEW = 'acme/writer-2'

function sse(chunk: unknown) {
  return `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`
}

async function connect(page: Page, locale: 'en' | 'fr' = 'en', theme: 'paper' | 'ink' = 'paper') {
  await page.addInitScript(
    ([locale, theme]) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale, theme }))
      sessionStorage.setItem('seeded', '1')
    },
    [locale, theme],
  )
  const asked: string[] = []
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.route('https://openrouter.ai/api/v1/**', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const path = new URL(req.url()).pathname
    if (path === '/api/v1/key') return r.fulfill({ headers: CORS, json: { data: {} } })
    if (path === '/api/v1/models')
      return r.fulfill({
        headers: CORS,
        json: {
          data: [
            { id: 'anthropic/claude-sonnet-5.5', name: 'Anthropic: Claude Sonnet 5.5' },
            { id: NEW, name: 'Acme: Writer 2', context_length: 200000 },
          ],
        },
      })
    const body = JSON.parse(req.postData() ?? '{}') as { model?: string; tools?: unknown[] }
    asked.push(body.model ?? '')
    const delta = body.tools
      ? {
          tool_calls: [
            {
              index: 0,
              id: 'c1',
              type: 'function',
              function: { name: 'name_chapter', arguments: '{"title":"The harbour"}' },
            },
          ],
        }
      : { content: '{"title":"Salt"}' }
    return r.fulfill({
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse({
        choices: [{ index: 0, delta, finish_reason: body.tools ? 'tool_calls' : 'stop' }],
      }),
    })
  })
  await page.goto('/#/settings/keys')
  const row = page.locator('[data-provider="openrouter"]')
  await row.getByRole('button', { name: locale === 'fr' ? 'Ajouter une clé' : 'Add key' }).click()
  await row.getByTestId('key-field').fill('sk-or-test')
  await row.getByRole('button', { name: locale === 'fr' ? 'Enregistrer' : 'Save' }).click()
  await expect(page.getByTestId('models-openrouter')).toBeVisible()
  return { row, asked }
}

test('a model Shiro does not know is tested once on, and the writer can choose', async ({
  page,
}) => {
  const { row, asked } = await connect(page)
  // The catalogue's pick needs no test.
  expect(asked).toEqual([])
  await page.getByTestId('models-add-openrouter').click()
  await page.getByRole('button', { name: /Writer 2/ }).click()
  const model = row.locator(`[data-model="${NEW}"]`)
  await expect(model.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => asked.length).toBe(2)
  expect(new Set(asked)).toEqual(new Set([NEW]))
  await expect(model).toContainText('With Shiro’s tools')

  await model.getByTestId('model-mode').click()
  const menu = page.locator('.model-run')
  await expect(menu.getByTestId('model-mode-status')).toContainText('It can use tools.')
  await expect(menu.getByTestId('model-mode-agent')).toHaveAttribute('aria-checked', 'true')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-model-mode.png` })
  await menu.getByTestId('model-mode-guided').click()
  await expect(menu.getByTestId('model-mode-guided')).toHaveAttribute('aria-checked', 'true')
  await expect(menu.getByTestId('model-mode-auto')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(model).toContainText('Answers only')

  // Kept, and not tested again.
  await page.reload()
  await expect(model).toContainText('Answers only')
  expect(asked).toHaveLength(2)
  await model.getByTestId('model-mode').click()
  await menu.getByTestId('model-mode-auto').click()
  await expect(menu.getByTestId('model-mode-agent')).toHaveAttribute('aria-checked', 'true')
  expect(asked).toHaveLength(2)
  await page.keyboard.press('Escape')

  // This menu's styles once reached the chat's model pill (both used `.model-mode`), stacking its
  // name, dot and mode in a column so only the dot showed. With them loaded, it stays one line.
  await page.goto('/#/p/sample/write')
  const pill = page.getByRole('complementary', { name: 'Shiro' }).getByTestId('model-mode')
  await expect(pill.getByTestId('model')).toBeVisible()
  const [name, mode] = await Promise.all([
    pill.getByTestId('model').boundingBox(),
    pill.getByTestId('mode').boundingBox(),
  ])
  expect(Math.abs(name!.y - mode!.y)).toBeLessThan(2)
  expect(name!.width).toBeGreaterThan(0)
})

test('the menu in French, in ink', async ({ page }) => {
  const { row } = await connect(page, 'fr', 'ink')
  const model = row.locator('[data-model="anthropic/claude-sonnet-5.5"]')
  await model.getByTestId('model-mode').click()
  const menu = page.locator('.model-run')
  await expect(menu.getByTestId('model-mode-status')).toHaveText('Shiro connaît ce modèle.')
  await expect(menu.getByTestId('model-mode-test')).toHaveCount(0)
  await expect(menu.getByTestId('model-mode-agent')).toContainText('Avec les outils de Shiro')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-model-mode.png` })
})
