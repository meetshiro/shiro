import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'
import { newWhiteboard } from './whiteboard'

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

const column = (page: Page, name: string) =>
  page.getByRole('listitem', { name, exact: true }).locator('[data-scene]')
const card = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}\\.`) })
const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
/** Versions, in Write's panel: a scene's versions and changes, or every change to the book. */
const sheet = (page: Page) => page.getByTestId('versions-panel')
const entry = (page: Page, what: string | RegExp) =>
  sheet(page).getByTestId('history-entry').filter({ hasText: what })

test('any one change across the project is undone, and what came after stays', async ({ page }) => {
  // A move on the Board...
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0102')

  // ...then a replace across the book.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.keyboard.press(`${mod}+Alt+h`)
  const replace = page.getByRole('dialog', { name: 'Find and replace' })
  await replace.getByRole('textbox', { name: 'Find' }).fill('Rousse')
  await replace.getByRole('checkbox', { name: 'Whole words' }).check()
  await replace.getByRole('textbox', { name: 'Replace with' }).fill('Roussel')
  await replace.getByRole('button', { name: 'Replace all' }).click()
  await expect(replace.getByRole('status')).toContainText('matches replaced')
  await page.keyboard.press('Escape')
  await expect(text(page)).toContainText('Roussel kept his')

  // Both are in the history, the newest first.
  await page.keyboard.press(`${mod}+Alt+z`)
  await expect(sheet(page)).toBeVisible()
  const entries = sheet(page).getByTestId('history-entry')
  await expect(entries.first()).toContainText('Replaced “Rousse” with “Roussel”')
  await expect(entries.first()).toContainText(/\d+ scenes/)
  await expect(entry(page, 'Moved Salt Flats within Chapter 1')).toBeVisible()

  // The replace shows what it changed.
  await entries
    .first()
    .getByRole('button', { name: /^Replaced/ })
    .click()
  await expect(entries.first().locator('ins').first()).toHaveText(/Roussel/)

  // Undo the older one, the move: the replace stays.
  await entry(page, 'Moved Salt Flats')
    .getByRole('button', { name: /^Undo:/ })
    .click()
  await expect(sheet(page).getByRole('status')).toHaveText('Undone.')
  await expect(entry(page, 'Moved Salt Flats')).toContainText('Undone')
  await expect(text(page)).toContainText('Roussel kept his')

  // Undo the replace, then redo it.
  await entry(page, 'Replaced')
    .getByRole('button', { name: /^Undo:/ })
    .click()
  await expect(text(page)).toContainText('Rousse kept his')
  await entry(page, 'Replaced')
    .getByRole('button', { name: /^Redo:/ })
    .click()
  await expect(sheet(page).getByRole('status')).toHaveText('Redone.')
  await expect(text(page)).toContainText('Roussel kept his')

  await page.goto('/#/p/sample/board')
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0101')
})

test('a scene’s Versions fold its typing under a version, and Restore takes it back', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' The gulls came back at dusk.')
  await expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved')

  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-history').click()
  await expect(sheet(page)).toBeVisible()
  // The changes since the newest version are open, short, and have no Undo of their own.
  const typed = entry(page, 'Wrote')
  await expect(typed).toContainText('+6 words')
  await expect(typed).not.toContainText('Low Tide')
  await expect(typed.getByRole('button', { name: /^Undo/ })).toHaveCount(0)

  // A version is named from the Now line.
  await sheet(page).getByTestId('versions-name').click()
  await sheet(page).getByTestId('versions-name-field').fill('Gulls at dusk')
  await page.keyboard.press('Enter')
  await expect(sheet(page).getByTestId('version').first()).toContainText('Gulls at dusk')

  // Enter with no name keeps one under its time, without the star.
  await sheet(page).getByTestId('versions-name').click()
  await page.keyboard.press('Enter')
  const newest = sheet(page).getByTestId('version').first()
  await expect(newest).toContainText('Kept by you')
  // A version is renamed where it sits: F2 on its row, and Enter keeps the name.
  await newest.locator('button.pick').focus()
  await page.keyboard.press('F2')
  await sheet(page).getByTestId('version-rename-field').fill('Before the gulls')
  await page.keyboard.press('Enter')
  await expect(newest).toContainText('Before the gulls')
  await expect(newest).toContainText('Named by you')
  await expect(newest.locator('button.pick')).toBeFocused()
  // A double-click on its name does the same; Escape puts the old name back.
  await newest.locator('button.pick').dblclick()
  await sheet(page).getByTestId('version-rename-field').fill('Something else')
  await page.keyboard.press('Escape')
  await expect(newest).toContainText('Before the gulls')
  await expect(sheet(page)).toBeVisible()

  // Going back is Restore on the version Shiro kept before the day's first change.
  await sheet(page)
    .getByTestId('version')
    .filter({ hasText: 'First change of the day' })
    .locator('button.pick')
    .click()
  await sheet(page).getByTestId('version-restore').click()
  await expect(text(page)).not.toContainText('The gulls came back at dusk.')
  // Only this scene's changes are listed: the book's are one step up.
  await expect(sheet(page).getByRole('radiogroup')).toHaveCount(0)
})

test('a change to a World entry is in the history, and undone there', async ({ page }) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = page.getByRole('article', { name: 'Mara Vey', exact: true })
  const wants = mara.getByRole('textbox', { name: 'Wants' })
  const before = await wants.inputValue()
  await wants.fill('To keep the north light burning.')
  await wants.blur()
  await page.keyboard.press(`${mod}+Alt+z`)
  await expect(sheet(page)).toBeVisible()
  const change = entry(page, 'Changed the entry Mara Vey').first()
  await expect(change).toBeVisible()
  await change.getByRole('button', { name: /^Undo:/ }).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Undone.')
  await page.goto('/#/p/sample/world')
  await expect(wants).toHaveValue(before)
})

test('Cmd+Z on the Board takes back its last change, and the panel shows the history', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  const notices = page.getByTestId('notices')

  // A card moved with the keyboard comes back with Cmd+Z, and goes again with Cmd+Shift+Z.
  await card(page, 'Salt Flats').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0102')
  await page.keyboard.press(`${mod}+z`)
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0101')
  await expect(notices).toContainText('Undone: Moved Salt Flats within Chapter 1')
  await page.keyboard.press(`${mod}+Shift+z`)
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0102')
  await expect(notices).toContainText('Redone: Moved Salt Flats within Chapter 1')

  // A new scene typed on its card: Cmd+Z in the field is the field's, and on the Board removes it.
  const chapter = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  const before = await chapter.locator('[data-scene]').count()
  await chapter.getByRole('button', { name: 'New scene in Chapter 2' }).click()
  const composer = page.getByTestId('scene-composer')
  await composer.fill('The station at night')
  await composer.press('Enter')
  await expect(card(page, 'The station at night')).toBeVisible()
  await composer.fill('Half typed')
  await composer.press(`${mod}+z`)
  await expect(card(page, 'The station at night')).toBeVisible()
  await composer.press('Escape')
  await card(page, 'Salt Flats').focus()
  await page.keyboard.press(`${mod}+z`)
  await expect(card(page, 'The station at night')).toHaveCount(0)
  await expect(chapter.locator('[data-scene]')).toHaveCount(before)

  // Cmd+Alt+Z opens the history in the Board's own panel, the Board still in sight.
  await page.keyboard.press(`${mod}+Alt+z`)
  await expect(page).toHaveURL(/\/board/)
  await expect(sheet(page)).toBeVisible()
  await expect(entry(page, 'Moved Salt Flats within Chapter 1').first()).toBeVisible()
})

test('the Board’s Versions are the outline’s, and a scene’s are its own text', async ({ page }) => {
  // A change to the text and one to a World entry: the book's, not the outline's.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' The wind turned.')
  await expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved')
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const wants = page
    .getByRole('article', { name: 'Mara Vey', exact: true })
    .getByRole('textbox', { name: 'Wants' })
  await wants.fill('To keep the north light burning.')
  await wants.blur()

  // A card moved on the Board.
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(column(page, 'Chapter 1').first()).toHaveAttribute('data-scene', 'SAMPLE0102')

  await page.keyboard.press(`${mod}+Alt+z`)
  await expect(sheet(page)).toBeVisible()
  await expect(entry(page, 'Moved Salt Flats within Chapter 1').first()).toBeVisible()
  await expect(entry(page, 'Wrote in')).toHaveCount(0)
  await expect(entry(page, 'Changed the entry Mara Vey')).toHaveCount(0)

  // The scene's own Versions list its writing, not where it was moved.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-history').click()
  await expect(sheet(page)).toBeVisible()
  await expect(entry(page, 'Wrote').first()).toBeVisible()
  await expect(entry(page, /Moved/)).toHaveCount(0)
})

test('a scene named in the Board’s Versions comes into sight on the Board', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await page.keyboard.press(`${mod}+Alt+z`)
  const moved = entry(page, 'Moved Salt Flats within Chapter 1').first()
  await moved.getByRole('button', { name: /^Moved Salt Flats/ }).click()
  await moved.getByRole('button', { name: 'Open Salt Flats' }).click()
  await expect(page).toHaveURL(/\/board/)
  await expect(card(page, 'Salt Flats')).toBeFocused()
  await expect(sheet(page)).toBeVisible()

  // A filter that hides every change says so.
  await sheet(page).getByRole('radio', { name: 'Shiro and agents' }).click()
  await expect(sheet(page)).toContainText('Nothing to show with this filter.')
})

test('a note has Versions of its own, as a scene has', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'notes')
  await page.getByRole('radio', { name: 'All notes' }).click()
  await page.getByTestId('notes-panel').getByRole('treeitem', { name: 'Ideas' }).click()
  await expect(text(page)).toContainText('Joss reads the letter aloud.')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Then he burns it.')
  await expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved')
  await openPart(page, 'versions')
  await expect(sheet(page)).toBeVisible()
  await expect(entry(page, 'Wrote').first()).toContainText('+4 words')
  await expect(
    sheet(page).getByTestId('version').filter({ hasText: 'First change of the day' }),
  ).toBeVisible()
})

test('a change to a whiteboard is in the book’s history, and undone there', async ({ page }) => {
  const canvas = await newWhiteboard(page)
  await page.getByRole('button', { name: 'Note', exact: true }).click()
  await page.getByRole('textbox', { name: 'Note text' }).fill('Why does Mara leave?')
  await page.keyboard.press('Escape')
  const note = canvas.getByRole('button', { name: 'Note: Why does Mara leave?' })
  await expect(note).toBeVisible()
  // A moment for the whiteboard to save.
  await page.waitForTimeout(800)
  await page.keyboard.press(`${mod}+Alt+z`)
  await expect(sheet(page)).toBeVisible()
  const change = entry(page, /Changed the whiteboard/).first()
  await expect(change).toBeVisible()
  await change.getByRole('button', { name: /^Undo:/ }).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Undone.')
  await page.goBack()
  await expect(canvas.getByRole('button', { name: 'Note: Why does Mara leave?' })).toHaveCount(0)
})

test('Project history asked for in one scene on its own shows every change to the book', async ({
  page,
}) => {
  // A change in one scene...
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Salt Flats')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' The wind turned.')
  await expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved')

  // ...then another scene, open on its own, and a change there.
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' The gulls came back at dusk.')
  await expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved')

  // Cmd+K, Project history: the whole book opens, and the panel is on the book's history, not
  // the caret scene's.
  await page.keyboard.press(`${mod}+k`)
  await page.getByRole('combobox').fill('Project history')
  await page.getByRole('option', { name: /^Project history/ }).click()
  await expect(page).toHaveURL(/scope=book/)
  await expect(sheet(page)).toBeVisible()
  await expect(sheet(page)).toContainText('Every change to the book, newest first.')
  await expect(sheet(page).getByRole('radio', { name: 'Everything' })).toBeVisible()
  await expect(entry(page, 'Wrote in Salt Flats').first()).toBeVisible()
  await expect(entry(page, 'Wrote in Low Tide').first()).toBeVisible()
})
