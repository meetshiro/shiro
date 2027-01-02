import { expect, test, type Page } from '@playwright/test'
import { seedTouch, TABLET, text } from './touch'

// An iPad: the page has the screen, Ask Shiro waits until it is asked for and lies over the page,
// and Settings takes the screen one page at a time where two panes do not fit.

const SHOTS = process.env.SHIRO_SHOTS
const shot = (page: Page, name: string) =>
  SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve()
const panel = (page: Page) => page.locator('.shell .panel')

test.describe('upright', () => {
  test.use(TABLET)

  test('Ask Shiro starts closed, opens over the page, and a tap beside it closes it', async ({
    page,
  }) => {
    await seedTouch(page)
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(text(page)).toBeVisible()
    await expect(panel(page)).toHaveCount(0)
    // The text has the width: no column beside it.
    const sheet = (await page.locator('section.sheet').boundingBox())!
    expect(sheet.width).toBeGreaterThan(660)
    await shot(page, 'ipad-write')
    await page
      .getByRole('button', { name: /Ask Shiro/ })
      .first()
      .click()
    await expect(panel(page)).toBeVisible()
    expect((await panel(page).boundingBox())!.width).toBeLessThanOrEqual(420)
    await page.waitForTimeout(400)
    await shot(page, 'ipad-chat')
    await page.getByTestId('panel-shade').click({ position: { x: 200, y: 600 } })
    await expect(panel(page)).toHaveCount(0)
    // Opened, it is there next time: the choice is this device's.
    await page
      .getByRole('button', { name: /Ask Shiro/ })
      .first()
      .click()
    await page.waitForTimeout(600)
    await page.reload()
    await expect(panel(page)).toBeVisible()
  })

  test('Settings fills the screen, its list then its page', async ({ page }) => {
    await seedTouch(page)
    await page.goto('/#/settings')
    const you = page.getByTestId('you')
    await expect(you).toBeVisible()
    await expect.poll(async () => Math.round((await you.boundingBox())!.width)).toBe(834)
    await shot(page, 'ipad-settings')
    await you.getByText('Appearance', { exact: true }).first().click()
    await expect(you.locator('.phone-back')).toBeVisible()
    await shot(page, 'ipad-appearance')
  })

  test('nothing is wider than the screen in any lens', async ({ page }) => {
    await seedTouch(page)
    for (const at of ['write', 'board', 'world', 'publish']) {
      await page.goto(`/#/p/sample/${at}`)
      await expect(page.locator(`.sheet[data-lens="${at}"]`)).toBeVisible()
      await page.waitForTimeout(600)
      expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBe(834)
      await shot(page, `ipad-${at}-lens`)
    }
  })
})

test.describe('on its side', () => {
  test.use({ viewport: { width: 1194, height: 834 }, hasTouch: true, isMobile: true })

  test('the chat is a column beside the page, and Settings has its two panes', async ({ page }) => {
    await seedTouch(page, { ui: { shiroOpenTouch: true } })
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(panel(page)).toBeVisible()
    await expect(page.getByTestId('panel-shade')).toHaveCount(0)
    const sheet = (await page.locator('section.sheet').boundingBox())!
    const chat = (await panel(page).boundingBox())!
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(chat.x)
    await shot(page, 'ipad-side')
    await page.goto('/#/settings')
    await expect(page.getByTestId('you')).not.toHaveClass(/phone/)
    await shot(page, 'ipad-side-settings')
  })
})
