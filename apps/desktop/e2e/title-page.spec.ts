import { expect, test } from '@playwright/test'

// The book's title page names it, and the writer renames it there, as in Publish › Details.

const SHOTS = process.env.SHOTS

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ locale: 'en', editor: { view: 'book', viewChosen: true } }),
    )
    sessionStorage.setItem('seeded', '1')
  })
})

test('the title page renames the book, and Home follows', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  const leaf = page.getByTestId('book-title-page')
  await expect(leaf).toBeInViewport()
  await page.getByTestId('title-page-name-value').click()
  const field = page.getByTestId('title-page-name')
  await expect(field).toBeFocused()
  await field.fill('Tide Tables')
  if (SHOTS) await leaf.screenshot({ path: `${SHOTS}/title-page-editing.png` })
  await field.press('Enter')
  await expect(leaf.getByRole('heading', { name: 'Tide Tables' })).toBeVisible()
  if (SHOTS) await leaf.screenshot({ path: `${SHOTS}/title-page-rest.png` })
  // The text below did not take the keys.
  await expect(page.getByRole('textbox', { name: /^Text of/ })).not.toContainText('Tide Tables')

  // Esc puts the name back.
  await page.getByTestId('title-page-name-value').click()
  await field.fill('Something else')
  await field.press('Escape')
  await expect(page.getByTestId('title-page-name-value')).toHaveText('Tide Tables')

  await page.goto('/#/')
  await expect(page.getByText('Tide Tables').first()).toBeVisible()
})

test('the title page names the series, takes a subtitle, and asks for the author', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  const leaf = page.getByTestId('book-title-page')
  await expect(leaf).toBeInViewport()
  // The sample is the second book of its series, and has no pen name yet.
  await expect(leaf.getByTestId('title-page-series')).toHaveText(/· Book 2$/)
  await expect(leaf.getByTestId('title-page-subtitle-value')).toHaveCount(0)
  if (SHOTS) await leaf.screenshot({ path: `${SHOTS}/title-page-empty.png` })

  // A subtitle, written in place.
  await leaf.getByTestId('title-page-add-subtitle').click()
  const field = page.getByTestId('title-page-subtitle')
  await expect(field).toBeFocused()
  await field.fill('A tide-table year')
  await field.press('Enter')
  await expect(leaf.getByTestId('title-page-subtitle-value')).toHaveText('A tide-table year')
  await expect(leaf.getByTestId('title-page-add-subtitle')).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: /^Text of/ })).not.toContainText('tide-table')
  if (SHOTS) await leaf.screenshot({ path: `${SHOTS}/title-page-subtitle.png` })

  // Publish › Details has it too, and the author's "+" opens Details for the pen name.
  await leaf.getByTestId('title-page-add-author').click()
  await expect(page).toHaveURL(/\/publish\?section=details/)
  await expect(page.getByTestId('publish-subtitle-value')).toHaveText('A tide-table year')

  // Esc while adding leaves no subtitle.
  await page.goto('/#/p/sample/write')
  await leaf.getByTestId('title-page-subtitle-value').click()
  await field.fill('')
  await field.press('Enter')
  await expect(leaf.getByTestId('title-page-subtitle-value')).toHaveCount(0)
  await leaf.getByTestId('title-page-add-subtitle').click()
  await field.fill('Gone')
  await field.press('Escape')
  await expect(leaf.getByTestId('title-page-subtitle-value')).toHaveCount(0)
  await expect(leaf.getByTestId('title-page-add-subtitle')).toBeVisible()
})
