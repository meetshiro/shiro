import { expect, test, type Page } from '@playwright/test'
import { wholeProject } from './whole-project'
import { openPart } from './drawer'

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

/** The scene's star, in the scene's menu at the right of Write's header: whether it is set. */
async function sceneStarred(page: Page, on: boolean) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await expect(page.getByTestId('bookmark')).toHaveAttribute('data-starred', String(on))
  await page.keyboard.press('Escape')
}
async function starScene(page: Page) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('bookmark').click()
}

test('scenes, notes and entries are starred to one Starred list', async ({ page }) => {
  // A scene, from its menu in Write.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await sceneStarred(page, false)
  await starScene(page)
  await sceneStarred(page, true)

  // A note, from its menu in Notes; both show above the tree.
  await wholeProject(page)
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'notes')
  const panel = page.getByTestId('notes-panel')
  await panel.getByRole('button', { name: 'Options for Ideas' }).click()
  await page.getByRole('menuitem', { name: 'Star', exact: true }).click()
  const marks = panel.getByTestId('bookmarks')
  await expect(marks.getByRole('listitem')).toHaveText([/The Ferry\s*Scene/, /Ideas\s*Note/])
  await expect(
    panel.getByRole('tree').getByRole('treeitem', { name: 'Ideas Starred' }),
  ).toBeVisible()

  // An entry, from its page in World; the index lists all three. (The panel is closed first: with
  // it and Shiro open, the outline folds into its button at this width.)
  await page.getByTestId('scene-page-toggle').click()
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Rousse', exact: true })
    .click()
  await page.getByRole('article', { name: 'Rousse', exact: true }).getByTestId('bookmark').click()
  const index = page.getByRole('navigation', { name: 'Entries' }).getByTestId('bookmarks')
  await expect(index.getByRole('listitem')).toHaveText([
    /The Ferry\s*Scene/,
    /Ideas\s*Note/,
    /Rousse\s*Character/,
  ])

  // A bookmarked scene opens from the World index in Write.
  await index.getByRole('button', { name: /^The Ferry/ }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
})

test('Cmd+K lists the bookmarks first and stars what is open', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Salt Flats')
  await page.keyboard.press(`${mod}+k`)
  await page.getByRole('combobox').fill('star')
  await page.getByRole('option', { name: 'Star Salt Flats' }).click()
  await sceneStarred(page, true)

  // With nothing typed, the bookmarks come first; one opens the scene.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.keyboard.press(`${mod}+k`)
  const list = page.getByRole('listbox')
  await expect(list.getByRole('group').first()).toHaveAttribute('aria-label', 'Starred')
  await list
    .getByRole('group', { name: 'Starred' })
    .getByRole('option', { name: /Salt Flats/ })
    .click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Salt Flats')

  // The star is kept with the project, and the command takes it away.
  await page.goto('/#/')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await sceneStarred(page, true)
  await page.keyboard.press(`${mod}+k`)
  await page.getByRole('combobox').fill('star')
  await page.getByRole('option', { name: 'Unstar Salt Flats' }).click()
  await sceneStarred(page, false)
})

test('a Media board is starred too, and the list takes a new order', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await starScene(page)
  await page.goto('/#/p/sample/world')
  const nav = page.getByRole('navigation', { name: 'Entries' })
  await nav.getByRole('link', { name: 'Rousse', exact: true }).click()
  await page.getByRole('article', { name: 'Rousse', exact: true }).getByTestId('bookmark').click()
  await nav.getByRole('link', { name: 'Port Laurent mood' }).click()
  await page.getByRole('region', { name: 'Port Laurent mood' }).getByTestId('bookmark').click()

  const index = nav.getByTestId('bookmarks')
  const rows = index.getByRole('listitem')
  await expect(rows).toHaveText([
    /Salt Flats\s*Scene/,
    /Rousse\s*Character/,
    /Port Laurent mood\s*Media board/,
  ])

  // Alt+Up moves the board above Rousse, and says so.
  await index.getByRole('button', { name: /^Port Laurent mood/ }).focus()
  await page.keyboard.press('Alt+ArrowUp')
  await expect(rows).toHaveText([/Salt Flats/, /Port Laurent mood/, /Rousse/])
  await expect(index.getByRole('status')).toHaveText('Port Laurent mood moved to 2 of 3')
  await expect(index.getByRole('button', { name: /^Port Laurent mood/ })).toBeFocused()

  // Dragged to the top.
  await rows.filter({ hasText: 'Rousse' }).dragTo(rows.filter({ hasText: 'Salt Flats' }), {
    targetPosition: { x: 20, y: 2 },
  })
  await expect(rows).toHaveText([/Rousse/, /Salt Flats/, /Port Laurent mood/])

  // The order is the same in Cmd+K, and the board opens from there.
  await nav.getByRole('link', { name: 'Mara Vey', exact: true }).click()
  await page.keyboard.press(`${mod}+k`)
  const marks = page.getByRole('listbox').getByRole('group', { name: 'Starred' })
  await expect(marks.getByRole('option')).toHaveText([/Rousse/, /Salt Flats/, /Port Laurent mood/])
  await marks.getByRole('option', { name: /Port Laurent mood/ }).click()
  await expect(page.getByRole('region', { name: 'Port Laurent mood' })).toBeVisible()
})

