import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// Edit template as a book (docs/templates/README.md, “Edit template”): a book saved as a template,
// opened from the shelf as a book made from it, a chapter renamed and a scene template added, saved
// back with Save template; a new book from the template has both.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true, outline: 'tree' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const tree = (page: Page) => page.getByTestId('outline-tree')

/** The title page's Your templates, from Home. */
async function yourTemplates(page: Page, title?: string) {
  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByRole('menuitem', { name: 'New project' }).click()
  const p = page.getByTestId('new-project-page')
  if (title) await p.getByLabel('Title').fill(title)
  await p.getByRole('radio', { name: /From a template/ }).click()
  await p.getByTestId('create-go').click()
  await p.getByRole('radio', { name: /^Your templates/ }).click()
  await expect(p.locator('.rack')).toHaveClass(/landed/)
  return p
}

test('Edit template: a chapter renamed and a scene template added reach the next book', async ({
  page,
}) => {
  test.setTimeout(120_000)
  // Save a project as a template.
  await page.goto('/#/p/sample/board')
  await page.getByTitle('Switch project').click()
  await page.getByTestId('save-project-template-open').click()
  const save = page.getByTestId('save-project-template')
  await save.getByRole('textbox', { name: 'Name' }).fill('Tide book')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Tide book” saved to My library.')).toBeVisible()

  // Edit template, from the shelf: the template opens as a book, with its banner.
  const shelf = await yourTemplates(page)
  await shelf.locator('[data-cover="tide-book"]').focus()
  const peek = shelf.getByTestId('create-peek')
  await peek.getByRole('button', { name: 'More for Tide book' }).click()
  await page.getByRole('menuitem', { name: 'Edit template' }).click()
  await expect(page).toHaveURL(/\/p\/template-edit-tide-book\/write/)
  const banner = page.getByTestId('template-edit-banner')
  await expect(banner).toContainText('You are editing the template “Tide book”.')
  // A template is no book to publish.
  await expect(page.getByRole('button', { name: /^Publish/ })).toHaveCount(0)

  // Rename a chapter.
  await expect(tree(page)).toBeVisible()
  await tree(page).getByRole('link', { name: 'Chapter 1', exact: true }).click({ button: 'right' })
  await page.getByTestId('menu-rename').click()
  const rename = page.getByRole('dialog', { name: 'Rename chapter' })
  await rename.getByRole('textbox', { name: 'Title' }).fill('The flats')
  await page.keyboard.press('Enter')
  await expect(tree(page).getByRole('link', { name: 'The flats', exact: true })).toBeVisible()

  // Add a scene template, from a scene's menu.
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('save-as-template').click()
  const scene = page.getByTestId('save-template')
  await scene.getByRole('textbox', { name: 'Name' }).fill('Captain’s log')
  await scene.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Captain’s log” saved to this project’s templates.')).toBeVisible()

  // Its templates, where a scene's prompts come from, are a click away though Publish is hidden.
  await banner.getByTestId('template-edit-templates').click()
  await expect(page.getByTestId('template-settings')).toContainText('Captain’s log')
  await expect(page.getByRole('button', { name: /^Publish/ })).toHaveCount(0)
  await page
    .getByRole('button', { name: /^Write/ })
    .first()
    .click()
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()

  // Save template, then close: nothing is left to lose, so it closes without asking.
  await banner.getByTestId('template-edit-save').click()
  await expect(page.getByText(/“Tide book” saved\. Books made from it/)).toBeVisible()
  await banner.getByTestId('template-edit-close').click()
  await expect(page).toHaveURL(/#\/$/)
  // The book it was edited as is not one of the writer's.
  await expect(page.getByText('template-edit-tide-book')).toHaveCount(0)

  // A new book from the template has both.
  const again = await yourTemplates(page, 'High Water')
  await again.locator('[data-cover="tide-book"]').click()
  await page.getByTestId('new-project').getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/board/)
  const book = page.url()
  await page.goto(book.replace(/\/board.*$/, '/write'))
  await expect(tree(page).getByRole('link', { name: 'The flats', exact: true })).toBeVisible()
  await page.goto(book.replace(/\/board.*$/, '/publish?section=templates'))
  await expect(page.getByText('Captain’s log').first()).toBeVisible()
})
