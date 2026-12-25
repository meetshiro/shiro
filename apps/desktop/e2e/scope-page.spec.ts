import { expect, test, type Page } from '@playwright/test'
import { closePart, openPart } from './drawer'

// One panel of what the sheet shows, inside the sheet, whose tools all follow the scope of the view.
// Shiro stays on its own on the right.

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const open = (page: Page) => page.getByTestId('scene-page-toggle').click()
const panel = (page: Page) => page.getByTestId('scene-page')
const SCENE = 'Salt Flats'
const PROJECT = 'Salt and Silence'

// One scene at a time, as these tests were written for; the whole book has tests of its own.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ editor: { view: 'scene', viewChosen: true } }),
    )
    sessionStorage.setItem('seeded', '1')
  })
})

test('nothing replaces Shiro: the panel opens inside the sheet, beside it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const shiro = page.getByRole('complementary', { name: 'Shiro' })
  await expect(shiro).toBeVisible()
  await open(page)
  await expect(page.locator('section.sheet').getByTestId('scene-page')).toBeVisible()
  await expect(shiro).toBeVisible()
  await shiro.getByRole('button', { name: /^Hide Shiro/ }).click()
  await expect(shiro).toHaveCount(0)
  await expect(panel(page)).toBeVisible()
  // Closed, Shiro is a seal on the sheet: a click opens the panel again.
  await page.getByTestId('shiro-toggle').click()
  await expect(shiro).toBeVisible()
})

test('a section marks up the text only while it is open', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await open(page)
  await openPart(page, 'prose')
  await expect(page.getByTestId('prose-panel')).toBeVisible()
  await openPart(page, 'authorship')
  await expect(page.getByTestId('prose-panel')).toHaveCount(0)
  await expect(page.getByTestId('authorship-none')).toContainText('Nothing recorded here yet')
  await expect(page.getByTestId('authorship-replay')).toHaveCount(0)
})

test('the drawer shares the header’s row, and one button opens and closes it in the same spot', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const toggle = page.getByTestId('scene-page-toggle')
  const sheet = (await page.locator('section.sheet').boundingBox())!
  const closed = (await toggle.boundingBox())!
  await expect(toggle).toHaveAttribute('aria-label', 'Open the side panel')

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-label', 'Close the side panel')
  await expect(panel(page)).toBeVisible()
  await expect
    .poll(async () => (await panel(page).boundingBox())!.x)
    .toBe(sheet.x + sheet.width - 320)
  expect(await toggle.boundingBox()).toEqual(closed)

  // It starts at the top of the sheet, with its name level with the header and clear of the button.
  const box = (await panel(page).boundingBox())!
  expect(box.y).toBe(sheet.y)
  const name = (await page.getByTestId('scope-title').boundingBox())!
  const focus = (await page.getByRole('button', { name: 'Focus mode' }).boundingBox())!
  expect(Math.abs(name.y + name.height / 2 - (focus.y + focus.height / 2))).toBeLessThanOrEqual(1)
  expect(name.x + name.width).toBeLessThanOrEqual(closed.x)
  // The header stops at the drawer.
  expect(focus.x + focus.width).toBeLessThanOrEqual(box.x)

  // And its name isn't repeated just under it.
  await expect(page.getByTestId('scene-card')).not.toContainText(SCENE)

  await toggle.click()
  await expect(panel(page)).toHaveCount(0)
  expect(await toggle.boundingBox()).toEqual(closed)
})

test('a chapter’s bookmark opens its page, and its first card the scene', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  await column.hover()
  await column.getByTestId('bookmark-chapter').click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  await page.getByRole('option', { name: /Chapter 2/ }).click()
  await expect(page).toHaveURL(/scope=chapter/)
  await page.getByTestId('chapter-scene').first().click()
  await expect(page).toHaveURL(/scene=SAMPLE0201/)
  await expect(page).not.toHaveURL(/scope=chapter/)
  await open(page)
  await expect(page.getByTestId('scope-title')).toHaveText('Rousse')
})

