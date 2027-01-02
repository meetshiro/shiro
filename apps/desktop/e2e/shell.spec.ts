import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'

// Cmd on macOS, Ctrl elsewhere: the CI browser runs on Linux.
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
// The lenses' keys: Control and a number on a Mac, Alt and a number elsewhere (Cmd+1 to 9 are tabs).
const lensKey = process.platform === 'darwin' ? 'Control' : 'Alt'

async function openSample(page: Page, lens = 'write') {
  await page.goto(`/#/p/sample/${lens}`)
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
}

/** Unfolds The Tide Keepers on Home, so its books show as cards of their own. */
const unfoldTide = (page: Page) =>
  page.getByRole('button', { name: 'Show the books in The Tide Keepers' }).click()
/**
 * There is no Select button: a cover's ribbon, its tail peeking over the top edge under the
 * pointer, starts selecting with it. (Cmd or Ctrl and a click opens the book in a new tab.)
 */
async function ribbonClick(cover: Locator) {
  const ribbon = cover.locator('.ribbon').first()
  // Under the pointer, once the cover has landed (an unfolded series' covers fly to their places).
  await expect
    .poll(async () => {
      const before = (await cover.boundingBox())!
      await cover.hover()
      const after = (await cover.boundingBox())!
      if (before.x !== after.x || before.y !== after.y) return 0
      // How far it has risen out of its own cover: a folded series' box stands above its front one.
      return ribbon.evaluate((el) => -new DOMMatrix(getComputedStyle(el).transform).m42)
    })
    // Well over the 8px down it that the click lands on, or the click opens the book.
    .toBeGreaterThan(11)
  await ribbon.click({ position: { x: 12, y: 8 } })
}
async function selectLowWater(page: Page) {
  await unfoldTide(page)
  // The series' covers fly out of the stack to their places: once they have all landed.
  await page.getByRole('button', { name: 'Fold The Tide Keepers' }).waitFor()
  await expect
    .poll(() =>
      page
        .locator('.projects .grid')
        .evaluate(
          (g) => g.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        ),
    )
    .toBe(0)
  await ribbonClick(page.getByRole('button', { name: 'Open Low Water' }))
}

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

