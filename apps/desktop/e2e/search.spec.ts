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
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('⌘K finds a passage from a description, and opens the scene at it', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  // No scene holds this sentence, so text search finds nothing; the passages are ranked by their
  // words, since there is no search model.
  await page.getByRole('combobox').fill('the scene where the wind carries salt to her teeth')
  const group = page.getByRole('group', { name: 'Passages' })
  await expect(group).toBeVisible()
  const first = group.getByRole('option').first()
  await expect(first).toContainText('Salt Flats')
  await expect(first).toContainText('¶1 to 2')
  await first.click()
  await expect(page.locator('.ProseMirror')).toContainText('The flats ran white')
  await expect(page).toHaveURL(/scene=SAMPLE0101/)
})

test('a result in the text opens the scene at those very words, lit', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.locator('.ProseMirror')).toContainText('The ferry smelled')
  await page.keyboard.press('ControlOrMeta+k')
  // Typed in another case: the words are found as search finds them.
  await page.getByRole('combobox').fill('SAW HER')
  await page
    .getByRole('option', { name: /Salt Flats/ })
    .first()
    .click()
  const spot = page.locator('.ProseMirror .search-spot')
  await expect(spot).toHaveText('saw her')
  await expect(spot).toBeInViewport()
  await expect(page).toHaveURL(/scene=SAMPLE0101/)
  await expect(page).not.toHaveURL(/find=/)
  // The caret sits after them, so a key pressed does not type over them; moving it puts the light
  // out, even within them.
  await page.keyboard.press('ArrowLeft')
  await expect(spot).toHaveCount(0)
  // The scene open already: Enter lights the words in it too.
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('wind carried')
  await page.keyboard.press('Enter')
  await expect(spot).toHaveText('wind carried')
})

test('in the whole book, a result lights the words in their scene', async ({ page }) => {
  // The writer reads the book as one text, as Shiro starts.
  await page.addInitScript(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem('shiro.ui', JSON.stringify({ ...ui, editor: { view: 'book' } }))
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page).toHaveURL(/scope=book/)
  await expect(page.locator('.ProseMirror')).toContainText('The ferry smelled')
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('wind carried')
  await page
    .getByRole('option', { name: /Salt Flats/ })
    .first()
    .click()
  const spot = page.locator('.ProseMirror .search-spot')
  await expect(spot).toHaveText('wind carried')
  await expect(spot).toBeInViewport()
  await expect(page).toHaveURL(/scope=book/)
  await expect(page).not.toHaveURL(/find=/)
})

