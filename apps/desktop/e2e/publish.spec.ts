import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectValue, pickOption } from './select'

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

const sections = (page: import('@playwright/test').Page) =>
  page.getByRole('navigation', { name: 'Publish' })

test('Publish opens on Details, and details feed the KDP checklist', async ({ page }) => {
  await page.goto('/#/p/sample/publish')
  await expect(sections(page).getByRole('link', { name: 'Details' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  // No breadcrumb: the rail and this list already say what is open.
  // The side list's first group is headed by the book's title; the header doesn't repeat it.
  await expect(sections(page).getByText('Salt and Silence')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Location' })).toHaveCount(0)
  // The sample is book 2 of a series, so Series joins the list.
  await expect(sections(page).getByRole('link', { name: 'Series' })).toBeVisible()
  await expect(page.getByTestId('publish-title-value')).toHaveText('Salt and Silence')
  // The author is a pen name: made here, it opens in Settings.
  await pickOption(page.getByTestId('publish-pen-select'), '__new')
  await page.getByTestId('publish-pen-new-name').fill('Ines Marlowe')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByTestId('pen-name-name-value')).toHaveText('Ines Marlowe')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('you')).toBeHidden()
  await expectValue(page.getByTestId('publish-pen-select'), /^pn_/)
  await sections(page).getByRole('link', { name: 'Amazon KDP' }).click()
  await expect(page).toHaveURL(/section=kdp/)
  await expect(page.locator('[data-check="author"] .state')).toHaveText('Done')
  await expect(page.locator('[data-check="description"] .state')).toHaveText('To do')
  await page.locator('[data-check="description"]').getByRole('link', { name: 'Fix' }).click()
  await expect(page).toHaveURL(/section=details/)
})

test('the KDP checklist follows KDP’s form, one tab per format', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=kdp')
  const tabs = page.getByRole('tablist', { name: 'Format' })
  await expect(tabs.getByRole('tab')).toHaveText([/Kindle ebook, /, /Paperback, /, /Hardcover, /])
  // The Kindle ebook: its contents page, no print options. Its rows show what goes into KDP.
  await page.getByTestId('kdp-format-ebook').click()
  await expect(page.locator('[data-check="toc"]')).toBeVisible()
  await expect(page.locator('[data-check="trim"]')).toHaveCount(0)
  await expect(page.locator('[data-check="title"] .val')).toHaveText('Salt and Silence')
  await expect(
    page.locator('[data-check="title"]').getByRole('button', { name: 'Copy Title' }),
  ).toBeVisible()
  await expect(page.locator('[data-row="manuscript"]').getByRole('button')).toHaveText('Save EPUB')
  // The AI question is answered in its row.
  await page.locator('[data-check="ai"]').getByRole('radio', { name: 'None' }).click()
  await expect(page.locator('[data-check="ai"] .state')).toHaveText('Done')
  // The paperback: trim size and a page count still to count, no contents page to check.
  await page.getByTestId('kdp-format-paperback').click()
  await expect(page.locator('[data-check="toc"]')).toHaveCount(0)
  await expect(page.locator('[data-check="trim"]')).toBeVisible()
  await expect(page.locator('[data-check="pages"] .state')).toHaveText('To do')
  await expect(page.locator('[data-check="pages"]')).toContainText('Not counted yet')
  await expect(page.locator('[data-row="manuscript"]').getByRole('button')).toHaveText('Save PDF')
})

test('the readers set the reading age, grade and subject on the KDP page', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=kdp')
  // An adult book, or one with no readers, has no age range.
  await expect(page.getByTestId('kdp-readers')).toHaveCount(0)
  await sections(page).getByRole('link', { name: 'Book', exact: true }).click()
  await pickOption(page.getByTestId('book-audience'), 'middle-grade')
  await sections(page).getByRole('link', { name: 'Amazon KDP' }).click()
  const readers = page.getByTestId('kdp-readers')
  await expect(readers).toContainText('Taken from the readers, Middle grade.')
  await expectValue(page.getByTestId('kdp-age-min'), '9')
  await expectValue(page.getByTestId('kdp-age-max'), '12')
  await expectValue(page.getByTestId('kdp-grade-min'), '4')
  await expectValue(page.getByTestId('kdp-grade-max'), '7')
  await expect(page.getByTestId('kdp-subject')).toContainText('Juvenile Fiction')
  // The writer's own range, until they follow the readers again.
  await pickOption(page.getByTestId('kdp-age-min'), '10')
  await expectValue(page.getByTestId('kdp-age-min'), '10')
  await expect(readers).toContainText('Set by you for these readers.')
  await readers.getByRole('button', { name: 'Use the readers’ range' }).click()
  await expectValue(page.getByTestId('kdp-age-min'), '9')
})

