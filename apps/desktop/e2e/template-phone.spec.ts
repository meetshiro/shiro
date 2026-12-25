import { devices } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// Templates on a phone (docs/templates/README.md, “Starting a book”): the shelf hides no book to
// the side, a submenu opens in its menu rather than over it, and no key is offered where there are
// no keys.
test.use({ ...devices['Pixel 7'] })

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

test('the shelf never hides books off to the side, and the setup offers no Tab key', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Dry Dock')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  // The shelf wraps its piles onto rows: nothing hides off to the side, so nothing to scroll.
  const rack = titlePage.locator('.rack')
  await expect(rack).toHaveClass(/landed/)
  expect(await rack.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)

  await titlePage.locator('[data-cover="romance"]').click()
  await titlePage.getByTestId('create-go').click()
  const premise = titlePage.getByTestId('setup-premise')
  await premise.focus()
  await expect(titlePage.locator('.setup-field .hint').first()).toBeHidden()
})

const FROM = 'New scene from a template'

test('a submenu opens in its menu, under its row, never over the menu', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('button', { name: 'Scene options' }).click()
  const menu = page.getByRole('menu').first()
  // No key is offered on a touch screen: "New scene", never "New scene Ctrl N".
  await expect(menu.locator('.shiro-menu-hint').first()).toBeHidden()
  const row = menu.getByRole('menuitem', { name: FROM })
  await row.click()
  // One menu still: the choices under the row, the row still there above them.
  await expect(page.getByRole('menu')).toHaveCount(1)
  await expect(row).toHaveAttribute('aria-expanded', 'true')
  await expect(menu.getByRole('group', { name: FROM })).toBeVisible()
})
