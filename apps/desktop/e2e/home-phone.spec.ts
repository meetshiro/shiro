import { expect, test, type Page } from '@playwright/test'

// Home on a phone: one top row, today's words after the date, and Extras reached from You.

test.use({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true })

async function rhythm(page: Page, value: object) {
  await page.addInitScript(
    (v) => localStorage.setItem('shiro.rhythm', JSON.stringify({ rhythm: v })),
    value,
  )
}

for (const width of [320, 360, 393])
  test(`the top row stays one row at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/#/')
    const header = page.locator('.home > header')
    const mark = (await header.locator('.mark').boundingBox())!
    const avatar = (await header.locator('.avatar').boundingBox())!
    const middle = (b: { y: number; height: number }) => b.y + b.height / 2
    expect(Math.abs(middle(mark) - middle(avatar))).toBeLessThan(6)
    expect(avatar.x + avatar.width).toBeLessThanOrEqual(width)
    await expect(header.getByTestId('rail-extras')).toHaveCount(0)
  })

test('today’s words follow the date and open Progress', async ({ page }) => {
  await page.goto('/#/')
  const today = page.locator('.date').getByTestId('home-today')
  await expect(today).toHaveText(/^(Progress|[\d,]+ words?|[\d,]+ of [\d,]+ words)$/)
  await today.click()
  await expect(page).toHaveURL(/settings\/progress/)
})

test('by the week, the line counts sessions', async ({ page }) => {
  await rhythm(page, { mode: 'weekly', perWeek: 3, forgive: true })
  await page.goto('/#/')
  await expect(page.getByTestId('home-today')).toHaveText(
    /^(Progress|[\d,]+ words?|\d of 3 sessions)$/,
  )
})

// The week of a misty nook in the window's second picture, which a phone hides: painting its mist at
// no height froze the page.
test('Extras opens from You', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T18:00:00'))
  await page.goto('/#/settings')
  await page.getByTestId('you-extras').click()
  await expect(page).toHaveURL(/extras=/)
  const dialog = page.getByRole('dialog', { name: 'Extras' })
  await expect(dialog).toBeVisible()
  await dialog.getByTestId('extras-close').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('you-extras')).toBeVisible()
})
