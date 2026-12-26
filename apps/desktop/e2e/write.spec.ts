import { expect, test, type Page } from '@playwright/test'
import { downloadFromSettings, serveDictionaries } from './dictionaries'
import { pickOption, optionLabels, expectValue } from './select'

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

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })

test('Write opens the first scene with its chapter in the outline', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Salt Flats')
  await expect(page.getByRole('link', { name: /^Salt Flats, Chapter 1/ })).toHaveAttribute(
    'aria-current',
    'page',
  )
  // No breadcrumb repeats the title and the outline: the header names nothing, and holds the save
  // state and the text's controls at its right end.
  await expect(page.getByRole('navigation', { name: 'Location' })).toHaveCount(0)
  await expect(page.getByTitle('Switch project')).toHaveCount(0)
  await expect(page.getByTestId('save-status')).toBeVisible()
  await expect(text(page)).toContainText('The flats ran white')
  await expect(text(page)).toBeFocused()
})

test('Write draws straight from a link, in every view, with no error', async ({ page }) => {
  // Vue reports an error in setup on the console, and Write then draws nothing: the sample has no
  // server, so failed requests are not counted.
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource'))
      errors.push(m.text())
  })
  const chapter = encodeURIComponent('chapter:Manuscript/01 Chapter 1')
  for (const [link, shows] of [
    ['scene=SAMPLE0102', 'The ferry smelled'],
    ['scene=SAMPLE0102&scope=scene', 'The ferry smelled'],
    // The first thing opened, not reached from a scene alone.
    ['scene=SAMPLE0102&scope=book', 'The ferry smelled'],
    ['scope=book', 'The flats ran white'],
  ] as const) {
    await page.goto(`/#/p/sample/write?${link}`)
    await page.reload()
    await expect(page.locator('.ProseMirror').first(), link).toContainText(shows)
  }
  await page.goto(`/#/p/sample/write?scope=${chapter}`)
  await page.reload()
  await expect(page.getByTestId('chapter-page')).toContainText('Salt Flats')
  expect(errors).toEqual([])
})

test('ArrowDown and ArrowUp move a line at a time over a hyphenated word', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  // The first line ends on "every-" at this width: Chrome alone keeps the caret there.
  await text(page)
    .locator('p')
    .first()
    .click({ position: { x: 4, y: 4 } })
  // Where a line wraps at a space, the caret has a box on both lines and shows on the lower one.
  const caret = () =>
    page.evaluate(() => [...getSelection()!.getRangeAt(0).getClientRects()].at(-1)!.top)
  // The editor has taken in where the browser put the caret. Until then Chrome may still draw a
  // caret at a wrap on the upper line, and the next key would move from there.
  const settled = () =>
    expect
      .poll(() =>
        page.evaluate(() => {
          type Ed = {
            state: { selection: { head: number } }
            view: { posAtDOM(n: Node, o: number): number }
          }
          const ed = (document.querySelector('.ProseMirror') as unknown as { editor: Ed }).editor
          const s = getSelection()!
          return ed.view.posAtDOM(s.focusNode!, s.focusOffset) === ed.state.selection.head
        }),
      )
      .toBe(true)
  // Measured once the fonts have loaded, as the lines move by a pixel or two when they do.
  await page.evaluate(() => document.fonts.ready)
  await settled()
  const tops = [await caret()]
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowDown')
    await expect.poll(caret).toBeGreaterThan(tops.at(-1)! + 10)
    await settled()
    tops.push(await caret())
  }
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowUp')
    // Back on the same line, to a pixel or two: lines are far more than that apart.
    await expect.poll(async () => Math.abs((await caret()) - tops.at(-2 - i)!)).toBeLessThan(3)
    await settled()
  }
})

test('typing uses English typography and autosaves', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await text(page).click()
  await page.keyboard.type('"It\'s low," she said -- and waited...')
  await expect(text(page)).toContainText('“It’s low,” she said – and waited…')
  await expect(page.locator('[data-save]')).toHaveAttribute('data-save', /dirty|saving/)
  await saved(page)
  // The outline tick for this scene is no longer dotted once it has words.
  await expect(page.getByRole('link', { name: /^Low Tide, Chapter 3, \d+ words/ })).not.toHaveClass(
    /empty/,
  )
})