test('Publish names the book once, and Preview and Export show only where the book is made', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish?section=details')
  // The side list is headed by the title, so the header leaves it out.
  await expect(page.locator('.sheet-header').getByText('Salt and Silence')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Preview' })).toBeVisible()
  await expect(page.getByTestId('export')).toBeVisible()
  // Export already shows the preview, so only Export stays.
  await sections(page).getByRole('link', { name: 'Export', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Preview', exact: true })).toHaveCount(0)
  await expect(page.getByTestId('export')).toBeVisible()
  // Project settings are not about shipping the book: neither shows.
  await sections(page).getByRole('link', { name: 'Goals' }).click()
  await expect(page.getByTestId('publish-header')).toHaveCount(0)
  await expect(page.getByTestId('export')).toHaveCount(0)
})

test('Details shows values, edits them in place and hides empty ones behind chips', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish?section=details')
  // What the book is comes from Settings › Book, which the line opens.
  await page.getByTestId('publish-book').getByRole('button', { name: 'Change…' }).click()
  await expect(page).toHaveURL(/section=book/)
  await expect(page.getByTestId('book-genre')).toBeVisible()
  await page.goto('/#/p/sample/publish?section=details')
  // The title is text until clicked; Esc puts it back, Enter keeps the new one.
  await page.getByTestId('publish-title-value').click()
  await page.getByTestId('publish-title').fill('Salt')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('publish-title-value')).toHaveText('Salt and Silence')
  await expect(page.getByTestId('publish-title')).toHaveCount(0)

  // An empty detail waits as a chip, and its row opens with the field.
  await expect(page.getByTestId('publish-genre-value')).toHaveCount(0)
  await page.getByTestId('publish-add-genre').click()
  await page.getByTestId('publish-genre').fill('Literary fantasy')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('publish-genre-value')).toHaveText('Literary fantasy')
  await expect(page.getByTestId('publish-add-genre')).toHaveCount(0)

  // Opened and left empty, it goes back to its chip.
  await page.getByTestId('publish-add-publisher').click()
  await page.getByTestId('publish-publisher').blur()
  await expect(page.getByTestId('publish-add-publisher')).toBeVisible()

  // The target length reads as words, and is the book's one target: the one Goals sets.
  await expect(page.getByTestId('publish-target-value')).toHaveText('85,000 words')
  await page.getByTestId('publish-target-value').click()
  await page.getByTestId('publish-target').fill('90000')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('publish-target-value')).toHaveText('90,000 words')
  await page.goto('/#/p/sample/publish?section=goals')
  await expect(page.getByTestId('goal-target')).toContainText('90,000')
  await page.goto('/#/p/sample/publish?section=details')

  // Keywords are chips: Enter adds one, commas several.
  await page.getByTestId('publish-add-keywords').click()
  await page.getByTestId('publish-keyword-new').fill('salt, islands')
  await page.keyboard.press('Enter')
  await page.getByTestId('publish-keyword-new').fill('tides')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('publish-keywords')).toContainText('salt')
  await expect(page.getByTestId('publish-keywords')).toContainText('tides')
  await page.getByRole('button', { name: 'Remove islands' }).click()
  await expect(page.getByTestId('publish-keywords')).not.toContainText('islands')

  // An empty description waits as a chip; clicked, it opens. (What is left before publishing is
  // Amazon KDP's checklist, so Details no longer repeats it.)
  await expect(page.getByTestId('ready')).toHaveCount(0)
  await page.getByTestId('publish-add-description').click()
  await page.getByTestId('publish-description').fill('Mara has never left the island.')
  await page.getByTestId('publish-description').blur()
  await expect(page.getByTestId('publish-description-value')).toHaveText(
    'Mara has never left the island.',
  )
})