test('words found in the text can go to find and replace, for the project or one scene', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.locator('.ProseMirror')).toContainText('The ferry smelled')
  await page.keyboard.press('ControlOrMeta+k')
  const box = page.getByRole('combobox', { name: 'Search and commands' })
  await box.fill('the weather')
  // A row under the results hands the words over, with the sheet's own keys.
  await page.getByRole('option', { name: /^Find and replace “the weather”/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Find and replace' })
  await expect(sheet.getByRole('textbox', { name: 'Find' })).toHaveValue('the weather')
  await expect(sheet.getByRole('combobox', { name: 'Search in' })).toHaveText('Manuscript')
  await expect(sheet.getByRole('status')).toContainText('1 match in 1 document')
  // Cmd+K has gone (it takes an Escape while it closes), and the field has the focus.
  await expect(box).toHaveCount(0)
  await expect(sheet.getByRole('textbox', { name: 'Find' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  // → on a result: find and replace in that scene alone, named, though another one is open.
  await page.keyboard.press('ControlOrMeta+k')
  await box.fill('wave at weather')
  await page
    .getByRole('option', { name: /Salt Flats/ })
    .first()
    .hover()
  await box.press('ArrowRight')
  await page.getByRole('option', { name: 'Find and replace in it' }).click()
  await expect(sheet.getByRole('textbox', { name: 'Find' })).toHaveValue('wave at weather')
  const scope = sheet.getByRole('combobox', { name: 'Search in' })
  await expect(scope).toHaveText('Only “Salt Flats”')
  await expect(sheet.getByRole('status')).toContainText('1 match in 1 document')
})

test('one search, at the foot of the rail above the account, in every lens and on Home', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  const search = page.getByTestId('project-search')
  await expect(search).toBeVisible()
  await expect(search).toHaveAccessibleName('Search the project')
  // It sits in the rail, not in the sheet's header with the lens's own tools.
  await expect(page.locator('.sheet').getByTestId('project-search')).toHaveCount(0)
  const spot = (await search.boundingBox())!
  const account = (await page.locator('.rail .account').boundingBox())!
  expect(spot.y + spot.height).toBeLessThan(account.y + 1)
  const above = { x: spot.x - account.x, y: spot.y - account.y }
  for (const lens of ['publish', 'write', 'world']) {
    await page.goto(`/#/p/sample/${lens}`)
    await expect(search).toBeVisible()
    const here = (await search.boundingBox())!
    expect(Math.abs(here.x - spot.x) + Math.abs(here.y - spot.y)).toBeLessThan(2)
  }
  // Home keeps it in the same spot above the account, for the projects. (The sample is in a series,
  // whose wider rail moves the account itself.)
  await page.goto('/#/')
  await expect(search).toHaveAccessibleName('Search projects')
  const home = (await search.boundingBox())!
  const homeAccount = (await page.locator('.account-foot .account').boundingBox())!
  const homeAbove = { x: home.x - homeAccount.x, y: home.y - homeAccount.y }
  expect(Math.abs(homeAbove.x - above.x) + Math.abs(homeAbove.y - above.y)).toBeLessThan(2)
  await page.goto('/#/p/sample/world')
  // It opens Cmd+K, which finds scenes and World entries in one list.
  await search.click()
  const box = page.getByRole('combobox', { name: 'Search and commands' })
  await expect(box).toBeFocused()
  await box.fill('mara')
  // The entry whose name it is leads the list, over the scenes that only say it.
  await expect(page.getByRole('option').first()).toContainText('Mara Vey')
  await expect(page.getByRole('group', { name: 'Scenes and notes' })).toBeVisible()
})

test('Cmd+K opens on what was last open, the stars and the commands run most', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.ProseMirror')).toContainText('The flats ran white')
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.locator('.ProseMirror')).toContainText('The ferry smelled')
  await page.keyboard.press('ControlOrMeta+k')
  // Before a word is typed: what was open before this scene, then the commands, with one row for
  // all of them. The scene being written is not offered, since it is already open.
  const recent = page.getByRole('group', { name: 'Recent' })
  await expect(recent.getByRole('option').first()).toContainText('Salt Flats')
  await expect(recent.getByRole('option').first()).toContainText('just now')
  const commands = page.getByRole('group', { name: 'Commands' })
  await expect(commands.getByRole('option', { name: /New scene/ })).toBeVisible()
  // Running a command puts it among the few shown at rest next time.
  await page.getByRole('option', { name: /^Take a snapshot/ }).click()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(commands.getByRole('option').first()).toContainText('Take a snapshot')
  // The last row opens the full list, the same as typing >.
  await page.getByRole('option', { name: /^All commands/ }).click()
  await expect(page.getByTestId('palette-chip')).toHaveText('Commands')
  await expect(page.getByRole('option', { name: /Split scene at the caret/ })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Recent' })).toHaveCount(0)
})

test('Recent also lists what was changed without being opened here', async ({ page }) => {
  // Only The Ferry is opened; Salt Flats changes through Replace all, as another device, a
  // co-author or an agent would change it.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.locator('.ProseMirror')).toContainText('The ferry smelled')
  await page.keyboard.press('ControlOrMeta+Alt+h')
  const sheet = page.getByRole('dialog', { name: 'Find and replace' })
  await sheet.getByRole('textbox', { name: 'Find' }).fill('The flats ran white')
  await expect(sheet.getByRole('status')).toContainText('1 match in 1 document')
  await sheet.getByRole('textbox', { name: 'Replace with' }).fill('The flats ran pale')
  await sheet.getByRole('button', { name: 'Replace all' }).click()
  await expect(sheet.getByRole('status')).toContainText('replaced')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+k')
  const recent = page.getByRole('group', { name: 'Recent' })
  await expect(recent.getByRole('option').first()).toContainText('Salt Flats')
  await expect(recent.getByRole('option').first()).toContainText('just now')
})

test('a sign narrows the list to one kind, and shows as a chip', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  const box = page.getByRole('combobox')
  await box.press('@')
  await expect(page.getByTestId('palette-chip')).toHaveText('World')
  await expect(box).toHaveValue('')
  await box.pressSequentially('ma')
  // Only World entries are left: the scenes that hold "ma" are not listed.
  await expect(page.getByRole('option')).toHaveCount(2)
  await expect(page.getByRole('option').last()).toContainText('Mara Vey')
  // Backspace on an empty field drops the chip and searches everything again.
  await box.press('Backspace')
  await box.press('Backspace')
  await box.press('Backspace')
  await expect(page.getByTestId('palette-chip')).toHaveCount(0)
})

