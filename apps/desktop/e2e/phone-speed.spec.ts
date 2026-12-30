import { expect, test } from '@playwright/test'

// The outline on a phone opens fast (mobile speed, 2026-12-30): a row's menu is built the first
// time it is asked for, not with the row (ItemMenu.vue), and still answers a long press, a
// right-click and the keyboard's menu key.

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the outline’s rows build no menu until a long press asks for one', async ({ page }) => {
    await page.goto('/#/p/sample/write')
    await page.getByTestId('write-place').click()
    const sheet = page.getByTestId('outline-sheet')
    const row = sheet.locator('a[data-scene]').filter({ hasText: 'The Harbour' })
    await expect(row).toBeVisible()
    // No menu built: reka's trigger marks the rows it wraps with data-state.
    await expect(sheet.locator('a[data-scene][data-state]')).toHaveCount(0)
    // Held a moment, the row opens its menu, as reka's own long press does.
    const box = (await row.boundingBox())!
    const at = { x: box.x + 40, y: box.y + box.height / 2 }
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
    await expect(page.getByTestId('scene-menu')).toBeVisible()
    await expect(sheet.locator('a[data-scene][data-state]')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('scene-menu')).toBeHidden()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  })

  test('a tap on a row still opens its scene, with no menu', async ({ page }) => {
    await page.goto('/#/p/sample/write')
    await page.getByTestId('write-place').click()
    const sheet = page.getByTestId('outline-sheet')
    await sheet.locator('a[data-scene]').filter({ hasText: 'Night Crossing' }).tap()
    await expect(sheet).toHaveCount(0)
    await expect(page.getByTestId('scene-menu')).toHaveCount(0)
    await expect(page.getByTestId('write-place')).toContainText('Night Crossing')
  })
})

test('a row’s menu opens from the keyboard before it was ever built', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/p/sample/write')
  await page.getByTestId('write-place').click()
  const row = page
    .getByTestId('outline-sheet')
    .locator('a[data-scene]')
    .filter({ hasText: 'The Ferry' })
  await row.focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByTestId('scene-menu')).toBeVisible()
})
