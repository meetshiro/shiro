import { expect, type Locator, type Page } from '@playwright/test'

/** Opens the Board's Filter menu, closing it first if it is still open. */
export async function filterMenu(page: Page) {
  const button = page.locator('[data-filter="menu"]')
  if ((await button.getAttribute('data-state')) === 'open') await page.keyboard.press('Escape')
  await button.click()
  const menu = page.getByRole('menu').filter({ has: page.locator('[data-filter]') })
  await expect(menu).toBeVisible()
  return menu
}

/** Opens one kind of value in the Filter menu (label, status, keyword, pov, with, where, beat). */
export async function filterBy(page: Page, key: string) {
  await filterMenu(page)
  await page.locator(`[data-filter="${key}"]`).click()
  const values = page.locator(`[data-filter-values="${key}"]`)
  await expect(values).toBeVisible()
  return values
}

/** Opens the Fields filter from the Filter menu. */
export async function fieldsFilter(page: Page) {
  await filterMenu(page)
  await page.locator('[data-filter="fields"]').click()
  const popover = page.getByTestId('field-filter')
  await expect(popover).toBeVisible()
  return popover
}

/** Shows a Board view: Cards and List are in the switch, the tools in the Tools menu. */
export async function boardView(page: Page, name: string) {
  const radio = page.getByRole('radio', { name, exact: true })
  if (await radio.count()) return radio.click()
  await page.getByTestId('board-more').click()
  await page.getByRole('menuitemradio', { name, exact: true }).click()
  // The menu gives the focus back to the Tools button as it closes: wait for that.
  await expect(page.getByRole('menuitemradio', { name, exact: true })).toHaveCount(0)
  await expect(page.getByTestId('board-more')).toBeFocused()
}

/**
 * Shows one of a scene's properties in Scene details: an empty one waits as a chip ("Add Place"),
 * seen while the pointer is over its group, until chosen. `key` is the property's key,
 * `field:<key>` for a project field.
 */
export async function showField(details: Locator, key: string) {
  const chip = details.getByTestId(`add-${key}`)
  if (!(await chip.count())) return
  await details.locator('.group', { has: details.page().getByTestId(`add-${key}`) }).hover()
  await chip.click()
}

/** Chooses a detail or a field in the Fields editor, so its settings show. */
export async function pickField(dialog: Locator, key: string) {
  await dialog.locator(`[data-field="${key}"] .pick, [data-detail="${key}"] .pick`).first().click()
  return dialog.locator(`[data-field-settings="${key}"]`)
}
