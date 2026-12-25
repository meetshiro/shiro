import { expect, test, type Page } from '@playwright/test'

// A suggestion is accepted or rejected from what opens on it: on a phone, a bar along the bottom
// with Accept and Reject a thumb wide; elsewhere, a popover under it, kept inside the window.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ locale: 'en', editor: { view: 'scene', viewChosen: true } }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

/** Turns Suggest on and adds a suggestion at the end of the scene's first line. */
async function suggest(page: Page) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.locator('p').first().click()
  await page.keyboard.press('ControlOrMeta+Shift+E')
  await expect(page.getByTestId('mode-pill')).toHaveAttribute('data-way', 'suggest')
  await text.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' and this is a suggestion')
  const added = text.locator('ins.critic-add')
  await expect(added).toHaveText(' and this is a suggestion')
  return { text, added }
}

/** Whether a box lies wholly inside the window. */
async function inside(page: Page, box: { x: number; y: number; width: number; height: number }) {
  const { width, height } = page.viewportSize()!
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('a tap on a suggestion opens Accept and Reject in a bar along the bottom', async ({
    page,
  }) => {
    const { text, added } = await suggest(page)
    // A pause at the end of the scene offers no Continue: the keyboard's row has the Write key.
    await page.waitForTimeout(1300)
    await expect(page.locator('.continue-hint')).toHaveCount(0)

    await added.tap()
    const sheet = page.getByTestId('suggestion-popover')
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('Suggested addition')
    const accept = sheet.getByRole('button', { name: 'Keep' })
    const reject = sheet.getByRole('button', { name: 'Discard' })
    for (const el of [sheet, accept, reject])
      expect(await inside(page, (await el.boundingBox())!)).toBe(true)
    // Each button a thumb high, the bar across the screen.
    expect((await accept.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect((await sheet.boundingBox())!.width).toBeGreaterThan(340)

    await accept.tap()
    await expect(sheet).toHaveCount(0)
    await expect(text.locator('ins.critic-add')).toHaveCount(0)
    await expect(text).toContainText('and this is a suggestion')
  })
})

test.describe('in a narrow window', () => {
  test.use({ viewport: { width: 560, height: 800 } })

  test('the popover stays inside the window, and Reject takes the words out', async ({ page }) => {
    const { text, added } = await suggest(page)
    // It starts near the right edge of the line: the popover opens at its start.
    const rects = await added.evaluate((el) =>
      [...el.getClientRects()].map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
    )
    expect(rects[0]!.x).toBeGreaterThan(560 / 2)
    const wide = rects.reduce((a, b) => (b.w > a.w ? b : a))
    await page.mouse.click(wide.x + wide.w / 2, wide.y + wide.h / 2)
    const pop = page.getByTestId('suggestion-popover')
    await expect(pop).toBeVisible()
    expect(await inside(page, (await pop.boundingBox())!)).toBe(true)
    const reject = pop.getByRole('button', { name: 'Discard' })
    expect(await inside(page, (await reject.boundingBox())!)).toBe(true)
    await reject.click()
    await expect(text.locator('ins.critic-add')).toHaveCount(0)
    await expect(text).not.toContainText('and this is a suggestion')
  })
})
