import { expect, test, type Locator, type Page } from '@playwright/test'
import { wholeProject } from './whole-project'
import { openPart } from './drawer'
import { LINE_START } from './keys'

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

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ }).first()
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })

test.describe('footnotes', () => {
  test('a footnote is inserted with the shortcut and its text edited beside it', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0303')
    await text(page).click()
    await page.keyboard.type('The tide went out')
    await page.keyboard.press(`${mod}+Alt+f`)
    const popover = page.getByRole('dialog', { name: 'Footnote 1' })
    await expect(popover).toBeVisible()
    const note = popover.getByRole('textbox', { name: 'Text of footnote 1' })
    await expect(note).toBeFocused()
    await page.keyboard.type('Tide tables, 1911.')
    await page.keyboard.press('Enter')
    await expect(popover).toBeHidden()
    await page.keyboard.type(' at six.')
    const ref = text(page).locator('sup.footnote-ref')
    await expect(ref).toHaveAttribute('data-n', '1')
    await expect(ref).toHaveAttribute('aria-label', 'Footnote 1')
    await saved(page)

    // The note is kept in the scene as a Markdown footnote, and comes back when it is read again.
    await page.getByRole('link', { name: /^The Harbour, Chapter 3/ }).click()
    await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Harbour')
    await page.getByRole('link', { name: /^Low Tide, Chapter 3/ }).click()
    await expect(text(page)).toContainText('The tide went out at six.')
    await expect(text(page).locator('sup.footnote-ref')).toHaveCount(1)
    await text(page).locator('sup.footnote-ref').click()
    const again = page
      .getByRole('dialog', { name: 'Footnote 1' })
      .getByRole('textbox', { name: 'Text of footnote 1' })
    await expect(again).toHaveText('Tide tables, 1911.')
    await expect(again).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Footnote 1' })).toBeHidden()
  })

  test('the slash menu inserts a footnote, and the popover removes it', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0303')
    await text(page).click()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.type(' /footn')
    await expect(page.getByRole('option', { name: /Footnote/ })).toBeVisible()
    await page.keyboard.press('Enter')
    const popover = page.getByRole('dialog', { name: 'Footnote 1' })
    await expect(popover).toBeVisible()
    await popover.getByRole('button', { name: 'Remove footnote' }).click()
    await expect(popover).toBeHidden()
    await expect(text(page).locator('sup.footnote-ref')).toHaveCount(0)
    await expect(text(page)).not.toContainText('/footn')
  })
})

