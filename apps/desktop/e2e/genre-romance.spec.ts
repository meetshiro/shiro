import type { Page } from '@playwright/test'
import { reach, lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// Romance and Romantasy (docs/templates/README.md, “Genre templates”): each starts with its own
// scene and chapter templates in This book, and Romantasy has a setup of its own, the leads side by
// side, the world, the quest and the tropes, that puts its cards and the reader's promises in the
// book.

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

/** The genre's book from the shelf, on the title page, up to its setup screen. */
async function fromShelf(page: Page, name: string, genre: string) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill(name)
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator(`[data-cover="${genre}"]`).click()
  await expect(titlePage.getByTestId('create-go')).toHaveText('Set up the book')
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage).toHaveAttribute('data-step', 'setup')
  return titlePage
}

/** From the setup's last step to the book, then a scene of it in Write. */
async function startWriting(page: Page) {
  const titlePage = page.getByTestId('new-project-page')
  await lastLook(titlePage)
  await expect(titlePage).toHaveAttribute('data-step', 'review')
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/board/)
}

async function openWrite(page: Page) {
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  await outline(page).hover()
  await outline(page)
    .getByRole('link', { name: /, Chapter \d+, / })
    .first()
    .click()
  await expect(title(page)).toBeVisible()
}

/** New scene from a template, from the open scene's menu: This book's group. */
async function thisBook(page: Page) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  return page.locator('[data-group="book"]')
}

test('a romance starts with its scenes and the reaction in This book', async ({ page }) => {
  await fromShelf(page, 'Sugar Rush', 'romance')
  await startWriting(page)
  await openWrite(page)
  const book = await thisBook(page)
  for (const name of ['Meet cute', 'The fight', 'Grand gesture', 'Reaction'])
    await expect(book.filter({ hasText: name })).toBeVisible()
  // The reaction asks whose point of view it is in, the other lead's by default.
  await book.filter({ hasText: 'Reaction' }).click()
  const sheet = page.getByTestId('template-questions')
  await expect(sheet.getByTestId('template-questions-pov')).toHaveText('Lead 2')
  await sheet.getByTestId('template-questions-confirm').click()
  await expect(title(page)).toHaveValue('Reaction')
})

test('a romantasy is set up on its own screen: leads, world, quest and tropes, then its cards in the book', async ({
  page,
}) => {
  // The whole setup, the last look, the Board and Write: a long walk.
  test.setTimeout(60_000)
  const titlePage = await fromShelf(page, 'Ember Court', 'romantasy')
  const setup = titlePage.getByTestId('setup-screen')
  // The leads side by side, as a romance has them: names, archetypes, a wound to borrow.
  await expect(setup.getByTestId('setup-step-leads')).toHaveAttribute('aria-current', 'step')
  await expect(setup.getByTestId('setup-leads')).toBeVisible()
  await (await reach(titlePage, setup.getByTestId('setup-lead-1'))).fill('Isolde')
  await (await reach(titlePage, setup.getByTestId('setup-lead-2'))).fill('Cael')
  await (await reach(titlePage, setup.getByTestId('setup-lead-1-type-sunshine'))).click()
  await (await reach(titlePage, setup.getByTestId('setup-lead-2-type-grumpy'))).click()
  await expect(setup.getByTestId('setup-spark')).toContainText('gives up on no one')
  await (await reach(titlePage, setup.getByTestId('setup-lead-1-idea-0'))).click()
  await expect(setup.getByTestId('setup-lead-1-lie')).toHaveValue(/worth the ones who died/)
  // What stands between them: a bargain, with its card.
  await setup.getByTestId('setup-step-apart').click()
  await (await reach(titlePage, setup.getByTestId('setup-apart-bond'))).click()
  // The world's rule and its price, and the quest in a line once it is picked.
  await setup.getByTestId('setup-step-world').click()
  await (
    await reach(titlePage, setup.getByTestId('setup-magic-price'))
  ).fill('Every spell takes a memory.')
  await setup.getByTestId('setup-step-quest').click()
  await (await reach(titlePage, setup.getByTestId('setup-quest-curse'))).click()
  await expect(setup.getByTestId('setup-quest-line')).toHaveAttribute('placeholder', /stone/)
  // The tropes, on a step of their own.
  await setup.getByTestId('setup-step-tropes').click()
  await (await reach(titlePage, setup.getByTestId('setup-trope-enemies-to-lovers'))).click()
  await expect(setup.locator('.picked')).toContainText('Enemies to lovers')
  // The heat, with its line on the curve.
  await setup.getByTestId('setup-step-heat').click()
  await (await reach(titlePage, setup.getByTestId('setup-heat-open'))).click()
  await expect(await reach(titlePage, setup.getByTestId('setup-drag-first-kiss'))).toBeVisible()

  await lastLook(titlePage)
  await expect(titlePage).toHaveAttribute('data-step', 'review')
  // The reader's promises, the bargain and the price of magic among them.
  const review = titlePage.getByTestId('create-review')
  await expect(review).toContainText('Enemies to lovers')
  await expect(review.locator('.promises')).toContainText('The bargain')
  await expect(review.locator('.promises')).toContainText('The price paid')
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/board/)
  // The cards are in the book: the bargain the answer brought, the curse's, and a promise.
  await expect(page.getByText('The bargain').first()).toBeVisible()
  await expect(page.getByText('The curse', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('The price paid').first()).toBeVisible()

  // New scene from a template: the romance's scenes and the quest's, in This book.
  await openWrite(page)
  const book = await thisBook(page)
  for (const name of ['Meet cute', 'Side by side', 'The price paid', 'The betrayal', 'Reaction'])
    await expect(book.filter({ hasText: name })).toBeVisible()
})
