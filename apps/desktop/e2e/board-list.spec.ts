import { expect, test, type Page } from '@playwright/test'

// List mode (docs/board, "List"): the outline as a table that is edited in place, moved like the
// cards, folded, sorted, and shown by the columns of the card face.

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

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

async function openList(page: Page) {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.getByRole('grid')).toBeVisible()
}
const row = (page: Page, title: string) =>
  page.locator('tr[data-scene]').filter({ has: page.locator('.name', { hasText: title }) })
const cell = (page: Page, title: string, col: string) =>
  row(page, title).locator(`td[data-col="${col}"]`)
const titles = (page: Page) => page.locator('tr[data-scene] td[data-col="title"] .name')
const chapter = (page: Page, name: string) =>
  page.locator('tbody').filter({ has: page.locator('tr.chapter', { hasText: name }) })

test('a chapter says once what its scenes share, and its scenes say only what differs', async ({
  page,
}) => {
  await openList(page)
  const head = page.locator('tr.chapter', { hasText: 'Chapter 1' })
  await expect(head).toContainText('2 scenes')
  await expect(head).toContainText('First draft')
  await expect(head.getByTestId('list-chapter-words')).toHaveText('69')
  // The status the chapter's heading says is quiet on its scenes.
  await expect(cell(page, 'Salt Flats', 'status').locator('.chip')).toHaveClass(/same/)
  await expect(cell(page, 'Low Tide', 'status').locator('.chip')).not.toHaveClass(/same/)
  await expect(page.getByTestId('list-total')).toHaveText('9 scenes')
})

test('a cell is edited by keyboard, and Enter goes on to the scene below', async ({ page }) => {
  await openList(page)
  await cell(page, 'Salt Flats', 'status').click()
  await page.keyboard.press('Enter')
  const editor = page.getByTestId('list-editor')
  await editor.locator('[data-option="Revised"]').click()
  await expect(editor).toHaveCount(0)
  await expect(cell(page, 'Salt Flats', 'status')).toContainText('Revised')
  await expect(cell(page, 'The Ferry', 'status')).toBeFocused()
  // Typing in a description starts it over with what was typed.
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('Rousse stays')
  await page.keyboard.press('Enter')
  await expect(cell(page, 'The Ferry', 'synopsis')).toHaveText('Rousse stays')
  // Escape drops what was typed.
  await cell(page, 'The Ferry', 'synopsis').click()
  await page.keyboard.type('Gone')
  await page.keyboard.press('Escape')
  await expect(cell(page, 'The Ferry', 'synopsis')).toHaveText('Rousse stays')
  // The title renames the scene.
  await cell(page, 'Rousse', 'title').click()
  await page.keyboard.press('F2')
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.type('The Captain')
  await page.keyboard.press('Enter')
  await expect(titles(page).nth(2)).toHaveText('The Captain')
})

test('several scenes chosen take one edit, and one Undo takes it back', async ({ page }) => {
  await openList(page)
  await cell(page, 'Rousse', 'status').click()
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(page.locator('tr[aria-selected="true"]')).toHaveCount(3)
  await expect(page.getByTestId('board-chosen')).toContainText('3 scenes')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('list-editor')).toContainText('Changes 3 scenes')
  await page.getByTestId('list-editor').locator('[data-option="Final"]').click()
  for (const t of ['Rousse', 'Night Crossing', 'The Letter'])
    await expect(cell(page, t, 'status')).toContainText('Final')
  await page.keyboard.press('Escape')
  await page.keyboard.press(`${mod}+z`)
  await expect(cell(page, 'Night Crossing', 'status')).not.toContainText('Final')
})

test('a row drags like a card: the card in hand, the gap, the words each chapter would hold', async ({
  page,
}) => {
  await openList(page)
  const from = (await cell(page, 'The Ferry', 'title').boundingBox())!
  const night = (await row(page, 'Night Crossing').boundingBox())!
  await page.mouse.move(from.x + 30, from.y + 10)
  await page.mouse.down()
  await page.mouse.move(from.x + 40, from.y + 14)
  await page.mouse.move(from.x + 60, night.y + night.height * 0.75)
  await page.mouse.move(from.x + 62, night.y + night.height * 0.75 + 1)
  await expect(page.getByTestId('board-carry')).toContainText('Lands as 4 in Chapter 2')
  await expect(page.locator('tr.gap')).toHaveAttribute('data-scene', 'SAMPLE0102')
  await expect(chapter(page, 'Chapter 1').getByTestId('list-chapter-words')).toContainText('−23')
  await expect(chapter(page, 'Chapter 2').getByTestId('list-chapter-words')).toContainText('+23')
  await page.mouse.up()
  await expect(page.getByTestId('board-carry')).toHaveCount(0)
  await expect(titles(page)).toHaveText([
    'Salt Flats',
    'Rousse',
    'Night Crossing',
    'The Ferry',
    'The Letter',
    'The Harbour',
    'What Joss Kept',
    'Low Tide',
    'The Wreck',
  ])
  await expect(page.locator('tr.gap, tr.arriving')).toHaveCount(0)
})

