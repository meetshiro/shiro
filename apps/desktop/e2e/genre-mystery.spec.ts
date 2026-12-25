import type { Page } from '@playwright/test'
import { reach, lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// The Mystery genre template (docs/templates/README.md, “Genre templates”): its setup, the crime
// first, its beat cards with the clues the reader is promised, and its own scene templates first in
// New scene from a template.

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

const outline = (page: Page) => page.getByRole('navigation', { name: 'Outline' })

test('a mystery is set up crime first, its clues promised, its scene templates its own', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Low Water')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="mystery"]').click()
  await expect(titlePage.getByTestId('create-go')).toHaveText('Set up the book')
  await titlePage.getByTestId('create-go').click()

  // The first step is the crime as it happened: the solution, written first.
  const setup = titlePage.getByTestId('setup-screen')
  await expect(setup.getByTestId('setup-step-crime')).toHaveAttribute('aria-current', 'step')
  await expect(setup.getByTestId('setup-tip')).toContainText('written backwards')
  await (
    await reach(titlePage, setup.getByTestId('setup-crime'))
  ).fill('The chemist poisoned her brother’s tea.')
  await (await reach(titlePage, setup.getByTestId('setup-victim'))).fill('Arthur')
  await (await reach(titlePage, setup.getByTestId('setup-culprit'))).fill('Ruth')
  // Five suspects bring two more to question; a second body turns the case.
  await setup.getByTestId('setup-step-suspects').click()
  await (await reach(titlePage, setup.getByTestId('setup-suspects-five'))).click()
  await setup.getByTestId('setup-step-clues').click()
  await (await reach(titlePage, setup.getByTestId('setup-second-crime-second'))).click()
  // The tension curve on the last step, the second body to place along it.
  await setup.getByTestId('setup-step-shape').click()
  await expect(await reach(titlePage, setup.getByTestId('setup-curve'))).toBeVisible()
  await expect(setup.getByTestId('setup-drag-second-body')).toBeVisible()
  await lastLook(titlePage)

  // The last look: the clues among the reader's promises, and no tropes row for a mystery.
  await expect(titlePage).toHaveAttribute('data-step', 'review')
  const review = titlePage.getByTestId('create-review')
  await expect(review).toContainText('The first clue')
  await expect(review).toContainText('The red herring')
  await expect(titlePage.getByTestId('review-tropes')).toHaveCount(0)
  await titlePage.getByTestId('create-go').click()

  // The book opens on its Board: its cards, named after its cast.
  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByText('The first clue').first()).toBeVisible()
  await expect(page.getByText('Questioning Ruth').first()).toBeVisible()

  // In Write, New scene from a template offers the mystery's own first.
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  await outline(page).hover()
  await outline(page)
    .getByRole('link', { name: /, Chapter \d+, / })
    .first()
    .click()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  const book = page.locator('[data-group="book"]')
  for (const name of ['The clue', 'The red herring', 'Questioning', 'The reveal'])
    await expect(book.filter({ hasText: name }).first()).toBeVisible()
  // The library's Interview, for any book, waits under More templates.
  const more = page.getByTestId('more-templates')
  await more.click()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('[data-group="more"]').filter({ hasText: 'Interview' })).toBeVisible()
})

test('a cozy mystery asks the love interest’s name only when the setup brings one', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Sea Glass')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="cozy-mystery"]').click()
  await titlePage.getByTestId('create-go').click()
  const setup = titlePage.getByTestId('setup-screen')
  await setup.getByTestId('setup-step-sleuth').click()
  await (await reach(titlePage, setup.getByTestId('setup-detective'))).fill('Maggie')
  await setup.getByTestId('setup-step-life').click()
  // No romance yet: no one to name (docs/templates/README.md, “Setup screens”).
  await expect(setup.getByTestId('setup-love-interest')).toHaveCount(0)
  await (await reach(titlePage, setup.getByTestId('setup-romance-slow'))).click()
  await (await reach(titlePage, setup.getByTestId('setup-love-interest'))).fill('Sam')
  await lastLook(titlePage)
  const review = titlePage.getByTestId('create-review')
  await expect(review).toContainText('Sam (Love interest)')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/board/)
  // The card names who it is about, never "Love interest".
  await expect(page.getByText('Maggie and Sam, at odds over the case').first()).toBeVisible()
})