test('the best match leads, and the preview shows the lit result', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('mara')
  // The entry named "Mara Vey" is lifted above the scenes that merely say her name.
  const best = page.getByRole('group', { name: 'Best match' })
  await expect(best.getByRole('option')).toContainText('Mara Vey')
  const preview = page.getByTestId('palette-preview')
  await expect(preview).toContainText('Mara Vey')
  await expect(preview).toContainText('Characters')
  await page.getByRole('combobox').fill('salt')
  await expect(preview).toContainText('Salt Flats')
  await expect(preview).toContainText('words')
  await expect(preview.locator('mark')).toHaveText('salt')
})

test('a result shows the text as it reads, never the Markdown it is saved as', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const sheet = page.getByRole('textbox', { name: /^Text of/ })
  await expect(sheet).toBeFocused()
  // Underlined text is saved between <u> and </u>.
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+u')
  await expect(sheet.locator('u')).toHaveText(/^The ferry smelled/)
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-word-save', 'saved', {
    timeout: 5000,
  })
  const preview = page.getByTestId('palette-preview')
  // Found by its words: the row and the preview beside it.
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('smelled')
  const row = page.getByRole('option', { name: /The Ferry/ }).first()
  await expect(row).toContainText('The ferry smelled of tar and wet rope.')
  await expect(row).not.toContainText('<')
  await row.hover()
  await expect(preview).toContainText('The ferry smelled of tar and wet rope.')
  await expect(preview).not.toContainText('<')
  await expect(preview.locator('mark')).toHaveText('smelled')
  // Found by a description of it.
  await page.getByRole('combobox').fill('the boat that smells of rope and tar')
  const passage = page.getByRole('group', { name: 'Passages' }).getByRole('option').first()
  await expect(passage).toContainText('The Ferry')
  await expect(passage).toContainText('The ferry smelled of tar and wet rope.')
  await expect(passage).not.toContainText('<')
  await passage.hover()
  await expect(preview).toContainText('The ferry smelled of tar and wet rope.')
  await expect(preview).not.toContainText('<')
})

test('→ lists what else can be done with a result, and ⌘↵ opens it beside', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.locator('.ProseMirror')).toContainText('The ferry smelled')
  await page.keyboard.press('ControlOrMeta+k')
  const box = page.getByRole('combobox')
  await box.fill('salt flats')
  await box.press('ArrowRight')
  await expect(page.getByTestId('palette-chip')).toHaveText('Salt Flats')
  await expect(page.getByRole('option', { name: 'Open beside' })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Ask Shiro about it' })).toBeVisible()
  // Left steps back to the results, keeping what was typed.
  await box.press('ArrowLeft')
  await expect(page.getByTestId('palette-chip')).toHaveCount(0)
  await expect(box).toHaveValue('salt flats')
  await box.press('ControlOrMeta+Enter')
  await expect(page.getByTestId('beside-pane')).toContainText('The flats ran white')
})

test('a question typed into search can go to Shiro, with what was found attached', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('why does she leave the flats')
  const ask = page.getByRole('option', { name: /^Ask Shiro/ })
  await expect(ask).toBeVisible()
  await ask.click()
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  await expect(panel).toBeVisible()
  // The scenes search found are pinned to the new conversation.
  await expect(panel.getByRole('button', { name: /Salt Flats/ })).toBeVisible()
})

test('all commands are grouped by kind, and Home’s commands work inside a book', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('>')
  await expect(page.getByTestId('palette-chip')).toHaveText('Commands')
  const heads = page.locator('#palette-list .group')
  await expect(heads).toHaveText(['Go to', 'Scene', 'Writing', 'View', 'Shiro', 'Plugins', 'App'])
  const app = page.getByRole('group', { name: 'App' })
  for (const name of ['New project', 'Import a book', 'Go to Progress', 'Open Settings'])
    await expect(
      app
        .or(page.getByRole('group', { name: 'Go to' }))
        .getByRole('option', { name, exact: false })
        .first(),
    ).toBeVisible()
  // Cmd+N is New scene in a book, so New project shows no shortcut there.
  await expect(app.getByRole('option', { name: /New project/ }).locator('.keys-hint')).toHaveCount(
    0,
  )
  // A kind's name lists its commands.
  await page.getByRole('combobox').fill('view')
  await expect(heads.first()).toHaveText('View')
  // New project goes Home and opens its title page.
  await page.getByRole('combobox').fill('new project')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('new-project-page')).toBeVisible()
  await expect(page).toHaveURL(/#\/(\?|$)/)
})