test('Export shows a live preview and saves an EPUB', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=export')
  await expect(page.getByRole('radio', { name: 'Kindle ebook' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(page.getByTestId('preview').locator('iframe')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Salt and Silence.epub')
  const bytes = readFileSync(await file.path())
  // An EPUB is a zip whose first entry is the uncompressed mimetype.
  expect(bytes.subarray(30, 58).toString()).toBe('mimetypeapplication/epub+zip')
  await expect(page.getByTestId('export-done')).toContainText('Saved Salt and Silence.epub')
})

test('the ebook preview pages on each device in a light or dark theme', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=export')
  const preview = page.getByTestId('preview')
  await expect(preview.locator('[data-device="kindle-paperwhite"]')).toBeVisible()
  // The preview opens on chapter one, past the front matter.
  const pages = page.getByTestId('preview-pages')
  await expect(pages).toHaveText(/Page \d+ of \d+/)
  await pickOption(page.getByTestId('reader-device'), 'apple-books')
  await preview.getByRole('radio', { name: 'Dark' }).click()
  await expect(page.getByTestId('reader-screen')).toHaveAttribute('data-theme', 'dark')
  const body = preview.frameLocator('iframe').locator('body')
  await expect(body).toHaveCSS('background-color', 'rgb(18, 18, 18)')
  // Apple Books counts pages in the screen's footer; the arrow keys turn them.
  const device = preview.getByRole('group', { name: 'Apple Books' })
  await expect(device).toContainText(/\d+ of \d+/)
  const at = Number(/Page (\d+)/.exec((await pages.textContent()) ?? '')?.[1])
  await device.press('ArrowRight')
  await expect(pages).toHaveText(new RegExp(`Page ${at + 1} of \\d+`))
  await preview.getByRole('radio', { name: 'Large' }).click()
  await expect(body).toHaveCSS('font-size', /^23\.\dpx$/)
  // The choice is kept for next time.
  await page.reload()
  await expectValue(page.getByTestId('reader-device'), 'apple-books')
  await expect(page.getByTestId('reader-screen')).toHaveAttribute('data-theme', 'dark')
})

test('the print preview lays out pages with Typst', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/#/p/sample/publish?section=export')
  await page.getByRole('radio', { name: 'KDP paperback' }).click()
  await expectValue(page.getByTestId('trim'), '5.5x8.5')
  await expect(page.getByTestId('preview-pages')).toHaveText(/Page \d+ of \d+/, {
    timeout: 90_000,
  })
  await expect(page.locator('.paper svg').first()).toBeVisible()
})

test('Series sets a release plan shared by every book', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=series')
  const rows = page.getByTestId('reading-order-row')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1)).toContainText('This book')
  await pickOption(rows.nth(1).getByRole('combobox'), 'writing')
  await rows.nth(1).locator('input[type=month]').fill('2099-03')
  await rows.nth(1).locator('input[type=month]').dispatchEvent('change')
  await expect(rows.nth(1)).toContainText('On track')
})

test('a Markdown folder imports as a new project', async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), 'shiro-import-'))
  const root = join(dir, 'The Lighthouse')
  mkdirSync(join(root, '01 Arrival'), { recursive: true })
  mkdirSync(join(root, '02 Storm'), { recursive: true })
  writeFileSync(
    join(root, '01 Arrival', '01 The dock.md'),
    'Mara stepped off the ferry into the rain.\n',
  )
  writeFileSync(
    join(root, '01 Arrival', '02 The keeper.md'),
    'The keeper did not look up from his lamp.\n',
  )
  writeFileSync(
    join(root, '02 Storm', '01 Night.md'),
    'The wind came in from the north at midnight.\n',
  )

  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByTestId('import').click()
  const dialog = page.getByTestId('import-dialog')
  await dialog.getByTestId('import-folder-input').setInputFiles(root)
  await expect(dialog.getByTestId('import-title')).toHaveValue('The Lighthouse')
  await expect(dialog.getByTestId('import-counts')).toHaveText('2 chapters, 3 scenes, 26 words')
  // What the book is, as New project and Settings › Book say it: a genre and its chapters.
  await pickOption(dialog.getByTestId('import-genre'), 'romance')
  await dialog.getByTestId('import-run').click()
  await expect(dialog.getByTestId('import-done')).toHaveText('The Lighthouse is ready.')
  await dialog.getByTestId('import-open').click()
  await expect(page).toHaveURL(/\/write/)
  await expect(page.locator('.ProseMirror')).toContainText(
    'Mara stepped off the ferry into the rain.',
  )
  await page.goto(page.url().replace(/\/write.*$/, '/publish?section=details'))
  await expect(page.getByTestId('publish-book')).toContainText('Romance · Connected chapters')
})