test('Alt and the arrows move a scene across chapters', async ({ page }) => {
  await openList(page)
  await cell(page, 'The Ferry', 'title').click()
  await page.keyboard.down('Alt')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.up('Alt')
  await expect(titles(page).nth(1)).toHaveText('Rousse')
  await expect(titles(page).nth(2)).toHaveText('The Ferry')
  await expect(cell(page, 'The Ferry', 'title')).toBeFocused()
  await page.keyboard.press(`${mod}+z`)
  await expect(titles(page).nth(1)).toHaveText('The Ferry')
})

test('a rating fills by typing figures down the column, and sorts', async ({ page }) => {
  await openList(page)
  await page.getByTestId('cards-menu').click()
  await page.getByTestId('add-story-fields').click()
  // The menu gives the keyboard back to its button as it closes: the figures go to the table after.
  await expect(page.getByTestId('cards-menu')).toBeFocused()
  const first = row(page, 'Salt Flats').locator('[data-cell="tension"]')
  await first.click()
  for (const k of ['3', '7', '5']) await page.keyboard.press(k)
  await expect(first.locator('[role="meter"]')).toHaveAttribute('aria-valuenow', '3')
  await expect(row(page, 'Rousse').locator('[data-cell="tension"] [role="meter"]')).toHaveAttribute(
    'aria-valuenow',
    '5',
  )
  await expect(page.getByTestId('list-pace').first()).toBeVisible()
  // Sorted high to low, the scenes without a value last; Book order puts them back.
  await page.locator('th[data-col="field:tension"] .th').click()
  await expect(page.getByTestId('list-sorted')).toContainText('Sorted by Tension, high to low')
  await expect(titles(page).first()).toHaveText('The Ferry')
  await expect(titles(page).nth(2)).toHaveText('Salt Flats')
  await expect(page.locator('tr.chapter')).toHaveCount(0)
  await page.getByRole('button', { name: 'Book order' }).click()
  await expect(titles(page).first()).toHaveText('Salt Flats')
})

test('a chapter folds, and a new scene is typed in at its foot, then its description', async ({
  page,
}) => {
  await openList(page)
  await page.getByRole('button', { name: 'Fold Chapter 1' }).click()
  await expect(page.locator('tr[data-scene]')).toHaveCount(7)
  await page.getByRole('button', { name: 'Open Chapter 1' }).click()
  await expect(page.locator('tr[data-scene]')).toHaveCount(9)
  await chapter(page, 'Chapter 2').getByTestId('list-add').click()
  const composer = page.getByTestId('list-composer')
  await composer.fill('The Gull')
  await composer.press('Tab')
  await expect(page.getByTestId('list-editor')).toBeVisible()
  await page.keyboard.type('A gull follows the ferry.')
  await page.keyboard.press('Enter')
  await expect(cell(page, 'The Gull', 'synopsis')).toHaveText('A gull follows the ferry.')
  await expect(chapter(page, 'Chapter 2').locator('tr.chapter')).toContainText('4 scenes')
})

test('the columns follow the face, and a column can be hidden and brought back', async ({
  page,
}) => {
  await openList(page)
  await page.getByTestId('cards-menu').click()
  await page.locator('[data-face="continuity"]').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('thead th[data-col]')).toHaveText([
    '#',
    'Title',
    'Story time',
    'Place',
    'POV',
    'In the scene',
  ])
  await page.locator('th[data-col="place"]').click({ button: 'right' })
  await page.getByTestId('column-hide').click()
  await expect(page.locator('th[data-col="place"]')).toHaveCount(0)
  await page.getByTestId('list-columns').click()
  await page.locator('[data-pick="place"]').click()
  await expect(page.locator('th[data-col="place"]')).toHaveCount(1)
  await page.getByTestId('list-columns-reset').click()
  await expect(page.locator('thead th[data-col]')).toHaveCount(6)
})

test('columns fit their content on opening, and keep the width they are dragged to', async ({
  page,
}) => {
  await openList(page)
  const head = page.locator('thead th[data-col="title"]')
  const width = async () => (await head.boundingBox())!.width
  // Fitted: every scene title holds on one line, and no chapter name ends in an ellipsis.
  for (const name of await titles(page).all()) {
    expect((await name.boundingBox())!.height).toBeLessThan(30)
  }
  for (const c of await page.locator('tr.chapter .ctitle').all()) {
    expect(await c.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  // Nothing runs under the next column: each cell starts where its heading starts.
  const synopsisHead = (await page.locator('thead th[data-col="synopsis"]').boundingBox())!
  const synopsisCell = (await cell(page, 'Salt Flats', 'synopsis').boundingBox())!
  expect(Math.abs(synopsisCell.x - synopsisHead.x)).toBeLessThan(1)

  const fitted = await width()
  const grip = head.getByTestId('list-column-grip')
  const box = (await grip.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect.poll(width).toBeGreaterThan(fitted + 70)
  const dragged = await width()

  // Kept for the book on this device.
  await page.reload()
  await openList(page)
  await expect.poll(width).toBeCloseTo(dragged, 0)

  // Double-clicking the edge lets the column fit its content again.
  await head.getByTestId('list-column-grip').dblclick()
  await expect.poll(width).toBeCloseTo(fitted, 0)
})