test('the shell shows the rail, the book bar, the sheet and the Shiro panel', async ({ page }) => {
  await openSample(page, 'board')
  // The book's name opens the breadcrumb (not in Write, whose header names nothing); its place in
  // the series heads the book's menu.
  await expect(page.getByRole('heading', { name: 'Salt and Silence' })).toBeVisible()
  await page.getByTitle('Switch project').click()
  await expect(page.getByRole('menu').getByText('The Tide Keepers · Book 2 of 3')).toBeVisible()
  await page.keyboard.press('Escape')
  await openSample(page)
  await expect(page.locator('button[data-lens="write"]')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toBeVisible()
})

test('lens shortcuts switch lens and slide the tab', async ({ page }) => {
  await openSample(page)
  const tab = page.locator('nav[aria-label="Lens"] .tab')
  const before = await tab.evaluate((el) => getComputedStyle(el).transform)
  await page.keyboard.press(`${lensKey}+1`)
  await expect(page).toHaveURL(/#\/p\/sample\/board$/)
  await expect(page.locator('button[data-lens="board"]')).toHaveAttribute('aria-current', 'page')
  await expect
    .poll(() => tab.evaluate((el) => getComputedStyle(el).transitionDuration))
    .toMatch(/^0.18s/)
  await expect.poll(() => tab.evaluate((el) => getComputedStyle(el).transform)).not.toBe(before)
  await page.keyboard.press(`${lensKey}+3`)
  await expect(page).toHaveURL(/\/world$/)
  await page.keyboard.press(`${lensKey}+4`)
  await expect(page).toHaveURL(/\/publish$/)
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toHaveCount(0)
  // Back in Write, on the tab last open there: the scene it was showing.
  await page.keyboard.press(`${lensKey}+2`)
  await expect(page).toHaveURL(/\/write\?scene=SAMPLE0101$/)
})

test('account Settings open over the book with Cmd+,', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press(`${mod}+,`)
  await expect(page).toHaveURL(/#\/p\/sample\/write\/settings$/)
  await expect(page.getByRole('dialog', { name: 'You' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'You' })).toBeVisible()
})

test('the Ink theme and the System choice apply from Settings', async ({ page }) => {
  await page.goto('/#/settings/appearance?from=sample')
  await page.locator('[data-theme-choice="ink"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ink')
  const sheet = await page
    .locator('section.sheet')
    .evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(sheet).toBe('rgb(23, 23, 26)')
  await page.locator('[data-theme-choice="paper"]').click()
  await expect(page.locator('section.sheet')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
})

test('the interface switches to French with French typography', async ({ page }) => {
  await page.goto('/#/settings/language?from=sample')
  await page.getByRole('button', { name: 'Interface language: English' }).click()
  await page.getByRole('menuitemradio', { name: 'Français' }).click()
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Vue' })).toContainText('Écrire')
  await page.goto('/#/p/sample/board')
  await page.getByTitle('Changer de projet').click()
  await expect(page.getByRole('menu').getByText('The Tide Keepers · Tome 2 sur 3')).toBeVisible()
})

test('Cmd+Shift+J hides and shows the Shiro panel', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press(`${mod}+Shift+j`)
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toHaveCount(0)
  // Closed, Shiro is the ensō seal on the sheet.
  await expect(page.getByTestId('shiro-toggle')).toBeVisible()
  await page.keyboard.press(`${mod}+Shift+j`)
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toBeVisible()
})

test('Focus fills the window and Esc leaves it', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await expect(page.getByRole('navigation', { name: 'Lens' })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
})

test('below 700px one line heads the sheet, ‹ opens the book’s page, and nothing is fixed at the foot', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/p/sample/write')
  // A phone opens on one scene, the last written in (pick 2A).
  await expect(page.locator('.scene-title')).toBeVisible()
  // No row of lenses above the sheet: its header is the one line.
  await expect(page.getByRole('navigation', { name: 'Lens' })).toHaveCount(0)
  const back = page.getByTestId('phone-back')
  expect((await back.boundingBox())!.y).toBeLessThan(20)
  // The sheet runs to the screen's foot: in a browser, no tabs take the writing's room.
  const sheet = (await page.locator('.sheet').first().boundingBox())!
  expect(sheet.y + sheet.height).toBeGreaterThan(830)
  await expect(page.getByTestId('phone-tabs')).toHaveCount(0)
  // Nothing under the text, and the header holds ‹, the place, Shiro and ⋯ alone: the panel, focus,
  // the sprint, the mode and the count are the first rows of ⋯.
  await expect(page.getByTestId('word-count').getByTestId('word-count-cycle')).toHaveCount(0)
  await expect(page.getByTestId('scene-page-toggle')).toHaveCount(0)
  await page.getByRole('button', { name: 'Scene options' }).click()
  const menu = page.getByRole('menu')
  await expect(menu.getByTestId('phone-focus')).toBeVisible()
  await expect(menu.getByTestId('phone-sprint')).toBeVisible()
  await expect(menu.getByTestId('phone-count')).toContainText('words')
  await menu.getByTestId('phone-mode').click()
  await expect(menu.getByTestId('posture-read')).toBeVisible()
  await menu.getByTestId('phone-panel').click()
  await expect(page.getByTestId('scene-page')).toBeVisible()
  await page.getByTestId('scene-page').getByRole('button', { name: 'Close the side panel' }).click()
  await expect(page.getByTestId('scene-page')).toHaveCount(0)

  await back.click()
  const book = page.getByTestId('phone-book')
  await expect(book.getByRole('heading', { name: 'Salt and Silence' })).toBeVisible()
  await expect(page).toHaveURL(/book=1/)
  // The scene to go back to, Listen, then the rail's order and groups.
  await expect(book.locator('.continue')).toContainText('Salt Flats')
  await expect(book.locator('.place .name')).toHaveText([
    'Listen',
    'Board',
    'World',
    'Publish',
    'Starred',
    'Inbox',
    'Search',
    'Extras',
    'Settings',
  ])
  await book.getByTestId('phone-book-starred').click()
  await expect(book.getByTestId('phone-book-starred-list')).toBeVisible()
  await book.getByRole('button', { name: 'Board' }).click()
  await expect(page).toHaveURL(/\/board/)
  await expect(book).toHaveCount(0)
  await page.getByTestId('phone-shiro').click()
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toBeVisible()
})

test('in the installed app a phone has tabs at the foot, but never while writing', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'standalone', { get: () => true }),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/p/sample/board')
  const tabs = page.getByTestId('phone-tabs')
  await expect(tabs).toBeVisible()
  expect((await tabs.boundingBox())!.y).toBeGreaterThan(700)
  await expect(tabs.locator('button[data-lens="board"]')).toHaveAttribute('aria-current', 'page')
  await tabs.locator('button[data-lens="world"]').click()
  await expect(page).toHaveURL(/\/world/)
  await tabs.locator('button[data-lens="write"]').click()
  await expect(page.locator('.scene-title')).toBeVisible()
  await expect(tabs).toHaveCount(0)
  // Back from the scene: the book's page, with the tabs again.
  await page.getByTestId('phone-back').click()
  await expect(page.getByTestId('phone-book')).toBeVisible()
  await expect(tabs).toBeVisible()
})

