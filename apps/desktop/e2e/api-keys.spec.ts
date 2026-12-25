import { expect, test, type Page, type Route } from '@playwright/test'

const SHOTS = process.env.SHIRO_SHOTS
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const GOOD = 'sk-ant-api03-good-key-a7Qf'
const OTHER = 'sk-ant-api03-other-key-Q7xk'
const LISTED: [string, string][] = [
  ['claude-opus-5-5', 'Claude Opus 5.5'],
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5'],
  ['claude-haiku-5-5', 'Claude Haiku 5.5'],
  ['claude-fable-5-1', 'Claude Fable 5.1'],
  ['claude-opus-5', 'Claude Opus 5'],
  ['claude-sonnet-5', 'Claude Sonnet 5'],
  ['claude-opus-4-8', 'Claude Opus 4.8'],
]

async function seed(
  page: Page,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  theme: 'paper' | 'ink' = 'paper',
) {
  await page.addInitScript(
    ([locale, theme]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem('shiro.ui', JSON.stringify({ locale, theme }))
        sessionStorage.setItem('seeded', '1')
      }
    },
    [locale, theme],
  )
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.route('https://api.anthropic.com/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (![GOOD, OTHER].includes(req.headers()['x-api-key'] ?? ''))
      return r.fulfill({ status: 401, headers: CORS, json: { error: 'invalid x-api-key' } })
    return r.fulfill({
      headers: CORS,
      json: { data: LISTED.map(([id, display_name]) => ({ id, display_name })) },
    })
  })
}

const row = (page: Page) => page.locator('[data-provider="anthropic"]')

