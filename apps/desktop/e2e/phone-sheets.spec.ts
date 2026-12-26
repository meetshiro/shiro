import { expect, test, type Page } from '@playwright/test'

// Shiro's chat, the Inbox and the book opening from Home, on a phone (iPhone Pro Max size): each
// fits the screen, stays above the on-screen keyboard and never freezes on the way.

test.use({ viewport: { width: 430, height: 800 }, hasTouch: true, isMobile: true })

/** A keyboard that covers the bottom of the screen, as a phone's does, without resizing the page. */
async function fakeKeyboard(page: Page) {
  await page.addInitScript(() => {
    const target = new EventTarget()
    const w = window as unknown as { kb: number; setKb: (h: number) => void }
    w.kb = 0
    Object.defineProperty(window, 'visualViewport', {
      get: () => ({
        get height() {
          return innerHeight - w.kb
        },
        width: innerWidth,
        offsetTop: 0,
        offsetLeft: 0,
        scale: 1,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
      }),
    })
    w.setKb = (h) => {
      w.kb = h
      target.dispatchEvent(new Event('resize'))
    }
  })
}
const keyboard = (page: Page, h: number) =>
  page.evaluate((h) => (window as unknown as { setKb: (h: number) => void }).setKb(h), h)

test('the chat is a sheet the screen’s width, above the keyboard, and a tap above puts it away', async ({
  page,
}) => {
  await fakeKeyboard(page)
  await page.goto('/#/p/sample/world')
  await page.getByRole('button', { name: 'Shiro', exact: true }).click()
  const panel = page.locator('.shell .panel')
  await expect(panel).toBeVisible()
  // Once it has slid up into place.
  await expect
    .poll(async () => {
      const b = (await panel.boundingBox())!
      return Math.round(b.y + b.height)
    })
    .toBeLessThanOrEqual(800)
  const open = (await panel.boundingBox())!
  expect(open.x).toBe(0)
  expect(open.width).toBe(430)
  // The row of lenses stays in sight above it.
  expect(open.y).toBeLessThanOrEqual(80)

  await panel.locator('textarea, [contenteditable="true"]').first().click()
  await keyboard(page, 340)
  await expect
    .poll(async () => {
      const b = (await panel.boundingBox())!
      return b.y + b.height
    })
    .toBeLessThanOrEqual(800 - 340 + 1)
  const box = await panel.locator('textarea, [contenteditable="true"]').first().boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual(800 - 340)
  await keyboard(page, 0)
  await expect(page.locator('html.keyboard-open')).toHaveCount(0)

  await page.mouse.click(215, 20)
  await expect(panel).toHaveCount(0)
})

test('the Inbox fits the screen and its field stays above the keyboard', async ({ page }) => {
  await fakeKeyboard(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  // The Inbox is a row of the book's page, behind ‹.
  await page.getByTestId('phone-back').click()
  await page.getByTestId('phone-book').locator('[data-lens="inbox"]').click()
  const sheet = page.getByTestId('inbox-sheet')
  await expect(sheet).toBeVisible()
  const b = (await sheet.boundingBox())!
  expect(b.x).toBeGreaterThanOrEqual(0)
  expect(b.x + b.width).toBeLessThanOrEqual(430)
  expect(b.y + b.height).toBeLessThanOrEqual(800)

  await sheet.locator('textarea, [contenteditable="true"]').first().click()
  await keyboard(page, 340)
  await expect
    .poll(async () => {
      const s = (await sheet.boundingBox())!
      return s.y + s.height
    })
    .toBeLessThanOrEqual(800 - 340)
  const s = (await sheet.boundingBox())!
  expect(s.y).toBeGreaterThanOrEqual(0)
  expect(s.y + s.height).toBeLessThanOrEqual(800 - 340)
})

test('a book opening from Home does not stay frozen when Write is slow to come', async ({
  page,
}) => {
  await page.route(/ProjectView/, async (route) => {
    await new Promise((r) => setTimeout(r, 5000))
    await route.continue()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Continue writing' }).first().click()
  const flying = page.locator('.book-open-page')
  await expect(flying).toHaveCount(1)
  // On a phone it flies to the screen's width: no room is kept for a rail there is not.
  const b = (await flying.boundingBox())!
  expect(b.width).toBeGreaterThan(400)
  // It gives up waiting, rather than standing over the screen until the book is there.
  // Gone from sight; the desk stays under it until Write is there, so Home never flashes back.
  await expect(flying).toHaveCSS('opacity', '0', { timeout: 4500 })
  // And the book still opens when Write arrives.
  await expect(page).toHaveURL(/#\/p\//, { timeout: 10_000 })
  await expect(flying).toHaveCount(0)
})

test('Safari on an iPhone does not zoom in on a field', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 430, height: 800 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  })
  const page = await ctx.newPage()
  await page.goto('/')
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /maximum-scale=1/)
  await ctx.close()
})
