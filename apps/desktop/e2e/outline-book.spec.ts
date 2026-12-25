import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true, outline: 'tree' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('the Write outline is headed by the book name, set like the World bookmarks heading', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  // A bookmark, so the World's BOOKMARKS heading shows.
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('bookmark').click()
  await page.keyboard.press('Escape')
  const book = page.getByTestId('outline-tree').getByTestId('outline-book')
  await expect(book).toBeVisible()
  await expect(book).not.toHaveText('')
  const look = (el: Element) => {
    const s = getComputedStyle(el)
    return [s.font, s.letterSpacing, s.textTransform, s.color].join('|')
  }
  const bookLook = await book.evaluate(look)

  await page.goto('/#/p/sample/world')
  const bookmarks = page.getByTestId('bookmarks').locator('h3')
  await expect(bookmarks).toBeVisible()
  expect(await bookmarks.evaluate(look)).toBe(bookLook)
})

test("the Board and Write are headed by the book name in the same place, at the cards' edge", async ({
  page,
}) => {
  const look = (el: Element) => {
    const r = document.createRange()
    r.selectNodeContents(el)
    const box = r.getBoundingClientRect()
    const s = getComputedStyle(el)
    return [box.left, box.top, s.font, s.letterSpacing, s.textTransform, s.color].join('|')
  }
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = page.getByTestId('outline-tree').getByTestId('outline-book')
  await expect(outline).toBeVisible()
  const writeLook = await outline.evaluate(look)
  const name = (await outline.textContent())?.trim() ?? ''

  await page.goto('/#/p/sample/board')
  const board = page.locator('.sheet-header').getByTestId('book-title')
  await expect(board).toHaveText(name)
  expect(await board.evaluate(look)).toBe(writeLook)
  // Its text starts at the cards' left edge.
  const boardLeft = await board.evaluate((el) => {
    const r = document.createRange()
    r.selectNodeContents(el)
    return r.getBoundingClientRect().left
  })
  const card = await page.locator('.card').first().boundingBox()
  // Home's house comes first, at the cards' left edge, and the name follows it.
  const house = await page
    .locator('.sheet-header')
    .getByTestId('home-crumb')
    .locator('svg')
    .boundingBox()
  expect(Math.round(house?.x ?? -1)).toBe(Math.round(card?.x ?? -2))
  expect(boardLeft).toBeGreaterThan((house?.x ?? 0) + (house?.width ?? 0))
})

test('the way back to Home: a house before the book name, and the seal says where it goes', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const hint = page.getByTestId('rail-home-hint')
  await expect(hint).toHaveCSS('opacity', '0')
  await page.getByTestId('rail-home').hover()
  await expect(hint).toHaveCSS('opacity', '1')
  await expect(hint).toHaveText('Back to Home')
  await expect(page.getByTestId('rail-home')).toHaveAccessibleName('Back to Home')

  await page.getByTestId('outline-tree').getByTestId('home-crumb').click()
  await expect(page).toHaveURL(/#\/$/)

  // Publish's list is headed by the book's name, with the house before it too.
  await page.goto('/#/p/sample/publish')
  await page.getByRole('navigation', { name: 'Publish' }).getByTestId('home-crumb').click()
  await expect(page).toHaveURL(/#\/$/)
})

test("the outline's top fade starts under New, even before New has stuck to the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const tree = page.getByTestId('outline-tree')
  await expect(tree.getByTestId('outline-new-main')).toBeVisible()
  // A little, a little more, and past the book's name: New is whole in each, never in the fade.
  for (const top of [10, 25, 60]) {
    await tree.evaluate((el, top) => (el.scrollTop = top), top)
    await expect
      .poll(() =>
        tree.evaluate((el) => {
          const bar = el.querySelector('.new')!.getBoundingClientRect()
          const inset = parseFloat(getComputedStyle(el).getPropertyValue('--fade-inset'))
          return inset >= bar.bottom - el.getBoundingClientRect().top
        }),
      )
      .toBe(true)
  }
})