test('the outline opens another scene', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await page.getByRole('link', { name: /^The Harbour, Chapter 3/ }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Harbour')
  await expect(page).toHaveURL(/scene=SAMPLE0301/)
  await expect(
    page.getByRole('navigation', { name: 'Outline' }).getByRole('link', { name: /^The Harbour/ }),
  ).toHaveAttribute('aria-current', 'page')
})

test('renaming a scene updates the outline', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const title = page.getByRole('textbox', { name: 'Scene title' })
  // The box shows the scene's title once the scene has loaded; typing before that is replaced.
  await expect(title).toHaveValue('The Ferry')
  await title.fill('The Crossing')
  await title.press('Enter')
  await expect(page.getByRole('link', { name: /^The Crossing, Chapter 1/ })).toBeVisible()
})

test('a new scene lands after the current one', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('textbox', { name: 'Scene title' }).hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: /^New scene(?! from)/ }).click()
  // A novel numbers it by its place; the caret is in its text, and typing in the title box, where
  // the number shows faint, names it (docs/specs/2026-11-22-scene-names.md).
  const title = page.getByRole('textbox', { name: 'Scene title' })
  await expect(title).toHaveValue('')
  await expect(title).toHaveAttribute('placeholder', '2')
  await expect(text(page)).toBeFocused()
  // The scenes' rows, after the title page's.
  const ticks = page
    .getByRole('navigation', { name: 'Outline' })
    .locator('a.tk:not([data-testid="outline-title-page"])')
  await expect(ticks.nth(1)).toHaveAttribute('aria-label', /^2, Chapter 1/)
  await title.fill('The Crossing')
  await title.press('Enter')
  await expect(ticks.nth(1)).toHaveAttribute('aria-label', /^The Crossing, Chapter 1/)
})

test('the slash menu formats a line and stays out of the way of prose', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.press('Enter')
  const menu = page.getByRole('listbox', { name: 'Commands' })

  // `/h2` names the heading; the arrows and Enter pick it, and the typed word goes away.
  await page.keyboard.type('/head')
  await expect(menu.getByRole('option', { selected: true })).toContainText('Heading 1')
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('option', { selected: true })).toContainText('Heading 2')
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await page.keyboard.type('Part two')
  await expect(text(page).locator('h2')).toHaveText('Part two')

  // Escape keeps what was typed; a slash inside a word, or followed by a space, is just text.
  await page.keyboard.press('Enter')
  await page.keyboard.type('/quo')
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await page.keyboard.type(' and/or 1 / 2')
  await expect(menu).toBeHidden()
  await expect(text(page)).toContainText('/quo and/or 1 / 2')
})

test('the slash menu splits a scene at the caret', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.press('Enter')
  await page.keyboard.type('The second half starts here.')
  await page.keyboard.press('Home')
  await page.keyboard.type('/split')
  await page.keyboard.press('Enter')

  // The new scene follows the first, named after it.
  const title = page.getByRole('textbox', { name: 'Scene title' })
  await expect(title).toHaveValue('Salt Flats (continued)')
  await expect(title).toBeFocused()
  await expect(text(page)).toHaveText('The second half starts here.')
  // The scenes' rows, after the title page's.
  const ticks = page
    .getByRole('navigation', { name: 'Outline' })
    .locator('a.tk:not([data-testid="outline-title-page"])')
  await expect(ticks.nth(1)).toHaveAttribute('aria-label', /^Salt Flats \(continued\), Chapter 1/)
  await expect(async () => {
    await ticks.nth(0).click()
    await expect(text(page)).toContainText('The flats ran white', { timeout: 1000 })
  }).toPass()
  await expect(text(page)).not.toContainText('The second half starts here.')

  // A snapshot of the whole scene was taken first.
  await page.getByRole('textbox', { name: 'Scene title' }).hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'History', exact: true }).click()
  await expect(page.getByTestId('versions-panel')).toContainText('Before split')
})

test('a scene merges with the next one in its chapter', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('The flats ran white')
  await page.getByRole('textbox', { name: 'Scene title' }).hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'Merge with next scene' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'Merged The Ferry' })).toBeVisible()
  await expect(text(page)).toContainText('The flats ran white')
  await expect(text(page)).toContainText('The ferry smelled of tar')
  // The scenes' rows, after the title page's.
  const ticks = page
    .getByRole('navigation', { name: 'Outline' })
    .locator('a.tk:not([data-testid="outline-title-page"])')
  await expect(ticks.nth(1)).toHaveAttribute('aria-label', /^Rousse, Chapter 2/)

  // The slash menu does the same; the last scene of a chapter has nothing to merge with.
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/merge')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'No scene follows' })).toBeVisible()
})

