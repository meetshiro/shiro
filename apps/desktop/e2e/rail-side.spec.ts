import { expect, test, type Page } from '@playwright/test'

// The rail's side (Settings › Appearance): Auto puts it on the right inside Claude's browser, whose
// user agent carries `Claude/<version>`, and on the left elsewhere; Left and Right hold anywhere.

const CLAUDE =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/8.19396.0 Chrome/156.0.8078.100 Safari/537.36'
const shots = process.env.RAIL_SHOTS

function seed(page: Page, railSide?: string) {
  return page.addInitScript((side) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
          ...(side ? { railSide: side } : {}),
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  }, railSide)
}

async function railBox(page: Page) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const rail = page.locator('.rail')
  await expect(rail).toBeVisible()
  const box = (await rail.boundingBox())!
  const width = page.viewportSize()!.width
  return { left: box.x, right: width - (box.x + box.width) }
}

test.describe('inside Claude', () => {
  test.use({ userAgent: CLAUDE })

  test('Auto puts the rail on the right, its cards open to its left', async ({ page }) => {
    await seed(page)
    const r = await railBox(page)
    expect(r.right).toBeLessThan(20)
    expect(await page.evaluate(() => document.documentElement.dataset.rail)).toBe('right')
    if (shots) await page.screenshot({ path: `${shots}/1-write-in-claude.png` })
    await page.getByTestId('account-button').click()
    const menu = page.getByTestId('account-menu')
    await expect(menu).toBeVisible()
    const m = (await menu.boundingBox())!
    const rail = (await page.locator('.rail').boundingBox())!
    expect(m.x + m.width).toBeLessThanOrEqual(rail.x + 1)
    if (shots) {
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${shots}/2-account-menu-in-claude.png` })
    }
    await page.keyboard.press('Escape')
    await page.goto('/#/')
    await expect(page.locator('.account-foot')).toBeVisible()
    const foot = (await page.locator('.account-foot').boundingBox())!
    expect(foot.x).toBeGreaterThan(page.viewportSize()!.width / 2)
    if (shots) await page.screenshot({ path: `${shots}/3-home-in-claude.png` })
  })

  test('Left keeps the rail on the left, even in Claude', async ({ page }) => {
    await seed(page, 'left')
    const r = await railBox(page)
    expect(r.left).toBeLessThan(20)
  })
})

test('Auto keeps the rail on the left in a plain browser; Right moves it', async ({ page }) => {
  await seed(page)
  expect((await railBox(page)).left).toBeLessThan(20)
  if (shots) await page.screenshot({ path: `${shots}/0-write-plain-browser.png` })
  await page.goto('/#/settings/appearance')
  await page.getByTestId('rail-side').filter({ hasText: 'Right' }).click()
  if (shots) await page.screenshot({ path: `${shots}/4-setting.png` })
  expect((await railBox(page)).right).toBeLessThan(20)
})
