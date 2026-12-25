import { expect, test, type Page } from '@playwright/test'

// The search atop You's list keeps the pages whose name, or a setting on them, starts with what is
// typed; Enter opens the first, Esc empties the field and then closes You.
const seed = (page: Page, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  page.addInitScript((locale) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale, theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  }, locale)
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const rows = (page: Page) => page.getByTestId('you').locator('.nav-row')

test('the settings search filters the list and opens the first page found', async ({ page }) => {
  await seed(page)
  await page.goto('/#/settings/progress')
  const field = page.getByTestId('settings-search')

  // Cmd+F (or /) goes to the search.
  await page.getByTestId('you').locator('.nav-row', { hasText: 'Progress' }).focus()
  await page.keyboard.press(`${mod}+f`)
  await expect(field).toBeFocused()

  await field.fill('dark')
  await expect(rows(page)).toHaveText(['AppearanceDark mode'])
  await expect(page.getByText('This computer')).toBeVisible()
  await expect(page.getByText('Account', { exact: true })).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/settings\/appearance/)

  // Providers and its tabs list on their own while searching.
  await field.fill('api key')
  await expect(rows(page).first()).toContainText('Providers')
  await expect(rows(page).nth(1)).toContainText('Hosted models')

  // A group's name keeps its pages.
  await field.fill('shiro ai')
  await expect(rows(page)).toHaveCount(6)

  await field.fill('zzzz')
  await expect(page.getByTestId('settings-search-none')).toHaveText('No setting matches “zzzz”.')

  // Esc empties the field, then closes You.
  await field.press('Escape')
  await expect(field).toHaveValue('')
  await expect(page.getByTestId('you')).toBeVisible()
  await field.press('Escape')
  await expect(page.getByTestId('you')).toHaveCount(0)
})

test('typing outside a field starts a search', async ({ page }) => {
  await seed(page)
  await page.goto('/#/settings/progress')
  const field = page.getByTestId('settings-search')
  const row = page.getByTestId('you').locator('.nav-row', { hasText: 'Progress' })

  // From a row in the list, the letters go to the search, a new one each time.
  await field.fill('pro')
  await row.focus()
  await page.keyboard.type('dark')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('dark')
  await expect(rows(page)).toHaveText(['AppearanceDark mode'])

  // Space is not a search: it stays with the focused row or switch.
  await field.fill('')
  await row.focus()
  await page.keyboard.press('Space')
  await expect(field).not.toBeFocused()
  await expect(field).toHaveValue('')
})

test('in French, accents aside', async ({ page }) => {
  await seed(page, 'fr')
  await page.goto('/#/settings/progress')
  const field = page.getByTestId('settings-search')
  await field.fill('cle')
  await expect(rows(page).first()).toContainText('Fournisseurs')
  await field.fill('sombre')
  await expect(rows(page)).toHaveText(['ApparenceMode sombre'])
})