test('a snapshot can be restored', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0203')
  const menu = async () => {
    await page.getByRole('textbox', { name: 'Scene title' }).hover()
    await page.getByRole('button', { name: 'Scene options' }).click()
  }
  await menu()
  await page.getByRole('menuitem', { name: 'Take a snapshot' }).click()
  // Its name is asked for; the date by default.
  await page
    .getByRole('dialog', { name: 'Take a snapshot' })
    .getByRole('button', { name: 'Take a snapshot' })
    .click()
  await expect(page.getByRole('status').filter({ hasText: 'Snapshot taken' })).toBeVisible()
  await text(page).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' She burned it.')
  await saved(page)
  await menu()
  await page.getByRole('menuitem', { name: 'History', exact: true }).click()
  // Picked, the version shows in place of the text, the words typed since marked.
  const panel = page.getByTestId('versions-panel')
  await panel.getByTestId('version').first().locator('button.pick').click()
  await expect(page.getByTestId('version-preview').locator('ins')).toHaveText(' She burned it.')
  await panel.getByTestId('version-restore').click()
  await expect(page.getByTestId('version-preview')).toBeHidden()
  await expect(text(page)).toHaveText("The handwriting was her mother's.")
})

test('a snapshot can be compared and only some changes restored', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0203')
  const menu = async () => {
    await page.getByRole('textbox', { name: 'Scene title' }).hover()
    await page.getByRole('button', { name: 'Scene options' }).click()
  }
  await menu()
  await page.getByRole('menuitem', { name: 'Take a snapshot' }).click()
  // Its name is asked for; the date by default.
  await page
    .getByRole('dialog', { name: 'Take a snapshot' })
    .getByRole('button', { name: 'Take a snapshot' })
    .click()
  await expect(page.getByRole('status').filter({ hasText: 'Snapshot taken' })).toBeVisible()
  await text(page).click()
  await page.keyboard.press('Home')
  await page.keyboard.type('Later, ')
  await page.keyboard.press('End')
  await page.keyboard.type(' She burned it.')
  await saved(page)
  await menu()
  await page.getByRole('menuitem', { name: 'History', exact: true }).click()
  const panel = page.getByTestId('versions-panel')
  await panel.getByTestId('version').first().locator('button.pick').click()
  await panel.getByTestId('version-compare').click()

  // Beside the text, not in a window.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const pane = page.getByTestId('beside-pane')
  await expect(pane.getByRole('heading')).toHaveText('Compare snapshots')
  // Its controls are in the drawer, under History; the pane holds the text.
  await expect(pane.getByTestId('compare-controls')).toHaveCount(0)
  await expect(page.getByTestId('compare-in-drawer')).toBeVisible()
  await expect(pane.getByRole('status')).toHaveText('2 changes')
  const diff = pane.getByTestId('compare-diff')
  // Side by side, the pane holds the snapshot alone (the text now is on the sheet): what it lacks
  // is struck.
  await expect(diff.locator('.gone')).toHaveText(['Later, ', ' She burned it.'])
  await page.getByTestId('compare-in-drawer').getByRole('radio', { name: 'Inline' }).click()
  await expect(diff.locator('ins')).toHaveCount(2)
  // Take back only the second change: the ending goes, the new opening stays.
  await pane.getByRole('checkbox', { name: 'Take back change 2' }).check()
  await pane.getByRole('button', { name: 'Restore 1 change' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Changes restored' })).toBeVisible()
  await expect(text(page)).toHaveText("Later, The handwriting was her mother's.")
  // The pane reads the text again: one change left. Closing it gives the pane back.
  await expect(pane.getByRole('status')).toHaveText('1 change')
  await pane.getByTestId('beside-close').click()
  await expect(pane).toBeHidden()
})

test('a French project gets French typography', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByRole('menuitem', { name: 'New project' }).click()
  const dialog = page.getByRole('dialog', { name: 'New project' })
  await dialog.getByLabel('Title').fill('Les Marées')
  // One menu for the language and its spelling, behind the chip it shares with the AI setup.
  await dialog.getByTestId('create-details').click()
  await pickOption(page.getByTestId('create-details-menu').getByLabel('Language of the text'), {
    label: 'French (France)',
  })
  // Start writing: an empty book, one chapter and one scene.
  await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByRole('button', { name: 'Start writing' }).click()
  // Its scene numbered, as a novel names new scenes (docs/specs/2026-11-22-scene-names.md).
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveAttribute(
    'placeholder',
    '1',
  )
  await text(page).click()
  await page.keyboard.type('<<Bonjour>> dit-elle. Pourquoi ? Il est 10:30.')
  await expect(text(page)).toContainText('« Bonjour » dit-elle. Pourquoi ? Il est 10:30.')
  await expect(text(page)).toHaveAttribute('lang', 'fr')
})

