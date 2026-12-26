import { expect, test } from '@playwright/test'
import { expectValue, pickOption } from './select'
import { newInWorld } from './worldNew'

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

const entry = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('article', { name, exact: true })

test('the series World shows the cast above the entry', async ({ page }) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  await expect(page.getByRole('region', { name: 'Cast of Salt and Silence' })).toContainText('Lead')
  const mara = entry(page, 'Mara Vey')
  await expect(mara.locator('.kind-line')).toHaveText(/^Character/)
  await expect(mara.locator('.kind-line')).not.toContainText('Lead')
  await expect(mara).toContainText('Shared with the series The Tide Keepers')
  await expect(mara.getByRole('textbox', { name: 'Age' })).toHaveValue('29')
  await expect(mara).toContainText('27 in book 1')
  await expect(page.getByTestId('appears')).toHaveText(/In \d+ scenes? across 2 books/)
})

test('Facts as of shows what was true in an earlier book', async ({ page }) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = entry(page, 'Mara Vey')
  await expect(mara.getByRole('textbox', { name: 'Age' })).toHaveValue('29')
  await page
    .getByRole('radiogroup', { name: 'Facts as of' })
    .getByRole('radio', { name: 'Book 1' })
    .click()
  await expect(mara.getByRole('textbox', { name: 'Age' })).toHaveValue('27')
  await expect(mara.getByRole('textbox', { name: 'Part in the story' })).toHaveValue('Ferry hand')
})

test('a field edit is saved to the entry', async ({ page }) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const wants = entry(page, 'Mara Vey').getByRole('textbox', { name: 'Wants' })
  await wants.fill('To keep the north light burning.')
  await wants.blur()
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Rousse', exact: true })
    .click()
  await expect(entry(page, 'Rousse')).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Mara Vey', exact: true })
    .click()
  await expect(entry(page, 'Mara Vey').getByRole('textbox', { name: 'Wants' })).toHaveValue(
    'To keep the north light burning.',
  )
})

test('renaming an entry can update its name in the text', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Rousse', exact: true })
    .click()
  const name = entry(page, 'Rousse').getByRole('textbox', { name: 'Name' })
  await name.fill('Old Rousse')
  await name.blur()
  const dialog = page.getByRole('dialog', { name: 'Update the text too?' })
  await expect(dialog).toContainText(/named \d+ times? in this book/)
  await dialog.getByRole('button', { name: 'Update the text' }).click()
  await expect(page.getByRole('status')).toContainText(/mentions? updated/)
  await expect(entry(page, 'Old Rousse')).toBeVisible()
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText('Old Rousse')
  // The scene as it was is kept first, by Shiro: the writer did not name that version.
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-history').click()
  const kept = page.getByTestId('version').filter({ hasText: 'Before renaming Rousse' })
  await expect(kept).toContainText('Kept by Shiro')
  await expect(kept).not.toContainText('Named by you')
})

test('an entry renamed beside the text keeps its header and its role in every book', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const mention = page.locator('.ProseMirror .mention', { hasText: 'Rousse' }).first()
  await expect(mention).toBeVisible()
  await mention.click({ button: 'right' })
  await page
    .getByTestId('text-menu')
    .getByRole('menuitem', { name: 'Open beside the text' })
    .click()
  const pane = page.getByTestId('beside-pane')
  const header = pane.locator('.names h2')
  await expect(header).toHaveText('Rousse')
  await expectValue(entry(page, 'Rousse').getByTestId('entry-role'), 'supporting')
  const name = entry(page, 'Rousse').getByRole('textbox', { name: 'Name' })
  await name.fill('Old Rousse')
  await name.blur()
  const dialog = page.getByRole('dialog', { name: 'Update the text too?' })
  await dialog.getByRole('button', { name: 'Update the text' }).click()
  await expect(pane.getByText(/mentions? updated/)).toBeVisible()
  // The pane's header follows the entry's name, and the cast follows it too, in this book…
  await expect(header).toHaveText('Old Rousse')
  await expectValue(entry(page, 'Old Rousse').getByTestId('entry-role'), 'supporting')
  // …and in the series' other books, which share the World: Rousse leads book 1.
  await page.goto('/#/p/drowned-bell/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Old Rousse', exact: true })
    .click()
  await expectValue(entry(page, 'Old Rousse').getByTestId('entry-role'), 'lead')
})

test('names in the text are marked and open their entry with a modifier click', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const mention = page.locator('.ProseMirror .mention', { hasText: 'Rousse' }).first()
  await expect(mention).toBeVisible()
  await mention.click({ modifiers: [mod] })
  await expect(page).toHaveURL(/\/world\?entry=/)
  await expect(entry(page, 'Rousse')).toBeVisible()
})

