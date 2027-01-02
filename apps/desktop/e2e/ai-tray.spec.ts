import { expect, test, type Page } from '@playwright/test'
import { KB, keyboard, PHONE, seedTouch, TABLET, text, writeAtEnd } from './touch'

// Shiro's tray: on a touch screen the Write bar is docked on the keyboard, one thing a row, and
// what Shiro writes is read in the page above it, never under it.

const SHOTS = process.env.SHIRO_SHOTS
const REPLY = 'She folded the letter smaller and kept walking toward the jetty.'
const tray = (page: Page) => page.getByTestId('shiro-tray')
const shot = (page: Page, name: string) =>
  SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve()

test.describe('on a phone', () => {
  test.use(PHONE)

  test('Write opens docked on the keyboard, the text in sight, every control a thumb high', async ({
    page,
  }) => {
    await seedTouch(page, { reply: () => REPLY })
    await writeAtEnd(page)
    await page.getByTestId('keyboard-bar').getByRole('button', { name: 'Write with Shiro' }).click()
    await expect(tray(page)).toHaveAttribute('data-stage', 'ask')
    await expect(page.getByTestId('keyboard-bar')).toHaveCount(0)
    const box = (await tray(page).boundingBox())!
    expect(box.x).toBe(0)
    expect(box.width).toBe(393)
    expect(Math.round(box.y + box.height)).toBe(852 - KB)
    // Nothing of the bar for a computer: no legend of keys, no floating strip.
    await expect(page.locator('.write-bar, .ghost-bar, .key-legend')).toHaveCount(0)
    // The field is the tray's width, its words whole, and large enough that iOS does not zoom.
    const field = page.getByTestId('tray-guide')
    const f = (await field.boundingBox())!
    expect(f.width).toBeGreaterThan(340)
    expect(await field.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(16)
    expect(await field.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
    for (const b of await tray(page).getByRole('button').all())
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    for (const b of await tray(page).getByRole('radio').all())
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    // The line being written is above it.
    await expect
      .poll(() => text(page).evaluate((e) => e.lastElementChild!.getBoundingClientRect().bottom))
      .toBeLessThanOrEqual(box.y)
    await shot(page, 'tray-ask')
  })

  test('Return writes; the text comes in the page; Keep takes it', async ({ page }) => {
    let free = () => {}
    const held = new Promise<void>((r) => (free = r))
    await seedTouch(page, { reply: () => REPLY, hold: () => held })
    await writeAtEnd(page)
    await page.getByTestId('keyboard-bar').getByRole('button', { name: 'Write with Shiro' }).click()
    await page.getByTestId('tray-guide').fill('She walks away')
    await page.getByTestId('tray-guide').press('Enter')
    await expect(tray(page)).toHaveAttribute('data-stage', 'writing')
    await expect(page.getByTestId('tray-stop')).toBeVisible()
    await shot(page, 'tray-writing')
    free()
    await expect(tray(page)).toHaveAttribute('data-stage', 'done')
    const ghost = text(page).locator('.ai-ghost')
    await expect(ghost).toContainText('kept walking toward the jetty')
    const top = (await tray(page).boundingBox())!.y
    await expect
      .poll(() => ghost.evaluate((e) => e.getBoundingClientRect().bottom))
      .toBeLessThanOrEqual(top)
    await shot(page, 'tray-done')
    await page.getByTestId('tray-keep').click()
    await expect(tray(page)).toHaveCount(0)
    await expect(text(page)).toContainText('kept walking toward the jetty')
    await expect(page.getByTestId('keyboard-bar')).toBeVisible()
  })

  test('Discard leaves the page as it was; Stop ends a write', async ({ page }) => {
    let n = 0
    await seedTouch(page, { reply: () => `${REPLY} Take ${++n}.` })
    await writeAtEnd(page)
    const before = await text(page).innerText()
    await page.getByTestId('keyboard-bar').getByRole('button', { name: 'Write with Shiro' }).click()
    await page.getByTestId('tray-write').click()
    await expect(tray(page)).toHaveAttribute('data-stage', 'done')
    await page.getByTestId('tray-again').click()
    await expect(tray(page).getByText('1 of 2')).toBeVisible()
    await page.getByTestId('tray-discard').click()
    await expect(tray(page)).toHaveCount(0)
    await expect.poll(() => text(page).innerText()).toBe(before)
  })

  test('every action, and the options, are pages of the tray', async ({ page }) => {
    await seedTouch(page, { reply: () => REPLY })
    await writeAtEnd(page)
    await page.keyboard.press('Shift+Home')
    await page.getByTestId('selection-rewrite').click()
    await page.getByTestId('tray-more').click()
    await tray(page).getByRole('searchbox').fill('proof')
    await shot(page, 'tray-actions')
    await tray(page)
      .getByRole('option', { name: /Proofread/ })
      .click()
    await expect(tray(page).getByRole('radio', { name: 'Proofread' })).toBeChecked()
    await page.getByTestId('tray-options').click()
    await expect(tray(page).getByText('Creativity')).toBeVisible()
    await shot(page, 'tray-options')
    await tray(page).getByRole('button', { name: 'Back' }).click()
    await page.getByTestId('tray-close').click()
    await expect(tray(page)).toHaveCount(0)
  })

  test('a selection is rewritten from the tray, and kept or not', async ({ page }) => {
    await seedTouch(page, { reply: () => 'A quieter line.' })
    await writeAtEnd(page)
    await page.keyboard.press('Shift+Home')
    await page.getByTestId('selection-rewrite').click()
    await expect(tray(page)).toHaveAttribute('data-stage', 'ask')
    // Your own words are needed for a free rewrite; a chip needs none.
    await expect(page.getByTestId('tray-write')).toBeDisabled()
    await page.getByTestId('tray-guide').fill('Quieter')
    await shot(page, 'tray-rewrite')
    await page.getByTestId('tray-write').click()
    await expect(tray(page)).toHaveAttribute('data-stage', 'review')
    await expect(page.locator('.rewrite-card, .review-pill')).toHaveCount(0)
    await shot(page, 'tray-review')
    await page.getByTestId('tray-keep').click()
    await expect(text(page)).toContainText('A quieter line.')
    await expect(tray(page)).toHaveCount(0)
  })

  test('without the keyboard it sits at the foot of the screen', async ({ page }) => {
    await seedTouch(page, { reply: () => REPLY, locale: 'fr', theme: 'ink' })
    await writeAtEnd(page)
    await page
      .getByTestId('keyboard-bar')
      .getByRole('button', { name: 'Écrire avec Shiro' })
      .click()
    await keyboard(page, 0)
    await expect
      .poll(async () => {
        const b = (await tray(page).boundingBox())!
        return Math.round(b.y + b.height)
      })
      .toBe(852)
    await shot(page, 'tray-fr-ink')
  })
})

test.describe('on a tablet', () => {
  test.use(TABLET)
  test('the tray is a hand wide, in the middle', async ({ page }) => {
    await seedTouch(page, { reply: () => REPLY, ui: { shiroOpen: false } })
    await writeAtEnd(page, 400)
    await page.getByTestId('keyboard-bar').getByRole('button', { name: 'Write with Shiro' }).click()
    const box = (await tray(page).boundingBox())!
    expect(box.width).toBe(640)
    expect(Math.round(box.x + box.width / 2)).toBe(417)
    await shot(page, 'tray-tablet')
  })
})