test('in one scene, This scene holds its notes, All notes the rest, and the scene stays', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await open(page)
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)
  await openPart(page, 'notes')
  const notes = page.getByTestId('notes-panel')
  await expect(notes.getByTestId('notes-view-scene')).toHaveText('This scene')
  await expect(notes.getByTestId('notes-view-scene')).toHaveAttribute('aria-checked', 'true')
  await expect(notes.getByTestId('linked-notes')).toContainText('Notes')
  await expect(notes.getByTestId('note-card')).toHaveCount(0)
  // Only the scene's: the project's other notes are under All notes.
  await expect(notes).not.toContainText('Ideas')

  // A note typed in the field is linked to the scene, named by its words, and the scene stays.
  await notes.getByTestId('quick-note').fill('Marta lies about the boat')
  await notes.getByTestId('quick-note').press('Enter')
  await expect(notes.getByTestId('note-card')).toHaveCount(1)
  await expect(notes.getByTestId('note-card')).toContainText('Marta lies about the boat')
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)

  // The section's +: an empty note to type into, here; its first line names it.
  await notes.getByTestId('new-note').click()
  await expect(notes.getByTestId('note-card-body')).toBeFocused()
  await notes.getByTestId('note-card-body').fill('Check the tide\nLow water at six.')
  await notes.getByTestId('note-card-body').press('Escape')
  await expect(notes.getByTestId('note-card')).toHaveCount(2)
  await expect(notes.getByTestId('note-card').nth(1)).toContainText('Check the tide')
  await expect(notes.getByTestId('note-card').nth(1)).toContainText('Low water at six.')
  // The first line became the title: the text starts after it.
  await notes.getByTestId('note-card-face').nth(1).click()
  await expect(notes.getByTestId('note-card-title')).toHaveValue('Check the tide')
  await expect(notes.getByTestId('note-card-body')).toHaveText(/^Low water at six\.\s*$/)
  await notes.getByTestId('note-card-body').press('Escape')
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)
  await expect(page.locator('.scene-title')).not.toHaveValue('Check the tide')

  // Kept on disk: the scene's notes are still there when it is opened again.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByTestId('note-card')).toHaveCount(2)

  // A card is typed into where it is.
  await page.getByTestId('note-card-face').first().click()
  await expect(page.getByTestId('note-card-body')).toBeFocused()
  await page.keyboard.type('She saw it leave.')
  await page.getByTestId('note-card-body').press('Escape')
  await expect(page.getByTestId('note-card').first()).toContainText('She saw it leave.')

  // All notes: every note in the tree, with New; the switch stays where it was left.
  await notes.getByTestId('notes-view-all').click()
  await expect(notes.getByRole('tree')).toContainText('Ideas')
  await expect(notes.getByRole('tree')).toContainText('Check the tide')
  await expect(notes.getByTestId('note-card')).toHaveCount(0)
  await expect(notes.getByTestId('notes-new')).toBeVisible()
  await page.reload()
  await openPart(page, 'notes')
  await expect(page.getByTestId('notes-view-all')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('notes-panel').getByRole('tree')).toContainText('Ideas')
})