test.describe('notes', () => {
  test('the Notes panel lists the vault notes and opens one in Write', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await wholeProject(page)
    await page.getByTestId('scene-page-toggle').click()
    await openPart(page, 'notes')
    const panel = page.getByTestId('notes-panel')
    const tree = panel.getByRole('tree', { name: 'Notes and folders' })
    await tree.getByRole('treeitem', { name: 'Ideas' }).click()
    await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Ideas')
    await expect(text(page)).toContainText('Joss reads the letter aloud.')
  })

  test('a new note, a folder, a move and a pin beside the scene', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await wholeProject(page)
    await page.getByTestId('scene-page-toggle').click()
    await openPart(page, 'notes')
    const panel = page.getByTestId('notes-panel')
    const tree = panel.getByRole('tree', { name: 'Notes and folders' })

    // A folder, then a note: the title is ready to be named.
    await panel.getByTestId('notes-new').click()
    await page.getByTestId('new-note-folder').click()
    await page.getByRole('dialog').getByRole('textbox').fill('Research')
    await page.getByRole('dialog').getByRole('textbox').press('Enter')
    await expect(tree.getByRole('treeitem', { name: 'Research' })).toBeFocused()
    await panel.getByTestId('notes-new').click()
    await page.getByTestId('new-note').click()
    const title = page.getByRole('textbox', { name: 'Scene title' })
    await expect(title).toHaveValue('Untitled note')
    await expect(title).toBeFocused()
    await title.fill('Tide tables')
    await title.press('Enter')
    await expect(page.getByRole('textbox', { name: 'Text of Tide tables' })).toBeFocused()
    await page.keyboard.type('High water at noon.')
    await saved(page)
    await expect(tree.getByRole('treeitem', { name: 'Tide tables' })).toHaveAttribute(
      'aria-level',
      '2',
    )

    // Moved out of the folder by its menu.
    await tree.getByRole('treeitem', { name: 'Tide tables' }).hover()
    await panel.getByRole('button', { name: 'Options for Tide tables' }).click()
    await page.getByRole('menuitem', { name: 'Move to', exact: true }).click()
    // The submenu opens to the left, towards the text: the pointer heads that way.
    await page
      .getByRole('menuitem', { name: 'Move to', exact: true })
      .hover({ position: { x: 4, y: 8 } })
    await page.getByRole('menuitem', { name: 'Notes', exact: true }).click()
    await expect(tree.getByRole('treeitem', { name: 'Tide tables' })).toHaveAttribute(
      'aria-level',
      '1',
    )

    // Back to the whole text, the note pinned beside it and linked to the scene in view.
    await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book')
    await tree.getByRole('treeitem', { name: 'Tide tables' }).hover()
    await panel.getByRole('button', { name: 'Options for Tide tables' }).click()
    await page.getByRole('menuitem', { name: 'Pin beside the scene' }).click()
    const pinned = page.getByTestId('beside-pane')
    const pinnedText = pinned.getByRole('textbox', { name: 'Text of Tide tables' })
    await expect(pinnedText).toHaveText('High water at noon.')
    await tree.getByRole('treeitem', { name: 'Tide tables' }).hover()
    await panel.getByRole('button', { name: 'Options for Tide tables' }).click()
    await page.getByRole('menuitem', { name: 'Link to this scene' }).click()
    await expect(panel.getByRole('region', { name: 'Linked from' })).toContainText('Tide tables')
    await expect(pinned.getByRole('list', { name: 'Links' })).toContainText('Salt Flats')

    // The pinned note is edited in place, beside the scene.
    await pinnedText.click()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.type(' Low at six.')
    await saved(page)
    await page.goto('/#/p/sample/write?scene=SAMPLE0102')
    await expect(title).toHaveValue('The Ferry')
    await expect(pinnedText).toHaveText('High water at noon. Low at six.')
    await pinned.getByRole('button', { name: 'Unpin' }).click()
    await expect(page.getByTestId('beside-pane')).toBeHidden()
  })
})

/** Several scenes as one text, from Cmd+K. */
async function asOneText(page: Page, name: string) {
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toBeVisible()
  await page.keyboard.press(`${mod}+k`)
  await page.getByRole('combobox').fill(name)
  await page.getByRole('option', { name, exact: true }).click()
}

/** The titles heading each scene of the whole book, in order. */
const headings = (view: Locator) =>
  view.locator('.scene-heading').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))

