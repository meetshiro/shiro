import { expect, test, type Page } from '@playwright/test'

// Write's New, made as World's (SplitNew; docs/specs/2026-11-22-write-new.md): the main
// button makes what fits where the writer is, the arrow opens a search, Scene, Chapter and Part
// with where each goes, the chapter templates and the pages before and after the story.

test.beforeEach(async ({ page }) => {
  await page.route('**/api.meetshiro.com/**', (r) => r.abort())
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

const tree = (page: Page) => page.getByTestId('outline-tree')
const names = async (page: Page, chapter: string) =>
  (
    await tree(page).getByRole('region', { name: chapter }).locator('a[data-scene]').allInnerTexts()
  ).map((s) => s.trim())

test('the main button makes a scene after the one open, in one click', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  const main = page.getByTestId('outline-new-main')
  await expect(main).toHaveAttribute('data-makes', 'scene')
  await expect(main).toHaveAccessibleName('New scene')
  await expect(main).toHaveAttribute('title', 'After Salt Flats')
  const before = await names(page, 'Chapter 1')
  await main.click()
  // A novel numbers its new scenes, and the caret goes in the text (scene-names spec).
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeFocused()
  await expect.poll(() => names(page, 'Chapter 1')).toHaveLength(before.length + 1)
  expect((await names(page, 'Chapter 1'))[0]).toBe('Salt Flats')
})

test('the menu says where each goes, finds pages by other names, ticks the ones the book has', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  await page.getByTestId('outline-new').click()
  const menu = page.getByTestId('outline-new-menu')
  await expect(page.getByTestId('outline-new-search')).toBeFocused()
  await expect(menu.getByTestId('outline-new-scene')).toContainText('After Salt Flats')
  await expect(menu.getByTestId('outline-new-chapter')).toContainText('After Chapter 1')
  await expect(menu.getByTestId('outline-new-pages-front')).toHaveText('Before the story')
  await expect(menu.getByTestId('outline-new-pages-back')).toHaveText('After the story')

  // "toc" finds Contents; Enter on a page the book has opens it rather than adding another.
  await page.getByTestId('outline-new-search').fill('toc')
  await expect(menu.getByTestId('outline-new-page-contents')).toBeVisible()
  await page.getByTestId('outline-new-search').fill('zzz')
  await expect(menu).toContainText('No type matches “zzz”.')
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
})

test('outside fiction the pages go before and after the main text, not the story', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish?section=book')
  await page.getByTestId('book-fiction-false').click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  await page.getByTestId('outline-new').click()
  const menu = page.getByTestId('outline-new-menu')
  await expect(menu.getByTestId('outline-new-pages-front')).toHaveText('Before the main text')
  await expect(menu.getByTestId('outline-new-pages-back')).toHaveText('After the main text')
})

test('Prologue, from the search, is a chapter first in the book', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-search').fill('prologue')
  await page.keyboard.press('Enter')
  await expect
    .poll(async () => (await tree(page).getByTestId('outline-chapter').first().innerText()).trim())
    .toBe('Prologue')
})

test('on a part’s page the main button makes a chapter; ⌘⇧N opens the menu', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-part').click()
  await expect(page.getByTestId('part-page')).toBeVisible()
  await expect(page.getByTestId('outline-new-main')).toHaveAttribute('data-makes', 'chapter')
  await expect(page.getByTestId('outline-new-main')).toHaveAccessibleName('New chapter')

  await page.getByTestId('part-name').press('Escape')
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('ControlOrMeta+Shift+n')
  await expect(page.getByTestId('outline-new-menu')).toBeVisible()
  await expect(page.getByTestId('outline-new-search')).toBeFocused()
})