test('a note card shows the note formatted and keeps its footnote, table and picture', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await open(page)
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)
  await openPart(page, 'notes')
  const notes = page.getByTestId('notes-panel')
  await notes.getByTestId('quick-note').fill('Harbour facts')
  await notes.getByTestId('quick-note').press('Enter')
  await expect(notes.getByTestId('note-card')).toHaveCount(1)

  type Fs = {
    list(dir: string): Promise<{ name: string }[]>
    read(path: string): Promise<string>
  }
  type Win = {
    __shiroFs(id: string): Promise<Fs>
    __shiroOutside(id: string, p: string, t: (old: string) => string): Promise<void>
  }
  const path = await page.evaluate(async () => {
    const fs = await (window as unknown as Win).__shiroFs('sample')
    const file = (await fs.list('Notes')).find((f) => f.name.includes('Harbour facts'))
    return file ? `Notes/${file.name}` : null
  })
  expect(path).not.toBeNull()
  const file = () =>
    page.evaluate(
      async (p) => (await (window as unknown as Win).__shiroFs('sample')).read(p),
      path!,
    )
  // Its text, as another app writes it: a word in bold, a footnote, a table and a picture.
  await page.evaluate(
    (p) =>
      (window as unknown as Win).__shiroOutside('sample', p, (old) =>
        old.replace(
          /^(---\n[\s\S]*?\n---\n)[\s\S]*$/,
          '$1\n**Low** tide at six.[^1]\n\n| Hour | Water |\n| --- | --- |\n| 6 | low |\n\n' +
            '![A gull](Media/gull.png)\n\n[^1]: From the harbour log.\n',
        ),
      ),
    path!,
  )
  await expect(notes.getByTestId('note-card')).toContainText('Low tide at six.')

  // Opened, the card shows it as Write does: the bold word bold, the footnote's mark, no syntax.
  await notes.getByTestId('note-card-face').click()
  const body = notes.getByTestId('note-card-body')
  await expect(body).toBeFocused()
  await expect(body.locator('strong')).toHaveText('Low')
  await expect(body.locator('.footnote-ref')).toHaveCount(1)
  await expect(body).not.toContainText('**')
  await expect(body.locator('table')).toHaveCount(1)
  await expect(body.locator('img[alt="A gull"]')).toHaveCount(1)

  // Left without a key typed, the file is as it was.
  const before = await file()
  await body.press('Escape')
  await expect(notes.getByTestId('note-card-face')).toBeVisible()
  await page.waitForTimeout(1200)
  expect(await file()).toBe(before)
  await notes.getByTestId('note-card-face').click()
  await expect(body).toBeFocused()

  // Typed into and left: the words are saved, and the footnote is still in the file.
  await page.keyboard.type(' Bring the lamp.')
  await body.press('Escape')
  await expect(notes.getByTestId('note-card-face')).toBeVisible()
  await expect.poll(file).toContain('Bring the lamp.')
  const saved = await file()
  expect(saved).toContain('**Low** tide at six.[^1]')
  expect(saved).toContain('[^1]: From the harbour log.')
  expect(saved).toContain('| 6 | low |')
  expect(saved).toContain('![A gull](Media/gull.png)')
})

test('a note opened from a scene gets its own tab and shows what it is linked to', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await open(page)
  await openPart(page, 'notes')
  const notes = page.getByTestId('notes-panel')
  await notes.getByTestId('quick-note').fill('Harbour research')
  await notes.getByTestId('quick-note').press('Enter')
  const card = notes.getByTestId('note-card')
  await card.hover()
  await card.getByRole('button', { name: 'Options for Harbour research' }).click()
  await page.getByTestId('note-card-tab').click()
  await expect(page.locator('.scene-title')).toHaveValue('Harbour research')
  await expect(page.locator('.scene-title')).toHaveClass(/note/)
  await expect(page.getByTestId('note-links').first()).toContainText(SCENE)
  // The scene kept a tab of its own.
  const tabs = page.getByTestId('desk-tabs')
  await expect(tabs.locator('li[data-tab="SAMPLE0101"]')).toHaveCount(1)
  await expect(tabs.locator('li')).toHaveCount(2)
})

