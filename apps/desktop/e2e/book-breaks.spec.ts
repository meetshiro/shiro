import { expect, test, type Page } from '@playwright/test'

// The whole book shows each chapter and part where it starts, as a printed book does: a part is a
// page of its own, a chapter opens lower on its page, both above their first scene's title.

const chapters = (page: Page) => page.locator('.scene-editor [data-testid="chapter-heading"]')
const parts = (page: Page) => page.locator('.scene-editor [data-testid="part-heading"]')

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ editor: { view: 'book', viewChosen: true, outline: 'tree' } }),
    )
    sessionStorage.setItem('seeded', '1')
  })
})

test('each chapter heads its first scene in the whole book, and renames there', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByTestId('book-title-page')).toBeVisible()
  await expect(chapters(page)).toHaveCount(4)
  await expect(chapters(page).nth(0)).toHaveValue('Chapter 1')
  await expect(chapters(page).nth(2)).toHaveValue('Chapter 3')

  // Above the scene's own title, in its section, and taking room of its own.
  const harbour = page.locator('section.scene-section[data-scene="SAMPLE0301"]')
  const head = harbour.locator('.chapter-break')
  await expect(head.getByTestId('chapter-heading')).toHaveValue('Chapter 3')
  const box = (await head.boundingBox())!
  const title = (await harbour.locator('.scene-heading').boundingBox())!
  expect(box.y + box.height).toBeLessThan(title.y)
  expect(box.height).toBeGreaterThan(120)

  // Named by the writer: the number goes over the name.
  const second = chapters(page).nth(1)
  await second.fill('The crossing')
  await second.press('Enter')
  await expect(page.locator('.chapter-break').nth(1).locator('.break-label')).toHaveText(
    'Chapter 2',
  )
  await expect(page.getByTestId('outline-chapter').filter({ hasText: 'The crossing' })).toHaveCount(
    1,
  )
})

test('a new part is a page of its own above its first chapter', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await expect(chapters(page)).toHaveCount(4)
  // The book's first part takes its chapters in: its page comes before the first of them, and its
  // name there is selected to be named, the book still one text.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-part').click()
  await expect(parts(page)).toHaveCount(1)
  await expect(parts(page)).toHaveValue('Part 1')
  await expect(parts(page)).toBeFocused()
  await expect(chapters(page)).toHaveCount(4)
  const part = page.locator('.part-break')
  const chapter = page.locator('.part-break + .chapter-break')
  await expect(chapter).toHaveCount(1)
  await expect(chapter.getByTestId('chapter-heading')).toHaveValue('Chapter 1')
  const p = (await part.boundingBox())!
  expect(p.height).toBeGreaterThan(400)
})
