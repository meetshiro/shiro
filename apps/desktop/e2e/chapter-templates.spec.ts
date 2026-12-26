import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'
import { clearText } from './clearText'

// Chapter templates (docs/templates/README.md, “Chapter templates”): New chapter from a template in
// Write and on the Board, the chapter's brief faint where its summary goes, a part's New chapters
// here use…, Settings › Book › Templates with Default for new chapters, and Save as template on a
// chapter.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          shiroOpen: false,
          editor: { view: 'scene', viewChosen: true, outline: 'tree' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const REVEAL = `---
template: chapter
name: Reveal chapter
description: The truth, and what it costs.
scenes:
  - { title: The reveal, pov: Mara, label: Main plot }
  - { title: The reaction, pov: Rousse, label: Subplot }
---

> What does {{pov}} learn in {{chapter}}?

> What does it cost them?
`
const BRIEF = 'What does Mara learn in Chapter 2?\nWhat does it cost them?'

/** Another app writes a file of the sample project, as the desktop watcher reports it. */
const outside = (page: Page, path: string, text: string | [string, string]) =>
  page.evaluate(
    ([path, change]) =>
      (
        window as unknown as {
          __shiroOutside: (
            id: string,
            p: string,
            t: string | ((old: string) => string),
          ) => Promise<void>
        }
      ).__shiroOutside(
        'sample',
        path,
        typeof change === 'string' ? change : (old) => old.replace(change[0], change[1]),
      ),
    [path, text] as const,
  )

const tree = (page: Page) => page.getByTestId('outline-tree')
const title = (page: Page) => page.getByRole('textbox', { name: 'Scene title' })
const chapterPage = (page: Page) => page.getByTestId('chapter-page')
/** The scenes of a chapter in the outline, by title. */
const scenesIn = async (page: Page, chapter: string) =>
  (
    await tree(page).getByRole('region', { name: chapter }).locator('a[data-scene]').allInnerTexts()
  ).map((s) => s.trim())

/**
 * The sample, in Write at its first scene, with the Reveal chapter in its Templates/Chapters and,
 * with `asDefault`, as the book's default for new chapters, as Settings › Book › Templates saves
 * it: both written before the book opens.
 */
async function sampleWithReveal(page: Page, asDefault = false) {
  await page.goto('/#/')
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  await outside(page, 'Templates/Chapters/reveal-chapter.md', REVEAL)
  if (asDefault)
    await outside(page, '.shiro/project.json', [
      '{',
      '{"template_defaults":{"chapter":"reveal-chapter"},',
    ])
  await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0101'))
  await expect(tree(page)).toBeVisible()
}

/** A chapter's page, from its row in the outline, its scenes as a list. */
async function openChapter(page: Page, name: string) {
  await tree(page).getByRole('link', { name, exact: true }).click()
  await expect(chapterPage(page).getByRole('heading', { name, level: 1 })).toBeVisible()
  await page.getByTestId('chapter-view-list').click()
}

/** The chapter page's list, row by row: title, point of view. */
const rows = (page: Page) =>
  chapterPage(page)
    .getByTestId('chapter-scene')
    .evaluateAll((els) =>
      els.map((el) => {
        const cells = el.querySelectorAll('[role="cell"]')
        return [
          cells[1]?.querySelector('.name')?.textContent?.trim(),
          cells[2]?.textContent?.trim(),
        ]
      }),
    )

test('New chapter from a template makes its scenes, in Write and on the Board', async ({
  page,
}) => {
  await sampleWithReveal(page)
  // Write's New, at the top of the outline: New chapter from a template, This book first.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter-template').click()
  const reveal = page.locator('[data-group="book"][data-template="reveal-chapter"]')
  await expect(reveal).toHaveText('Reveal chapter')
  await reveal.click()
  // Its first scene opens, its title selected to be named; it came after Chapter 1.
  await expect(title(page)).toHaveValue('The reveal')
  await expect(title(page)).toBeFocused()
  await expect.poll(() => scenesIn(page, 'Chapter 2')).toEqual(['The reveal', 'The reaction'])
  await openChapter(page, 'Chapter 2')
  await expect
    .poll(() => rows(page))
    .toEqual([
      ['The reveal', 'Mara'],
      ['The reaction', 'Rousse'],
    ])

  // The Board: a column's menu, New chapter from a template, at the end of the book.
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 3', exact: true })
  await column.locator('.colh').click({ button: 'right' })
  await page.getByTestId('menu-board-new-chapter-template').click()
  await page.locator('[data-group="book"][data-template="reveal-chapter"]').click()
  const last = page.getByRole('listitem', { name: 'Chapter 6', exact: true })
  await expect(last).toBeVisible()
  await expect(last.getByRole('button', { name: /^The reveal/ })).toBeVisible()
  await expect(last.getByRole('button', { name: /^The reaction/ })).toBeVisible()
  // With no template picked the Board's new column starts empty, as before.
  await page.getByRole('button', { name: 'Chapter', exact: true }).click()
  await expect(page.getByRole('listitem', { name: 'Chapter 7', exact: true })).toBeVisible()
})

test('the brief shows faint where the summary goes, and goes once a summary is written', async ({
  page,
}) => {
  await sampleWithReveal(page, true)
  // New chapter, with no template picked, after Chapter 1: the book's default.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter').click()
  await expect(title(page)).toHaveValue('The reveal')
  await openChapter(page, 'Chapter 2')
  const summary = page.getByTestId('chapter-summary')
  // The brief shows where the summary goes, faint, until the writer writes one.
  const prompt = summary.locator('p.is-editor-empty')
  await expect(summary).toHaveText('')
  await expect(prompt).toHaveAttribute('data-placeholder', BRIEF)
  // Taller than one line: both prompts show.
  const box = (await summary.boundingBox())!
  expect(box.height).toBeGreaterThan(30)

  // The writer's summary takes its place; the brief stays in the folder's file, not the summary.
  await summary.fill('Mara learns the truth about the ferry.')
  await summary.blur()
  await expect(prompt).toHaveCount(0)
  // Kept: away to another chapter and back.
  await openChapter(page, 'Chapter 1')
  await openChapter(page, 'Chapter 2')
  await expect(page.getByTestId('chapter-summary')).toHaveText(
    'Mara learns the truth about the ferry.',
  )
  // Emptied, the brief shows again.
  await clearText(page.getByTestId('chapter-summary'))
  await page.getByTestId('chapter-summary').blur()
  await expect(prompt).toHaveAttribute('data-placeholder', BRIEF)
})

test('a part set to use a chapter template makes its new chapters from it', async ({ page }) => {
  await sampleWithReveal(page)
  // New › Part: the book's first part takes its four chapters in, and its page opens.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-part').click()
  await expect(page.getByTestId('part-name')).toHaveValue('Part 1')
  const part = tree(page).getByTestId('outline-part')
  await expect(part).toHaveText('Part 1')

  // The part's menu: New chapters here use… Reveal chapter.
  await part.click({ button: 'right' })
  await page.getByTestId('menu-folder-chapter-template').click()
  await page.getByRole('menuitemradio', { name: 'Reveal chapter' }).click()

  // The part's menu again: New chapter in this part makes it from the Reveal chapter.
  await part.click({ button: 'right' })
  await page.getByTestId('menu-new-chapter').click()
  // As from any outline menu, the new scene opens with its name asked for.
  const rename = page.getByRole('dialog', { name: 'Rename scene' })
  await expect(rename.getByRole('textbox', { name: 'Title' })).toHaveValue('The reveal')
  await page.keyboard.press('Escape')
  await expect.poll(() => scenesIn(page, 'Chapter 5')).toEqual(['The reveal', 'The reaction'])

  // On the part's page too, which names the choice.
  await part.click()
  const partPage = page.getByTestId('part-page')
  await expect(partPage.getByTestId('folder-chapter-template')).toHaveText(
    'New chapters here use Reveal chapter',
  )
  await partPage.getByTestId('part-new-chapter').click()
  await expect(title(page)).toHaveValue('The reveal')
  await expect.poll(() => scenesIn(page, 'Chapter 6')).toEqual(['The reveal', 'The reaction'])
  // The chapters the part took in are as they were.
  await expect
    .poll(() => scenesIn(page, 'Chapter 2'))
    .toEqual(['Rousse', 'Night Crossing', 'The Letter'])
})

test('Settings lists chapter templates and sets the default for new chapters', async ({ page }) => {
  await sampleWithReveal(page)
  await page.goto('/#/p/sample/publish?section=book')
  await page.getByTestId('book-templates-open').click()
  const s = page.getByTestId('template-settings')
  const kind = s.getByTestId('template-kind-chapter')
  await expect(kind).toContainText('Chapter templates')
  await expect(kind).toContainText('Reveal chapter')
  const on = kind.getByRole('switch', { name: 'Default for new chapters: Reveal chapter' })
  await expect(on).toHaveAttribute('aria-checked', 'false')
  await on.click()
  await expect(on).toHaveAttribute('aria-checked', 'true')
  await expect(kind.getByTestId('template-default')).toHaveText('Default')

  // New chapter in Write, none picked, now makes the Reveal chapter.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter-template').click()
  const first = page.locator('[data-group="book"]').first()
  await expect(first).toHaveAttribute('data-default', 'true')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter').click()
  await expect(title(page)).toHaveValue('The reveal')
})

test('Save as template on a chapter makes one that makes the same chapter', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(tree(page)).toBeVisible()
  // Chapter 2 of the sample: Rousse, Night Crossing and The Letter, with their points of view.
  await openChapter(page, 'Chapter 2')
  const before = await rows(page)
  await chapterPage(page).getByTestId('chapter-save-template').click()
  const dialog = page.getByTestId('save-template')
  await expect(dialog.getByRole('heading')).toHaveText('Save this chapter as a template')
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Chapter 2')
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Crossing')
  const keep = dialog.getByTestId('save-template-keep')
  await expect(keep.getByRole('checkbox', { name: /^Points of view: Rousse, Mara/ })).toBeChecked()
  await expect(keep.getByRole('checkbox', { name: /^Labels:/ })).toBeChecked()
  await expect(dialog.getByTestId('save-template-sum')).toContainText('3 scenes.')
  await dialog.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Crossing” saved to this project’s templates.')).toBeVisible()

  // From the chapter's menu in the outline too.
  await tree(page).getByRole('link', { name: 'Chapter 3', exact: true }).click({ button: 'right' })
  await expect(page.getByTestId('menu-save-template')).toBeVisible()
  await page.keyboard.press('Escape')

  // The template makes the same chapter: its titles and points of view, never its text.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter-template').click()
  await page.locator('[data-group="book"][data-template="crossing"]').click()
  await expect(title(page)).toHaveValue('Rousse')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveText('')
  await openChapter(page, 'Chapter 3')
  expect(await rows(page)).toEqual(before)
})

test('New chapter from a template is in the outline’s lines view too, the one a book opens on', async ({
  page,
}) => {
  await page.goto('/#/')
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  await page.evaluate(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    ui.editor = { ...ui.editor, outline: 'lines' }
    localStorage.setItem('shiro.ui', JSON.stringify(ui))
  })
  await page.reload()
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  await outside(page, 'Templates/Chapters/reveal-chapter.md', REVEAL)
  await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0101'))
  await expect(page.getByTestId('outline-book')).toBeVisible()
  await expect(page.getByTestId('outline-tree')).toHaveCount(0)
  // Its New, under the book's name, as the tree's (docs/templates/README.md, “Template menus”);
  // like the names, it shows once the pointer is on the outline.
  await page.getByRole('navigation', { name: 'Outline' }).hover()
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter-template').click()
  await page.locator('[data-group="book"][data-template="reveal-chapter"]').click()
  await expect(title(page)).toHaveValue('The reveal')
})
