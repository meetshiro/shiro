import type { Page } from '@playwright/test'
import { reach, lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// The thriller's and horror's genre templates (docs/templates/README.md, “Genre templates”): each
// set up on its own screen, which has no leads and no tropes to ask, its curve's second line and
// the cards the writer drags along it; the book it makes on its beat cards; and New scene from a
// template offering the genre's own scenes in This book.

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

/** New project, From a template, the genre's cover on the Fiction shelf, then its setup. */
async function setUp(page: Page, title: string, genre: string) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill(title)
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator(`[data-cover="${genre}"]`).click()
  await expect(titlePage.locator('[data-tile="outline"]')).toContainText('Beat cards')
  await expect(titlePage.getByTestId('create-go')).toHaveText('Set up the book')
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage).toHaveAttribute('data-step', 'setup')
  return { titlePage, setup: titlePage.getByTestId('setup-screen') }
}

/** In Write at the book's first scene, New scene from a template: This book holds `name`. */
async function offeredInThisBook(page: Page, name: string, not: string) {
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  await outline(page).hover()
  await outline(page)
    .getByRole('link', { name: /, Chapter \d+, / })
    .first()
    .click()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  const book = page.locator('[data-group="book"]')
  await expect(book.filter({ hasText: name })).toBeVisible()
  // Another genre's scene is not in the book, nor among More templates.
  await expect(page.getByRole('menuitem', { name: not })).toHaveCount(0)
}

test('a thriller: the threat, the clock dragged along the stakes, a twist, then its book', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const { titlePage, setup } = await setUp(page, 'Dead Hand', 'thriller')
  // No leads block and no tropes: the steps ask the template's own questions.
  await expect(setup.getByTestId('setup-step-threat')).toHaveAttribute('aria-current', 'step')
  await expect(setup.getByTestId('setup-lead-1')).toHaveCount(0)
  await (
    await reach(titlePage, setup.getByTestId('setup-premise'))
  ).fill('A negotiator has until dawn to find the bomb.')
  await (await reach(titlePage, setup.getByTestId('setup-villain'))).fill('The Clerk')

  // The clock: its cards are the handles on the curve, which draws the stakes beside the tension.
  // How long, first, then the curve on a screen of its own.
  await setup.getByTestId('setup-step-clock').click()
  await (await reach(titlePage, setup.getByTestId('setup-clock-hours'))).click()
  await expect(setup.getByTestId('setup-deadline')).toBeFocused()
  const curve = setup.getByTestId('setup-curve')
  await reach(titlePage, curve)
  await expect(curve).toContainText('How high the stakes climb')
  await expect(curve).toContainText('Stakes')
  await expect(curve.locator('path.heat')).toHaveCount(1)
  const half = setup.getByTestId('setup-drag-clock-half')
  await expect(half).toHaveAttribute('aria-label', 'Six hours left')
  await expect(curve).toContainText('Drag “The clock starts”, “Six hours left”')
  await half.focus()
  await half.press('Shift+ArrowRight')
  await expect(half).toHaveAttribute('aria-valuenow', '45')
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/thriller-clock.png` })

  await setup.getByTestId('setup-step-hero').click()
  await (await reach(titlePage, setup.getByTestId('setup-hero'))).fill('Ruth')
  await setup.getByTestId('setup-step-twist').click()
  await (await reach(titlePage, setup.getByTestId('setup-twist-trap'))).click()
  await setup.getByTestId('setup-step-shape').click()
  await lastLook(titlePage)

  // The last look names the cast the setup named, and asks about no tropes.
  const review = titlePage.getByTestId('create-review')
  await expect(review).toContainText('Ruth')
  await expect(review).toContainText('The Clerk')
  await expect(titlePage.getByTestId('review-tropes')).toHaveCount(0)
  await expect(review).toContainText('The win was the plan')
  await expect(review.locator('.promises')).toContainText('The showdown')
  await expect(review.locator('.promises')).toContainText('Minutes left')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()

  // The book opens on its Board: a card of the clock, and a promise, are scenes of the book.
  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByText('Six hours left').first()).toBeVisible()
  await expect(page.getByText('It was a trap').first()).toBeVisible()
  await expect(page.getByText('The showdown').first()).toBeVisible()
  await offeredInThisBook(page, 'The clock', 'Meet cute')
})

test('a horror: the rules, the dread curve keeping the monster out of sight, then its book', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const { titlePage, setup } = await setUp(page, 'The Lodger', 'horror')
  await (await reach(titlePage, setup.getByTestId('setup-lead'))).fill('Ada')
  await (await reach(titlePage, setup.getByTestId('setup-threat'))).fill('The Lodger')
  await (
    await reach(titlePage, setup.getByTestId('setup-rules'))
  ).fill('It only comes in where it has been invited.')
  await setup.getByTestId('setup-step-wrong').click()
  await (await reach(titlePage, setup.getByTestId('setup-wrong-someone'))).click()

  // The dread: its own line on the curve, and the monster seen dragged later.
  await setup.getByTestId('setup-step-dread').click()
  const curve = setup.getByTestId('setup-curve')
  await reach(titlePage, curve)
  await expect(curve).toContainText('How the dread builds')
  await expect(curve.locator('path.heat')).toHaveCount(1)
  const seen = setup.getByTestId('setup-drag-monster-seen')
  await expect(seen).toHaveAttribute('aria-valuenow', '72')
  // The dread is picked on the step's first screen; the curve, further on, moves with it.
  await setup.getByTestId('setup-step-dread').click()
  await setup.getByTestId('setup-dread-quiet').click()
  await reach(titlePage, curve)
  await expect(seen).toHaveAttribute('aria-valuenow', '86')
  await setup.getByTestId('setup-step-dread').click()
  await setup.getByTestId('setup-dread-creeping').click()
  await reach(titlePage, curve)
  await seen.focus()
  await seen.press('Shift+ArrowRight')
  await expect(seen).toHaveAttribute('aria-valuenow', '77')
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/horror-dread.png` })

  await setup.getByTestId('setup-step-reveal').click()
  await (await reach(titlePage, setup.getByTestId('setup-reveal-past'))).click()
  await setup.getByTestId('setup-step-ending').click()
  await lastLook(titlePage)
  const review = titlePage.getByTestId('create-review')
  // The cast by role, the lead first (docs/templates/README.md, “Setup screens”).
  await expect(review).toContainText('CastAda (Lead) · The Lodger (Antagonist)')
  await expect(titlePage.getByTestId('review-tropes')).toHaveCount(0)
  await expect(review.locator('.promises')).toContainText('The monster seen77%')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()

  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByText('The first wrong thing').first()).toBeVisible()
  await expect(page.getByText('What happened here').first()).toBeVisible()
  await expect(page.getByText('The monster seen').first()).toBeVisible()
  await offeredInThisBook(page, 'The first wrong thing', 'Meet cute')
})