test('past its first step, a click outside the import dialog does not close it', async ({
  page,
}) => {
  const root = join(mkdtempSync(join(tmpdir(), 'shiro-import-')), 'The Pier')
  mkdirSync(join(root, '01 Morning'), { recursive: true })
  mkdirSync(join(root, '02 Evening'), { recursive: true })
  writeFileSync(join(root, '01 Morning', '01 Fog.md'), 'The fog had not lifted by nine.\n')
  writeFileSync(join(root, '02 Evening', '01 Lamps.md'), 'The lamps came on one by one.\n')

  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByTestId('import').click()
  const dialog = page.getByTestId('import-dialog')
  // On the first step there is nothing to lose: a click outside closes it.
  await expect(dialog).toBeVisible()
  // The dialog listens for clicks outside a moment after it shows.
  await expect(async () => {
    await page.mouse.click(4, 4)
    await expect(dialog).toBeHidden({ timeout: 500 })
  }).toPass()

  await page.getByTestId('new').click()
  await page.getByTestId('import').click()
  await dialog.getByTestId('import-folder-input').setInputFiles(root)
  await expect(dialog.getByTestId('import-title')).toHaveValue('The Pier')
  await expect(dialog.getByTestId('import-loader')).toHaveCount(0)
  // With the preview set up, a stray click keeps it.
  await page.mouse.click(4, 4)
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('import-title')).toHaveValue('The Pier')
  await dialog.getByTestId('import-cancel').click()
  await expect(dialog).toBeHidden()
})

test('a project exported as a zip imports back whole as a new project', async ({ page }) => {
  // Storage points to the copies, which Export lists under the editions.
  await page.goto('/#/p/sample/publish?section=storage')
  await page.getByTestId('storage-copies').getByRole('button').click()
  await expect(page).toHaveURL(/section=export/)
  await expect(page.locator('[data-copy="zip"]')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('copy-file')).toHaveText('Saves as Salt and Silence.zip')
  await expect(page.getByTestId('export')).toHaveText('Export zip')
  const download = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Salt and Silence.zip')
  const zip = join(mkdtempSync(join(tmpdir(), 'shiro-zip-')), file.suggestedFilename())
  await file.saveAs(zip)

  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByTestId('import').click()
  const dialog = page.getByTestId('import-dialog')
  await dialog.getByTestId('import-file-input').setInputFiles(zip)
  await expect(dialog).toContainText('Shiro project')
  await expect(dialog.getByTestId('import-title')).toHaveValue('Salt and Silence')
  await expect(dialog.getByTestId('import-shiro-whole')).toContainText('Everything comes as it is')
  // A Shiro project brings its own settings: only its name is asked.
  await expect(dialog.getByTestId('import-genre')).toHaveCount(0)
  await dialog.getByTestId('import-title').fill('Salt and Silence, again')
  await dialog.getByTestId('import-run').click()
  await expect(dialog.getByTestId('import-done')).toHaveText('Salt and Silence, again is ready.')
  await dialog.getByTestId('import-open').click()
  await expect(page).toHaveURL(/\/write/)
  await expect(page.locator('.ProseMirror')).not.toBeEmpty()
})

test('Export lists the copies of the project under the editions', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=export')
  const copies = page.getByTestId('copies')
  await expect(copies.locator('[data-copy]')).toHaveCount(4)
  await copies.locator('[data-copy="outline"]').click()
  // A copy is not an edition: no format, no tabs, no preview.
  await expect(page.getByTestId('format')).toHaveCount(0)
  await expect(page.getByTestId('edition')).toHaveCount(0)
  await expect(page.getByTestId('export')).toHaveText('Export CSV')
  const download = page.waitForEvent('download')
  await page.getByTestId('export').click()
  expect((await download).suggestedFilename()).toBe('Salt and Silence Board.csv')
  // Picking an edition again puts its Export back.
  await page.locator('[data-edition="ebook"]').click()
  await expect(page.locator('[data-copy="outline"]')).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByTestId('export')).toHaveText('Export EPUB')
})

// A 1 × 1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==',
  'base64',
)