test('with the whole project on the sheet, every tool is the whole project’s', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book')
  await open(page)
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  await expect(page.getByTestId('scope-title')).toHaveText(PROJECT)
  await expect(page.getByTestId('edit-details')).toHaveCount(0)
  await openPart(page, 'notes')
  await expect(page.getByTestId('notes-panel')).toContainText('Ideas')
  await openPart(page, 'pass')
  await expect(page.getByTestId('pass-list')).toContainText('Does the story hold together?')
  await closePart(page)
  // The book has a page and parts of its own, not a scene's.
  await expect(page.getByTestId('book-page')).toBeVisible()
  await expect(page.getByTestId('book-kind')).toHaveCount(0)
  await expect(panel(page).locator('.head img')).toHaveCount(0)
  await expect(page.getByTestId('book-description-value')).toBeVisible()
  await expect(page.getByTestId('book-words')).toBeVisible()
  for (const id of ['structure', 'checks', 'cast', 'readers', 'pass', 'notes', 'comments'])
    await expect(page.getByTestId(`section-${id}`)).toBeVisible()
  for (const id of ['markers', 'stash', 'alternatives', 'prose', 'findings'])
    await expect(page.getByTestId(`section-${id}`)).toHaveCount(0)
  await openPart(page, 'cast')
  await expect(page.getByTestId('book-cast-row').first()).toBeVisible()
  await openPart(page, 'structure')
  await expect(page.getByTestId('book-structure')).toBeVisible()
  await openPart(page, 'checks')
  await expect(page.getByTestId('book-checks')).toBeVisible()
  await openPart(page, 'readers')
  await expect(page.getByTestId('book-readers')).toBeVisible()
})

test('the book page edits the book’s description where it sits', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book&at=title')
  await open(page)
  await page.getByTestId('book-description-value').click()
  await page.getByTestId('book-description').fill('A keeper’s daughter and a bought silence.')
  await page.getByTestId('book-description').blur()
  await expect(page.getByTestId('book-description-value')).toHaveText(
    'A keeper’s daughter and a bought silence.',
  )
  await page.goto('/#/p/sample/publish?section=details')
  await expect(page.getByText('A keeper’s daughter and a bought silence.')).toBeVisible()
})

test('in the whole book the panel follows the caret, and its header steps to the book and back', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book&at=title')
  await open(page)
  // On the title page: the book alone.
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  await expect(page.getByTestId('path-scene')).toHaveCount(0)

  // In a scene: the scene, with its details, and the book's name before its own.
  await text(page).getByText('Mara reached the harbour').first().click()
  await expect(panel(page)).toHaveAttribute('aria-label', 'This scene')
  await expect(page.getByTestId('scope-title')).toHaveText('The Harbour')
  await expect(page.getByTestId('path-view')).toHaveText(PROJECT)
  await expect(page.getByTestId('path-view')).toHaveAttribute('title', `Show ${PROJECT}`)
  await expect(page.getByTestId('scene-card')).toBeVisible()
  await expect(page.getByTestId('page-more')).toBeVisible()
  const nameOnScene = (await page.getByTestId('path-view-name').boundingBox())!
  // Short of room the book's name gives way to the scene's, down to a few letters.
  expect(nameOnScene.width).toBeGreaterThanOrEqual(40)
  const sceneTitle = page.getByTestId('scope-title')
  expect(await sceneTitle.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)

  // Up to the book: it stays there while the caret moves on, its name where it was.
  await page.getByTestId('path-view').click()
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  await expect(page.getByTestId('scope-title')).toHaveText(PROJECT)
  const nameOnBook = (await page.getByTestId('scope-title').boundingBox())!
  expect(nameOnBook.x).toBe(nameOnScene.x)
  await expect(page.getByTestId('path-scene')).toHaveText('The Harbour')
  await expect(page.getByTestId('scene-card')).toHaveCount(0)
  await text(page).getByText("Inside the box were her father's charts").first().click()
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  await expect(page.getByTestId('path-scene')).toHaveText('What Joss Kept')

  // And back down to the caret's scene.
  await page.getByTestId('path-scene').click()
  await expect(panel(page)).toHaveAttribute('aria-label', 'This scene')
  await expect(page.getByTestId('scope-title')).toHaveText('What Joss Kept')

  // The book's page from the keyboard, and the same keys back to the scene.
  await page.keyboard.press('ControlOrMeta+Alt+KeyB')
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  await expect(page.getByTestId('scope-title')).toHaveText(PROJECT)
  await expect(page.getByTestId('book-kind')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Alt+KeyB')
  await expect(panel(page)).toHaveAttribute('aria-label', 'This scene')
})