test.describe('continuous view', () => {
  test('the whole book reads as one text and each scene saves to its own file', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0102')
    await asOneText(page, 'The whole book as one text')
    await expect(page).toHaveURL(/scope=book/)
    const view = page.getByRole('textbox', { name: /^Text of .*, 9 scenes/ })
    await expect(view).toBeVisible()
    await expect
      .poll(() => headings(view))
      .toEqual([
        'Salt Flats',
        'The Ferry',
        'Rousse',
        'Night Crossing',
        'The Letter',
        'The Harbour',
        'What Joss Kept',
        'Low Tide',
        'The Wreck',
      ])
    await expect(view).toContainText('The flats ran white')

    // Typing in the second scene: the caret starts there, where the view was opened from.
    await page.keyboard.press(`${mod}+a`)
    await page.keyboard.type('The ferry was gone.')
    await saved(page)

    // The first scene kept its text; the second is now only what was typed.
    await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0102&scope=scene'))
    await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
    await expect(text(page)).toHaveText('The ferry was gone.')
    await page.getByRole('link', { name: /^Salt Flats, Chapter 1/ }).click()
    await expect(text(page)).toContainText('The flats ran white')
  })

  test('a scene splits at the caret and merges back, in place', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0102')
    await asOneText(page, 'The whole book as one text')
    const view = page.getByRole('textbox', { name: /^Text of / })
    await expect
      .poll(async () => (await headings(view)).slice(0, 3))
      .toEqual(['Salt Flats', 'The Ferry', 'Rousse'])

    // The caret starts in The Ferry: split it before its second sentence.
    await page.keyboard.press(`${mod}+a`)
    await page.keyboard.type('Tar and rope.')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Rousse said nothing.')
    await page.keyboard.press(LINE_START)
    await page.keyboard.type('/split')
    await page.keyboard.press('Enter')
    await expect
      .poll(async () => (await headings(view)).slice(0, 4))
      .toEqual(['Salt Flats', 'The Ferry', 'The Ferry (continued)', 'Rousse'])
    await expect(view.locator('.scene-text').nth(1)).toHaveText('Tar and rope.')
    await expect(view.locator('.scene-text').nth(2)).toHaveText('Rousse said nothing.')
    // The caret moves to the new scene.
    const outline = page.getByRole('navigation', { name: 'Outline' })
    const tick = (name: RegExp) => outline.getByRole('link', { name })
    await expect(tick(/^The Ferry \(continued\), Chapter 1/)).toHaveAttribute(
      'aria-current',
      'page',
    )

    // Merging The Ferry with what follows, from Cmd+K, puts the two halves back together.
    await expect(async () => {
      await view.getByText('Tar and rope.').click()
      await expect(tick(/^The Ferry, Chapter 1/)).toHaveAttribute('aria-current', 'page', {
        timeout: 1000,
      })
    }).toPass()
    await page.keyboard.press(`${mod}+k`)
    await page.getByRole('combobox').fill('merge with next')
    await page.getByRole('option', { name: /Merge with next scene/ }).click()
    await expect
      .poll(async () => (await headings(view)).slice(0, 3))
      .toEqual(['Salt Flats', 'The Ferry', 'Rousse'])
    await expect(view.locator('.scene-text').nth(1)).toContainText('Tar and rope.')
    await expect(view.locator('.scene-text').nth(1)).toContainText('Rousse said nothing.')
  })

  test('the whole book scrolls through every scene', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await asOneText(page, 'The whole book as one text')
    const view = page.getByRole('textbox', { name: /^Text of .*, 9 scenes/ })
    await expect(view.locator('.scene-heading')).toHaveCount(9)
    // Nothing in Write switches the view, and no scene's header opens it alone.
    await expect(page.getByTestId('write-view-switch')).toHaveCount(0)
    await expect(view.locator('.scene-head button')).toHaveCount(0)
    // The whole book opens no tab of its own: only the writer opens one.
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await expect(tabs.getByRole('link')).toHaveCount(0)

    // Every scene is a page at least as tall as the sheet's text area (under its top padding, which
    // the header floats over).
    const sheet = page.locator('.ms')
    const area = await sheet.evaluate(
      (el) => el.clientHeight - parseFloat(getComputedStyle(el).paddingTop),
    )
    const first = (await view.locator('.scene-section').first().boundingBox())!
    expect(first.height).toBeGreaterThanOrEqual(area - 1)

    // Selecting across two scenes and typing is refused, with a word why.
    await view.locator('.scene-text').first().click()
    await page.keyboard.press(`${mod}+a`)
    await page.keyboard.press(`${mod}+a`)
    await page.keyboard.type('x')
    await expect(
      page.getByRole('status').filter({ hasText: 'cannot run from one scene' }),
    ).toBeVisible()
    await expect(view.locator('.scene-heading')).toHaveCount(9)
  })

  test('a scene’s title in the whole book is the one scene alone shows, and renames it', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0102')
    // One scene, then the whole book at that scene.
    await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
    await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0102&scope=book'))
    const view = page.getByRole('textbox', { name: /^Text of .*, 9 scenes/ })
    const heading = view.locator('.scene-heading').nth(1)
    await expect(heading).toHaveValue('The Ferry')
    await expect(heading).toBeInViewport()
    const font = (el: Element) => getComputedStyle(el).font
    await heading.fill('The Old Ferry')
    await page.keyboard.press('Enter')
    // Enter goes down into the scene's text.
    await page.keyboard.type('Fog. ')
    await saved(page)
    await expect(
      page.getByRole('navigation', { name: 'Outline' }).getByRole('link', {
        name: /^The Old Ferry, Chapter 1/,
      }),
    ).toBeVisible()
    const inBook = await heading.evaluate(font)

    // And back to the scene alone: the same title, the same type.
    await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0102&scope=scene'))
    const title = page.getByRole('textbox', { name: 'Scene title' })
    await expect(title).toHaveValue('The Old Ferry')
    expect(await title.evaluate(font)).toBe(inBook)
    await expect(text(page)).toContainText('Fog. The ferry smelled')
  })
})