test('a media board shows its tiles and takes an upload', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Port Laurent mood' })
    .click()
  const board = page.getByRole('region', { name: 'Port Laurent mood' })
  const count = board.getByText(/^\d+ items/)
  const before = Number((await count.textContent())?.match(/\d+/)?.[0])
  await board.locator('input[type=file]').setInputFiles({
    name: 'harbour.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await expect(count).toHaveText(new RegExp(`^${before + 1} items`))
  await board.getByRole('radio', { name: 'Grid' }).click()
  await expect(board.getByRole('radio', { name: 'Grid' })).toBeChecked()
})

test('the style sheet adds a word', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: /^Style sheet/ })
    .click()
  const sheet = page.getByRole('region', { name: 'Style sheet' })
  const rows = sheet.locator('tbody tr')
  const before = await rows.count()
  await sheet.getByRole('textbox', { name: 'Word' }).fill('brinewort')
  await sheet.getByRole('button', { name: 'Add a word' }).click()
  await expect(rows).toHaveCount(before + 1)
  await expect(page.getByRole('link', { name: `Style sheet ${before + 1}` })).toBeVisible()
})

test('Edit cast changes who is in this book', async ({ page }) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const cast = page.getByRole('region', { name: 'Cast of Salt and Silence' })
  await expect(cast).not.toContainText('Ada Quill')
  await cast.getByRole('button', { name: 'Edit cast' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit cast' })
  await pickOption(dialog.locator('[name="Ada Quill"]'), 'supporting')
  await dialog.getByRole('button', { name: 'Save cast' }).click()
  await expect(cast).toContainText('Ada Quill')
})

test('the series rail moves between books and adds one', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  const rail = page.getByRole('navigation', { name: 'The Tide Keepers' })
  await expect(rail.getByRole('button', { name: 'Book 2 · Salt and Silence' })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await rail.getByRole('button', { name: 'Book 3 · Low Water' }).click()
  await expect(page).toHaveURL(/#\/p\/low-water\/write/)
  await rail.getByRole('button', { name: 'Add a book' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add a book' })
  await dialog.getByRole('textbox').fill('High Tide')
  await dialog.getByRole('textbox').press('Enter')
  // The template sheet opens on Next book in this series.
  await page.getByTestId('new-project').getByRole('button', { name: 'Create' }).click()
  await expect(rail.getByRole('button', { name: 'Book 4 · High Tide' })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await rail.getByRole('button', { name: 'World' }).click()
  await expect(page).toHaveURL(/\/world/)
  await expect(
    page.getByTestId('world-outline').getByRole('region', { name: 'Characters' }),
  ).toBeVisible()
})

test('Research shows a source with its citation and filters claims that need one', async ({
  page,
}) => {
  await page.goto('/#/p/long-shift/research?entry=SAMPLER001')
  const source = entry(page, 'At Day’s Close')
  await expect(source).toContainText('Ekirch, A. Roger. 2005.')
  await expect(source).toContainText('Cited 1 time')
  await page.goto('/#/p/long-shift/research?folder=claim')
  await page.getByTestId('claims-filter').getByRole('radio', { name: '1 need a source' }).click()
  await expect(page).toHaveURL(/filter=claims/)
  const folder = page.getByTestId('world-folder')
  await expect(
    folder.getByRole('link', { name: /All of Europe slept in two shifts/ }),
  ).toBeVisible()
  await expect(folder.getByRole('link', { name: /Segmented sleep in England/ })).toHaveCount(0)
  // The outline keeps every claim.
  const index = page.getByRole('navigation', { name: 'Entries' })
  await expect(index.getByRole('link', { name: 'Segmented sleep in England' })).toBeVisible()
})

test('sources come in from pasted BibTeX and from a DOI lookup', async ({ page }) => {
  await page.route('https://doi.org/**', (route) =>
    route.fulfill({
      contentType: 'application/vnd.citationstyles.csl+json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        type: 'article-journal',
        title: 'Night shifts and health',
        author: [{ family: 'Reyes', given: 'Ana' }],
        issued: { 'date-parts': [[2021]] },
        'container-title': 'Sleep Review',
        DOI: '10.1234/night.2021',
      }),
    }),
  )
  await page.goto('/#/p/long-shift/research')
  await newInWorld(page, 'Source')
  let dialog = page.getByRole('dialog', { name: 'Add a source' })
  await dialog
    .getByRole('textbox', { name: /Or paste references/ })
    .fill(
      '@book{thompson1967,\n  author = {Thompson, E. P.},\n  title = {Time, Work-Discipline and Industrial Capitalism},\n  year = {1967}\n}',
    )
  await dialog.getByRole('button', { name: 'Import 1 source' }).click()
  await expect(entry(page, 'Time, Work-Discipline and Industrial Capitalism')).toBeVisible()

  await newInWorld(page, 'Source')
  dialog = page.getByRole('dialog', { name: 'Add a source' })
  await dialog
    .getByRole('textbox', { name: /DOI, ISBN or URL/ })
    .fill('https://doi.org/10.1234/night.2021')
  await dialog.getByRole('button', { name: 'Look up' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue(
    'Night shifts and health',
  )
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(entry(page, 'Night shifts and health')).toContainText('Reyes')
})

test('Cmd+Shift+C inserts a citation in Research projects', async ({ page }) => {
  await page.goto('/#/p/long-shift/write')
  const text = page.getByRole('textbox', { name: 'Text of Night Work' })
  await text.click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.press(`${mod}+Shift+C`)
  const dialog = page.getByRole('dialog', { name: 'Insert a citation' })
  await pickOption(dialog.getByRole('combobox'), { label: 'At Day’s Close' })
  await dialog.getByRole('textbox', { name: 'Page, chapter or time' }).fill('301')
  await dialog.getByRole('button', { name: 'Insert citation' }).click()
  await expect(text).toContainText('[@ekirch2005')
  await expect(text.locator('.citation')).toHaveCount(1)
})

test('marks the selected words for the print index', async ({ page }) => {
  await page.goto('/#/p/long-shift/write')
  const text = page.getByRole('textbox', { name: 'Text of Night Work' })
  await text.click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Circadian rhythm')
  // The editor reads the caret a frame after it moves.
  await page.waitForTimeout(200)
  for (let i = 0; i < 'Circadian rhythm'.length; i++) await page.keyboard.press('Shift+ArrowLeft')
  await page.getByRole('toolbar', { name: 'Shiro' }).getByTestId('selection-more').click()
  await page
    .getByRole('toolbar', { name: 'Shiro' })
    .getByRole('menuitem', { name: 'Index', exact: true })
    .click()
  await expect(text).toContainText('Circadian rhythm%%index: Circadian rhythm%%')
})

const outline = (page: import('@playwright/test').Page) =>
  page.getByRole('navigation', { name: 'Entries' })

/** Drops files from the computer on a spot, as a drag from the desktop does. */
async function dropFiles(
  target: import('@playwright/test').Locator,
  files: { name: string; type: string; text?: string; base64?: string }[],
) {
  const data = await target.page().evaluateHandle((list) => {
    const dt = new DataTransfer()
    for (const f of list) {
      const body = f.base64 ? Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0)) : f.text!
      dt.items.add(new File([body], f.name, { type: f.type }))
    }
    return dt
  }, files)
  await target.dispatchEvent('dragover', { dataTransfer: data })
  await target.dispatchEvent('drop', { dataTransfer: data })
}
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

test('the outline sits at the left and folds its kinds; the project search finds an entry', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = entry(page, 'Mara Vey')
  await expect(mara).toBeVisible()
  expect((await outline(page).boundingBox())!.x).toBeLessThan((await mara.boundingBox())!.x)
  // No breadcrumb: the tab, the outline and the page already say what is open.
  await expect(page.getByRole('navigation', { name: 'Location' })).toHaveCount(0)
  // Nor the project's name: New heads the outline instead.
  await expect(page.getByTitle('Switch project')).toHaveCount(0)
  await expect(outline(page).getByTestId('world-new')).toBeVisible()
  const characters = outline(page).getByRole('region', { name: 'Characters' })
  await characters.getByTestId('outline-fold').click()
  await expect(characters.getByRole('link', { name: 'Mara Vey', exact: true })).toBeHidden()
  await characters.getByTestId('outline-fold').click()
  await expect(characters.getByRole('link', { name: 'Mara Vey', exact: true })).toBeVisible()
  // The outline keeps no search of its own: the project's search finds entries.
  await expect(outline(page).getByRole('searchbox')).toHaveCount(0)
  await page.getByTestId('project-search').click()
  await page.getByRole('combobox', { name: 'Search and commands' }).fill('rous')
  const entries = page.getByRole('group', { name: 'Entries' })
  // Names first, then entries whose notes say it (Mara Vey's mention Rousse).
  await expect(entries.getByRole('option').first()).toContainText('Rousse')
  await entries.getByRole('option').first().click()
  await expect(entry(page, 'Rousse')).toBeVisible()
})

test('a folder inside a folder: made from the menu, filled by dragging and by Move to', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  const characters = outline(page).getByRole('region', { name: 'Characters' })
  await characters.getByTestId('outline-folder').hover()
  await characters.getByRole('button', { name: 'Options for Characters' }).click()
  await page.getByRole('menuitem', { name: 'New folder in Characters' }).click()
  const dialog = page.getByRole('dialog', { name: 'New folder' })
  await dialog.getByRole('textbox').fill('House Vey')
  await dialog.getByRole('textbox').press('Enter')
  const shelf = characters.getByTestId('outline-shelf')
  await expect(shelf).toContainText('House Vey')
  // Folders carry no count: an entry inside sits a step further in.
  const indent = (name: string) =>
    characters
      .getByRole('link', { name, exact: true })
      .evaluate((a) => parseFloat(getComputedStyle(a).paddingLeft))
  const inside = async (name: string) => (await indent(name)) > (await indent('Ada Quill'))

  // Dragged onto the folder, an entry moves there, and opens as before.
  await characters.getByRole('link', { name: 'Rousse', exact: true }).dragTo(shelf)
  await expect.poll(() => inside('Rousse')).toBe(true)
  await expect(page.getByTestId('world-note')).toContainText('Rousse moved to House Vey.')
  await characters.getByRole('link', { name: 'Rousse', exact: true }).click()
  await expect(entry(page, 'Rousse')).toBeVisible()

  // Without a mouse: Move to… in the entry's menu, then the place in the list.
  await outline(page).getByRole('link', { name: 'Mara Vey', exact: true }).click()
  await entry(page, 'Mara Vey').getByRole('button', { name: 'Options for Mara Vey' }).click()
  await page.getByTestId('entry-move').click()
  const places = page.getByTestId('move-to')
  await places.getByRole('textbox').fill('vey')
  await places.getByRole('option', { name: 'House Vey' }).click()
  await expect.poll(() => inside('Mara Vey')).toBe(true)
  await expect(entry(page, 'Mara Vey').getByRole('textbox', { name: 'Age' })).toHaveValue('29')
})

test('files dropped on a folder become entries, and on an entry join it', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  const lore = outline(page).getByRole('region', { name: 'Lore' })
  await dropFiles(lore.getByTestId('outline-folder'), [
    { name: 'The Salt Tithe.md', type: 'text/markdown', text: 'Paid every spring, in salt.\n' },
  ])
  // Nothing opens (pick 1A): a note says where it went, with Open.
  const note = page.getByTestId('world-note')
  await expect(note).toContainText('The Salt Tithe added to Lore.')
  await note.getByRole('button', { name: 'Open' }).click()
  const tithe = entry(page, 'The Salt Tithe')
  await expect(tithe).toBeVisible()
  await expect(tithe.getByRole('textbox', { name: 'Text' })).toHaveText(
    'Paid every spring, in salt.',
  )
  await expect(lore.getByRole('link', { name: 'The Salt Tithe' })).toBeVisible()

  await dropFiles(tithe, [{ name: 'Ledger.png', type: 'image/png', base64: PNG }])
  // It joins the entry's images: only a drop on the portrait makes the main one.
  await expect(tithe.getByRole('img', { name: 'Main image of The Salt Tithe' })).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'added to' })).toContainText(
    '1 file added to The Salt Tithe.',
  )
})

