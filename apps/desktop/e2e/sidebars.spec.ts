import { expect, test, type Locator, type Page } from '@playwright/test'
import { newInWorld } from './worldNew'

test.use({ viewport: { width: 1440, height: 1000 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const publish = (page: Page) => page.getByRole('navigation', { name: 'Publish' })
const world = (page: Page) => page.getByRole('navigation', { name: 'Entries' })
const outline = (page: Page) => page.getByTestId('world-outline')

/** How far a row's text starts from the sheet's left edge. */
const textEdge = (row: Locator) =>
  row.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return Math.round(
      range.getBoundingClientRect().left -
        el.closest('section.sheet')!.getBoundingClientRect().left,
    )
  })

/** A row's background over the sheet, as one brightness from 0 to 255. */
const brightness = (row: Locator) =>
  row.evaluate((el) => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, 1, 1)
    c.fillStyle = getComputedStyle(el).backgroundColor
    c.fillRect(0, 0, 1, 1)
    return c.getImageData(0, 0, 1, 1).data[0]!
  })

test('side lists start on one line in every lens', async ({ page }) => {
  await page.goto('/#/p/sample/publish')
  expect(await textEdge(publish(page).getByRole('link', { name: 'Cover' }))).toBe(20)
  await page.goto('/#/p/sample/world')
  expect(await textEdge(world(page).getByRole('link', { name: 'Checks' }))).toBe(20)
})

test('a selected row reads stronger than a hovered one, in pages and in material', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish')
  const details = publish(page).getByRole('link', { name: 'Details' })
  const cover = publish(page).getByRole('link', { name: 'Cover' })
  await expect(details).toHaveAttribute('aria-current', 'page')
  await cover.hover()
  await expect.poll(() => brightness(cover)).toBeLessThan(255)
  expect(await brightness(details)).toBeLessThan(await brightness(cover))

  await page.goto('/#/p/sample/world')
  const open = world(page).locator('a[aria-current="page"]').first()
  const continuity = world(page).getByRole('link', { name: 'Checks' })
  await continuity.hover()
  await expect.poll(() => brightness(continuity)).toBeLessThan(255)
  expect(await brightness(open)).toBeLessThan(await brightness(continuity))
})

test('rows have one height per family, and the group title is the only strong thing', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish')
  const cover = publish(page).getByRole('link', { name: 'Cover' })
  expect((await cover.boundingBox())!.height).toBe(32)
  const details = publish(page).getByRole('link', { name: 'Details' })
  await expect(details).toHaveCSS('font-weight', '400')
  await expect(publish(page).getByText('Project', { exact: true })).toHaveCSS('font-weight', '600')
  await expect(publish(page).getByText('Shared with co-authors')).toBeVisible()
  // The hint sits right under its title.
  const title = await publish(page).getByText('Project', { exact: true }).boundingBox()
  const hint = await publish(page).getByText('Shared with co-authors').boundingBox()
  expect(hint!.y - (title!.y + title!.height)).toBeLessThanOrEqual(2)

  await page.goto('/#/p/sample/world')
  const continuity = world(page).getByRole('link', { name: 'Checks' })
  expect((await continuity.boundingBox())!.height).toBe(28)
})

test('the World outline rows and New span the column, at any width the grip gives it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  const home = page.getByTestId('world-home-row')
  const nw = page.getByTestId('world-new-bar')
  const col = page.getByTestId('world-outline-grip').locator('..')
  const width = async (l: Locator) => (await l.boundingBox())!.width
  // The column keeps 12px clear for its edge; everything else is the rows'.
  const fits = async () => {
    const room = (await width(col)) - 12
    expect(Math.abs((await width(home)) - room)).toBeLessThanOrEqual(1)
    expect(Math.abs((await width(nw)) - room)).toBeLessThanOrEqual(1)
  }
  await fits()
  const grip = await page.getByTestId('world-outline-grip').boundingBox()
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip!.x + grip!.width / 2 + 140, grip!.y + grip!.height / 2, { steps: 6 })
  await page.mouse.up()
  expect(await width(col)).toBeGreaterThan(330)
  await fits()
})

test('an empty folder stays a folder, Media folds, and the style sheet joins the fixed pages', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  const media = outline(page).getByRole('region', { name: 'Media' })
  const boards = media.getByRole('link')
  await expect(boards.first()).toBeVisible()
  const shown = await boards.count()
  await media.getByRole('button', { name: /^Media/ }).click()
  await expect(boards).toHaveCount(0)
  await media.getByRole('button', { name: /^Media/ }).click()
  await expect(boards).toHaveCount(shown)

  const links = outline(page).locator('.views a')
  await expect(links.last()).toContainText('Style sheet')
  // A folder with nothing in it keeps its icon and its arrow, and shows no zero.
  await newInWorld(page, 'New folder')
  await page.getByRole('textbox').last().fill('Empty shelf')
  await page.keyboard.press('Enter')
  const empty = outline(page).getByRole('region', { name: 'Empty shelf' })
  await expect(empty.getByTestId('outline-fold').locator('svg.kind-icon')).toBeVisible()
  await empty.getByTestId('outline-folder').hover()
  await expect(empty.getByTestId('outline-fold').locator('svg.chev')).toBeVisible()
  await expect(empty.getByTestId('outline-folder')).toHaveText('Empty shelf')
})