test('in the whole book a click in the first scene turns the panel to it, the title page still in sight', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book&at=title')
  await page
    .getByRole('complementary', { name: 'Shiro' })
    .getByRole('button', { name: /^Hide Shiro/ })
    .click()
  await open(page)
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  // Down far enough that the first scene shows under the end of the title page.
  const ms = page.locator('.ms')
  // The page may still settle on the title page as it opens: scroll until the scene stays in view.
  await expect(async () => {
    await ms.evaluate((el) => (el.scrollTop = el.clientHeight * 0.55))
    await expect(text(page).getByText('The flats ran white')).toBeInViewport({ timeout: 500 })
  }).toPass()
  await expect(page.getByTestId('book-title-page')).toBeInViewport()
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  const words = (await text(page).getByText('The flats ran white').boundingBox())!
  await page.mouse.click(words.x + 30, words.y + 10)
  await expect(panel(page)).toHaveAttribute('aria-label', 'This scene')
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)
  const outline = page.getByRole('navigation', { name: 'Outline' })
  await expect(outline.getByRole('link', { name: /^Salt Flats,/ })).toHaveAttribute(
    'aria-current',
    'page',
  )
  // The title page in the outline brings the book back.
  await outline.getByText('Title page').click()
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
})

test('in the whole book the panel and the outline follow the scene on screen once the caret is out of sight', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book&at=title')
  await page
    .getByRole('complementary', { name: 'Shiro' })
    .getByRole('button', { name: /^Hide Shiro/ })
    .click()
  await open(page)
  const outline = page.getByRole('navigation', { name: 'Outline' })
  const ms = page.locator('.ms')
  const scrollTo = (words: string) =>
    text(page)
      .getByText(words)
      .first()
      .evaluate((el) => el.closest('section')!.scrollIntoView({ block: 'start' }))
  // The caret in the first scene.
  await text(page).getByText('The flats ran white').first().click()
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)
  // The count at the foot of the sheet is the scene's in view too.
  const count = page.getByTestId('word-count-cycle')
  await expect(count).toHaveText(/^[\d,]+ words?$/)
  const caretWords = await count.textContent()

  // Scrolled down to a later scene, the caret out of sight: the panel and outline are on it.
  await scrollTo("Inside the box were her father's charts")
  await expect(panel(page)).toHaveAttribute('aria-label', 'This scene')
  await expect(page.getByTestId('scope-title')).toHaveText('What Joss Kept')
  await expect(outline.getByRole('link', { name: /^What Joss Kept,/ })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(count).toHaveText(/^[\d,]+ words?$/)
  await expect(count).not.toHaveText(caretWords!)
  const keptWords = await count.textContent()

  // Back where the caret shows: its scene again.
  await scrollTo('The flats ran white')
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)
  await expect(count).toHaveText(caretWords!)

  // The caret in a later scene, scrolled up to the title page: the book.
  await scrollTo("Inside the box were her father's charts")
  await text(page).getByText("Inside the box were her father's charts").first().click()
  await expect(page.getByTestId('scope-title')).toHaveText('What Joss Kept')
  await expect(count).toHaveText(keptWords!)
  await ms.evaluate((el) => (el.scrollTop = 0))
  await expect(panel(page)).toHaveAttribute('aria-label', 'Whole project')
  await expect(page.getByTestId('scope-title')).toHaveText(PROJECT)
})