test('Quebec French keeps ; ! ? against the word and knows Quebec words', async ({ page }) => {
  await serveDictionaries(page)
  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByRole('menuitem', { name: 'New project' }).click()
  const dialog = page.getByRole('dialog', { name: 'New project' })
  await dialog.getByLabel('Title').fill('Les Bécosses')
  await dialog.getByTestId('create-details').click()
  await pickOption(page.getByTestId('create-details-menu').getByLabel('Language of the text'), {
    label: 'French (Canada)',
  })
  await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByRole('button', { name: 'Start writing' }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveAttribute(
    'placeholder',
    '1',
  )
  await downloadFromSettings(page, 'fr')
  await text(page).click()
  await page.keyboard.type('Pourquoi ? Une toune, une tounne ! Il dit : oui.')
  const typed = await text(page).innerText()
  expect(typed).toContain('Pourquoi? Une toune, une tounne! Il dit : oui.')
  const wrong = text(page).locator('.spell-error')
  await expect(wrong).toHaveText(['tounne'], { timeout: 10000 })
  await saved(page)

  // From France, the same French dictionary underlines the Quebec word too.
  await page.locator('button[data-lens="publish"]').click()
  await page
    .getByRole('navigation', { name: 'Publish' })
    .getByRole('link', { name: 'Details' })
    .click()
  await pickOption(page.getByRole('combobox', { name: /^Spelling/ }), { label: 'French (France)' })
  await page.locator('button[data-lens="write"]').click()
  await expect(wrong).toHaveText(['toune', 'tounne'], { timeout: 10000 })
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Vraiment ?')
  expect(await text(page).innerText()).toContain('Vraiment ?')
})

test('misspelled words are underlined offline and can be corrected', async ({ page }) => {
  await serveDictionaries(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await downloadFromSettings(page, 'en-GB')
  await text(page).click()
  await page.keyboard.type('The harbour at dusk, and teh colour of the water. ')
  const wrong = text(page).locator('.spell-error')
  await expect(wrong).toHaveCount(1, { timeout: 10000 })
  await expect(wrong).toHaveText('teh')
  await wrong.click({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Spelling of teh' })
  await menu.getByRole('menuitem', { name: 'the', exact: true }).click()
  await expect(text(page)).toContainText('and the colour')
  await expect(wrong).toHaveCount(0)
})

/** The middle of a word in the text, on screen. */
async function wordBox(page: Page, word: string) {
  return page.evaluate((word) => {
    const walker = document.createTreeWalker(
      document.querySelector('.ProseMirror')!,
      NodeFilter.SHOW_TEXT,
    )
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent!.indexOf(word)
      if (i < 0) continue
      const r = document.createRange()
      r.setStart(n, i + 1)
      r.setEnd(n, i + word.length - 1)
      const b = r.getBoundingClientRect()
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    throw new Error(`No ${word} in the text`)
  }, word)
}

test('the thesaurus downloads once from the menu, then looks words up offline', async ({
  page,
}) => {
  const asked = await serveDictionaries(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Happy, she ran home.')
  await saved(page)

  // Shift-F7 on "ran": nothing is fetched until the writer asks for the thesaurus.
  const ran = await wordBox(page, 'ran')
  await page.mouse.click(ran.x, ran.y)
  await page.keyboard.press('Shift+F7')
  const menu = page.getByRole('dialog', { name: 'Thesaurus: ran' })
  await expect(menu).toContainText('Synonyms need a thesaurus: English thesaurus (WordNet)')
  expect(asked).toEqual([])
  await menu.getByRole('button', { name: 'Download' }).click()
  // The entry is "run", with its definitions.
  await expect(menu).toContainText('Results for run', { timeout: 15000 })
  await expect(menu).toContainText("move fast by using one's feet")
  expect(asked).toEqual([
    expect.stringMatching(
      /^https:\/\/dictionaries\.meetshiro\.com\/shiro-thesaurus-en@.+\/index\.thesaurus$/,
    ),
  ])
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(text(page)).toBeFocused()

  // A right-click on "Happy", from the kept copy: synonyms and opposites; the replacement keeps
  // the capital.
  const happy = await wordBox(page, 'Happy')
  await page.mouse.click(happy.x, happy.y, { button: 'right' })
  const lookup = page.getByRole('dialog', { name: 'Thesaurus: Happy' })
  await expect(lookup.getByRole('group', { name: 'Opposite' }).first()).toContainText('unhappy')
  await lookup.getByRole('button', { name: 'Replace with glad' }).first().click()
  await expect(text(page)).toContainText('Glad, she ran home.')
  expect(asked).toHaveLength(1)

  // Settings lists it under Synonyms, beside the spelling dictionaries, to remove it.
  await page.goto('/#/settings/editor?from=sample')
  await expect(
    page.getByRole('region', { name: 'Spelling' }).getByTestId('dictionary-en-GB'),
  ).toBeVisible()
  const row = page.getByRole('region', { name: 'Synonyms' }).getByTestId('dictionary-thesaurus-en')
  await expect(row).toContainText('English thesaurus (WordNet)')
  await row.getByRole('button', { name: 'Remove' }).click()
  await expect(row.getByRole('button', { name: /^Download/ })).toBeVisible()
})

test('the French thesaurus gives definitions and opposites, and finds conjugated verbs', async ({
  page,
}) => {
  const asked = await serveDictionaries(page)
  const lens = (name: string) => page.locator(`button[data-lens="${name}"]`)
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await lens('publish').click()
  await page
    .getByRole('navigation', { name: 'Publish' })
    .getByRole('link', { name: 'Details' })
    .click()
  await pickOption(page.getByRole('combobox', { name: /^Language/ }), 'fr')
  await lens('write').click()
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Il était heureux, il mangeait.')
  await saved(page)

  // One download, both files: the Wiktionnaire's meanings and Dicollecte's synonyms.
  const happy = await wordBox(page, 'heureux')
  await page.mouse.click(happy.x, happy.y, { button: 'right' })
  const menu = page.getByRole('dialog', { name: 'Thesaurus: heureux' })
  await expect(menu).toContainText('French thesaurus (Wiktionnaire)')
  await menu.getByRole('button', { name: 'Download' }).click()
  await expect(menu).toContainText('Qui jouit du bonheur', { timeout: 15000 })
  expect(asked.map((u) => u.split('/').pop()).sort()).toEqual([
    'index.thesaurus',
    'wiktionnaire.thesaurus',
  ])
  expect(
    asked.every((u) => u.startsWith('https://dictionaries.meetshiro.com/shiro-thesaurus-fr@')),
  ).toBe(true)
  await expect(menu.getByRole('group', { name: 'Opposite' }).first()).toContainText('malheureux')
  await menu.getByRole('button', { name: 'Replace with content' }).first().click()
  await expect(text(page)).toContainText('Il était content, il mangeait.')

  // "mangeait" finds manger; its meanings past the first eight are a click away.
  const ate = await wordBox(page, 'mangeait')
  await page.mouse.click(ate.x, ate.y, { button: 'right' })
  const verb = page.getByRole('dialog', { name: 'Thesaurus: mangeait' })
  await expect(verb).toContainText('Results for manger')
  await expect(verb).toContainText('Mâcher et avaler un aliment')
  const meanings = verb.locator('.sense')
  await expect(meanings).toHaveCount(8)
  await verb.getByRole('button', { name: /^Show all \d+ meanings$/ }).click()
  expect(await meanings.count()).toBeGreaterThan(8)
  await expect(verb.getByRole('button', { name: /^Show all \d+ meanings$/ })).toHaveCount(0)
})

test('the project’s spelling decides which spellings are underlined', async ({ page }) => {
  const asked = await serveDictionaries(page)
  const lens = (name: string) => page.locator(`button[data-lens="${name}"]`)
  const spelling = page.getByRole('combobox', { name: /^Spelling/ })
  const colour = text(page).locator('.spell-error', { hasText: /^colou?r$/ })
  async function choose(variant: string) {
    await lens('publish').click()
    await page
      .getByRole('navigation', { name: 'Publish' })
      .getByRole('link', { name: 'Details' })
      .click()
    await pickOption(spelling, { label: variant })
    await lens('write').click()
    await expect(text(page)).toContainText('The colour, the color.')
  }

  // The sample is British. Write says nothing of a missing dictionary and downloads nothing
  // until the writer asks, in Settings.
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toBeVisible()
  await expect(page.getByText('dictionary')).toHaveCount(0)
  expect(asked).toEqual([])
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' The colour, the color.')
  await saved(page)
  await downloadFromSettings(page, 'en-GB')
  await expect(colour).toHaveText(['color'], { timeout: 10000 })
  expect(asked.every((u) => u.startsWith('https://dictionaries.meetshiro.com/'))).toBe(true)

  // American needs its own dictionary; once here, it holds the book to American spelling.
  await choose('American English')
  await downloadFromSettings(page, 'en-US')
  await expect(colour).toHaveText(['colour'], { timeout: 10000 })
  // Back to British: its dictionary is still on this device.
  await choose('British English')
  await expect(colour).toHaveText(['color'], { timeout: 10000 })

  // A new language starts from its default region, each one offered.
  await lens('publish').click()
  await pickOption(page.getByRole('combobox', { name: /^Language/ }), 'fr')
  await expectValue(spelling, 'fr-FR')
  expect(await optionLabels(spelling)).toEqual([
    'French (France)',
    'French (Canada)',
    'French (Belgium)',
    'French (Switzerland)',
  ])
})

test('dictionaries come from jsDelivr when Shiro’s mirror is down, and can be removed', async ({
  page,
}) => {
  const asked = await serveDictionaries(page, { mirror: 'down' })
  await page.goto('/#/settings/editor?from=sample')
  const row = page.getByTestId('dictionary-en-CA')
  await expect(row).toContainText('Canadian English')
  await expect(row).toContainText('(MIT AND BSD)')
  await row.getByRole('button', { name: /^Download, \d+ KB$/ }).click()
  await expect(row.getByRole('button', { name: 'Remove' })).toBeVisible({ timeout: 10000 })
  expect(asked[0]).toBe('https://dictionaries.meetshiro.com/dictionary-en-ca@3.0.0/index.aff')
  expect(asked).toContain('https://cdn.jsdelivr.net/npm/dictionary-en-ca@3.0.0/index.dic')
  await row.getByRole('button', { name: 'Remove' }).click()
  await expect(row.getByRole('button', { name: /^Download/ })).toBeVisible()
})

test('a word added to the dictionary is no longer underlined', async ({ page }) => {
  await serveDictionaries(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await downloadFromSettings(page, 'en-GB')
  await text(page).click()
  await page.keyboard.type('Brannagh waited. ')
  const wrong = text(page).locator('.spell-error')
  await expect(wrong).toHaveText('Brannagh', { timeout: 10000 })
  await wrong.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Add to dictionary' }).click()
  await expect(wrong).toHaveCount(0)
  // Keys typed while the menu closes go to the menu: wait for the text to have focus again.
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(text(page)).toBeFocused()
  // The right-click may have moved the caret into the word: type from the end of the scene.
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Brannagh slept.')
  await page.waitForTimeout(800)
  await expect(wrong).toHaveCount(0)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 } })

  test('the scene fits the screen, and the account stays in reach', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0301')
    await expect(text(page)).toContainText('Mara reached the harbour')
    const width = await page.evaluate(() => {
      const right = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().right
      return { sheet: right('.write'), text: right('.manuscript'), page: innerWidth }
    })
    expect(width.sheet).toBeLessThanOrEqual(width.page)
    expect(width.text).toBeLessThanOrEqual(width.page)
    // The account is on the book's page, behind ‹.
    await page.getByTestId('phone-back').click()
    const account = await page.getByRole('button', { name: 'Account and settings' }).boundingBox()
    expect(account!.x + account!.width).toBeLessThanOrEqual(width.page)
    expect(account!.width).toBeGreaterThanOrEqual(40)
  })

  test('the sheet ends at the screen, Shiro waits closed, and typing stays above the keys', async ({
    page,
  }) => {
    // A keyboard that covers the bottom 300px, as a phone's does, without resizing the page.
    await page.addInitScript(() => {
      const target = new EventTarget()
      const w = window as unknown as { kb: number; setKb: (h: number) => void }
      w.kb = 0
      Object.defineProperty(window, 'visualViewport', {
        get: () => ({
          get height() {
            return innerHeight - w.kb
          },
          width: innerWidth,
          offsetTop: 0,
          offsetLeft: 0,
          scale: 1,
          addEventListener: target.addEventListener.bind(target),
          removeEventListener: target.removeEventListener.bind(target),
        }),
      })
      w.setKb = (h) => {
        w.kb = h
        target.dispatchEvent(new Event('resize'))
      }
    })
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(text(page)).toBeVisible()
    // Saved open on a computer or not, on a phone Shiro does not cover the screen at launch.
    await expect(page.locator('.shell .panel')).toHaveCount(0)
    const sheet = await page.locator('.ms').boundingBox()
    expect(sheet!.y + sheet!.height).toBeLessThanOrEqual(800)
    await text(page).click()
    await page.evaluate(() => (window as unknown as { setKb: (h: number) => void }).setKb(300))
    const keys = page.getByTestId('keyboard-bar')
    await expect(keys).toBeVisible()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.type(' She typed on.')
    const caret = await page.evaluate(() => {
      const r = getSelection()!.getRangeAt(0).getBoundingClientRect()
      return r.bottom
    })
    const row = await keys.boundingBox()
    expect(caret).toBeLessThanOrEqual(row!.y)
  })

  test('the scene’s place in the header opens the outline, which goes where it says', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const place = page.getByTestId('write-place')
    await expect(place).toContainText('Chapter 1')
    await expect(place).toContainText('Salt Flats')
    await place.click()
    const sheet = page.getByTestId('outline-sheet')
    await expect(sheet).toBeVisible()
    await sheet.getByText('Rousse', { exact: true }).click()
    await expect(sheet).toHaveCount(0)
    await expect(place).toContainText('Chapter 2')
    await expect(place).toContainText('Rousse')
  })

  test('the outline’s New opens its menu over the sheet, and makes a scene', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await page.getByTestId('write-place').click()
    const sheet = page.getByTestId('outline-sheet')
    await sheet.getByTestId('outline-new').click()
    const item = page.getByTestId('outline-new-scene')
    await expect(item).toBeVisible()
    // The menu is in front of the sheet, not hidden behind it: a tap on it lands on it.
    // Asked until the menu has slid into place.
    await expect
      .poll(() =>
        item.evaluate((el) => {
          const b = el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
        }),
      )
      .toBe(true)
    await item.click()
    await expect(sheet).toHaveCount(0)
  })

  test('the Board’s chapters stack one under the other', async ({ page }) => {
    await page.goto('/#/p/sample/board')
    const columns = page.locator('.columns > .column')
    await expect(columns.nth(1)).toBeVisible()
    const boxes = await columns.evaluateAll((els) =>
      els.slice(0, 3).map((e) => {
        const r = e.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom }
      }),
    )
    for (let i = 1; i < boxes.length; i++)
      expect(boxes[i]!.top).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom)
  })
})