test('adding a key: steps, a refused key, then the recommended models', async ({ page }) => {
  await seed(page)
  await page.goto('/#/settings/keys')
  await row(page).getByRole('button', { name: 'Add key' }).click()
  await expect(row(page).getByTestId('key-console')).toHaveText('Open Claude Console')
  await expect(row(page).getByTestId('key-field')).toBeFocused()
  await expect(row(page).getByTestId('key-field')).toHaveAttribute('placeholder', 'sk-ant-…')

  await row(page).getByTestId('key-field').fill('sk-ant-wrong')
  await row(page).getByRole('button', { name: 'Show the key' }).click()
  await expect(row(page).getByTestId('key-field')).toHaveAttribute('type', 'text')
  await row(page).getByRole('button', { name: 'Save' }).click()
  await expect(row(page).getByTestId('key-problem')).toContainText(
    'Anthropic (Claude) turned this key down.',
  )
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-refused.png` })

  await row(page).getByTestId('key-field').fill(GOOD)
  await expect(row(page).getByTestId('key-problem')).toHaveCount(0)
  await row(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('key-menu-anthropic')).toHaveAccessibleName(
    'Connected, key ending a7Qf',
  )

  const models = page.getByTestId('models-anthropic')
  await expect(models.locator('[data-model]')).toHaveCount(3)
  await expect(models.getByRole('switch', { name: 'Claude Opus 5.5' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-3-models.png` })

  // The model menu offers only what is switched on.
  await models.getByRole('switch', { name: 'Claude Haiku 5.5' }).click()
  await expect(models.locator('[data-model="claude-haiku-5-5"]')).toBeVisible()
  await page.getByTestId('models-add-anthropic').click()
  await page.getByRole('textbox', { name: 'Add a model' }).fill('fable')
  await page.getByRole('button', { name: 'Claude Fable 5.1' }).click()
  await expect(models.getByRole('switch', { name: 'Claude Fable 5.1' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('shiro.ai') ?? '{}'))
  expect(saved.providers.anthropic.models).toEqual([
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-fable-5-1',
  ])
  await page.getByTestId('models-reset-anthropic').click()
  await expect(models.locator('[data-model]')).toHaveCount(3)
  await expect(page.getByTestId('models-reset-anthropic')).toHaveCount(0)

  await page.getByTestId('models-add-anthropic').click()
  await page.getByRole('button', { name: 'Enter a model ID' }).click()
  const modelId = page.getByRole('textbox', { name: 'Model ID' })
  await expect(modelId).toBeFocused()
  await modelId.fill('claude-fable-5-1')
  await modelId.press('Enter')
  await expect(models.locator('[data-model="claude-fable-5-1"]')).toHaveCount(1)
  await expect(models.getByRole('switch', { name: 'Claude Fable 5.1' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
})

test('a manually entered model is available when discovery fails, including after reload', async ({
  page,
}) => {
  await seed(page)
  let requests = 0
  await page.route('https://api.anthropic.com/v1/models', (r) =>
    r.request().method() === 'OPTIONS'
      ? r.fulfill({ status: 204, headers: CORS })
      : r.fulfill({ status: requests++ === 0 ? 200 : 503, headers: CORS, json: { data: [] } }),
  )
  await page.goto('/#/settings/keys')
  await row(page).getByRole('button', { name: 'Add key' }).click()
  await row(page).getByTestId('key-field').fill(GOOD)
  await row(page).getByRole('button', { name: 'Save' }).click()
  await expect(row(page)).toContainText('You can add one by ID.')

  const add = page.getByTestId('models-add-anthropic')
  await add.press('Enter')
  const modelId = page.getByRole('textbox', { name: 'Model ID' })
  await expect(modelId).toBeFocused()
  const customId = 'claude-writing-preview'
  await modelId.fill(`  ${customId}  `)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-manual-model.png` })
  await modelId.press('Enter')
  await expect(add).toBeFocused()
  const model = row(page).locator(`[data-model="${customId}"]`)
  await expect(model.getByRole('switch')).toHaveAttribute('aria-checked', 'true')

  await page.reload()
  await expect(model.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  await page.goto('/#/settings/tasks')
  await page.getByTestId('category-model-write').click()
  await page.getByRole('menuitem', { name: new RegExp(customId) }).click()
  await expect(page.getByTestId('category-model-write')).toContainText(customId)
  await page.goto('/#/settings/keys')
  await model.getByRole('button', { name: 'Remove manually added model' }).click()
  await expect(model).toHaveCount(0)
  await expect(add).toBeEnabled()
})

test('the French form in ink', async ({ page }) => {
  await seed(page, 'fr', 'ink')
  await page.goto('/#/settings/keys')
  await row(page).getByRole('button', { name: 'Ajouter une clé' }).click()
  await expect(row(page).getByTestId('key-console')).toHaveText('Ouvrez Claude Console')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-1-form.png` })
  await row(page).getByTestId('key-field').fill(GOOD)
  await row(page).getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByTestId('models-anthropic').locator('[data-model]')).toHaveCount(3)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-3-models.png` })
})

/** A screenshot once the dialog has settled in. */
async function shot(page: Page, name: string) {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

async function connect(page: Page, add = 'Add key', save = 'Save') {
  await row(page).getByRole('button', { name: add }).click()
  await row(page).getByTestId('key-field').fill(GOOD)
  await row(page).getByRole('button', { name: save }).click()
  await expect(page.getByTestId('models-anthropic').locator('[data-model]')).toHaveCount(3)
}

test('replacing a key in its dialog, then removing it keeps the model choices', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/settings/keys')
  await connect(page)
  const chip = page.getByTestId('key-menu-anthropic')
  await page
    .getByTestId('models-anthropic')
    .getByRole('switch', { name: 'Claude Haiku 5.5' })
    .click()

  await chip.click()
  await expect(page.getByRole('menu')).toContainText('Key ending a7Qf')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-menu.png` })
  await page.getByTestId('key-replace').click()
  const dialog = page.getByTestId('key-dialog')
  await expect(dialog).toContainText('The key ending a7Qf stays until the new one works.')
  await expect(dialog.getByTestId('key-field')).toBeFocused()
  await expect(dialog.getByRole('button', { name: 'Replace' })).toBeDisabled()
  await dialog.getByTestId('key-field').fill('sk-ant-wrong')
  await dialog.getByRole('button', { name: 'Replace' }).click()
  await expect(dialog.getByTestId('key-problem')).toContainText('turned this key down')
  // A refused key changes nothing: the old one is still the one in use (the page behind the dialog
  // is hidden from the accessibility tree, so its label is read directly).
  await expect(chip).toHaveAttribute('aria-label', 'Connected, key ending a7Qf')
  if (SHOTS) await shot(page, 'en-paper-2-replace')
  await dialog.getByTestId('key-field').fill(OTHER)
  await dialog.getByRole('button', { name: 'Replace' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(chip).toHaveAccessibleName('Connected, key ending Q7xk')
  await expect(row(page)).toContainText('Now using the key ending Q7xk.')

  await chip.click()
  await page.getByTestId('key-remove').click()
  const ask = page.getByRole('alertdialog')
  await expect(ask).toContainText('Remove the Anthropic (Claude) key?')
  await expect(ask).toContainText('The key ending Q7xk is deleted.')
  if (SHOTS) await shot(page, 'en-paper-3-remove')
  await ask.getByRole('button', { name: 'Keep key' }).click()
  await expect(chip).toBeVisible()
  await chip.click()
  await page.getByTestId('key-remove').click()
  await page.getByTestId('confirm').click()
  await expect(row(page).getByRole('button', { name: 'Add key' })).toBeVisible()
  const kept = page.getByTestId('models-kept-anthropic')
  await expect(kept.locator('[data-model]')).toHaveCount(2)
  await expect(kept).toContainText('Off until a key is back')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-4-kept.png` })

  // A key again brings the choices back: Haiku is still off.
  await connect(page)
  await expect(
    page.getByTestId('models-anthropic').getByRole('switch', { name: 'Claude Haiku 5.5' }),
  ).toHaveAttribute('aria-checked', 'false')
})

test('replace and remove in French, in ink', async ({ page }) => {
  await seed(page, 'fr', 'ink')
  await page.goto('/#/settings/keys')
  await connect(page, 'Ajouter une clé', 'Enregistrer')
  const chip = page.getByTestId('key-menu-anthropic')
  await chip.click()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-1-menu.png` })
  await page.getByTestId('key-replace').click()
  await expect(page.getByTestId('key-dialog')).toContainText(
    'La clé finissant par a7Qf reste jusqu’à ce que la nouvelle fonctionne.',
  )
  if (SHOTS) await shot(page, 'fr-ink-2-replace')
  await page.getByTestId('key-dialog').getByRole('button', { name: 'Annuler' }).click()
  await chip.click()
  await page.getByTestId('key-remove').click()
  await expect(page.getByRole('alertdialog')).toContainText('Supprimer la clé Anthropic (Claude)')
  if (SHOTS) await shot(page, 'fr-ink-3-remove')
})