test('the title page in the outline shows the title page, even where the editor scrolls to its caret', async ({
  page,
}) => {
  // WebKit (the Mac app) scrolls a focused editor to its caret once the caret moves, and a click on
  // a link leaves the focus where it was. Chromium does neither, so both are played here.
  await page.addInitScript(() => {
    document.addEventListener('selectionchange', () => {
      const a = document.activeElement as HTMLElement | null
      const ms = a?.isContentEditable ? a.closest('.ms') : null
      const range = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null
      const at =
        range?.getClientRects()[0] ?? range?.startContainer.parentElement?.getBoundingClientRect()
      if (!ms || !at) return
      const box = ms.getBoundingClientRect()
      if (at.top >= box.top && at.bottom <= box.bottom) return
      ms.scrollTo({ top: ms.scrollTop + at.top - box.top - box.height / 2, behavior: 'instant' })
    })
    document.addEventListener(
      'mousedown',
      (e) => (e.target as Element).closest('a') && e.preventDefault(),
      true,
    )
  })
  const titlePage = page.getByTestId('book-title-page')
  const outline = page.getByRole('navigation', { name: 'Outline' })
  const onTitle = async () => {
    await expect(outline.getByTestId('outline-title-page')).toHaveAttribute('aria-current', 'page')
    await expect(async () => {
      const top = await titlePage.evaluate(
        (el) => el.getBoundingClientRect().top - el.closest('.ms')!.getBoundingClientRect().top,
      )
      expect(top).toBeGreaterThanOrEqual(0)
    }).toPass()
    // The caret waits in the first scene.
    await page.keyboard.type('Zq')
    await expect(text(page).locator('section.scene-section').first()).toContainText('Zq')
  }

  // From one scene, the whole book opens on its title page, not on the first scene.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).getByText('The flats ran white').first().click()
  await outline.getByTestId('outline-title-page').click()
  await onTitle()

  // In the whole book, with the caret in the first scene.
  await text(page).getByText('The flats ran white').first().click()
  await expect(outline.getByTestId('outline-title-page')).not.toHaveAttribute(
    'aria-current',
    'page',
  )
  await outline.getByTestId('outline-title-page').click()
  await onTitle()
})

test('the lines outline stays in the middle of the sheet, with the panel open too', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book&at=title')
  await page
    .getByRole('complementary', { name: 'Shiro' })
    .getByRole('button', { name: /^Hide Shiro/ })
    .click()
  await open(page)
  const outline = page.getByRole('navigation', { name: 'Outline' })
  await expect(outline.getByText('Title page')).toBeAttached()
  const a = (await outline.boundingBox())!
  const sheet = (await page.locator('.write .sheet').first().boundingBox())!
  // The sheet keeps a strip at its foot for the word count, so its middle sits a little lower.
  expect(Math.abs(a.y + a.height / 2 - (sheet.y + sheet.height / 2))).toBeLessThan(24)
})

test('during a pass in one scene, its controls are there: pause, adjust and colours', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await open(page)
  await openPart(page, 'pass')
  await page.getByTestId('pass-list').getByTestId('start-pass-go').click()
  await expect(page.getByTestId('scope-title')).toHaveText(SCENE)
  await expect(page.getByTestId('scene-pass')).toBeVisible()

  // Adjust opens this pass.
  await page.getByTestId('pass-manage').locator('summary').click()
  await page.getByTestId('pass-edit').click()
  const adjust = page.getByTestId('start-pass')
  await expect(adjust.getByRole('textbox', { name: 'Name' })).toHaveValue('Structure pass')
  await adjust.getByRole('button', { name: 'Cancel' }).click()

  // Colours are chosen here too.
  await page.getByTestId('revision-colours').locator('summary').click()
  await page.getByTestId('revision-colours').getByRole('radio', { name: 'Hidden' }).check()

  // Paused, it can be taken up again from the same place.
  await page.getByTestId('pass-pause').click()
  await expect(page.getByTestId('scene-pass')).toHaveCount(0)
  await expect(page.getByTestId('pass-list')).toContainText('Structure pass')
})

