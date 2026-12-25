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

test('the panel’s values roll to the next scene’s, and settle as plain text', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').click()
  const panel = page.getByTestId('scene-page')
  const words = panel.getByTestId('scene-words')
  const before = await words.innerText()
  await expect(panel.getByTestId('odometer-roll')).toHaveCount(0)

  await card(page, 'Salt Flats').press('ArrowDown')
  await expect(panel.getByTestId('scope-title')).not.toHaveValue('Salt Flats')
  await expect(words.getByTestId('odometer-roll')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/scene-switch-roll.png' })
  await expect(panel.getByTestId('odometer-roll')).toHaveCount(0)
  await expect(words).not.toHaveText(before)
})