/** Drops files on an element the way the system does when they come from Finder or Explorer. */
async function dropFiles(
  target: import('@playwright/test').Locator,
  files: { name: string; type: string; bytes: number[] }[],
) {
  const data = await target.page().evaluateHandle((list) => {
    const dt = new DataTransfer()
    for (const f of list)
      dt.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.type }))
    return dt
  }, files)
  await target.dispatchEvent('dragover', { dataTransfer: data })
  await target.dispatchEvent('drop', { dataTransfer: data })
}

test('a cover can be uploaded, dropped, replaced and removed', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=cover')
  const tile = page.locator('.cover-tile')
  await expect(tile.getByText('No cover yet')).toBeVisible()
  // The empty cover is the button: no separate Upload under it.
  await expect(page.getByTestId('cover-upload')).toContainText('Drop an image or click')
  await expect(tile.getByRole('button', { name: 'Upload' })).toHaveCount(0)

  await page.getByTestId('cover-input').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  await expect(tile.locator('img')).toBeVisible()
  await expect(page.getByText('1 × 1 pixels')).toBeVisible()
  await expect(page.getByTestId('cover-upload')).toHaveText('Replace')

  // A file dragged over a cover shows the drop veil.
  const dt = await page.evaluateHandle(() => {
    const d = new DataTransfer()
    d.items.add(new File(['x'], 'next.png', { type: 'image/png' }))
    return d
  })
  await page.getByTestId('cover-drop').dispatchEvent('dragenter', { dataTransfer: dt })
  await expect(tile.getByText('Drop to replace the cover')).toBeVisible()

  // Anything but a JPEG or PNG is refused with a reason, and the cover stays.
  await dropFiles(page.getByTestId('cover-drop'), [
    { name: 'notes.txt', type: 'text/plain', bytes: [104, 105] },
  ])
  await expect(page.getByTestId('cover-error')).toHaveText('Use a JPEG or PNG image for the cover.')
  await expect(tile.locator('img')).toBeVisible()

  // Remove only takes the cover off the book: the file stays, and Undo puts it back.
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(tile.getByText('No cover yet')).toBeVisible()
  await expect(page.getByTestId('cover-removed')).toContainText('The image stays in the project')
  await page.getByTestId('cover-undo').click()
  await expect(tile.locator('img')).toBeVisible()
  await expect(page.getByTestId('cover-removed')).toHaveCount(0)

  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(tile.getByText('No cover yet')).toBeVisible()

  await dropFiles(page.getByTestId('cover-drop'), [
    { name: 'front.png', type: 'image/png', bytes: [...PNG] },
  ])
  await expect(tile.locator('img')).toBeVisible()
  await expect(page.getByTestId('cover-error')).toHaveCount(0)
})

test('the small cover tile in Details can remove the cover too', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=details')
  const tile = page.locator('.cover-tile')
  await page.getByTestId('cover-input').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  await expect(tile.locator('img')).toBeVisible()
  await tile.hover()
  await tile.getByRole('button', { name: 'Remove' }).click()
  await expect(tile.locator('img')).toHaveCount(0)
  await page.getByTestId('cover-undo').click()
  await expect(tile.locator('img')).toBeVisible()
})

test('the cover set in Publish is shown on Home', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.locator('.projects .cover-btn').first()).toBeVisible()
  await expect(page.locator('.cover-btn img')).toHaveCount(0)

  await page.goto('/#/p/sample/publish?section=cover')
  await page.getByTestId('cover-input').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  await expect(page.locator('.cover-tile img')).toBeVisible()

  await page.goto('/#/')
  await expect(page.locator('.today .cover-btn img')).toBeVisible()
  // Among the projects the book stands in its series, The Tide Keepers: its cover is in the stack.
  await expect(page.locator('.projects .stack img')).toHaveCount(1)
})

test('a replaced cover waits in the trash, named for what happened', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=cover')
  for (const name of ['first.png', 'second.png'])
    await page.getByTestId('cover-input').setInputFiles({
      name,
      mimeType: 'image/png',
      buffer: PNG,
    })
  await expect(page.locator('.cover-tile img')).toBeVisible()
  await page.goto('/#/p/sample/publish?section=trash')
  const item = page.getByTestId('trash-item').filter({ hasText: 'Cover, replaced' })
  await expect(item.first()).toBeVisible()
  await expect(item.first()).toContainText('cover')
})
