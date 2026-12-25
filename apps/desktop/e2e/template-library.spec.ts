import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// The template library and sharing by file (docs/templates/README.md, “The library” and
// “Sharing by file”): a book saved as a template, given a shelf group and an icon, duplicated, the
// copy renamed and set as Blank book's template, a book started from it, then exported, imported
// back as a copy, and deleted.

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

/** Closes the title page if it is open: Escape goes back a step, and closes it from the first. */
async function closeTitlePage(page: Page) {
  const p = page.getByTestId('new-project-page')
  // One step at a time: each plays its way back before the next key is heard.
  for (let i = 0; i < 6 && (await p.isVisible()); i++) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
  }
  await expect(p).toBeHidden()
}

/** The title page, from Home, opened afresh. */
async function titlePage(page: Page) {
  await closeTitlePage(page)
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  return page.getByTestId('new-project-page')
}

/** The shelf's Your templates, with the writer's template `id` looked at. */
async function yours(page: Page, id: string) {
  const p = await titlePage(page)
  await p.getByRole('radio', { name: /From a template/ }).click()
  await p.getByTestId('create-go').click()
  await p.getByRole('radio', { name: /^Your templates/ }).click()
  await expect(p.locator('.rack')).toHaveClass(/landed/)
  await p.locator(`[data-cover="${id}"]`).focus()
  await expect(p.getByTestId('create-peek')).toContainText(/./)
  return p
}

/** Picks an action in the looked-at template's ⋯ menu. */
async function menu(page: Page, scope: ReturnType<Page['locator']>, name: string, item: string) {
  await scope.getByRole('button', { name: `More for ${name}` }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

test('a template of the writer’s: grouped, duplicated, renamed, Blank book’s, shared and deleted', async ({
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

  // A shelf group and an icon: Edit template opens it as a book, whose banner has its name and look.
  let shelf = await yours(page, 'tide-book')
  let peek = shelf.getByTestId('create-peek')
  await menu(page, peek, 'Tide book', 'Edit template')
  const banner = page.getByTestId('template-edit-banner')
  await expect(banner).toBeVisible()
  await banner.getByTestId('template-edit-look').click()
  const edit = page.getByTestId('edit-template')
  await edit.getByRole('combobox', { name: 'Shelf group' }).fill('Sea stories')
  await edit.getByRole('radio', { name: 'Compass' }).click()
  await edit.getByTestId('edit-template-save').click()
  await banner.getByTestId('template-edit-close').click()
  await expect(page).toHaveURL(/#\/$/)
  shelf = await yours(page, 'tide-book')
  peek = shelf.getByTestId('create-peek')
  const group = shelf.locator('[data-shelf="mine"][data-category="Sea stories"]')
  await expect(group).toHaveAttribute('aria-label', /^Sea stories/)
  await expect(group.locator('[data-cover="tide-book"] [data-icon="compass"]')).toBeVisible()

  // Duplicate: a second template, with a new id, in the same group.
  await menu(page, peek, 'Tide book', 'Duplicate')
  await expect(group.locator('[data-cover="tide-book-copy"]')).toBeVisible()
  await shelf.locator('[data-cover="tide-book-copy"]').focus()
  await expect(peek).toContainText('Tide book (copy)')

  // Rename the copy.
  await menu(page, peek, 'Tide book (copy)', 'Rename')
  const name = page.getByRole('dialog', { name: 'Rename “Tide book (copy)”' })
  await name.getByRole('textbox', { name: 'Name' }).fill('Salt book')
  await name.getByRole('button', { name: 'Save' }).click()
  await expect(peek.getByRole('heading', { name: 'Salt book' })).toBeVisible()
  await expect(shelf.locator('[data-cover="tide-book"]')).toBeVisible()

  // Set as default: Blank book starts from it.
  await menu(page, peek, 'Salt book', 'Set as default')
  await expect(peek.getByTestId('template-default')).toHaveText('Default')
  shelf = await titlePage(page)
  await expect(shelf.locator('[data-door="blank"]')).toContainText(
    'Starts from your template “Salt book”',
  )
  await shelf.getByLabel('Title').fill('Low Tide')
  await shelf.getByTestId('create-go').click()
  const dialog = page.getByTestId('new-project')
  await expect(dialog.locator('[data-template="tide-book-copy"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/board/)
  const made = page.url()
  // And it can be cleared: Blank book starts an empty book again.
  shelf = await titlePage(page)
  await shelf.getByTestId('create-clear-default').click()
  await expect(shelf.locator('[data-door="blank"]')).not.toContainText('Salt book')

  // Export it from My library, and import the file back: the id is there, so it asks.
  await closeTitlePage(page)
  await page.goto('/#/settings/plugins')
  const mine = page.getByTestId('my-templates')
  const row = mine.locator('[data-testid="my-template"][data-template="tide-book-copy"]')
  await expect(row).toContainText('Sea stories')
  const download = page.waitForEvent('download')
  await menu(page, row, 'Salt book', 'Export template…')
  const file = await download
  expect(file.suggestedFilename()).toBe('tide-book-copy.shirotemplate')
  // Given as bytes: a path through the test's folder, whose name has a curly apostrophe, is lost.
  const buffer = await readFile(await file.path())
  await mine.getByTestId('template-import').click()
  const importing = page.getByTestId('template-import-dialog')
  await importing.getByTestId('template-import-file').setInputFiles({
    name: file.suggestedFilename(),
    mimeType: 'application/zip',
    buffer,
  })
  await expect(importing).toContainText('“Salt book” is already in My library')
  await importing.getByTestId('template-import-both').click()
  const copy = mine.locator('[data-testid="my-template"][data-template="tide-book-copy-2"]')
  await expect(copy).toContainText('Salt book (copy)')

  // Delete it: it says what happens to the books made from it, then it goes.
  await menu(page, copy, 'Salt book (copy)', 'Delete')
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('Delete “Salt book (copy)”?')
  await expect(confirm).toContainText('Books already made from it keep everything it gave them.')
  await confirm.getByRole('button', { name: 'Delete' }).click()
  await expect(copy).toHaveCount(0)
  await expect(row).toBeVisible()
  // The book made from it is still there, as it was made.
  await page.goto(made)
  await expect(page).toHaveURL(made)
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
})

test('Import template… refuses a template Shiro would refuse, with the reason', async ({
  page,
}) => {
  await page.goto('/#/settings/plugins')
  const mine = page.getByTestId('my-templates')
  await mine.getByTestId('template-import').click()
  const importing = page.getByTestId('template-import-dialog')
  await importing.getByTestId('template-import-file').setInputFiles({
    name: 'odd.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from("---\ntemplate: scene\nname: 'Odd'\n---\n\n> For {{nobody}}?\n"),
  })
  const refused = importing.getByTestId('template-import-refused')
  await expect(refused).toContainText('Shiro cannot import it. Nothing was added:')
  await expect(refused).toContainText('scenes/odd.md: Only {{pov}}')
  await expect(mine.locator('[data-testid="my-template"]')).toHaveCount(0)
})
