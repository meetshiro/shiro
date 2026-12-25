import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'
import { wholeProject } from './whole-project'
import { openPart } from './drawer'

// What's new in this template (docs/templates/README.md, “What's new”): a book made from a writer's
// own template, then the template saved again with a scene template and a note more, a newer
// version. The second book's Settings › Book › Setup offers both; one is applied, the other stays
// offered.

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

/** Save project as template, from the book open: My library's `my.templates.<id>`, a version more. */
async function saveAsTemplate(page: Page, name: string) {
  await page.getByTitle('Switch project').click()
  await page.getByTestId('save-project-template-open').click()
  const save = page.getByTestId('save-project-template')
  await save.getByRole('textbox', { name: 'Name' }).fill(name)
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText(`“${name}” saved to My library.`)).toBeVisible()
}

test('a newer version of a writer’s own template offers what it brings, one switch each', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.goto('/#/p/sample/board')
  await saveAsTemplate(page, 'Tide book')

  // A second book from it, from the shelf's Your templates.
  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByRole('menuitem', { name: 'New project' }).click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('High Water')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Your templates/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="tide-book"]').click()
  const dialog = page.getByTestId('new-project')
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/board/)
  const settings = page.url().replace(/\/board.*$/, '/publish?section=book')
  // Made from the version installed: nothing new.
  await page.goto(settings)
  await expect(page.getByTestId('book-settings')).toBeVisible()
  await expect(page.getByTestId('whats-new')).toHaveCount(0)

  // The first book gains a scene template and a note, and is saved over the template: the
  // writer's template plugin goes up a version, as every save does.
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('save-as-template').click()
  const scene = page.getByTestId('save-template')
  await scene.getByRole('textbox', { name: 'Name' }).fill('Captain’s log')
  await scene.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Captain’s log” saved to this project’s templates.')).toBeVisible()
  await wholeProject(page)
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'notes')
  await page.getByTestId('notes-new').click()
  await page.getByTestId('new-note-from-template').click()
  await page.getByRole('menuitem', { name: 'Research log' }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Research log')
  await page.goto('/#/p/sample/board')
  await saveAsTemplate(page, 'Tide book')

  // The second book's Settings › Book › Setup: What's new, above Set up again, and Book marked.
  await page.goto(settings)
  const news = page.getByTestId('whats-new')
  await expect(news).toContainText('What’s new in Tide book')
  await expect(news).toContainText('Version 0.0.1 to 0.0.2.')
  await expect(page.locator('.nav-row.on .count')).toBeVisible()
  const templates = news.locator('[data-whats-new="templates"]')
  const notes = news.locator('[data-whats-new="notes"]')
  await expect(templates).toContainText('Captain’s log')
  await expect(notes).toContainText('Research log')
  // Every switch on, as Set up again applies all it lists; the note is left for later.
  const note = notes.locator('input[type="checkbox"]').first()
  await expect(note).toBeChecked()
  await note.uncheck()
  await news.getByTestId('whats-new-apply').click()
  // Applied: the scene template is the book's; the note stays offered.
  await expect(templates.getByText('Captain’s log')).toHaveCount(0)
  await expect(notes).toContainText('Research log')
  await expect(notes.locator('input[type="checkbox"]').first()).toBeChecked()

  await page.goto(settings.replace('section=book', 'section=templates'))
  await expect(page.getByText('Captain’s log').first()).toBeVisible()
})
