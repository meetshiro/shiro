import { expect, test } from '@playwright/test'

// The Notebook on a phone: its outline is a sheet from below, opened from the page's place at the
// header's left end, as Write's chapter outline is (OutlineSheet, PlaceButton).

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the page’s place opens the outline as a sheet, and a pick goes there and puts it away', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/world')
    const place = page.getByTestId('world-place')
    await expect(place).toContainText('World')
    await place.click()
    const sheet = page.getByTestId('world-outline-sheet')
    await expect(sheet).toBeVisible()
    // The width of the screen, from its bottom edge (once it has slid up).
    await expect
      .poll(async () => {
        const box = (await sheet.boundingBox())!
        return [box.width, Math.round(box.y + box.height)]
      })
      .toEqual([390, 844])
    await sheet.getByText('Mara Vey', { exact: true }).click()
    await expect(sheet).toHaveCount(0)
    await expect(place).toContainText('Mara Vey')
    await expect(page.getByRole('article', { name: 'Mara Vey' })).toBeVisible()
  })

  test('Escape and the close button put the sheet away', async ({ page }) => {
    await page.goto('/#/p/sample/world')
    const sheet = page.getByTestId('world-outline-sheet')
    await page.getByTestId('world-place').click()
    await expect(sheet).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await page.getByTestId('world-place').click()
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)
  })
})

test('beside a wide page the outline is a column, with no place in the header', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await expect(page.getByTestId('world-outline-grip')).toBeVisible()
  await expect(page.getByTestId('world-place')).toHaveCount(0)
})
