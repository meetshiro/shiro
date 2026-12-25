import type { Page } from '@playwright/test'

/** World's New: opens the menu, finds a type by its name in the search, and makes it. */
export async function newInWorld(page: Page, name: string) {
  await page.getByTestId('world-new').click()
  await page.getByTestId('world-new-search').fill(name)
  await page.getByTestId('world-new-menu').getByRole('menuitem', { name, exact: true }).click()
}