test.describe('on a tablet held upright', () => {
  test.use({ viewport: { width: 810, height: 1080 } })

  test('the rail is beside the sheet, and the outline opens from the scene’s place', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(text(page)).toContainText('The flats ran white')
    await expect(page.locator('.rail')).toBeVisible()
    await expect(page.locator('.phone-lenses')).toHaveCount(0)
    await page.getByTestId('write-place').click()
    await expect(page.getByTestId('outline-sheet')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('outline-sheet')).toHaveCount(0)
  })
})

test('typing in the whole book never says the scene changed outside Shiro', async ({ page }) => {
  // The scene Write opened on stays loaded beside the continuous text; a file event after the
  // writer's own saves must not read it as changed elsewhere and reload it.
  await page.goto('/#/p/sample/write?scene=SAMPLE0301&scope=book')
  const scene = text(page).getByText('He held the coat out to her')
  await scene.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' The lamp swung once.')
  await saved(page)
  await page.evaluate(
    (p) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside('sample', p, (old) => old),
    'Manuscript/03 Chapter 3/01 The Harbour.md',
  )
  await page.waitForTimeout(500)
  await expect(page.getByText('This scene changed outside Shiro and was reloaded.')).toHaveCount(0)
  await expect(text(page)).toContainText('The lamp swung once.')
})

