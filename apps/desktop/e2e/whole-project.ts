import { expect, type Page } from '@playwright/test'

/** Shows the whole project on the sheet at its title page, so the panel's tools cover all of it
 * (in a scene, the panel follows the scene until the book is picked in its header). */
export async function wholeProject(page: Page) {
  const toggle = page.getByTestId('scene-page-toggle')
  await expect(toggle).toBeVisible()
  const url = page.url()
  await page.goto(`${url}${url.includes('?') ? '&' : '?'}scope=book&at=title`)
  await expect(page.locator('.scope-title')).toBeVisible()
}
