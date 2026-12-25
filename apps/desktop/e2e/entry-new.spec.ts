import { expect, test } from '@playwright/test'
import { newInWorld } from './worldNew'

// A new entry opens with the caret in its name: the name New gave it ("New idea") is only a
// placeholder, so typing writes the real one, and leaving it empty keeps the placeholder. The lock
// lives in the ⋯ menu, not in the header.

const SHOTS = process.env.SHIRO_SHOTS

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          shiroOpen: false,
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('a new item opens with the caret in its name, under a placeholder', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Item')
  const entry = page.locator('article.entry')
  const name = entry.getByRole('textbox', { name: 'Name' })
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('')
  await expect(name).toHaveAttribute('placeholder', 'New item')
  // No lock in the header: it is in the menu.
  await expect(page.getByTestId('entry-lock')).toHaveCount(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/new-item.png` })

  // Leaving it empty keeps the placeholder name.
  await name.blur()
  await expect(
    page.getByTestId('world-outline').getByRole('link', { name: 'New item' }),
  ).toBeVisible()

  // Typing names it.
  await name.click()
  await page.keyboard.type('Ferry at dusk')
  await page.keyboard.press('Enter')
  await expect(name).toHaveValue('Ferry at dusk')
  await expect(
    page.getByTestId('world-outline').getByRole('link', { name: 'Ferry at dusk' }),
  ).toBeVisible()
})

test('an empty entry has no foot line and no counts; they come with the first mention', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Item')
  const entry = page.locator('article.entry')
  await expect(entry.getByRole('textbox', { name: 'Name' })).toBeFocused()
  await expect(entry.getByTestId('entry-foot')).toHaveCount(0)
  await expect(entry.getByTestId('entry-count-scenes')).toHaveCount(0)
  await expect(entry.getByTestId('entry-count-links')).toHaveCount(0)

  // Rousse is named in the book: the line and the scenes count show.
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Rousse', exact: true })
    .click()
  const rousse = page.getByRole('article', { name: 'Rousse', exact: true })
  await expect(rousse.getByTestId('appears')).toHaveText(/^In \d+ scenes?/)
  await expect(rousse.getByTestId('entry-count-scenes')).toHaveText(/\d+/)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/entry-counts.png` })
})
