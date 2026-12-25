import { expect, test, type Page } from '@playwright/test'

const ref = (modelId: string) => ({ route: 'key', provider: 'openrouter', modelId })
const CORS = { 'access-control-allow-origin': '*' }

/** A writer with an OpenRouter key, whose provider lists three measured models. */
async function connect(page: Page, models: Record<string, unknown>) {
  await page.addInitScript((saved) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.setItem('shiro.ai', JSON.stringify({ models: saved }))
    sessionStorage.setItem('seeded', '1')
  }, models)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.route('https://openrouter.ai/api/v1/key', (r) =>
    r.fulfill({
      headers: CORS,
      status: r.request().headers().authorization === 'Bearer sk-or-test' ? 200 : 401,
      json: { data: {} },
    }),
  )
  await page.route('https://openrouter.ai/api/v1/models', (r) =>
    r.fulfill({
      headers: CORS,
      json: {
        data: ['Opus', 'Sonnet', 'Haiku'].map((m) => ({
          id: `anthropic/claude-${m.toLowerCase()}-5-5`,
          name: `Claude ${m} 5.5`,
        })),
      },
    }),
  )
  await page.goto('/#/settings/keys')
  const row = page.locator('[data-provider="openrouter"]')
  await row.getByRole('button', { name: 'Add key' }).click()
  await row.getByLabel('OpenRouter API key').fill('sk-or-test')
  await row.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('key-menu-openrouter')).toHaveAttribute('aria-label', /^Connected/)
  // The models switched on with the key.
  for (const m of ['Opus', 'Sonnet', 'Haiku']) {
    const sw = row.getByRole('switch', { name: `Claude ${m} 5.5` })
    if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click()
  }
}

test('each category runs on a chain built from the sources, until the writer edits it', async ({
  page,
}) => {
  await connect(page, { perTask: {} })
  await page.goto('/#/settings/tasks')
  await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible()
  await expect(page.getByTestId('setup-tab-balanced')).toHaveAttribute('aria-selected', 'true')
  const write = page.getByTestId('category-write')
  await expect(page.getByTestId('category-model-write')).toContainText('Claude Sonnet 5.5')
  await expect(write.getByTestId('chain-built')).toBeVisible()
  // Actions follow the category, in every setup.
  await expect(page.getByTestId('actions-write').getByTestId('action-model-chat-edits')).toHaveText(
    /Same/,
  )

  // A fallback, from the model menu.
  await write.getByTestId('chain-add').click()
  await page.getByRole('menuitem', { name: /^Haiku 5\.5/ }).click()
  await expect(write.getByTestId('chain-step-2')).toContainText('Claude Haiku 5.5')
  await expect(write.getByTestId('chain-built')).toHaveCount(0)
  await expect(page.getByTestId('category-more-write')).toContainText('+1')
  // Removed again, then built from the sources again.
  await write.getByTestId('chain-remove-2').click()
  await expect(write.getByTestId('chain-step-2')).toHaveCount(0)
  await write.getByTestId('chain-rebuild').click()
  await expect(write.getByTestId('chain-built')).toBeVisible()
})

test('a built-in action set apart wears its own model, and goes back to Same', async ({ page }) => {
  await connect(page, { perTask: {} })
  await page.goto('/#/settings/tasks')
  const write = page.getByTestId('actions-write')
  const translate = write.getByTestId('action-model-translate')
  await translate.click()
  await page.getByRole('menuitem', { name: /^Opus 5\.5/ }).click()
  await expect(translate).toContainText('Claude Opus 5.5')
  await expect(translate).toHaveClass(/ring/)
  // Set apart, it comes first in its category.
  await expect(write.getByTestId('action-row').first()).toHaveAttribute(
    'data-action',
    'shiro/translate',
  )
  await translate.click()
  await page.getByRole('menuitem', { name: 'Same as When you write' }).click()
  await expect(translate).toHaveText(/Same/)
})

test('an action set apart comes first, wears its model, and unfolds its details in place', async ({
  page,
}) => {
  await connect(page, {
    leads: { write: ref('anthropic/claude-sonnet-5-5') },
    perTask: {},
    actions: { 'com.meetshiro.core/tighter': ref('anthropic/claude-opus-5-5') },
  })
  await page.goto('/#/settings/tasks')
  const write = page.getByTestId('actions-write')
  const first = write.getByTestId('action-row').first()
  await expect(first).toHaveAttribute('data-action', 'com.meetshiro.core/tighter')
  await expect(first).toContainText('Claude Opus 5.5')
  await first.getByRole('button', { name: /^About Tighten/ }).click()
  await expect(first.getByTestId('details-model')).toContainText('Claude Opus 5.5')
})

test('Hosted models is the Your keys tab of Providers', async ({ page }) => {
  await page.goto('/#/settings/keys')
  await expect(page.getByRole('heading', { name: 'Providers', exact: true })).toBeVisible()
  await expect(page.getByTestId('provider-tab-keys')).toHaveAttribute('aria-selected', 'true')
  await page.getByTestId('provider-tab-cloud').click()
  await expect(page).toHaveURL(/settings\/providers/)
  await expect(page.getByTestId('provider-shiro')).toBeVisible()
})

test('with no source yet, the cards invite one', async ({ page }) => {
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/settings/tasks')
  await expect(page.getByTestId('category-model-write')).toContainText('No model yet')
  await page.getByRole('link', { name: 'Providers', exact: true }).click()
  await page.getByTestId('provider-tab-keys').click()
  await expect(page).toHaveURL(/settings\/keys/)
  // Hosted models stays under Providers in the list.
  await expect(page.getByRole('link', { name: 'Providers', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
})

test('a book runs on an AI setup, chosen in Settings › Book and edited in Models', async ({
  page,
}) => {
  await connect(page, {})
  await page.goto('/#/p/sample/publish?section=book')
  const choice = page.getByTestId('book-ai-setup')
  await expect(choice).toContainText('Balanced')
  await choice.click()
  await page.getByRole('option', { name: 'Best' }).click()
  await expect(page.getByTestId('book-ai-hint')).toContainText('strongest model')
  await page.getByTestId('book-ai-edit').click()
  await expect(page).toHaveURL(/settings\/tasks.*setup=best/)
  await expect(page.getByTestId('setup-tab-best')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('setup-about')).toContainText('This book')
  await expect(page.getByTestId('category-model-write')).toContainText('Claude Opus 5.5')

  // A setup of the writer's own, from the "+" after the tabs.
  await page.getByTestId('setup-new').click()
  await page.getByLabel('Name of the new setup').fill('Thriller drafts')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('tab', { name: 'Thriller drafts' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByTestId('setup-about')).toContainText('No book on it yet')
  // The book's setup wears a dot.
  await expect(
    page.getByTestId('setup-tab-best').getByRole('img', { name: 'This book' }),
  ).toBeVisible()
})