test('a folder of notes keeps its star when renamed, and when a note moving in renumbers it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await wholeProject(page)
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'notes')
  const panel = page.getByTestId('notes-panel')
  const tree = panel.getByRole('tree', { name: 'Notes and folders' })
  await panel.getByTestId('notes-new').click()
  await page.getByTestId('new-note-folder').click()
  await page.getByRole('dialog').getByRole('textbox').fill('Research')
  await page.getByRole('dialog').getByRole('textbox').press('Enter')

  const menu = async (title: string, item: string) => {
    await tree.getByRole('treeitem', { name: new RegExp(`^${title}`) }).hover()
    await panel.getByRole('button', { name: `Options for ${title}` }).click()
    await page.getByRole('menuitem', { name: item, exact: true }).click()
  }
  await menu('Research', 'Star')
  const marks = panel.getByTestId('bookmarks')
  await expect(marks.getByRole('listitem')).toHaveText([/Research\s*Notes folder/])

  // Renamed: the folder's path, its id, changes, and the star follows.
  await menu('Research', 'Rename')
  await page.getByRole('dialog').getByRole('textbox').fill('Sources')
  await page.getByRole('dialog').getByRole('textbox').press('Enter')
  await expect(marks.getByRole('listitem')).toHaveText([/Sources\s*Notes folder/])

  // The note above it moves in: the folder takes number 01, the note goes inside it.
  await menu('Ideas', 'Move to')
  // The submenu opens to the left, towards the text: the pointer heads that way.
  await page
    .getByRole('menuitem', { name: 'Move to', exact: true })
    .hover({ position: { x: 4, y: 8 } })
  await page.getByRole('menuitem', { name: 'Sources', exact: true }).click()
  await expect(tree.getByRole('treeitem', { name: 'Ideas' })).toHaveAttribute('aria-level', '2')
  await expect(marks.getByRole('listitem')).toHaveText([/Sources\s*Notes folder/])

  // Folded, then opened from its bookmark: unfolded, with the focus on it.
  await tree.getByRole('treeitem', { name: /^Sources/ }).click()
  await expect(tree.getByRole('treeitem', { name: 'Ideas' })).toBeHidden()
  await marks.getByRole('button', { name: /^Sources/ }).click()
  await expect(tree.getByRole('treeitem', { name: 'Ideas' })).toBeVisible()
  await expect(tree.getByRole('treeitem', { name: /^Sources/ })).toBeFocused()

  // From the World index: Write opens with Notes beside it, unfolded down to the folder.
  await page.getByTestId('scene-page-toggle').click()
  await expect(panel).toBeHidden()
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByTestId('bookmarks')
    .getByRole('button', { name: /^Sources/ })
    .click()
  await expect(page.getByTestId('scene-page')).toHaveAttribute('aria-label', 'Whole project')
  await expect(tree.getByRole('treeitem', { name: /^Sources/ })).toBeVisible()
  await expect(tree.getByRole('treeitem', { name: 'Ideas' })).toBeVisible()
})

test('a chapter is starred on the Board and opens its page', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  await column.hover()
  await column.getByTestId('bookmark-chapter').click()
  await expect(column.getByTestId('bookmark-chapter')).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press(`${mod}+k`)
  const marks = page.getByRole('listbox').getByRole('group', { name: 'Starred' })
  await expect(marks.getByRole('option')).toHaveText([/Chapter 2\s*Chapter/])
  await marks.getByRole('option', { name: /Chapter 2/ }).click()
  // The chapter opens as a page of its scenes.
  await expect(page).toHaveURL(/scope=chapter/)
  await expect(
    page.getByTestId('chapter-page').getByRole('heading', { name: 'Chapter 2', level: 1 }),
  ).toBeVisible()

  // Its star comes off where it went on.
  await page.goto('/#/p/sample/board')
  const again = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  await again.hover()
  await again.getByTestId('bookmark-chapter').click()
  await expect(again.getByTestId('bookmark-chapter')).toHaveAttribute('aria-pressed', 'false')
})
