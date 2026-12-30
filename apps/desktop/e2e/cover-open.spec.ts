import { expect, test, type Page } from '@playwright/test'

// Home's books: near, a cover lifts and opens a crack on its spine; clicked, it swings open and its
// page grows into Write's sheet; back on Home it shuts on the shelf. A series fans out when near.
// With reduced motion, nothing moves and the book opens at once.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

async function book(page: Page, title: string) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await expect(titlePage.getByLabel('Title')).toBeFocused()
  await page.keyboard.type(title)
  await titlePage.getByLabel('Title').press('Enter')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  await page.goto('/#/')
}

const shelf = (page: Page, title: string) =>
  page.locator('.projects').getByRole('button', { name: `Open ${title}` })
// The lid's swing on its spine in degrees (0 is shut), and how far it sits in front of the pages.
const pose = (page: Page, title: string) =>
  shelf(page, title).evaluate((e) => {
    const m = (q: string) => new DOMMatrix(getComputedStyle(e.querySelector(q)!).transform)
    const lid = m('.lid')
    return {
      angle: Math.round((Math.atan2(-lid.m13, lid.m11) * 180) / Math.PI) + 0,
      ahead: lid.m43 - m('.pages').m43,
    }
  })

type Watched = Window & { margins?: [left: number, right: number][] }
/**
 * Keeps the flying page's margins at each frame, until it fades onto Write's sheet. Read from its
 * style, in fractions of a pixel: it settles through them, and whole pixels (`offsetLeft`) round
 * each side on its own, one apart.
 */
const watchMargins = (page: Page) =>
  page.evaluate(() => {
    const margins: [number, number][] = ((window as Watched).margins = [])
    const look = () => {
      const e = document.querySelector<HTMLElement>('.book-open-page')
      if (e && e.style.opacity !== '0') {
        const { left, width } = getComputedStyle(e)
        margins.push([parseFloat(left), innerWidth - parseFloat(left) - parseFloat(width)])
      } else if (margins.length) return
      requestAnimationFrame(look)
    }
    look()
  })

test('a cover opens a crack when near and swings open into Write', async ({ page }) => {
  await book(page, 'Paper Lanterns')
  const cover = shelf(page, 'Paper Lanterns')
  expect(await pose(page, 'Paper Lanterns')).toEqual({ angle: 0, ahead: 2 })
  await cover.hover()
  await expect.poll(async () => (await pose(page, 'Paper Lanterns')).angle).toBe(-34)
  // Shut again, it stays in front of the title page: never level with it, where WebKit sometimes
  // drew the page over the cover for a frame.
  await page.mouse.move(0, 0)
  await expect.poll(() => pose(page, 'Paper Lanterns')).toEqual({ angle: 0, ahead: 2 })
  await watchMargins(page)
  await cover.click()
  await expect(cover.locator('.cover')).toHaveClass(/opening/)
  await expect(page.locator('.book-open-page')).toBeVisible()
  await expect(page).toHaveURL(/\/write/)
  await expect(page.locator('.book-open-page')).toHaveCount(0)
  // In flight the page keeps the rail's margin on the right too: centred on the desk.
  const margins = await page.evaluate(() => (window as Watched).margins!)
  expect(margins.length).toBeGreaterThan(0)
  expect(margins.filter(([left, right]) => Math.abs(left - right) > 0.5)).toEqual([])
  await expect(page.locator('.write')).toBeVisible()
  // Back on Home, the book that was opened shuts on the shelf.
  await page.goto('/#/')
  await expect(shelf(page, 'Paper Lanterns').locator('.cover')).toHaveClass(/closing/)
  await expect(shelf(page, 'Paper Lanterns').locator('.cover')).not.toHaveClass(/closing/)
})

test('Home does not show again while Write is slow to arrive', async ({ page }) => {
  await page.goto('/#/')
  // Write's code on a slow network: the page gives up waiting in flight, the desk stays over Home.
  await page.route(/ProjectView.*\.js$/, async (r) => {
    await new Promise((x) => setTimeout(x, 3500))
    await r.continue()
  })
  const cover = page.locator('.projects').getByRole('button', { name: /^Open The Long/ })
  await expect(cover).toBeVisible()
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { seen: string[] }).seen = seen
    let flying = false
    const tick = () => {
      const veil = document.querySelector('.book-open-veil')
      if (veil) flying = true
      else if (flying && document.querySelector('div.home')) seen.push(location.hash)
      if (!flying || !document.querySelector('.write')) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await cover.click()
  await expect(page.locator('.write')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.book-open-veil')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([])
})

test('a series fans out when near, within its own room', async ({ page }) => {
  await page.goto('/#/')
  const stack = page.locator('.projects .stack')
  const front = stack.locator('.leaf').first()
  const at = await front.boundingBox()
  await stack.hover({ position: { x: 10, y: 120 } })
  await expect.poll(async () => (await front.boundingBox())!.x).toBeLessThan(at!.x - 8)
  // Fanned, no cover reaches past the gap to the next card.
  const room = (await stack.boundingBox())!
  for (const leaf of await stack.locator('.leaf').all()) {
    const b = (await leaf.boundingBox())!
    expect(b.x).toBeGreaterThan(room.x - 24)
    expect(b.x + b.width).toBeLessThan(room.x + room.width + 24)
  }
})

test('a series unfolds into its books and folds back', async ({ page }) => {
  await page.goto('/#/')
  const tide = page.getByTestId('series-The Tide Keepers')
  const stack = (await tide.boundingBox())!
  await tide.locator('.stack').click()
  await expect(page).not.toHaveURL(/#\/p\//)
  await expect(tide.getByRole('button', { name: /^Open / })).toHaveCount(3)
  await expect(tide.locator('.cover-btn').first()).toBeFocused()
  // The first book takes the stack's own place, and the series' name sits on its outline.
  await expect
    .poll(async () => {
      const b = (await tide.locator('.item').first().boundingBox())!
      return [Math.round(b.x - stack.x), Math.round(b.y - stack.y)]
    })
    .toEqual([0, 0])
  await expect(tide.locator('.band-head')).toContainText('The Tide Keepers')
  // It stays unfolded on coming back to Home.
  await page.reload()
  await expect(tide.getByRole('button', { name: /^Open / })).toHaveCount(3)
  await tide.getByRole('button', { name: 'Fold The Tide Keepers' }).click()
  await expect(tide.getByRole('button', { name: /^Open / })).toHaveCount(0)
  await expect(tide.locator('.stack')).toBeFocused()
})

test('with reduced motion the book opens at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await book(page, 'Still Pond')
  const cover = shelf(page, 'Still Pond')
  await cover.hover()
  expect((await pose(page, 'Still Pond')).angle).toBe(0)
  await cover.click()
  await expect(page).toHaveURL(/\/write/)
  await expect(page.locator('.book-open-page')).toHaveCount(0)
})