test('during a pass over the whole text, the checklist is the caret’s scene and stays in view', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await open(page)
  await openPart(page, 'pass')
  const list = page.getByTestId('pass-list')
  await list.getByTestId('template-scene').click()
  await list.getByTestId('pass-flow-direct').click()
  await list.getByTestId('start-pass-go').click()
  await expect(page.getByTestId('scene-pass')).toBeVisible()

  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book')
  await expect(page.getByTestId('scene-pass')).toBeVisible()
  await text(page).getByText('Mara reached the harbour').first().click()
  await expect(page.getByTestId('scope-title')).toHaveText('The Harbour')
  // Ticked once it is kept in the project, a moment after the click.
  const goal = page.getByTestId('scene-pass').getByRole('checkbox').first()
  await page.evaluate(() => {
    const w = window as any; w.L = []; const t = () => Math.round(performance.now())
    const ws = (document.querySelector('#app') as any).__vue_app__.config.globalProperties.$pinia._s.get('workspace'); w.ws = ws
    const box = document.querySelector('[data-testid=scene-pass] input') as HTMLInputElement
    const at = () => [Math.round(box.getBoundingClientRect().top), Math.round(box.getBoundingClientRect().left), box.isConnected, box.checked, document.querySelector('[data-testid=scope-title]')?.textContent]
    const st = () => ws.vault.scenes().map((s: any) => s.meta.passes ? s.title + JSON.stringify(s.meta.passes) : '').join('')
    w.st = st; w.L.push([t(), 'start', ...at(), st()])
    for (const k of ['pointerdown', 'mousedown', 'mouseup', 'click', 'input', 'change', 'focusin', 'focusout']) addEventListener(k, (e: any) => { w.L.push([t(), k, e.target?.tagName, e.target?.className?.slice?.(0, 40), e.clientX, e.clientY, e.defaultPrevented, ...at()]); }, true)
    for (const k of ['updateMeta', 'saveScene', 'writeScene', 'refresh', 'reload', 'scan']) { const o = ws.vault[k]; if (typeof o === 'function') ws.vault[k] = function (...a: any[]) { w.L.push([t(), 'V.' + k, JSON.stringify(a).slice(0, 160), st()]); const r = o.apply(this, a); r?.then?.(() => w.L.push([t(), 'done ' + k, st()]), (e: any) => w.L.push([t(), 'ERR ' + e])); return r } }
  })
  await goal.click()
  await goal.and(page.locator(':checked')).waitFor({ timeout: 6000 }).catch(async () => { throw new Error('LOST ' + JSON.stringify(await page.evaluate(() => [(window as any).L, (window as any).st()]))) })
  await expect(page.getByTestId('pass-pill')).toContainText('1 of 5')

  await page.getByTestId('step-done').click()
  await expect(page).toHaveURL(/scope=book/)
  await expect(page.getByTestId('scope-title')).not.toHaveText('The Harbour')
  await expect(page.getByTestId('pass-pill')).toContainText('0 of 5')

  // Over the whole book, its checklist says which scene it is for.
  await page.getByTestId('path-view').click()
  await expect(page.getByTestId('at-caret')).toBeVisible()
})

