import { expect, test, type Page } from '@playwright/test'
import { filterBy, filterMenu, showField } from './board'
import { pickOption, expectValue } from './select'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
// The lenses' keys: Control and a number on a Mac, Alt and a number elsewhere (Cmd+1 to 9 are tabs).
const lensKey = process.platform === 'darwin' ? 'Control' : 'Alt'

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

const column = (page: Page, name: string) =>
  page.getByRole('listitem', { name, exact: true }).locator('[data-scene]')
const card = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}\\.`) })

test('Board shows one column per chapter with its cards in order', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  // No breadcrumb: the tab and the columns already say what is open.
  await expect(page.getByRole('navigation', { name: 'Location' })).toHaveCount(0)
  await expect(column(page, 'Chapter 2')).toHaveCount(3)
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0101')
})

test('a card moves with the keyboard and the new order is kept', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const first = card(page, 'Salt Flats')
  await first.focus()
  await page.keyboard.press('Space')
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status').filter({ hasText: 'picked up' })).toBeAttached()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0102')
  await expect(column(page, 'Chapter 1').nth(1)).toHaveAttribute('data-scene', 'SAMPLE0101')
  // A move to the next chapter, then Escape on another pick-up leaves things as they were.
  await card(page, 'Salt Flats').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(column(page, 'Chapter 1')).toHaveCount(2)
  // The order survives leaving the Board and coming back.
  await page.keyboard.press(`${lensKey}+2`)
  await page.keyboard.press(`${lensKey}+1`)
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0102')
})

test('a card drags into another chapter', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'The Ferry').dragTo(card(page, 'Night Crossing'))
  await expect(column(page, 'Chapter 1')).toHaveCount(1)
  await expect(column(page, 'Chapter 2')).toHaveCount(4)
})

/** Holds a card and carries it to a point, in steps, so the Board sees the drag go. */
async function carry(page: Page, title: string, to: { x: number; y: number }) {
  const box = (await card(page, title).boundingBox())!
  await page.mouse.move(box.x + 40, box.y + 20)
  await page.mouse.down()
  // A small move starts the drag, then one move to the place and a nudge there (Playwright's drag,
  // like dragTo, carries a long move but drops a run of short ones).
  await page.mouse.move(box.x + 50, box.y + 24)
  await page.mouse.move(to.x, to.y)
  await page.mouse.move(to.x + 2, to.y + 1)
}

test('a carried card shows where it lands and what its chapters would hold', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const night = (await card(page, 'Night Crossing').boundingBox())!
  await carry(page, 'The Ferry', { x: night.x + 80, y: night.y + 10 })
  // The card in hand, and a gap where it would land.
  await expect(page.getByTestId('board-carry')).toContainText('Lands as 3 in Chapter 2')
  await expect(page.locator('.slot.gap')).toHaveAttribute('data-scene', 'SAMPLE0102')
  // Its chapters' words, as they would be.
  const words = page.getByTestId('column-words')
  await expect(words.first()).toContainText('−23')
  await expect(words.nth(1)).toContainText('+23')
  // The cards it passes renumber: Rousse is 2 while The Ferry leaves Chapter 1.
  await expect(card(page, 'Rousse').getByTestId('card-number')).toHaveText('2')
  await page.mouse.up()
  await expect(page.getByTestId('board-carry')).toHaveCount(0)
  await expect(column(page, 'Chapter 2')).toHaveCount(4)
  await expect(column(page, 'Chapter 2').nth(1)).toHaveAttribute('data-scene', 'SAMPLE0102')
  // The Ferry (Day 1, morning) now follows Rousse (Day 1, noon): the note says the story's time
  // goes back, and takes the move back.
  await expect(
    page.getByText(
      'Story time goes back: “Rousse” (Day 1, noon) now comes before “The Ferry” (Day 1, morning).',
    ),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(column(page, 'Chapter 1')).toHaveCount(2)
})

test('a card let go on a chapter heading goes first, and a note says where', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const head = (await page
    .getByRole('listitem', { name: 'Chapter 3', exact: true })
    .locator('.colhead')
    .boundingBox())!
  await carry(page, 'The Letter', { x: head.x + 60, y: head.y + head.height / 2 })
  await expect(page.getByTestId('board-carry')).toContainText('Lands as 5 in Chapter 3')
  await page.mouse.up()
  await expect(column(page, 'Chapter 3').first()).toHaveAttribute('data-scene', 'SAMPLE0203')
  await expect(page.getByText('Moved “The Letter” to Chapter 3')).toBeVisible()
})

test('a card let go off the Board goes back where it was', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const rousse = (await card(page, 'Rousse').boundingBox())!
  await carry(page, 'The Ferry', { x: rousse.x + 80, y: rousse.y + rousse.height - 10 })
  await expect(column(page, 'Chapter 2')).toHaveCount(4)
  // Over the chat beside the Board, nothing takes it.
  await page.mouse.move(1300, 400, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByTestId('board-carry')).toHaveCount(0)
  await expect(column(page, 'Chapter 1')).toHaveCount(2)
  await expect(column(page, 'Chapter 1').nth(1)).toHaveAttribute('data-scene', 'SAMPLE0102')
  await expect(page.locator('.slot.gap, .slot.arriving')).toHaveCount(0)
})

test('Shift-click picks every card between, in the book’s order; Cmd-click picks one', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  const chosen = page.locator('[data-scene][aria-selected="true"]')
  await card(page, 'Salt Flats').click()
  await card(page, 'The Harbour').click({ modifiers: ['Shift'] })
  // From Chapter 1's first scene to Chapter 3's first: across the chapters in between.
  await expect(page.getByTestId('board-chosen')).toContainText('6 scenes')
  await expect(chosen.first()).toHaveAttribute('data-scene', 'SAMPLE0101')
  await expect(chosen.last()).toHaveAttribute('data-scene', 'SAMPLE0301')
  // Another Shift-click from the same card makes the range shorter.
  await card(page, 'The Letter').click({ modifiers: ['Shift'] })
  await expect(page.getByTestId('board-chosen')).toContainText('5 scenes')
  // Cmd (Ctrl) adds one card and keeps the others.
  await card(page, 'The Harbour').click({ modifiers: ['ControlOrMeta'] })
  await expect(page.getByTestId('board-chosen')).toContainText('6 scenes')
  await card(page, 'The Harbour').click({ modifiers: ['ControlOrMeta'] })
  await expect(page.getByTestId('board-chosen')).toContainText('5 scenes')
})

test('chosen cards travel together and one Undo takes them back', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').click({ modifiers: ['ControlOrMeta'] })
  await card(page, 'The Harbour').click({ modifiers: ['ControlOrMeta'] })
  const letter = (await card(page, 'The Letter').boundingBox())!
  await carry(page, 'Salt Flats', { x: letter.x + 80, y: letter.y + letter.height - 10 })
  await expect(page.getByTestId('board-carry')).toContainText('2 scenes land in Chapter 2')
  await page.mouse.up()
  await expect(column(page, 'Chapter 2')).toHaveCount(5)
  await expect(column(page, 'Chapter 2').nth(3)).toHaveAttribute('data-scene', 'SAMPLE0101')
  await expect(column(page, 'Chapter 2').nth(4)).toHaveAttribute('data-scene', 'SAMPLE0301')
  await expect(page.getByText('Moved 2 scenes to Chapter 2')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0101')
  await expect(column(page, 'Chapter 3').first()).toHaveAttribute('data-scene', 'SAMPLE0301')
})

test('the bar of picked cards moves, sets a status and trashes them, each with Undo', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Rousse').click({ modifiers: [mod] })
  await card(page, 'The Letter').click({ modifiers: [mod] })
  const bar = page.getByTestId('board-chosen')
  await expect(bar).toContainText('2 scenes')
  // A picked card carries a check in its bottom right corner.
  await expect(page.locator('.slot.chosen .chosen-check')).toHaveCount(2)
  // Analyze is Shiro's: its button carries the ensō.
  await expect(bar.getByTestId('chosen-analyze').locator('[data-ai-mark]')).toBeVisible()

  // Move to: both go to the end of Chapter 3, and one Undo brings them back.
  await bar.getByTestId('chosen-move').click()
  await page.getByRole('menuitem', { name: /Chapter 3/ }).click()
  await expect(column(page, 'Chapter 2')).toHaveCount(1)
  await expect(bar).toBeHidden()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(column(page, 'Chapter 2')).toHaveCount(3)

  // Status: every picked scene takes it.
  await card(page, 'Rousse').click({ modifiers: [mod] })
  await card(page, 'The Letter').click({ modifiers: [mod] })
  await bar.getByTestId('chosen-status').click()
  const option = page.getByTestId('chosen-status-option').last()
  const status = (await option.textContent())!.trim()
  await option.click()
  await expect(page.getByText(`2 scenes are now ${status}.`)).toBeVisible()

  // Delete moves them to the trash without asking; Undo puts them back.
  await card(page, 'Rousse').focus()
  await page.keyboard.press('Delete')
  await expect(column(page, 'Chapter 2')).toHaveCount(1)
  const trashed = page.getByRole('status').filter({ hasText: '2 scenes moved to the trash.' })
  await trashed.getByRole('button', { name: 'Undo' }).click()
  await expect(column(page, 'Chapter 2')).toHaveCount(3)

  // Escape clears the picks.
  await card(page, 'Rousse').click({ modifiers: [mod] })
  await card(page, 'The Letter').click({ modifiers: [mod] })
  await expect(bar).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(bar).toBeHidden()
})

test('picked cards merge into the first of them', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Rousse').click({ modifiers: ['ControlOrMeta'] })
  await card(page, 'The Letter').click({ modifiers: ['ControlOrMeta'] })
  await page.getByTestId('board-chosen').getByRole('button', { name: 'Merge' }).click()
  await expect(column(page, 'Chapter 2')).toHaveCount(2)
  await expect(column(page, 'Chapter 2').first()).toHaveAttribute('data-scene', 'SAMPLE0201')
  await expect(page.getByTestId('board-chosen')).toBeHidden()

  // From a card's menu, with the next scene in its chapter.
  await card(page, 'Salt Flats').hover()
  await page.getByRole('button', { name: 'Options for Salt Flats' }).click()
  await page.getByRole('menuitem', { name: 'Merge with next scene' }).click()
  await expect(column(page, 'Chapter 1')).toHaveCount(1)
  await card(page, 'Salt Flats').dblclick()
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText(
    'The ferry smelled of tar',
  )
})

test('Enter on a card opens it in Write', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'The Harbour').focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/write\?scene=SAMPLE0301/)
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Harbour')
})

test('filters narrow the Board and save as a collection', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await expect(card(page, 'Salt Flats')).toBeVisible()
  const all = await page.locator('[data-scene]').count()
  await (await filterBy(page, 'pov')).getByRole('menuitemcheckbox').first().click()
  await page.keyboard.press('Escape')
  await expect.poll(() => page.locator('[data-scene]').count()).toBeLessThan(all)
  const some = await page.locator('[data-scene]').count()
  expect(some).toBeLessThan(all)
  expect(some).toBeGreaterThan(0)
  await filterMenu(page)
  await page.getByRole('menuitem', { name: 'Save these filters as a collection' }).click()
  await page.getByRole('textbox', { name: 'Collection name' }).fill('One voice')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-filter="menu"]')).toHaveText(/One voice/)
  await expect(page.locator('[data-scene]')).toHaveCount(some)
  await filterMenu(page)
  await page.getByRole('menuitemcheckbox', { name: 'All scenes' }).click()
  await expect(page.locator('[data-scene]')).toHaveCount(all)
  await filterMenu(page)
  await page.getByRole('menuitemcheckbox', { name: 'One voice' }).click()
  await expect(page.locator('[data-scene]')).toHaveCount(some)
  await filterMenu(page)
  await page.getByRole('menuitem', { name: 'Delete One voice' }).click()
  await expect(page.locator('[data-scene]')).toHaveCount(all)
})

test('labels are added, renamed, recoloured, reordered and deleted from the Board', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  // The modal hides the table from the accessibility tree, so it is found by tag.
  const table = page.locator('table')
  await expect(table).toContainText('Subplot')
  // Edit labels opens Fields on Label, whose options are the project's labels.
  await (await filterBy(page, 'label')).locator('[data-edit="label"]').click()
  const dialog = page.getByTestId('edit-fields')
  await expect(dialog.getByRole('heading', { name: 'Fields' })).toBeVisible()
  const opts = dialog.getByTestId('property-options')

  // Rename: every scene follows.
  const name = opts.getByRole('textbox', { name: 'Name of Subplot' })
  await name.fill('Ferry line')
  await name.press('Enter')
  await expect(opts.locator('[data-option="Ferry line"]')).toBeVisible()
  await expect(table).toContainText('Ferry line')
  await expect(table).not.toContainText('Subplot')

  // Recolour.
  await opts.getByRole('button', { name: /^Colour of Backstory/ }).click()
  await page.getByRole('menuitemradio', { name: 'Indigo' }).click()
  await expect(opts.getByRole('button', { name: 'Colour of Backstory: Indigo' })).toBeVisible()

  // Add, then move up with the keyboard.
  const add = dialog.getByRole('textbox', { name: 'New choice for Label' })
  await add.fill('Mystery')
  await add.press('Enter')
  await expect(opts.locator('li').last()).toHaveAttribute('data-option', 'Mystery')
  const grip = opts.getByRole('button', { name: 'Move Mystery' })
  await grip.focus()
  await grip.press('Alt+ArrowUp')
  await expect(opts.locator('li').last()).not.toHaveAttribute('data-option', 'Mystery')
  await expect(opts.getByRole('button', { name: 'Move Mystery' })).toBeFocused()

  // Delete asks where the scenes go.
  await opts.locator('[data-option="Ferry line"]').hover()
  await opts.getByRole('button', { name: 'Options for Ferry line' }).click()
  await page.getByRole('menuitem', { name: 'Delete Ferry line' }).click()
  const ask = page.getByRole('alertdialog', { name: 'Delete “Ferry line”' })
  await expect(ask).toContainText('2 files have Ferry line')
  await pickOption(ask.getByRole('combobox', { name: 'Move to' }), 'Mystery')
  await ask.getByRole('button', { name: 'Delete' }).click()
  await expect(ask).toBeHidden()
  await expect(opts.locator('[data-option="Ferry line"]')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(table).not.toContainText('Ferry line')
  await expect(table.locator('td', { hasText: /^Mystery$/ })).toHaveCount(2)

  // The filter menu follows.
  const labels = await filterBy(page, 'label')
  await expect(labels.getByRole('menuitemcheckbox', { name: 'Mystery' })).toBeVisible()
  await expect(labels.getByRole('menuitemcheckbox', { name: 'Ferry line' })).toHaveCount(0)
})

test('statuses are edited in Publish, with the book', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=labels')
  const statuses = page.locator('[data-values="status"]')
  await expect(statuses.getByRole('textbox', { name: 'Name of First draft' })).toBeVisible()
  const name = statuses.getByRole('textbox', { name: 'Name of First draft' })
  await name.fill('Drafted')
  await name.press('Enter')
  await expect(statuses.locator('[data-value="Drafted"]')).toBeVisible()
  await statuses.getByRole('button', { name: 'Delete To do' }).click()
  const ask = page.getByRole('alertdialog', { name: 'Delete “To do”' })
  await expectValue(ask.getByRole('combobox', { name: 'Move to' }), 'Drafted')
  await ask.getByRole('button', { name: 'Delete' }).click()
  await expect(statuses.locator('li')).toHaveCount(3)
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.getByRole('grid')).toContainText('Drafted')
  const statusMenu = await filterBy(page, 'status')
  await expect(statusMenu.getByRole('menuitemcheckbox')).toHaveText(['Drafted', 'Revised', 'Final'])
})

test('List mode shows a table and edits details in the panel', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.getByRole('grid')).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Description' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit details' }).first().click()
  const title = page.getByTestId('scene-page').getByTestId('scope-title')
  await title.fill('Salt Pans')
  await title.press('Enter')
  await expect(page.getByRole('grid')).toContainText('Salt Pans')
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(card(page, 'Salt Pans')).toBeVisible()
})

test('Cmd+K finds a scene by its text and opens it with the words lit', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await expect(card(page, 'Salt Flats')).toBeVisible()
  await page.keyboard.press(`${mod}+k`)
  const box = page.getByRole('combobox', { name: 'Search and commands' })
  await box.fill('channel markers')
  await expect(page.getByRole('option', { name: /The Ferry/ })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/write\?scene=SAMPLE0102/)
  // Lit, with the caret after them: a key pressed does not type over them.
  await expect(page.locator('.ProseMirror .search-spot')).toHaveText('channel markers')
  await expect.poll(() => page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(true)
  // Commands run from the palette too.
  await page.keyboard.press(`${mod}+k`)
  await box.fill('board')
  await page.getByRole('option', { name: 'Go to Board' }).click()
  await expect(page).toHaveURL(/\/board$/)
  await page.keyboard.press(`${mod}+k`)
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
})

test('Replace all changes every scene and leaves a snapshot', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.keyboard.press(`${mod}+Alt+h`)
  const sheet = page.getByRole('dialog', { name: 'Find and replace' })
  await sheet.getByRole('textbox', { name: 'Find' }).fill('Rousse')
  await sheet.getByRole('checkbox', { name: 'Whole words' }).check()
  await expect(sheet.getByRole('status')).toContainText(/\d+ matches in \d+ documents/)
  await sheet.getByRole('textbox', { name: 'Replace with' }).fill('Roussel')
  await sheet.getByRole('button', { name: 'Replace all' }).click()
  await expect(sheet.getByRole('status')).toContainText('matches replaced')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText('Roussel kept his')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'History', exact: true }).click()
  await expect(page.getByTestId('versions-panel')).toContainText('Before replacing Rousse')
})

test('the goal popover shows today and opens Publish to edit the goals', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await page.getByRole('button', { name: /^Daily goal \d+%/ }).click()
  const pop = page.getByRole('dialog').filter({ hasText: 'Edit goals' })
  await expect(pop).toContainText(/words in the book/)
  // The popover reads only; the goals are set in Publish.
  await expect(pop.getByRole('textbox')).toHaveCount(0)
  await pop.getByRole('button', { name: 'Edit goals' }).click()
  await expect(page).toHaveURL(/\/publish\?section=goals/)
  // The book goal reads as text; a click opens its card, Enter keeps the new number.
  await page.getByTestId('goal-target').click()
  await page.getByTestId('goal-number-field').fill('90000')
  await page.getByTestId('goal-number-field').press('Enter')
  await expect(page.getByTestId('goal-target')).toHaveText('90,000 words')
  await page.goto('/#/p/sample/write')
  await page.getByRole('button', { name: /^Daily goal \d+%/ }).click()
  await expect(pop).toContainText('of 90,000 words in the book')
})

test('Publish > Goals forecasts the finish and lays out the next two weeks', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=goals')
  // The sample wrote every day lately, with 85,000 words due in a year.
  await expect(page.getByTestId('forecast-line')).toContainText(
    /you finish around|Write for a few days/,
  )
  await expect(page.getByTestId('forecast-plan').locator('li')).toHaveCount(14)
  // Days off are the writer's, set in You › Rhythm, and show as rest in every book's plan.
  await page.goto('/#/settings/rhythm')
  await page.getByTestId('goal-day-0').click()
  await expect(page.getByTestId('goal-days')).toHaveText('Monday to Saturday')
  await page.goto('/#/p/sample/publish?section=goals')
  await expect(page.getByTestId('goal-rhythm')).toHaveText('Writing days: Monday to Saturday')
  await expect(page.getByTestId('forecast-plan').locator('li.rest')).toHaveCount(2)
  // The book's progress is in the Board's panel of the whole project.
  await page.goto('/#/p/sample/board')
  await page.getByTestId('scene-page-toggle').click()
  await expect(page.getByTestId('book-words')).toContainText('85,000')
})

test('Publish > Goals edits its settings in place: sizes, steps, a calendar and the week', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish?section=goals')
  // A size sets the book goal at once; − and + step by a thousand.
  await page.getByTestId('goal-target').click()
  const card = page.getByTestId('goal-number-card')
  await card.getByRole('button', { name: '100,000' }).click()
  await expect(page.getByTestId('goal-target')).toHaveText('100,000 words')
  await page.getByTestId('goal-target').click()
  await card.getByRole('button', { name: '1,000 more' }).click()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('goal-target')).toHaveText('101,000 words')
  // Esc leaves it as it was. A card that closes stays in the page, inert, while it fades: the
  // field is found by its name, as the writer and a screen reader find it, so a closing card's
  // is never in the way.
  await page.getByTestId('goal-target').click()
  await page.getByRole('textbox', { name: 'Book target' }).fill('5')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('goal-target')).toHaveText('101,000 words')

  // The deadline sets the words per day until the writer sets their own.
  await expect(page.getByTestId('goal-daily-auto')).toContainText('from your deadline')
  await page.getByTestId('goal-daily-own').click()
  await page.getByRole('textbox', { name: 'Words a day' }).fill('700')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('goal-daily')).toHaveText('700 words a day')
  await page.getByTestId('goal-daily-deadline').click()
  await expect(page.getByTestId('goal-daily-auto')).toBeVisible()

  // The calendar's quick picks, and No deadline sends the row back to its chip.
  await page.getByTestId('goal-deadline').click()
  await page.getByTestId('goal-date-in6').click()
  await expect(page.getByTestId('goal-deadline')).not.toHaveText('Deadline')
  await page.getByTestId('goal-deadline').click()
  await page.getByTestId('goal-date-none').click()
  await expect(page.getByTestId('goal-deadline')).toHaveCount(0)
  await page.getByTestId('goal-add-deadline').click()
  await expect(page.getByTestId('goal-date-card')).toBeVisible()
  // Closed with nothing chosen, the row goes back to its chip.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('goal-add-deadline')).toBeVisible()

  // The writing days are the writer's: a line here, set in You › Rhythm, where the week reads in
  // words over its days.
  await expect(page.getByTestId('goal-rhythm')).toHaveText('Writing days: Every day')
  await page.getByTestId('goal-rhythm-change').click()
  await expect(page.getByTestId('rhythm-page')).toBeVisible()
  await page.getByTestId('goal-day-6').click()
  await page.getByTestId('goal-day-0').click()
  await expect(page.getByTestId('goal-days')).toHaveText('Monday to Friday')
})

test('the book menu shows progress and switches to Home', async ({ page }) => {
  // Not in Write, whose header names nothing.
  await page.goto('/#/p/sample/board')
  await page.getByRole('button', { name: /^Salt and Silence/ }).click()
  await expect(page.getByRole('menu')).toContainText(/words in the book/)
  await page.getByRole('menuitem', { name: 'Home' }).click()
  await expect(page).toHaveURL(/#\/$/)
})

test('Home shows today, projects and progress', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.getByRole('button', { name: 'Open Salt and Silence' }).first()).toBeVisible()
  await expect(page.getByText('Deadlines')).toBeVisible()
  await expect(page.getByText(/On track|Behind/).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Projects \d+$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Progress', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: 'See progress' }).click()
  await expect(page).toHaveURL(/#\/settings\/progress$/)
  await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible()
  // Progress opens on the week; the year's grid is a click away.
  await expect(page.getByRole('radio', { name: 'Week' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('radio', { name: 'Year' }).click()
  await expect(page.getByRole('radio', { name: 'Year' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('group', { name: 'Every day this year' })).toBeVisible()
})

test('each deadline on Home shows its book’s cover, which opens the book', async ({ page }) => {
  await page.goto('/#/')
  const deadline = page.locator('.deadlines li').first()
  await expect(deadline.locator('.cover')).toBeVisible()
  await deadline.getByRole('button', { name: 'Open Salt and Silence' }).click()
  await expect(page).toHaveURL(/#\/p\/[^/]+\/write/)
})

test('the avatar menu opens You over the book, and Esc goes back to it', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await page.getByRole('button', { name: /^Account and settings/ }).click()
  await page.getByTestId('account-profile').click()
  await expect(page).toHaveURL(/#\/p\/sample\/write\/settings\/profile$/)
  const you = page.getByRole('dialog', { name: 'You' })
  // Signed out, Profile is the snowy pond with the ways in, and no page title.
  await expect(you.getByTestId('join')).toBeVisible()
  await expect(you.getByRole('heading', { name: 'Profile', exact: true })).toHaveCount(0)
  // Signed out, the account row under the search asks to sign in, and Profile leaves the list.
  await expect(you.getByTestId('settings-account')).toContainText('Sign in')
  await expect(you.getByRole('link', { name: 'Profile', exact: true })).toHaveCount(0)
  // The writer's settings only: the book's own are in its Publish lens.
  await expect(you.getByRole('link', { name: 'Labels, keywords and fields' })).toHaveCount(0)
  await you.getByRole('link', { name: 'Appearance' }).click()
  await expect(you.getByRole('heading', { name: 'Appearance' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(you).toHaveCount(0)
  await expect(page).toHaveURL(/#\/p\/sample\/write$/)
})

test('a link to a book setting opens it in Publish', async ({ page }) => {
  await page.goto('/#/settings/labels?from=sample')
  await expect(page).toHaveURL(/#\/p\/sample\/publish\?section=labels$/)
  await expect(page.locator('[data-values="status"]')).toBeVisible()
})

// The scene's Label menu, in both languages: everything about labels is doable from it.
const LABEL_UI = {
  en: {
    label: 'Label',
    none: 'No label',
    find: 'Find or create a label',
    create: (n: string) => `Create label “${n}”`,
    more: (n: string) => `More for ${n}`,
    rename: (n: string) => `Name of ${n}`,
    indigo: 'Indigo',
    up: 'Move up',
    del: 'Delete label',
    used: 'Used by 2 scenes. They will have no label.',
    confirm: 'Delete',
    empty: 'A label gives the scene its colour on the Board.',
    newProject: 'New project',
    title: 'Title',
    next: 'Next',
    start: 'Start writing',
  },
  fr: {
    label: 'Étiquette',
    none: 'Sans étiquette',
    find: 'Chercher ou créer une étiquette',
    create: (n: string) => `Créer l’étiquette «\u00a0${n}\u00a0»`,
    more: (n: string) => `Plus pour ${n}`,
    rename: (n: string) => `Nom de ${n}`,
    indigo: 'Indigo',
    up: 'Monter',
    del: 'Supprimer l’étiquette',
    used: 'Utilisée par 2 scènes. Elles n’auront plus d’étiquette.',
    confirm: 'Supprimer',
    empty: 'Une étiquette donne sa couleur à la scène sur le Tableau.',
    newProject: 'Nouveau projet',
    title: 'Titre',
    next: 'Suivant',
    start: 'Commencer à écrire',
  },
} as const

for (const locale of ['en', 'fr'] as const) {
  const L = LABEL_UI[locale]
  const inLocale = async (page: Page) => {
    await page.addInitScript((l) => {
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ locale: l, theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
      )
    }, locale)
  }
  const names = async (menu: ReturnType<Page['getByTestId']>) =>
    (await menu.getByRole('option').allTextContents()).map((x) => x.trim())

  test(`labels are created, applied, renamed, recoloured, reordered and deleted from a scene (${locale})`, async ({
    page,
  }) => {
    await inLocale(page)
    await page.goto('/#/p/sample/board')
    await card(page, 'Salt Flats').click()
    const details = page.getByTestId('scene-page').getByTestId('scene-details')
    const trigger = details.getByRole('button', { name: L.label, exact: true })
    const menu = page.getByTestId('label-menu')
    await expect(trigger).toHaveText('Main plot')

    // An older project shows only the old default labels its scenes use.
    await trigger.click()
    await expect(menu.getByRole('combobox', { name: L.find })).toBeFocused()
    expect(await names(menu)).toEqual([L.none, 'Main plot', 'Subplot', 'Backstory'])

    // Create from the field, and it applies to the scene.
    await page.keyboard.type('Mystery')
    await expect(menu.getByRole('option', { name: L.create('Mystery') })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    await expect(trigger).toHaveText('Mystery')

    // Rename and recolour from the label's More.
    await trigger.click()
    await menu.getByRole('option', { name: /Mystery/ }).hover()
    await menu.getByRole('button', { name: L.more('Mystery') }).click()
    const name = menu.getByRole('textbox', { name: L.rename('Mystery') })
    await expect(name).toBeFocused()
    await name.fill('Clue')
    await name.press('Enter')
    await expect(menu.getByRole('textbox', { name: L.rename('Clue') })).toBeVisible()
    await expect(trigger).toHaveText('Clue')
    await menu.getByRole('radio', { name: L.indigo }).click()
    await expect(menu.getByRole('radio', { name: L.indigo })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(trigger).toHaveAttribute('style', /--label-indigo/)

    // Reorder: a button, the keyboard, then the handle.
    await menu.getByRole('button', { name: L.up }).click()
    await page.keyboard.press('Escape')
    await expect(menu.getByRole('combobox', { name: L.find })).toBeFocused()
    expect(await names(menu)).toEqual([L.none, 'Main plot', 'Subplot', 'Clue', 'Backstory'])
    await page.keyboard.press('Alt+ArrowUp')
    expect(await names(menu)).toEqual([L.none, 'Main plot', 'Clue', 'Subplot', 'Backstory'])
    await menu
      .locator('[data-option="Backstory"] .grip')
      .dragTo(menu.locator('[data-option="Main plot"]'))
    await expect
      .poll(() => names(menu))
      .toEqual([L.none, 'Backstory', 'Main plot', 'Clue', 'Subplot'])

    // Delete a label in use: asked inside the menu, and its scenes have none.
    await menu.getByRole('option', { name: /Subplot/ }).hover()
    await menu.getByRole('button', { name: L.more('Subplot') }).click()
    await menu.getByRole('button', { name: L.del }).click()
    await expect(menu.getByRole('alertdialog')).toHaveText(new RegExp(L.used))
    await menu.getByRole('button', { name: L.confirm, exact: true }).click()
    await expect(menu.getByRole('combobox', { name: L.find })).toBeFocused()
    expect(await names(menu)).toEqual([L.none, 'Backstory', 'Main plot', 'Clue'])
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()

    // The Board's filter menu follows the list.
    const labels = await filterBy(page, 'label')
    await expect(labels.getByRole('menuitemcheckbox', { name: 'Clue' })).toBeVisible()
    await expect(labels.getByRole('menuitemcheckbox', { name: 'Subplot' })).toHaveCount(0)
  })

  test(`a new project has no labels, and the Label menu says what one does (${locale})`, async ({
    page,
  }) => {
    await inLocale(page)
    await page.goto('/#/')
    await page.getByTestId('new').click()
    await page.getByRole('menuitem', { name: L.newProject }).click()
    const dialog = page.getByRole('dialog', { name: L.newProject })
    await dialog.getByLabel(L.title, { exact: true }).fill('Field notes')
    await dialog.getByRole('button', { name: L.next }).click()
    await dialog.getByRole('button', { name: L.start }).click()
    await expect(page.getByRole('textbox', { name: /./ }).first()).toBeVisible()
    await page.locator('button[data-lens="board"]').click()
    // A new book's Board asks once how to begin (docs/board, "Start").
    await page.getByTestId('board-start-blank').click()
    await page.locator('[data-scene]').first().click()
    const details = page.getByTestId('scene-page').getByTestId('scene-details')
    // A scene with no label offers one as a chip under Organise.
    await showField(details, 'label')
    const trigger = details.getByRole('button', { name: L.label, exact: true })
    await expect(trigger).toHaveText(L.none)
    await trigger.click()
    const menu = page.getByTestId('label-menu')
    await expect(menu).toContainText(L.empty)
    expect(await names(menu)).toEqual([L.none])
    await page.keyboard.type('Argument')
    await page.keyboard.press('Enter')
    await expect(trigger).toHaveText('Argument')
    await trigger.click()
    await expect(menu).not.toContainText(L.empty)
    expect(await names(menu)).toEqual([L.none, 'Argument'])
  })
}