test('the whole book still reads again a scene another app changed', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0301&scope=book')
  await text(page).getByText('He held the coat out to her').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' She shivered.')
  await saved(page)
  await page.evaluate(
    (p) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside('sample', p, (old) =>
        old.replace(/\n$/, '\n\nThe gulls had gone inland.\n'),
      ),
    'Manuscript/03 Chapter 3/01 The Harbour.md',
  )
  await expect(page.getByText('Scenes changed outside Shiro and were reloaded.')).toBeVisible()
  await expect(text(page)).toContainText('The gulls had gone inland.')
  await expect(text(page)).toContainText('She shivered.')
})

// docs/specs/2026-11-22-scene-names.md: a novel numbers its new scenes and puts the caret in the
// text; Titles has each new one named first, "Scene 2" until then.
test('New scenes: numbers in a novel, or a title to type first', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=book')
  const hint = page.getByTestId('book-new-scenes-hint')
  await expect(page.getByTestId('book-new-scenes')).toContainText('Automatic: Numbers')
  await expect(hint).toHaveText('Shiro names new scenes by their place until you name them: 1, 2.')
  await pickOption(page.getByTestId('book-new-scenes'), 'word')
  await expect(hint).toContainText('Scene 1, Scene 2')
  await pickOption(page.getByTestId('book-new-scenes'), 'title')
  await expect(hint).toHaveText('You name each new scene as you make it. Until then: Scene 1.')

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const title = page.getByRole('textbox', { name: 'Scene title' })
  await expect(title).toHaveValue('Salt Flats')
  await title.hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: /^New scene(?! from)/ }).click()
  await expect(title).toHaveAttribute('placeholder', 'Scene 2')
  await expect(title).toBeFocused()
  await page.keyboard.type('The Crossing')
  await page.keyboard.press('Enter')
  await expect(
    page
      .getByRole('navigation', { name: 'Outline' })
      .locator('a.tk:not([data-testid="outline-title-page"])')
      .nth(1),
  ).toHaveAttribute('aria-label', /^The Crossing, Chapter 1/)
})