test('Write keeps its ticks at rest and opens into the rows of the World outline', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  const toc = page.getByRole('navigation', { name: 'Outline' })
  const current = toc.locator('a[aria-current="page"]')
  await expect(current).toBeVisible()
  // A scene's: the title page's double rule stands taller.
  const other = toc.locator('a.tk:not([aria-current]):not(.title-tk)').first()
  await expect.poll(async () => (await other.boundingBox())!.height).toBe(11)
  await toc.hover()
  await expect.poll(async () => (await other.boundingBox())!.height).toBe(28)
  await expect.poll(async () => (await current.boundingBox())!.height).toBe(28)
})

test('arrows move along a list, with one tab stop, and Right and Left fold', async ({ page }) => {
  await page.goto('/#/p/sample/publish')
  const nav = publish(page)
  await expect(nav.locator('a[tabindex="0"]')).toHaveCount(1)
  await expect(nav.locator('a[tabindex="0"]')).toHaveText('Details')
  await nav.getByRole('link', { name: 'Details' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(nav.getByRole('link', { name: 'Cover' })).toBeFocused()
  // End goes to the last row: Trash, under Storage (docs/trash.md).
  await page.keyboard.press('End')
  await expect(nav.getByRole('link', { name: 'Trash' })).toBeFocused()
  await page.keyboard.press('Home')
  await expect(nav.getByRole('link', { name: 'Details' })).toBeFocused()

  await page.goto('/#/p/sample/world')
  const characters = outline(page).getByRole('region', { name: 'Characters' })
  // The folder's row opens its page; its icon folds it, and so do Right and Left on the row.
  const row = characters.getByTestId('outline-folder')
  const fold = characters.getByTestId('outline-fold')
  const entries = characters.getByRole('link').and(page.locator('.nav-row'))
  await expect(entries.first()).toBeVisible()
  await row.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(entries).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(entries.first()).toBeFocused()
})

test('a short window keeps the current scene in the outline as it opens and closes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 420 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0401')
  const toc = page.getByRole('navigation', { name: 'Outline' })
  const current = toc.locator('a[aria-current="page"]')
  await expect(current).toBeVisible()
  const inView = async () => {
    const [b, r] = [await toc.boundingBox(), await current.boundingBox()]
    return r!.y >= b!.y - 1 && r!.y + r!.height <= b!.y + b!.height + 1
  }
  await toc.hover()
  await expect.poll(inView).toBe(true)
  await page.mouse.move(800, 200)
  await expect.poll(inView).toBe(true)
})

test.describe('short of room', () => {
  test.use({ viewport: { width: 390, height: 800 } })

  test('on a phone You and Publish show the list, then the page, then back', async ({ page }) => {
    await page.goto('/#/p/sample/publish')
    await expect(publish(page).getByRole('link', { name: 'Details' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Back to the list' })).toHaveCount(0)
    const row = publish(page).getByRole('link', { name: 'Cover' })
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await row.click()
    await expect(publish(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Back to the list' }).click()
    await expect(publish(page).getByRole('link', { name: 'Cover' })).toBeVisible()

    await page.getByTestId('phone-back').click()
    await page.getByRole('button', { name: 'Account and settings' }).click()
    await page.getByTestId('account-all').click()
    const you = page.getByRole('dialog', { name: 'You' })
    const list = you.getByRole('navigation', { name: 'You' })
    await list.getByRole('link', { name: 'Appearance' }).click()
    await expect(list).toHaveCount(0)
    await expect(you.getByRole('heading', { name: 'Appearance' })).toBeVisible()
    await you.getByRole('button', { name: 'Back to the list' }).click()
    await expect(list.getByRole('link', { name: 'Appearance' })).toBeVisible()
  })

  test('a link to a page opens that page, and the phone can still go back', async ({ page }) => {
    await page.goto('/#/p/sample/publish?section=cover')
    await expect(publish(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Back to the list' })).toBeVisible()
  })
})

test('the Publish list resizes from its grip and starts at the top, under no header band', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish')
  const list = publish(page)
  const sheet = page.locator('section.sheet')
  const top = async () => Math.round((await list.boundingBox())!.y - (await sheet.boundingBox())!.y)
  expect(await top()).toBeLessThan(12)
  const before = (await list.boundingBox())!.width
  const grip = page.getByTestId('publish-list-grip')
  const g = (await grip.boundingBox())!
  await page.mouse.move(g.x + g.width / 2, 450)
  await page.mouse.down()
  await page.mouse.move(g.x + g.width / 2 + 80, 450, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => (await list.boundingBox())!.width).toBeGreaterThan(before + 60)
  // Preview and Export EPUB still float in the corner.
  await expect(page.getByTestId('export')).toBeVisible()
})
