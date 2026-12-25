import { expect, test, type Page } from '@playwright/test'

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

const title = (page: Page) => page.getByRole('textbox', { name: 'Scene title' })
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })
const outline = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Outline' })
    .getByRole('link', { name: new RegExp(`^${name},`) })

/** A small PDF, one page per text, in Helvetica. */
function pdf(pages: string[]): Buffer {
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  for (const [i, text] of pages.entries()) {
    const stream = `BT /F1 18 Tf 24 120 Td (${text}) Tj ET`
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 240] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    )
  }
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const at of offsets) out += `${String(at).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

test.describe('tabs', () => {
  test('with no tab, none opens; with tabs, what shows has one, and a link takes the lit one', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    // A project starts with no tab: the row and its + are hidden, and the sheet takes their room.
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await expect(tabs).toHaveCount(0)
    const top = await page.locator('section.sheet').boundingBox()
    // A plain click on the outline opens none either.
    await outline(page, 'The Harbour').click()
    await expect(title(page)).toHaveValue('The Harbour')
    await expect(tabs).toHaveCount(0)
    // The header names nothing in Write; the scene's menu sits at its right end.
    await expect(page.getByRole('button', { name: 'Scene options' })).toBeVisible()

    // A click with the modifier opens a tab, on the desk above the sheet, after one for what the
    // sheet showed, which stays there, as in a browser.
    await outline(page, 'The Ferry').click({ modifiers: [mod] })
    await expect(title(page)).toHaveValue('The Ferry')
    await expect(tabs.getByRole('link')).toHaveText(['The Harbour', 'The Ferry'])
    await expect(tabs.getByRole('link', { name: 'The Ferry' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await tabs.getByRole('button', { name: 'Close The Harbour' }).click()
    await expect(tabs.getByRole('link')).toHaveText(['The Ferry'])
    await expect(title(page)).toHaveValue('The Ferry')
    const sheet = await page.locator('section.sheet').boundingBox()
    expect(sheet!.y).toBeGreaterThan(top!.y + 20)
    const tab = await tabs.getByRole('link', { name: 'The Ferry' }).boundingBox()
    expect(Math.abs(tab!.y + tab!.height - sheet!.y)).toBeLessThan(2)

    // The + opens a blank tab at once, which says what to do next.
    await tabs.getByRole('button', { name: 'New tab' }).click()
    const blank = page.getByTestId('blank-tab')
    await expect(blank).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['The Ferry', 'New tab'])
    await expect(tabs.getByRole('link', { name: 'New tab' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    // Make, Open, then Continue (the scene last written in), under the heron, in the middle.
    await expect(blank.getByRole('button')).toHaveText([
      /^New scene/,
      'New note',
      'New entry',
      /^Go to…/,
      // Its mark is a drawing whose markup holds a line break before the label.
      /^\s*Ask Shiro/,
      /^The Ferry\s*Scene$/,
    ])
    const rows = await blank.getByRole('button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return r.left + r.width / 2
      }),
    )
    const box = (await blank.boundingBox())!
    expect(Math.abs(rows[0]! - (box.x + box.width / 2))).toBeLessThan(4)
    // New scene has the keyboard; Up and Down go through every row and wrap, Home and End jump.
    await expect(blank.getByRole('button', { name: /^New scene/ })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(blank.getByRole('button', { name: 'New note' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(blank.getByRole('button', { name: 'New entry' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('.shiro-menu')).toHaveCount(0)
    await expect(blank.getByRole('button', { name: /^Go to…/ })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('blank-new-character')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(blank.getByRole('button', { name: 'New entry' })).toBeFocused()
    await page.keyboard.press('End')
    await expect(blank.getByRole('button', { name: /^The Ferry/ })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(blank.getByRole('button', { name: /^New scene/ })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(blank.getByRole('button', { name: /^The Ferry/ })).toBeFocused()
    await page.keyboard.press('Home')
    await expect(blank.getByRole('button', { name: /^New scene/ })).toBeFocused()

    // What is opened from it takes its place.
    await blank.getByRole('button', { name: /^Go to…/ }).click()
    const picker = page.getByTestId('tab-picker')
    await picker.getByRole('combobox').fill('harbour')
    await page.keyboard.press('Enter')
    await expect(title(page)).toHaveValue('The Harbour')
    await expect(tabs.getByRole('link')).toHaveText(['The Ferry', 'The Harbour'])
    await expect(tabs.getByRole('link', { name: 'The Harbour' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // From a lit tab, a plain click on the outline replaces what it holds.
    await outline(page, 'Low Tide').click()
    await expect(title(page)).toHaveValue('Low Tide')
    await expect(tabs.getByRole('link')).toHaveText(['The Ferry', 'Low Tide'])

    // The keyboard moves between tabs.
    await page.keyboard.press(`${mod}+Alt+ArrowLeft`)
    await expect(title(page)).toHaveValue('The Ferry')
    await page.keyboard.press(`${mod}+Alt+ArrowRight`)
    await expect(title(page)).toHaveValue('Low Tide')
    await page.keyboard.press('Control+Shift+Tab')
    await expect(title(page)).toHaveValue('The Ferry')
    await page.keyboard.press('Control+Tab')
    await expect(title(page)).toHaveValue('Low Tide')
    // Cmd+1 to Cmd+8 show a tab by its place, Cmd+9 the last one.
    await page.keyboard.press(`${mod}+1`)
    await expect(title(page)).toHaveValue('The Ferry')
    await page.keyboard.press(`${mod}+9`)
    await expect(title(page)).toHaveValue('Low Tide')
    // The lit tab's tooltip says its keys (the others show a preview instead).
    await expect(tabs.getByRole('link', { name: 'Low Tide' })).toHaveAttribute(
      'title',
      /\((⌘|Ctrl) 2\)$/,
    )
    // Cmd+W closes the lit tab, and Cmd+Shift+T opens it again.
    await page.keyboard.press(`${mod}+w`)
    await expect(tabs.getByRole('link')).toHaveText(['The Ferry'])
    await expect(title(page)).toHaveValue('The Ferry')
    await page.keyboard.press(`${mod}+Shift+t`)
    await expect(tabs.getByRole('link')).toHaveText(['The Ferry', 'Low Tide'])
    await expect(title(page)).toHaveValue('Low Tide')

    // With tabs open, the Board opens a tab after the lit one; Write comes back to its tab.
    await page.locator('button[data-lens="board"]').click()
    await expect(page.locator('button[data-lens="board"]')).toHaveAttribute('aria-current', 'page')
    await expect(tabs.getByRole('link')).toHaveText(['The Ferry', 'Low Tide', 'Board'])
    await expect(tabs.getByRole('link', { name: 'Board' })).toHaveAttribute('aria-current', 'page')
    await tabs.getByRole('button', { name: 'Close Board' }).click()
    await page.locator('button[data-lens="write"]').click()
    await expect(title(page)).toHaveValue('Low Tide')
    await expect(tabs.getByRole('link', { name: 'Low Tide' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // Closing the open tab shows the next one; the last one closes too, and the scene stays.
    await tabs.getByRole('button', { name: 'Close Low Tide' }).click()
    await expect(title(page)).toHaveValue('The Ferry')
    await tabs.getByRole('button', { name: 'Close The Ferry' }).click()
    await expect(tabs).toHaveCount(0)
    await expect(title(page)).toHaveValue('The Ferry')
  })

  test('two windows on one project share its row, and it holds still when both change it', async ({
    page,
    context,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    // A second window of the app: the same storage, which it reads as it is (no seeding).
    const other = await context.newPage()
    await other.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(other)).toHaveValue('Salt Flats')
    const row = (p: Page) => p.getByRole('navigation', { name: 'Open tabs' }).getByRole('link')

    // Tabs opened in one window show in the other.
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await outline(page, 'The Ferry').click({ modifiers: [mod] })
    await expect(row(page)).toHaveText(['Salt Flats', 'The Ferry'])
    await expect(row(other)).toHaveText(['Salt Flats', 'The Ferry'])

    // Both open a tab at the same instant: their saves cross, and both settle on the same row.
    // Before, each took the other's row and saved it, so the rows traded places for ever.
    const at = Date.now() + 400
    const cmdClick = ([at, name]: [number, string]) =>
      new Promise<void>((done) =>
        setTimeout(
          () => {
            const link = [
              ...document.querySelectorAll('nav[aria-label="Outline"] a[aria-label]'),
            ].find((a) => a.getAttribute('aria-label')!.startsWith(`${name},`))
            link!.dispatchEvent(
              new MouseEvent('click', {
                bubbles: true,
                cancelable: true,
                metaKey: true,
                ctrlKey: true,
              }),
            )
            done()
          },
          Math.max(0, at - Date.now()),
        ),
      )
    await Promise.all([
      page.evaluate(cmdClick, [at, 'The Harbour'] as [number, string]),
      other.evaluate(cmdClick, [at, 'Low Tide'] as [number, string]),
    ])
    const names = (p: Page) => row(p).allTextContents()
    const both = async () =>
      (await Promise.all([names(page), names(other)])).map((r) => r.join('|'))
    await expect.poll(async () => new Set(await both()).size).toBe(1)
    const settled = await names(page)
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(100)
      expect(await names(page)).toEqual(settled)
      expect(await names(other)).toEqual(settled)
    }
    await other.close()
  })

  test('tabs come back with the project', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await outline(page, 'The Ferry').click({ modifiers: [mod] })
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'The Ferry'])
    await page.reload()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'The Ferry'])
  })

  test('with tabs open, what the project opens on has a tab, lit', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await outline(page, 'The Ferry').click({ modifiers: [mod] })
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'The Ferry'])

    // Home, then the project again, on the whole book, which no tab holds: it gets one, at the end.
    await page.goto('/#/')
    await expect(page.getByRole('button', { name: 'Open Salt and Silence' }).first()).toBeVisible()
    await page.goto('/#/p/sample/write?scope=book')
    await expect(page.getByRole('textbox', { name: /^Text of .*, 9 scenes/ })).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'The Ferry', 'Whole book'])
    await expect(tabs.getByRole('link', { name: 'Whole book' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  test('a blank tab opened from World stays there, and a tab shows what it holds on hover', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await outline(page, 'The Ferry').click({ modifiers: [mod] })
    await expect(title(page)).toHaveValue('The Ferry')

    // Resting on another tab shows its text under it; not on the open tab.
    await tabs.getByRole('link', { name: 'Salt Flats' }).hover()
    const preview = page.getByTestId('tab-preview')
    await expect(preview).toBeVisible()
    await expect(preview.getByRole('heading', { name: 'Salt Flats' })).toBeVisible()
    await expect(preview).toContainText('The flats ran white')
    await tabs.getByRole('link', { name: 'The Ferry' }).hover()
    await expect(preview).toBeHidden()
    // Its corner button opens the tab.
    await tabs.getByRole('link', { name: 'Salt Flats' }).hover()
    await preview.getByRole('button', { name: 'Open Salt Flats' }).click()
    await expect(title(page)).toHaveValue('Salt Flats')
    await expect(preview).toBeHidden()

    // A blank tab keeps the lens in view, and comes back with the project.
    await page.keyboard.press(`${lensKey}+3`)
    await expect(page.locator('section.sheet')).toHaveAttribute('data-lens', 'world')
    await page.keyboard.press(`${mod}+t`)
    await expect(page.getByTestId('blank-tab')).toBeVisible()
    await expect(page.locator('section.sheet')).toHaveAttribute('data-lens', 'world')
    await page.reload()
    await expect(page.getByTestId('blank-tab')).toBeVisible()
    await expect(tabs.getByRole('link', { name: 'New tab' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // Another tab, and back: the blank tab is still there until something opens in it.
    await tabs.getByRole('link', { name: 'Salt Flats' }).click()
    await expect(title(page)).toHaveValue('Salt Flats')
    await tabs.getByRole('link', { name: 'New tab' }).click()
    await expect(page.getByTestId('blank-tab')).toBeVisible()
    await page.getByTestId('blank-tab').getByRole('button', { name: 'New note' }).click()
    await expect(page.getByTestId('blank-tab')).toBeHidden()
    await expect(tabs.getByRole('link', { name: 'New tab' })).toHaveCount(0)
  })

  test('the whole book as one text is a tab, from the new tab', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await page.keyboard.press(`${mod}+o`)
    const picker = page.getByTestId('tab-picker')
    await picker.getByRole('combobox').fill('whole book')
    await expect(picker.getByRole('group', { name: 'As one text' })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('textbox', { name: /^Text of .*, 9 scenes/ })).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Whole book'])
    await expect(tabs.getByRole('link', { name: 'Whole book' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    // Each tab keeps what it shows.
    await tabs.getByRole('link', { name: 'Salt Flats' }).click()
    await expect(title(page)).toHaveValue('Salt Flats')
    await tabs.getByRole('link', { name: 'Whole book' }).click()
    await expect(page.getByRole('textbox', { name: /^Text of .*, 9 scenes/ })).toBeVisible()
    await page.reload()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Whole book'])
  })

  test('Write shows the whole book when the writer chooses it, unless the book says otherwise', async ({
    page,
  }) => {
    await page.goto('/#/settings/editor?from=sample')
    const setting = page.getByTestId('write-view-setting')
    await setting.getByRole('radio', { name: 'Whole book' }).click()
    await expect(setting.getByRole('radio', { name: 'Whole book' })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    // A link to a scene opens the whole book at that scene, outside the tabs.
    await page.goto('/#/p/sample/write?scene=SAMPLE0102')
    await expect(page).toHaveURL(/scope=book/)
    const view = page.getByRole('textbox', { name: /^Text of .*, 9 scenes/ })
    await expect(view).toBeVisible()
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await expect(tabs.getByRole('link')).toHaveCount(0)
    // Write has no switch of its own: the choice is only in Settings.
    await expect(page.getByTestId('write-view-switch')).toHaveCount(0)

    // A scene's own tab shows it alone, after a tab for the whole book it was opened from.
    await page.keyboard.press(`${mod}+o`)
    await page.getByTestId('tab-picker').getByRole('combobox').fill('harbour')
    await page.keyboard.press('Enter')
    await expect(title(page)).toHaveValue('The Harbour')
    await expect(tabs.getByRole('link')).toHaveText(['Whole book', 'The Harbour'])

    // This book chooses one scene at a time for itself, in Publish.
    await page.evaluate(() => (location.hash = '#/p/sample/publish?section=writing'))
    const book = page.getByTestId('writing-settings')
    await expect(book.getByRole('radio', { name: 'Your setting' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(book).toContainText('Your setting: Whole book.')
    await book.getByRole('radio', { name: 'One scene' }).click()
    await expect(book.getByRole('radio', { name: 'One scene' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0101'))
    await expect(title(page)).toHaveValue('Salt Flats')
    await expect(page).not.toHaveURL(/scope=/)
  })
})

test.describe('tabs across lenses', () => {
  const entry = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
  const index = (page: Page, name: string) =>
    page.getByRole('navigation', { name: 'Entries' }).getByRole('link', { name, exact: true })

  test("one row holds scenes and World's entries; the rail goes back to what was open", async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats'])

    // With a tab open, World gets a tab of its own, after the scene's: its home, the first time.
    await page.keyboard.press(`${lensKey}+3`)
    await expect(page.getByTestId('world-home')).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'World'])
    await expect(tabs.getByRole('link', { name: 'World' })).toHaveAttribute('aria-current', 'page')

    // From the lit tab, a plain link takes its place; with the modifier it opens one after it.
    await index(page, 'Elin Vey').click()
    await expect(entry(page, 'Elin Vey')).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Elin Vey'])
    await index(page, 'Rousse').click({ modifiers: [mod] })
    await expect(entry(page, 'Rousse')).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Elin Vey', 'Rousse'])
    await tabs.getByRole('button', { name: 'Close Elin Vey' }).click()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Rousse'])

    // The scene's tab lights Write on the rail.
    await tabs.getByRole('link', { name: 'Salt Flats' }).click()
    await expect(title(page)).toHaveValue('Salt Flats')
    await expect(page.locator('button[data-lens="write"]')).toHaveAttribute('aria-current', 'page')

    // World on the rail goes back to what was last open there, not to the first entry.
    await page.keyboard.press(`${lensKey}+3`)
    await expect(entry(page, 'Rousse')).toBeVisible()
    await expect(tabs.getByRole('link', { name: 'Rousse' })).toHaveAttribute('aria-current', 'page')

    // With tabs open, the Board gets a tab, after the lit one.
    await page.keyboard.press(`${lensKey}+2`)
    await expect(title(page)).toHaveValue('Salt Flats')
    await page.locator('button[data-lens="board"]').click()
    await expect(page.locator('button[data-lens="board"]')).toHaveAttribute('aria-current', 'page')
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Board', 'Rousse'])
    await expect(tabs.getByRole('link', { name: 'Board' })).toHaveAttribute('aria-current', 'page')

    // The keyboard moves along the whole row, across lenses, the Board's tab lighting the Board.
    await page.keyboard.press(`${mod}+Alt+ArrowRight`)
    await expect(entry(page, 'Rousse')).toBeVisible()
    await page.keyboard.press(`${mod}+Alt+ArrowLeft`)
    await expect(page.locator('button[data-lens="board"]')).toHaveAttribute('aria-current', 'page')

    // Closed, the Board's tab goes; going back to the Board opens it again, after the lit tab.
    await tabs.getByRole('button', { name: 'Close Board' }).click()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Rousse'])
    await tabs.getByRole('link', { name: 'Rousse' }).click()
    await page.locator('button[data-lens="board"]').click()
    await expect(page.locator('button[data-lens="board"]')).toHaveAttribute('aria-current', 'page')
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Rousse', 'Board'])
  })

  test('Publish opens no tab while none is open, unless the rail is asked for one', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/publish')
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    const publish = page.locator('button[data-lens="publish"]')
    await expect(publish).toHaveAttribute('aria-current', 'page')
    await expect(tabs).toHaveCount(0)
    await page.keyboard.press(`${lensKey}+1`)
    await expect(tabs).toHaveCount(0)
    // A middle click on the rail opens Publish in a tab, after one for the Board it was on.
    await publish.click({ button: 'middle' })
    await expect(publish).toHaveAttribute('aria-current', 'page')
    await expect(tabs.getByRole('link')).toHaveText(['Board', 'Publish'])
    await expect(tabs.getByRole('link', { name: 'Publish' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    // With Publish's tab open, Write gets a tab too.
    await page.keyboard.press(`${lensKey}+2`)
    await expect(title(page)).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['Board', 'Publish', 'Salt Flats'])
    await tabs.getByRole('link', { name: 'Publish' }).click()
    await expect(publish).toHaveAttribute('aria-current', 'page')
  })

  test('the new tab finds a thing or makes one, named after what was typed', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    const picker = page.getByTestId('tab-picker')
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats'])

    await tabs.getByRole('button', { name: 'New tab' }).click()
    await page
      .getByTestId('blank-tab')
      .getByRole('button', { name: /^Go to…/ })
      .click()
    await picker.getByRole('combobox').fill('Ondine')
    await picker.getByRole('option', { name: /^New character/ }).click()
    await expect(entry(page, 'Ondine')).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Ondine'])

    // Unnamed, a new scene opens in the blank tab Cmd+T opened after the tab open now: numbered by
    // its place, as a novel names new scenes, its tab saying its chapter.
    await tabs.getByRole('link', { name: 'Salt Flats' }).click()
    await page.keyboard.press(`${mod}+t`)
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'New tab', 'Ondine'])
    await page
      .getByTestId('blank-tab')
      .getByRole('button', { name: /^New scene/ })
      .click()
    await expect(title(page)).toHaveAttribute('placeholder', '2')
    await expect(title(page)).not.toBeFocused()
    await expect(tabs.getByRole('link')).toHaveText(['Salt Flats', 'Chapter 1 · 2', 'Ondine'])
  })

  test('a tab goes beside the text, from its menu or dragged onto the text', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    const tabs = page.getByRole('navigation', { name: 'Open tabs' })
    const pane = page.getByTestId('beside-pane')

    await page.keyboard.press(`${mod}+o`)
    const picker = page.getByTestId('tab-picker')
    await picker.getByRole('combobox').fill('mara')
    await picker.getByRole('option', { name: /^Mara Vey/ }).click()
    await expect(entry(page, 'Mara Vey')).toBeVisible()

    // From World, the entry's tab opens beside the scene in Write.
    await tabs.getByRole('link', { name: 'Mara Vey' }).click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Open beside the text' }).click()
    await expect(title(page)).toHaveValue('Salt Flats')
    await expect(pane).toHaveAccessibleName('Beside the text: Mara Vey')
    await pane.getByRole('button', { name: 'Unpin' }).click()
    await expect(pane).toBeHidden()

    // A scene's tab dragged onto the text goes into the pane.
    await outline(page, 'Salt Flats').click({ modifiers: [mod] })
    await outline(page, 'The Harbour').click({ modifiers: [mod] })
    await tabs.getByRole('link', { name: 'Salt Flats' }).click()
    await expect(title(page)).toHaveValue('Salt Flats')
    await tabs.getByRole('link', { name: 'The Harbour' }).hover()
    await page.mouse.down()
    await page.mouse.move(700, 400, { steps: 4 })
    const drop = page.getByTestId('beside-drop')
    await expect(drop).toBeVisible()
    const box = (await drop.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
    await page.mouse.up()
    await expect(pane).toHaveAccessibleName('Beside the text: The Harbour')
    await expect(title(page)).toHaveValue('Salt Flats')
    await expect(drop).toBeHidden()
  })
})

test.describe('beside the text', () => {
  test('another scene stays beside the one being written, edited in place', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    await page.getByRole('button', { name: 'Scene options' }).click()
    await page.getByRole('menuitem', { name: 'Keep this scene beside' }).click()
    // Not beside itself: it shows once another scene opens.
    const pane = page.getByTestId('beside-pane')
    await expect(pane).toBeHidden()
    await outline(page, 'The Ferry').click()
    await expect(title(page)).toHaveValue('The Ferry')
    await expect(pane).toBeVisible()
    await expect(pane).toHaveAccessibleName('Beside the text: Salt Flats')
    const text = pane.getByRole('textbox', { name: 'Text of Salt Flats' })
    await expect(text).toContainText('The flats ran white')

    // Edited beside, saved to its own file; the scene in Write is untouched.
    await text.click()
    await page.keyboard.press(`${mod}+End`)
    await page.keyboard.type(' Gulls.')
    await saved(page)
    await outline(page, 'The Harbour').click()
    await expect(title(page)).toHaveValue('The Harbour')
    await expect(text).toContainText('Gulls.')
    await outline(page, 'Salt Flats').click()
    await expect(page.getByRole('textbox', { name: 'Text of Salt Flats' })).toContainText('Gulls.')
    await expect(pane).toBeHidden()

    // The pane is read only while the continuous view shows the same scene.
    await page.keyboard.press(`${mod}+k`)
    await page.getByRole('combobox').fill('The whole book as one text')
    await page.getByRole('option', { name: 'The whole book as one text', exact: true }).click()
    await expect(pane).toBeVisible()
    await expect(pane.getByRole('status')).toHaveText('Read only: the text shows this scene too')
    await expect(pane.getByRole('textbox', { name: 'Text of Salt Flats' })).toHaveAttribute(
      'contenteditable',
      'false',
    )
  })

  test('a World entry beside the text, its relations opening in the pane', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(title(page)).toHaveValue('Salt Flats')
    await page.keyboard.press(`${mod}+\\`)
    const picker = page.getByTestId('beside-picker')
    await expect(picker.getByRole('combobox')).toBeFocused()
    await picker.getByRole('combobox').fill('mara')
    await expect(picker.getByRole('group', { name: 'World' })).toContainText('Mara Vey')
    await page.keyboard.press('Enter')
    const pane = page.getByTestId('beside-pane')
    await expect(pane).toHaveAccessibleName('Beside the text: Mara Vey')
    await expect(pane.getByRole('textbox', { name: 'Voice' })).toHaveValue(/Never says sorry\./)
    await pane.getByRole('button', { name: /Elin Vey/ }).click()
    await expect(pane).toHaveAccessibleName('Beside the text: Elin Vey')
    await expect(page).toHaveURL(/\/write\?scene=SAMPLE0101$/)

    // It stays while scenes change, and after a reload.
    await outline(page, 'The Ferry').click()
    await expect(pane).toHaveAccessibleName('Beside the text: Elin Vey')
    await page.reload()
    await expect(page.getByTestId('beside-pane')).toHaveAccessibleName('Beside the text: Elin Vey')

    // Its width follows the keyboard on the grip.
    const grip = page.getByRole('separator', { name: 'Width of the pane' })
    const before = Number(await grip.getAttribute('aria-valuenow'))
    await grip.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(grip).toHaveAttribute('aria-valuenow', String(before + 24))

    await page.getByTestId('beside-pane').getByRole('button', { name: 'Unpin' }).click()
    await expect(page.getByTestId('beside-pane')).toBeHidden()
  })

  test('a PDF from a media board, pinned in World, reads beside the text', async ({ page }) => {
    await page.goto('/#/p/sample/world')
    await page
      .getByRole('navigation', { name: 'Entries' })
      .getByRole('link', { name: 'Port Laurent mood' })
      .click()
    const board = page.getByRole('region', { name: 'Port Laurent mood' })
    await board.locator('input[type=file]').setInputFiles({
      name: 'Tide tables.pdf',
      mimeType: 'application/pdf',
      buffer: pdf(['High water at noon', 'Low water at six']),
    })
    await board.getByRole('button', { name: 'Pin Tide tables beside the text in Write' }).click()
    await expect(board.getByRole('status')).toHaveText(
      'Tide tables is pinned beside the text in Write.',
    )

    await page.keyboard.press(`${lensKey}+2`)
    await expect(title(page)).toBeVisible()
    const pane = page.getByTestId('beside-pane')
    await expect(pane).toHaveAccessibleName('Beside the text: Tide tables')
    await expect(pane).toContainText('PDF in Port Laurent mood')
    const doc = pane.getByRole('document', { name: 'Tide tables' })
    await expect(doc.getByRole('region')).toHaveCount(2)
    await expect(doc.getByRole('region', { name: 'Page 1 of 2' })).toContainText(
      'High water at noon',
    )
    await expect(doc.getByRole('region', { name: 'Page 1 of 2' }).locator('canvas')).toHaveCount(1)
  })

  test('a note pinned before panes still shows beside the scene', async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('pinned')) {
        const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({ ...ui, pinned: { sample: 'path:Notes/Ideas.md' } }),
        )
        sessionStorage.setItem('pinned', '1')
      }
    })
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const pane = page.getByTestId('beside-pane')
    await expect(pane).toHaveAccessibleName('Beside the text: Ideas')
    await expect(pane).toContainText('Note')
  })
})