test('the drawer opens and closes beside the text without losing the line being read', async ({
  page,
}) => {
  // The whole book, long enough to read well down into it.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book')
  const ms = page.locator('.write .ms')
  await expect(ms.locator('.ProseMirror')).toBeVisible()
  await page.mouse.move(600, 500)
  await page.mouse.wheel(0, 3000)
  await expect.poll(() => ms.evaluate((el) => el.scrollTop)).toBeGreaterThan(2000)
  type Held = { node: Node; at: number }
  // The letter a little under the column's top, in the middle of the text: the place is held there.
  await ms.evaluate((el) => {
    const frame = el.getBoundingClientRect()
    const pm = el.querySelector('.ProseMirror')!.getBoundingClientRect()
    const r = document.caretRangeFromPoint(pm.left + pm.width / 2, frame.top + 96)!
    const at = Math.min(r.startOffset, r.startContainer.textContent!.length - 1)
    ;(window as unknown as { held: Held }).held = { node: r.startContainer, at }
  })
  // How far under the column's top that letter's line is, as the text lies now.
  const y = () =>
    ms.evaluate((el) => {
      const { node, at } = (window as unknown as { held: Held }).held
      const line = document.createRange()
      line.setStart(node, at)
      line.setEnd(node, at + 1)
      return line.getClientRects()[0]!.top - el.getBoundingClientRect().top
    })
  const still = async () => {
    let now = 0
    await expect(async () => {
      const a = await y()
      await page.waitForTimeout(400)
      now = await y()
      expect(now).toBe(a)
    }).toPass({ timeout: 15_000 })
    return now
  }
  // Every width the text takes while the drawer slides.
  const watchWidths = () =>
    page.evaluate(() => {
      const pm = document.querySelector('.write .ProseMirror')!
      const seen = new Set<number>()
      ;(window as unknown as { widths: Set<number> }).widths = seen
      const t0 = performance.now()
      const look = () => {
        seen.add(Math.round(pm.getBoundingClientRect().width))
        if (performance.now() - t0 < 1000) requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
  const before = await still()
  const toggle = page.getByTestId('scene-page-toggle')

  for (const open of [true, false]) {
    await watchWidths()
    await toggle.click()
    await expect(page.getByTestId('scene-page')).toHaveCount(open ? 1 : 0)
    // The line being read stays at the same height (to a pixel: the scroll is in whole pixels)...
    expect(Math.abs((await still()) - before)).toBeLessThanOrEqual(1)
    // ...and the lines wrap once, not on every frame of the slide.
    await page.waitForTimeout(1000)
    expect(
      await page.evaluate(() => (window as unknown as { widths: Set<number> }).widths.size),
    ).toBeLessThanOrEqual(2)
  }
})