test('in World the panel is about the entry open, and nothing else has one', async ({ page }) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  await open(page)
  const entry = page.getByTestId('entry-panel')
  // However wide the lens is, the panel stays on screen.
  const box = (await entry.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await expect(page.getByTestId('scope-title')).toHaveText('Mara Vey')
  // It opens on the entry: the header's actions, the story strip, then its parts.
  await expect(entry.getByTestId('panel-bookmark')).toBeVisible()
  await expect(entry.getByTestId('entry-strip')).toBeVisible()
  await expect(entry.getByTestId('entry-tab-scenes')).toContainText('in this book')
  await page.getByTestId('entry-tab-scenes').click()
  await expect(entry.getByTestId('entry-scene').first()).toBeVisible()
  // The switcher moves between parts; back returns to the entry.
  await entry.getByTestId('tool-name').click()
  await page.getByRole('menuitem', { name: 'Links' }).click()
  await expect(entry.getByRole('region', { name: 'Linked from' })).toBeVisible()
  await entry.getByTestId('part-back').click()
  await page.getByTestId('entry-tab-comments').click()
  await expect(page.getByTestId('comments')).toBeVisible()
  await entry.getByTestId('part-back').click()
  // Pointing at a chapter of the curve shows its scenes that name the entry; a click opens the
  // first in Write.
  const chapter = entry.locator('[data-testid="strip-bar"]:not([disabled])').first()
  await chapter.hover()
  await expect(entry.getByTestId('strip-card-scene').first()).toBeVisible()
  await chapter.click()
  await expect(page).toHaveURL(/\/write/)

  // A view that is no entry, the map, has no drawer: World never shows the book's.
  await page.goto('/#/p/sample/world?view=map')
  await expect(page.getByTestId('scene-page')).toHaveCount(0)
  await expect(page.getByTestId('scene-page-toggle')).toHaveCount(0)
  // Nor does a folder page, or the home.
  await page.goto('/#/p/sample/world?folder=character')
  await expect(page.getByTestId('world-folder')).toBeVisible()
  await expect(page.getByTestId('scene-page')).toHaveCount(0)
  await expect(page.getByTestId('scene-page-toggle')).toHaveCount(0)
  // Back on an entry, its own drawer is still open.
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  await expect(page.getByTestId('entry-panel')).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 } })
  test('the panel opens as a bottom sheet', async ({ page }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(page.locator('.scene-title')).toBeVisible()
    await page
      .getByRole('button', { name: /^Hide Shiro/ })
      .click({ timeout: 2000 })
      .catch(() => {})
    await open(page)
    await expect(panel(page)).toBeVisible()
    expect((await panel(page).boundingBox())!.width).toBe(390)
    await panel(page).getByRole('button', { name: 'Close the side panel' }).click()
    await expect(panel(page)).toHaveCount(0)
  })
})

test('with the panel open on a scene, Write’s scene menu moves into its header and holds everything', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('button', { name: 'Scene options' })).toHaveCount(1)
  await open(page)

  // One ⋯ on screen: Write's own, now in the panel's header, with no second menu beside it.
  await expect(page.getByRole('button', { name: 'Scene options' })).toHaveCount(1)
  await expect(page.getByTestId('page-more')).toHaveCount(0)
  const host = page.getByTestId('drawer-scene-menu')
  await host.getByRole('button', { name: 'Scene options' }).click()
  const menu = page.getByRole('menu')
  await expect(menu.getByTestId('bookmark')).toBeVisible()
  await expect(menu.getByTestId('edit-fields')).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Split scene at the caret' })).toBeVisible()
  await expect(menu.getByTestId('scene-history')).toBeVisible()
  await expect(menu.getByTestId('scene-trash')).toBeVisible()

  // History opens the scene's Versions in the panel, with no sheet of its own.
  await menu.getByTestId('scene-history').click()
  await expect(page.getByTestId('versions-panel')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // With a view open over the scene, the menu goes back to Write's header.
  await expect(host).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Scene options' })).toHaveCount(1)
})

test('in the whole book with the drawer closed, the header keeps a ⋯ for the scene in view', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book&at=title')
  const menu = page.getByTestId('book-scene-menu')
  // On the title page there is no scene to act on.
  await expect(menu).toHaveCount(0)
  await text(page).getByText('Mara reached the harbour').first().click()
  await expect(menu).toBeVisible()
  await menu.click()
  await expect(page.getByTestId('bookmark')).toBeVisible()
  await expect(page.getByTestId('page-history')).toBeVisible()
  await page.keyboard.press('Escape')
  // With the drawer on the scene, its own ⋯ is the one menu.
  await open(page)
  await expect(page.getByTestId('page-more')).toBeVisible()
  await expect(menu).toHaveCount(0)
  await open(page)
  await expect(menu).toBeVisible()
})