test('the panel of an entry lists the scenes that name it and opens them', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await outline(page).getByRole('link', { name: 'Rousse', exact: true }).click()
  await entry(page, 'Rousse').getByTestId('appears').click()
  const panel = page.getByTestId('entry-panel')
  await expect(panel.getByTestId('scope-title')).toHaveText('Rousse')
  const first = panel.getByTestId('entry-scene').first()
  await expect(first).toContainText('Rousse')
  await first.click()
  await expect(page).toHaveURL(/\/write\?scene=/)
})

test('an empty World opens no tab, as the Board does, and gets one when asked', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByRole('menuitem', { name: 'New project' }).click()
  const dialog = page.getByRole('dialog', { name: 'New project' })
  await dialog.getByLabel('Title').fill('Wololo')
  await dialog.getByLabel('Title').press('Enter')
  await dialog.getByRole('button', { name: 'Start writing' }).click()
  // A novel numbers its scenes (docs/specs/2026-11-22-scene-names.md): the number shows faint.
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveAttribute(
    'placeholder',
    '1',
  )
  const tabs = page.getByTestId('desk-tabs')
  await expect(tabs.locator('li')).toHaveCount(0)
  const world = page.locator('button[data-lens="world"]')
  await world.click()
  await expect(world).toHaveAttribute('aria-current', 'page')
  await page.locator('button[data-lens="board"]').click()
  await expect(tabs.locator('li')).toHaveCount(0)

  // With the modifier, the rail opens World's own page in a tab, named after the lens.
  await world.click({ modifiers: [mod] })
  const home = tabs.locator('li[data-tab="view:home"]')
  await expect(home).toHaveText('World')
  await expect(home.locator('a')).toHaveAttribute('aria-current', 'page')
  // Write and back: the rail opens World's tab again.
  await page.locator('button[data-lens="write"]').click()
  await expect(home.locator('a')).not.toHaveAttribute('aria-current', 'page')
  await world.click()
  await expect(home.locator('a')).toHaveAttribute('aria-current', 'page')
})
