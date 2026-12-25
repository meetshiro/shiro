import { expect, test, type Locator, type Page } from '@playwright/test'

// The interface size zooms the whole page (App.vue). Menus and popovers are placed by Floating UI,
// which must work in the page's zoomed pixels (uiZoom.ts): at 125 % the scene's menu used to
// open far right of its trigger, past the window's edge, and taller than the window.

const seed = (page: Page, uiScale: number) =>
  page.addInitScript((uiScale) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          uiScale,
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  }, uiScale)

const box = async (el: Locator) => {
  const b = await el.boundingBox()
  expect(b).not.toBeNull()
  return b!
}

/** The element sits wholly inside the window. */
async function inWindow(page: Page, el: Locator) {
  const b = await box(el)
  const { width, height } = page.viewportSize()!
  expect(b.x).toBeGreaterThanOrEqual(0)
  expect(b.y).toBeGreaterThanOrEqual(0)
  expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5)
  expect(b.y + b.height).toBeLessThanOrEqual(height + 0.5)
}

for (const uiScale of [90, 110, 125])
  test(`at ${uiScale} % the scene's menu opens under its trigger, inside the window`, async ({
    page,
  }) => {
    await seed(page, uiScale)
    await page.setViewportSize({ width: 1000, height: 640 })
    await page.goto('/#/p/sample/write?scene=SAMPLE0102')
    await expect(page.locator('html')).toHaveCSS('zoom', String(uiScale / 100))
    await page
      .getByRole('complementary', { name: 'Shiro' })
      .getByRole('button', { name: /^Hide Shiro/ })
      .click()
    await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
    // The trigger hides from the accessibility tree once its menu is open: hold it by its class.
    const trigger = page.locator('button.scene-menu')
    await trigger.click()
    const menu = page.getByRole('menu')
    await expect(menu.getByRole('menuitem', { name: /^Split scene at the caret/ })).toBeVisible()
    // Let the menu's opening scale settle before measuring it.
    await expect(menu).toHaveAttribute('data-state', 'open')
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running'),
    )
    const t = await box(trigger)
    const m = await box(menu)
    // Right-aligned under the trigger, a few pixels below it.
    expect(Math.abs(m.x + m.width - (t.x + t.width))).toBeLessThan(2)
    expect(m.y).toBeGreaterThanOrEqual(t.y + t.height)
    expect(m.y).toBeLessThan(t.y + t.height + 16)
    await inWindow(page, menu)
  })

test('at 125 % the avatar menu stays inside the window', async ({ page }) => {
  await seed(page, 125)
  await page.setViewportSize({ width: 1000, height: 640 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('account-button').click()
  const menu = page.getByTestId('account-menu')
  await expect(menu).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await inWindow(page, menu)
})