test('Home lists projects and opens one', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Open Salt and Silence' }).first().click()
  await expect(page).toHaveURL(/#\/p\/sample\/write(\?scene=\w+)?$/)
})

test('a project card duplicates and removes a project from its menu', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Actions for The Long Shift', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  const dialog = page.getByRole('dialog', { name: 'Duplicate The Long Shift' })
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('The Long Shift (copy)')
  await expect(dialog.getByRole('checkbox', { name: /Manuscript/ })).toBeChecked()
  await expect(dialog.getByRole('checkbox', { name: 'Research' })).toBeChecked()
  await dialog.getByTestId('confirm-duplicate').click()
  await expect(dialog).toHaveCount(0)
  const copy = page.getByRole('button', { name: 'Actions for The Long Shift (copy)' })
  await expect(copy).toBeVisible()
  // The copy counts its own words, so Home does not show it empty.
  const words = (title: string) =>
    page
      .locator('.item')
      .filter({ has: page.getByRole('button', { name: `Open ${title}`, exact: true }) })
      .locator('.meta')
  await expect(words('The Long Shift (copy)')).not.toHaveText(/^\s*0 words\s*$/)
  await copy.click()
  await page.getByRole('menuitem', { name: 'Remove from Shiro' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Remove The Long Shift (copy) from Shiro?' }),
  ).toBeVisible()
  await page.getByTestId('confirm-remove').click()
  await expect(copy).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Actions for The Long Shift', exact: true }),
  ).toBeVisible()
})