test.describe('special blocks', () => {
  test('verse keeps its lines, its kind changes from its menu, and it comes back', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0303')
    await text(page).click()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/verse')
    await expect(page.getByRole('option', { name: /Verse/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('Grey at dawn,')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('black at night.')
    const block = text(page).locator('.callout')
    await expect(block).toHaveAttribute('data-family', 'verse')
    await expect(block.locator('br')).toHaveCount(1)
    const kind = block.getByRole('combobox', { name: 'Kind of block' })
    await expect(kind).toHaveValue('verse')
    await kind.selectOption('letter')
    await expect(block).toHaveAttribute('data-family', 'letter')
    await saved(page)

    await page.getByRole('link', { name: /^The Harbour, Chapter 3/ }).click()
    await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Harbour')
    await page.getByRole('link', { name: /^Low Tide, Chapter 3/ }).click()
    const back = text(page).locator('.callout')
    await expect(back).toHaveAttribute('data-kind', 'letter')
    await expect(back).toContainText('Grey at dawn,')
    await expect(back.locator('br')).toHaveCount(1)
  })

  test('text messages sit on their sender’s side', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0303')
    await text(page).click()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/texts')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Maya: Where are you?')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Sam: On my way.')
    const block = text(page).locator('.callout')
    await block.getByRole('textbox', { name: /Whose phone/ }).fill('Sam')
    const msgs = block.locator('.callout-body > p')
    await expect(msgs).toHaveCount(2)
    await expect(msgs.nth(0)).toHaveClass(/msg head/)
    await expect(msgs.nth(1)).toHaveClass(/msg me/)
    await expect(msgs.nth(1).locator('strong')).toHaveText('Sam:')
  })

  test('a table from the slash menu, with rows added from inside it', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0303')
    await text(page).click()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/table')
    await page.keyboard.press('Enter')
    const table = text(page).locator('table')
    await expect(table.locator('th')).toHaveCount(3)
    await expect(table.locator('tr')).toHaveCount(3)
    await page.keyboard.type('Port')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Fare')
    await page.keyboard.press('Tab')
    await page.keyboard.type(' /add a r')
    await expect(page.getByRole('option', { name: /Add a row/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(table.locator('tr')).toHaveCount(4)
    await expect(table.locator('th').first()).toHaveText('Port')

    // Enter starts a new line in the cell; the column's alignment is set from the menu.
    await table.locator('td').first().click()
    await page.keyboard.type('Laurent')
    await page.keyboard.press('Enter')
    await page.keyboard.type('east')
    await expect(table.locator('td').first().locator('br')).toHaveCount(1)
    await expect(table.locator('tr')).toHaveCount(4)
    await page.keyboard.type(' /align right')
    await expect(page.getByRole('option', { name: /Align column right/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(table.locator('th').first()).toHaveAttribute('style', /text-align: right/)
    await expect(table.locator('td').first()).toHaveAttribute('style', /text-align: right/)
  })

  test('Tab indents a line of verse, Shift+Tab takes it back', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0303')
    await text(page).click()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/verse')
    await page.keyboard.press('Enter')
    await page.keyboard.type('The sea')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('is the same')
    await page.keyboard.press('Tab')
    const line = text(page).locator('.callout-body p')
    await expect(line).toHaveText('The sea\u00a0\u00a0\u00a0\u00a0is the same')
    await expect(text(page)).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(line).toHaveText('The seais the same')
  })
})
