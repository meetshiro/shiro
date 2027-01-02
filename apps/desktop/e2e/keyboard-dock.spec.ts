import { expect, test, type Page } from '@playwright/test'
import { KB, keyboard, PHONE, seedTouch, text, writeAtEnd } from './touch'

// The page ends at the top of whatever is docked on the keyboard: no band of the desk between the
// text and it, whichever it is, and the selection's tools take the same place.

test.use(PHONE)
const SHOTS = process.env.SHIRO_SHOTS

/** The gap between the sheet's foot and the top of what is docked. */
const gap = (page: Page, dock: string) =>
  page.evaluate((dock) => {
    const sheet = document.querySelector('.sheet')!.getBoundingClientRect()
    const el = document.querySelector(dock)
    return el ? Math.round(el.getBoundingClientRect().top - sheet.bottom) : null
  }, dock)

test('the sheet meets the row of keys, the slash tray and Shiro’s tray', async ({ page }) => {
  await seedTouch(page, { reply: () => 'x' })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeVisible()
  const foot = () =>
    page.evaluate(() =>
      Math.round(document.querySelector('.sheet')!.getBoundingClientRect().bottom),
    )
  const whole = await foot()
  await writeAtEnd(page)
  await expect.poll(() => gap(page, '.keyboard-bar')).toBe(0)
  await page.keyboard.press('Enter')
  await page.getByTestId('keyboard-bar-slash').click()
  await expect.poll(() => gap(page, '.slash-menu')).toBe(0)
  await page.keyboard.press('Escape')
  await page.getByTestId('keyboard-bar').getByRole('button', { name: 'Write with Shiro' }).click()
  await expect.poll(() => gap(page, '.shiro-tray')).toBe(0)
  await page.getByTestId('tray-close').click()
  // The keyboard goes, and the page has the whole screen again.
  await text(page).blur()
  await keyboard(page, 0)
  await expect.poll(foot).toBe(whole)
})

test('a selection’s tools are a row in the keys’ place, not a bar over the text', async ({
  page,
}) => {
  await seedTouch(page, { reply: () => 'x' })
  await writeAtEnd(page)
  await page.keyboard.press('Shift+Home')
  const bar = page.locator('.shiro-bar')
  await expect(bar).toBeVisible()
  await expect(page.getByTestId('keyboard-bar')).toHaveCount(0)
  const box = (await bar.boundingBox())!
  expect(box.x).toBe(0)
  expect(Math.round(box.y + box.height)).toBe(852 - KB)
  await expect.poll(() => gap(page, '.shiro-bar')).toBe(0)
  // Rewrite, in words, is first under the thumb; every button is a finger's size.
  const first = (await page.getByTestId('selection-rewrite').boundingBox())!
  expect(first.x).toBeLessThan(150)
  await expect(page.getByTestId('selection-rewrite')).toContainText('Rewrite')
  for (const b of await bar.locator('> button').all()) {
    const r = (await b.boundingBox())!
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44)
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/selection-row.png` })
  // Its menu opens above it, whole.
  await page.getByTestId('selection-more').click()
  const menu = (await page.locator('.bar-menu').boundingBox())!
  expect(menu.y).toBeGreaterThan(0)
  expect(menu.y + menu.height).toBeLessThanOrEqual(box.y)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/selection-more.png` })
  // With no keyboard it stays, at the foot of the screen.
  await page.keyboard.press('Escape')
  await keyboard(page, 0)
  await expect
    .poll(async () => {
      const b = await bar.boundingBox()
      return b && Math.round(b.y + b.height)
    })
    .toBe(852)
})
