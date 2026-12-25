import { expect, test, type Page } from '@playwright/test'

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

const card = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}\\.`) })

test('a scene can be left out of the book and put back', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').click()
  const details = page.getByTestId('scene-page').getByTestId('scene-details')
  const toggle = details.getByRole('switch', { name: 'In the book' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(details.getByTestId('scene-in-book')).toContainText('Left out of the book')

  // The outline sets it back, and its menu puts it in the book again.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = page.getByRole('navigation', { name: 'Outline' })
  await outline.hover()
  await page.getByRole('button', { name: 'Show as a tree' }).click()
  const row = page
    .getByTestId('outline-tree')
    .getByRole('link', { name: /^Salt Flats,.*Left out of the book/ })
  await expect(row).toBeVisible()
  await expect(row.getByTestId('left-out-mark')).toBeVisible()
  await row.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Put back in the book' }).click()
  await expect(
    page.getByTestId('outline-tree').getByRole('link', { name: /^Salt Flats,/ }),
  ).not.toHaveAccessibleName(/Left out/)
  await expect(page.getByTestId('left-out-mark')).toHaveCount(0)
})
