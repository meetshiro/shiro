import type { Page } from '@playwright/test'
import { reach, lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// Save project as template, everything (docs/templates/README.md, “Save project as template”): the
// checklist in five groups beside the preview, and a Romance saved with its setup and its templates
// that starts a book with its setup screen and those templates in This book.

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
const outline = (page: Page) => page.getByRole('navigation', { name: 'Outline' })

/** The open book in Write, at a scene of its first chapters. */
async function toWrite(page: Page) {
  await page.goto(page.url().replace(/#\/p\/([^/]+)\/.*$/, '#/p/$1/write'))
  await outline(page).hover()
  await outline(page)
    .getByRole('link', { name: /, Chapter \d+, / })
    .first()
    .click()
  await expect(title(page)).toBeVisible()
}

/** The open scene's menu, at New scene from a template. */
async function fromTemplateMenu(page: Page) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
}

test('a Romance saved with its setup and templates starts a book that has them', async ({
  page,
}) => {
  test.setTimeout(90_000)
  // A Romance, set up on its own screen.
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Salt Marsh')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  await titlePage.getByTestId('create-go').click()
  const setup = page.getByRole('dialog')
  await setup.getByTestId('setup-step-leads').click()
  await (await reach(titlePage, setup.getByTestId('setup-lead-1'))).fill('Marguerite')
  await lastLook(page.getByTestId('new-project-page'))
  await setup.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/board/)

  // A template of Shiro's taken into the book: one of its own, beside the Romance's.
  await toWrite(page)
  await fromTemplateMenu(page)
  await page.getByTestId('more-templates').click()
  await page.locator('[data-group="more"]').filter({ hasText: 'Letter' }).click()
  await expect(title(page)).toHaveValue('Letter')

  // The checklist: five groups, each saying what it holds, beside the preview.
  await page.goto(page.url().replace(/\/write.*$/, '/board'))
  await page.getByTitle('Switch project').click()
  await page.getByTestId('save-project-template-open').click()
  const save = page.getByTestId('save-project-template')
  const groups = save.locator('[data-keep-group]')
  await expect(groups).toHaveCount(5)
  await expect(groups.locator('legend')).toHaveText([
    'Setup',
    'Outline',
    'Cast',
    'Templates',
    'Publish',
  ])
  await expect(save.locator('[data-keep-group="setup"]')).toContainText(
    'What the book is and how it starts',
  )
  await expect(
    save.locator('[data-keep-group="setup"]').getByRole('checkbox', { name: /^Keep the setup/ }),
  ).toBeChecked()
  const keepTemplates = save
    .locator('[data-keep-group="templates"]')
    .getByRole('checkbox', { name: /^This book’s templates and its defaults/ })
  await expect(keepTemplates).toBeChecked()
  await expect(save.locator('[data-keep-group="templates"]')).toContainText('Letter')
  await expect(save.locator('[data-keep-group="cast"]')).toContainText('empty slots')
  await expect(save).toContainText(
    'Text, what notes say, comments, what entries hold and scene values are never included.',
  )
  // The preview keeps true to what is kept: the book's templates, then none of them.
  const preview = save.getByTestId('template-templates')
  await expect(preview).toContainText('Letter')
  await expect(preview).toContainText('Meet cute')
  await keepTemplates.focus()
  await page.keyboard.press('Space')
  await expect(keepTemplates).not.toBeChecked()
  await expect(preview).not.toContainText('Letter')
  await page.keyboard.press('Space')
  await expect(preview).toContainText('Letter')
  // Nothing of the writer's own: the lead's name is never in the preview.
  await expect(save.getByTestId('save-template-preview')).not.toContainText('Marguerite')
  await save.getByRole('textbox', { name: 'Name' }).fill('Salt template')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Salt template” saved to My library.')).toBeVisible()

  // A book from it.
  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByRole('menuitem', { name: 'New project' }).click()
  const again = page.getByTestId('new-project-page')
  await again.getByLabel('Title').fill('High Tide')
  await again.getByRole('radio', { name: /From a template/ }).click()
  await again.getByTestId('create-go').click()
  await again.getByRole('radio', { name: /^Your templates/ }).click()
  await expect(again.locator('.rack')).toHaveClass(/landed/)
  await again.locator('[data-cover="salt-template"]').click()
  // A template with a setup is set up on its own screen, as Shiro's are (docs/templates/README.md,
  // “Setup screens”): its name and text questions are asked again, never carried from the first
  // book.
  await again.getByTestId('create-go').click()
  const setupNew = page.getByRole('dialog')
  await setupNew.getByTestId('setup-step-leads').click()
  await expect(setupNew.getByTestId('setup-lead-1')).toHaveValue('')
  await (await reach(titlePage, setupNew.getByTestId('setup-lead-1'))).fill('Ines')
  await lastLook(page.getByTestId('new-project-page'))
  await setupNew.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/board/, { timeout: 15_000 })

  // It comes back with its setup screen, in Settings › Book.
  await page.goto(page.url().replace(/\/board.*$/, '/publish?section=book'))
  await expect(page.getByTestId('book-setup')).toContainText('Salt template')
  await page.getByTestId('book-setup-open').click()
  const setupAgain = page.getByTestId('setup-again')
  await expect(setupAgain.getByTestId('setup-step-leads')).toBeVisible()
  await expect(setupAgain.getByTestId('setup-step-tropes')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(setupAgain).toBeHidden()

  // And This book offers the templates it came with: the Romance's and the one taken.
  await toWrite(page)
  await fromTemplateMenu(page)
  const book = page.locator('[data-group="book"]')
  await expect(book.filter({ hasText: 'Meet cute' })).toBeVisible()
  await expect(book.filter({ hasText: 'Letter' })).toBeVisible()
})