test('Home selects several projects and removes them at once', async ({ page }) => {
  await page.goto('/#/')
  await selectLowWater(page)
  await page.getByRole('button', { name: 'Select The Long Shift' }).click()
  const bar = page.getByTestId('selection-bar')
  await expect(bar).toContainText('2 selected')
  // While selecting, a cover selects instead of opening.
  await expect(page).not.toHaveURL(/#\/p\//)
  await bar.getByTestId('remove-selected').click()
  const dialog = page.getByRole('dialog', { name: 'Remove 2 projects from Shiro?' })
  await expect(dialog.getByText('Low Water')).toBeVisible()
  await expect(dialog.getByText('The Long Shift')).toBeVisible()
  await dialog.getByTestId('confirm-remove-selected').click()
  await expect(dialog).toHaveCount(0)
  await expect(bar).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open The Long Shift' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open Low Water' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open Salt and Silence' }).last()).toBeVisible()
})

test('a folded series has its own menu, on its ⋯ and on a right-click', async ({ page }) => {
  await page.goto('/#/')
  const tide = page.getByTestId('series-The Tide Keepers')
  const stack = page.getByRole('button', { name: 'Show the books in The Tide Keepers' })

  // Select takes all its books into the selection.
  await tide.getByRole('button', { name: 'Actions for The Tide Keepers', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Select' }).click()
  const bar = page.getByTestId('selection-bar')
  await expect(bar).toContainText('3 selected')
  await page.keyboard.press('Escape')
  await expect(bar).toHaveCount(0)

  // A right-click on the stack is the same menu; Show the books unfolds it.
  await stack.click({ button: 'right' })
  await expect(page.getByTestId('series-context')).toBeVisible()
  await page.getByRole('menuitem', { name: 'Show the books' }).click()
  await expect(page.getByRole('button', { name: 'Fold The Tide Keepers' })).toBeVisible()
  await page.getByRole('button', { name: 'Fold The Tide Keepers' }).click()

  // Continue opens the book last written in.
  await tide.getByRole('button', { name: 'Actions for The Tide Keepers', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Continue / }).click()
  await expect(page).toHaveURL(/#\/p\/.+\/write/)
})

test('the selection outlives a click on the desk and a filter that hides some of it', async ({
  page,
}) => {
  await page.goto('/#/')
  await selectLowWater(page)
  await page.getByRole('button', { name: 'Select The Long Shift' }).click()
  const bar = page.getByTestId('selection-bar')
  await expect(bar).toContainText('2 selected')

  // A click on the empty edge of the grid, between the covers, keeps the selection.
  const g = (await page.locator('.projects .grid').boundingBox())!
  await page.mouse.click(g.x + g.width - 3, g.y + 4)
  await expect(bar).toContainText('2 selected')

  // Fiction hides The Long Shift: it stays selected, out of reach of the bar's actions.
  await page.getByRole('radio', { name: 'Fiction', exact: true }).click()
  await expect(bar).toContainText('1 selected')
  await expect(bar.getByTestId('selection-hidden')).toBeVisible()
  await expect(bar.getByTestId('selection-hidden')).toHaveText('1 hidden by the filter')
  await bar.getByTestId('remove-selected').click()
  const dialog = page.getByRole('dialog', { name: 'Remove Low Water from Shiro?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  // Back on All, both are selected again.
  await page.getByRole('radio', { name: 'All', exact: true }).click()
  await expect(bar).toContainText('2 selected')
  await expect(bar.getByTestId('selection-hidden')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(bar).toHaveCount(0)
})

test('a series stack selects all its books while selecting', async ({ page }) => {
  await page.goto('/#/')
  await ribbonClick(page.getByRole('button', { name: 'Open The Long Shift' }))
  const bar = page.getByTestId('selection-bar')
  await expect(bar).toContainText('1 selected')
  await expect(page).not.toHaveURL(/#\/p\//)
  const series = page.getByRole('button', { name: 'Select The Tide Keepers' }).first()
  await series.click()
  await expect(bar).toContainText('4 selected')
  await expect(series).toHaveAttribute('aria-pressed', 'true')
  // Unfolded, each of its books selects on its own.
  await unfoldTide(page)
  await page.getByRole('button', { name: 'Select Low Water' }).click()
  await expect(series).toHaveAttribute('aria-pressed', 'mixed')
  await expect(bar).toContainText('3 selected')
  await page.keyboard.press('Escape')
  await expect(bar).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open The Long Shift' })).toBeVisible()
})

test('the selection is duplicated, backed up and exported at once', async ({ page }) => {
  await page.goto('/#/')
  await selectLowWater(page)
  await page.getByRole('button', { name: 'Select The Long Shift' }).click()
  const note = page.getByTestId('selection-note')

  await page.getByTestId('more-selected').click()
  await page.getByTestId('backup-selected').click()
  await expect(note).toHaveText('Backed up 2 projects.')

  // One zip, each project a Markdown folder; a series' book inside the series' folder, with the
  // series' World beside it.
  const saving = page.waitForEvent('download')
  await page.getByTestId('export-selected').click()
  const file = await saving
  expect(file.suggestedFilename()).toBe('Shiro projects (2).zip')
  const zip = unzipSync(new Uint8Array(await readFile(await file.path())))
  const paths = Object.keys(zip)
  expect(paths).toContain('The Long Shift/.shiro/project.json')
  expect(paths).toContain('The Tide Keepers/.shiro/series.json')
  expect(paths).toContain('The Tide Keepers/Low Water/.shiro/project.json')
  expect(paths.some((p) => p.startsWith('The Tide Keepers/World/'))).toBe(true)
  expect(paths.some((p) => p.startsWith('The Tide Keepers/Salt and Silence/'))).toBe(false)
  await expect(note).toHaveText('Exported 2 projects.')

  await page.getByTestId('duplicate-selected').click()
  await expect(note).toHaveText('Made 2 copies.')
  await expect(page.getByRole('button', { name: 'Select The Long Shift (copy)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Select Low Water (copy)' })).toBeVisible()
  await expect(page.getByTestId('selection-bar')).toContainText('2 selected')
})

test('the selection makes a series in click order, and joins another book to a series', async ({
  page,
}) => {
  await page.goto('/#/')
  // Copies of The Long Shift: the same entries, with the same ids.
  const copy = async (name: string) => {
    await page.getByRole('button', { name: 'Actions for The Long Shift', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Duplicate' }).click()
    const d = page.getByRole('dialog', { name: 'Duplicate The Long Shift' })
    await d.getByRole('textbox', { name: 'Name' }).fill(name)
    await d.getByTestId('confirm-duplicate').click()
    await expect(d).toHaveCount(0)
  }
  await copy('Night Work')
  await copy('Day Work')
  // The Long Shift learns something its copies do not know.
  await page.evaluate(() =>
    (
      window as unknown as {
        __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
      }
    ).__shiroOutside('long-shift', 'Research/People/Mary Okafor.md', (old) =>
      old.replace('1961 to 1991', '1958 to 1991'),
    ),
  )
  const select = (title: string) =>
    page.getByRole('button', { name: `Select ${title}`, exact: true }).first()
  const bar = page.getByTestId('selection-bar')
  const note = page.getByTestId('selection-note')
  // A book already in a series stays in its own: the bar offers no Series.
  await selectLowWater(page)
  await expect(bar.getByTestId('series-selected')).toHaveCount(0)
  await select('Low Water').click()

  // The book clicked first becomes book 1.
  await select('Night Work').click()
  await select('The Long Shift').click()
  await expect(bar).toContainText('2 selected')
  await bar.getByTestId('series-selected').click()
  await page.getByTestId('make-series-selected').click()
  const dialog = page.getByTestId('join-series-dialog')
  await expect(dialog.getByTestId('join-order').locator('li')).toHaveText([
    /Book 1\s*Night Work/,
    /Book 2\s*The Long Shift/,
  ])
  await dialog.getByTestId('series-name').fill('Night Shifts')
  await dialog.getByTestId('join-review').click()
  const plan = dialog.getByTestId('join-plan')
  await expect(plan).toContainText('Night Work starts the series')
  await expect(plan).toContainText('Same entry in both')
  await expect(plan.getByRole('checkbox').first()).toBeChecked()
  // Where the two Mary Okafors disagree: a value per book, unless the writer keeps one.
  await expect(plan).toContainText('1 field becomes a value per book.')
  const diff = plan.getByTestId('join-differences')
  await expect(diff).toHaveCount(1)
  await diff.locator('summary').click()
  const who = diff.locator('[data-field="who"]')
  await expect(who).toContainText('1961 to 1991')
  await expect(who).toContainText('1958 to 1991')
  await expect(who.getByRole('radio', { name: 'A value per book' })).toBeChecked()
  await who.getByRole('radio', { name: 'Keep the series’ value', exact: true }).check()
  await expect(plan).not.toContainText('becomes a value per book')
  await dialog.getByTestId('join-confirm').click()
  await expect(dialog).toHaveCount(0)
  await expect(note).toHaveText('2 books joined the series.')
  await expect(select('Night Shifts')).toBeVisible()

  // The other copy joins the end of The Tide Keepers.
  await page.keyboard.press('Escape')
  await ribbonClick(
    page.locator('.projects').getByRole('button', { name: 'Open Day Work', exact: true }),
  )
  await expect(bar).toContainText('1 selected')
  await bar.getByTestId('series-selected').click()
  await page.getByTestId('add-to-series-The Tide Keepers').click()
  await expect(dialog.getByRole('radio', { name: /The Tide Keepers/ })).toBeChecked()
  await expect(dialog.getByTestId('join-order')).toContainText('Book 4')
  await dialog.getByTestId('join-review').click()
  await expect(dialog.getByTestId('join-plan')).toContainText('Book 4 · Day Work')
  await dialog.getByTestId('join-confirm').click()
  await expect(note).toHaveText('1 book joined the series.')
  await page.keyboard.press('Escape')
  // A series shows as its stack of covers and its name, without a line per book.
  const tide = page.getByTestId('series-The Tide Keepers')
  await expect(tide).toContainText('Series · 4 books')
  await expect(tide.getByRole('listitem')).toHaveCount(0)
})

/** Drags a cover onto another, as the pointer does: the drop carries the books being dragged. */
async function dragCover(
  from: import('@playwright/test').Locator,
  to: import('@playwright/test').Locator,
) {
  const data = await from.page().evaluateHandle(() => new DataTransfer())
  // The source ends the drag after the drop, when the dialog the drop opens already covers it.
  const source = await from.elementHandle()
  await source!.dispatchEvent('dragstart', { dataTransfer: data })
  await to.dispatchEvent('dragenter', { dataTransfer: data })
  await to.dispatchEvent('dragover', { dataTransfer: data })
  await to.dispatchEvent('drop', { dataTransfer: data })
  await source!.dispatchEvent('dragend', { dataTransfer: data })
}

test('a book dragged onto another makes a series, and onto a series joins it', async ({ page }) => {
  await page.goto('/#/')
  const copy = async (name: string) => {
    await page.getByRole('button', { name: 'Actions for The Long Shift', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Duplicate' }).click()
    const d = page.getByRole('dialog', { name: 'Duplicate The Long Shift' })
    await d.getByRole('textbox', { name: 'Name' }).fill(name)
    await d.getByTestId('confirm-duplicate').click()
    await expect(d).toHaveCount(0)
  }
  await copy('Night Work')
  await copy('Day Work')
  // Today shows the latest books first; Projects is the last on Home.
  const cover = (title: string) =>
    page.getByRole('button', { name: `Open ${title}`, exact: true }).last()
  // A book in a series is not dragged out of it.
  await unfoldTide(page)
  await expect(cover('Low Water')).not.toHaveAttribute('draggable', 'true')

  // The book dropped on is book 1.
  await dragCover(cover('Night Work'), cover('The Long Shift'))
  const dialog = page.getByTestId('join-series-dialog')
  await expect(dialog.getByTestId('join-order').locator('li')).toHaveText([
    /Book 1\s*The Long Shift/,
    /Book 2\s*Night Work/,
  ])
  await dialog.getByTestId('series-name').fill('Night Shifts')
  await dialog.getByTestId('join-review').click()
  await dialog.getByTestId('join-confirm').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('series-Night Shifts')).toBeVisible()

  // Onto a series' stack: that series is the one picked, the book at its end.
  await dragCover(cover('Day Work'), page.getByTestId('series-The Tide Keepers'))
  await expect(dialog.getByRole('radio', { name: /The Tide Keepers/ })).toBeChecked()
  await expect(dialog.getByTestId('join-order')).toContainText('Book 4')
  await dialog.getByTestId('join-review').click()
  await dialog.getByTestId('join-confirm').click()
  await expect(dialog).toHaveCount(0)
  await expect(
    page.getByTestId('series-The Tide Keepers').getByRole('button', { name: 'Open Day Work' }),
  ).toBeAttached()
})

test('Cmd or Ctrl and a click on a cover opens the book in a new tab, and selects nothing', async ({
  page,
  context,
}) => {
  // The tabs as the browser itself lists them, by title: the book's name is there once it is open.
  // Playwright loses a tab that is already loading when it attaches to it.
  const cdp = await context.newCDPSession(page)
  const bookTabs = async () => {
    const { targetInfos } = await cdp.send('Target.getTargets')
    return targetInfos
      .filter((x) => x.type === 'page' && /#\/p\/long-shift\/write/.test(x.url))
      .filter((x) => x.title.includes('The Long Shift')).length
  }
  await page.goto('/#/')
  const cover = page.getByRole('button', { name: 'Open The Long Shift' })
  // A link to the book, as far as the browser goes.
  await expect(cover).toHaveAttribute('href', '#/p/long-shift/write')
  await cover.click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(bookTabs, { timeout: 15_000 }).toBe(1)
  // Home stays as it was: no book opened here, nothing selected.
  await expect(page).not.toHaveURL(/#\/p\//)
  await expect(page.getByTestId('selection-bar')).toHaveCount(0)

  // While selecting too, it opens a tab rather than selecting or leaving the selection.
  await ribbonClick(cover)
  const bar = page.getByTestId('selection-bar')
  await expect(bar).toContainText('1 selected')
  await page
    .getByRole('button', { name: 'Select The Long Shift' })
    .click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(bookTabs, { timeout: 15_000 }).toBe(2)
  await expect(bar).toContainText('1 selected')
})

test('Move to cloud on the selection asks to sign in first', async ({ page }) => {
  await page.goto('/#/')
  await selectLowWater(page)
  // A book in a series stays on this computer: cloud projects have no series yet.
  await page.getByTestId('more-selected').click()
  await expect(page.getByTestId('backup-selected')).toBeVisible()
  await expect(page.getByTestId('move-selected')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Select The Long Shift' }).click()
  await page.getByTestId('more-selected').click()
  await page.getByTestId('move-selected').click()
  await expect(page).toHaveURL(/#\/settings\/profile/)
})

test('a duplicate leaves out the parts the writer unticks', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Actions for The Long Shift', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  const dialog = page.getByRole('dialog', { name: 'Duplicate The Long Shift' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Long Shift research')
  await dialog.getByRole('checkbox', { name: /Manuscript/ }).uncheck()
  await dialog.getByTestId('confirm-duplicate').click()
  await expect(dialog).toHaveCount(0)
  await expect(
    page
      .locator('.item')
      .filter({ has: page.getByRole('button', { name: 'Open Long Shift research', exact: true }) })
      .locator('.meta'),
  ).toHaveText(/^\s*0 words\s*$/)
})

test('a series exported from Home imports back as a series', async ({ page }) => {
  await page.goto('/#/')
  await ribbonClick(page.getByRole('button', { name: 'Open The Long Shift' }))
  await page.getByRole('button', { name: 'Select The Tide Keepers' }).first().click()
  await page.getByRole('button', { name: 'Select The Long Shift' }).click()
  const saving = page.waitForEvent('download')
  await page.getByTestId('export-selected').click()
  const file = await saving
  const zip = join(mkdtempSync(join(tmpdir(), 'shiro-series-')), 'Tide.zip')
  await file.saveAs(zip)
  await page.keyboard.press('Escape')

  await page.getByTestId('new').click()
  await page.getByTestId('import').click()
  const dialog = page.getByTestId('import-dialog')
  await dialog.getByTestId('import-file-input').setInputFiles(zip)
  // The whole series is what the zip offers first; each book can still be picked alone.
  await expect(dialog.getByTestId('import-project')).toContainText(
    /The Tide Keepers, the whole series \(\d+ books\)/,
  )
  await expect(dialog.getByTestId('import-title')).toHaveValue('The Tide Keepers')
  await expect(dialog.getByTestId('import-counts')).toContainText(/^\s*\d+ books, /)
  await dialog.getByTestId('import-title').fill('Tide Keepers again')
  await dialog.getByTestId('import-run').click()
  await expect(dialog.getByTestId('import-done')).toHaveText('Tide Keepers again is ready.')
  await dialog.getByTestId('import-open').click()
  await expect(page).toHaveURL(/#\/p\//)
  await page.goto('/#/')
  await expect(page.getByText('Tide Keepers again').first()).toBeVisible()
})

test('a cover’s ribbon starts selecting, and a box dragged on the desk selects what it touches', async ({
  page,
}) => {
  await page.goto('/#/')
  // No Select button: under the pointer, the ribbon's tail peeks over the cover's top edge.
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveCount(0)
  const cover = page.locator('[data-project="long-shift"]')
  await expect(cover).toHaveAccessibleName('Open The Long Shift')
  await cover.hover()
  const ribbon = cover.locator('.ribbon')
  const top = (await cover.boundingBox())!.y
  await expect.poll(async () => (await ribbon.boundingBox())!.y).toBeLessThan(top - 6)
  await ribbonClick(cover)
  const bar = page.getByTestId('selection-bar')
  await expect(bar).toContainText('1 selected')
  await expect(page).not.toHaveURL(/#\/p\//)
  // Selected, it stands up higher.
  await expect.poll(async () => (await ribbon.boundingBox())!.y).toBeLessThan(top - 16)
  // The selection is one book that can make no series alone: Export is plain, Series not filled.
  await expect(bar.getByTestId('export-selected')).toHaveText('Export')
  await bar.getByTestId('selection-done').click()
  await expect(bar).toHaveCount(0)

  // From the empty edge of the grid's first row, across all of it.
  const grid = page.locator('.projects .grid')
  const g = (await grid.boundingBox())!
  await page.mouse.move(g.x + g.width - 3, g.y + 4)
  await page.mouse.down()
  await page.mouse.move(g.x + g.width / 2, g.y + 60, { steps: 4 })
  await page.mouse.move(g.x + 150, g.y + 120, { steps: 4 })
  await page.mouse.up()
  await expect(bar).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Select The Long Shift', exact: true }).last(),
  ).toHaveAttribute('aria-pressed', 'true')

  // A whole series alone: Export is the series' and comes first.
  await bar.getByTestId('selection-done').click()
  // Cmd A on Home selects every project; a folded series then takes its books out at once.
  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar).toBeVisible()
  const tide = page.getByRole('button', { name: 'Select The Tide Keepers' })
  await tide.click()
  await expect(tide).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Escape')
  // The ribbon on a folded series selects all its books, as on a cover.
  await ribbonClick(page.getByRole('button', { name: 'Show the books in The Tide Keepers' }))
  await expect(tide).toHaveAttribute('aria-pressed', 'true')
  await expect(bar.getByTestId('export-selected')).toHaveText('Export the series')
  await expect(bar.getByTestId('export-selected')).toHaveClass(/primary/)
})

test('on a phone a row of the book’s page answers the tap at once while its lens loads', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  // World's code arrives late, as on a slow phone network.
  await page.route(/WorldLens-[^/]*\.js$/, async (r) => {
    await new Promise((done) => setTimeout(done, 1500))
    await r.continue()
  })
  await page.goto('/#/p/sample/write?book=1')
  const book = page.getByTestId('phone-book')
  const world = book.locator('button[data-lens="world"]')
  await world.click()
  // Lit and turning straight away, on the book's page.
  await expect(world).toHaveAttribute('aria-busy', 'true')
  await expect(world.locator('.spinner')).toBeVisible()
  await expect(page).toHaveURL(/book=1/)
  // Then the lens, and the book's page is gone.
  await expect(page).toHaveURL(/\/world/)
  await expect(book).toHaveCount(0)
})

test('on a phone an action’s notice stays where it ran, and fits the width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/p/sample/write?book=1')
  await page.getByTestId('phone-book').waitFor()
  await page.evaluate(() => {
    type Stores = { $pinia: { _s: Map<string, { error: unknown }> } }
    const el = document.querySelector('#app') as unknown as {
      __vue_app__: { config: { globalProperties: Stores } }
    }
    el.__vue_app__.config.globalProperties.$pinia._s.get('actions')!.error = {
      action: 'continue',
      message: 'noModel',
    }
  })
  const notice = page.locator('.action-notice')
  await expect(notice).toContainText('Choose a model to use Shiro here.')
  // Across the screen, its words on two lines at most.
  const box = (await notice.boundingBox())!
  expect(box.width).toBeGreaterThan(340)
  expect(box.height).toBeLessThan(80)
  await page.getByTestId('phone-book').getByRole('button', { name: 'Board' }).click()
  await expect(page).toHaveURL(/\/board/)
  await expect(notice).toHaveCount(0)
})
