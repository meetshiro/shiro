import type { Page } from '@playwright/test'
import { reach, lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// The Fantasy and Science fiction genre templates (docs/templates/README.md, “Genre templates”):
// each one's setup, the fantasy's world and the price of its magic first, its beat cards in parts
// with the scenes the reader is promised, and its own scene templates first in New scene from a
// template.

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

/** From the home screen to a genre template's setup screen. */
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
  await expect(titlePage.getByTestId('create-go')).toHaveText('Set up the book')
  await titlePage.getByTestId('create-go').click()
  return { titlePage, setup: titlePage.getByTestId('setup-screen') }
}

test('a fantasy is set up world first, its price promised, its book in parts, its scene templates its own', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const { titlePage, setup } = await setUp(page, 'The Last Ember', 'fantasy')

  // The first step is the world and its magic: the rule and its price go on the Magic entry,
  // and the price line is drawn on the curve beside the question that sets it.
  await expect(setup.getByTestId('setup-step-world')).toHaveAttribute('aria-current', 'step')
  await expect(setup.getByTestId('setup-tip')).toContainText('Limits make magic interesting')
  await (
    await reach(titlePage, setup.getByTestId('setup-rule'))
  ).fill('Singers call fire out of anything that has burned.')
  await (await reach(titlePage, setup.getByTestId('setup-price'))).fill('Each song takes a memory.')
  await (await reach(titlePage, setup.getByTestId('setup-cost-everything'))).click()
  await expect(await reach(titlePage, setup.getByTestId('setup-curve'))).toContainText(
    'What magic has cost so far',
  )
  await expect(setup.getByTestId('setup-drag-the-price-of-magic')).toBeVisible()
  await setup.getByTestId('setup-step-hero').click()
  await (await reach(titlePage, setup.getByTestId('setup-hero'))).fill('Wren')
  await setup.getByTestId('setup-step-mentor').click()
  await (await reach(titlePage, setup.getByTestId('setup-mentor'))).fill('Maud')
  await (await reach(titlePage, setup.getByTestId('setup-fate-betrays'))).click()
  await lastLook(titlePage)

  // The last look: the price and the betrayal among the reader's promises, each answer under
  // its question.
  await expect(titlePage).toHaveAttribute('data-step', 'review')
  const review = titlePage.getByTestId('create-review')
  await expect(review).toContainText('The full price')
  await expect(review).toContainText('The betrayal of Maud')
  await expect(review.locator('[data-adds="fate"]')).toContainText('What becomes of the mentor')
  await expect(review.locator('[data-adds="fate"]')).toContainText('Betrays')
  await titlePage.getByTestId('create-go').click()

  // The book opens on its Board: its cards, named after its cast.
  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByText('The call').first()).toBeVisible()
  await expect(page.getByText('The betrayal of Maud').first()).toBeVisible()

  // In Write, the book is in three parts, and New scene from a template offers the fantasy's own
  // first.
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  await outline(page).hover()
  for (const part of ['Part 1', 'Part 2', 'Part 3'])
    await expect(outline(page).getByText(part, { exact: true }).first()).toBeVisible()
  await outline(page)
    .getByRole('link', { name: /, Chapter \d+, / })
    .first()
    .click()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  const book = page.locator('[data-group="book"]')
  for (const name of [
    'The call',
    'The threshold',
    'The price of magic',
    'The battle',
    'The return',
  ])
    await expect(book.filter({ hasText: name }).first()).toBeVisible()
  // The library's Letter, for any book, waits under More templates.
  const more = page.getByTestId('more-templates')
  await more.click()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('[data-group="more"]').filter({ hasText: 'Letter' })).toBeVisible()
})

test('a science fiction book is set up on its what-if, a first contact promised', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const { titlePage, setup } = await setUp(page, 'Lethe', 'science-fiction')
  await expect(setup.getByTestId('setup-step-what-if')).toHaveAttribute('aria-current', 'step')
  await (
    await reach(titlePage, setup.getByTestId('setup-what-if'))
  ).fill('Memories can be copied and sold.')
  await setup.getByTestId('setup-step-world').click()
  await (await reach(titlePage, setup.getByTestId('setup-contact-machine'))).click()
  await setup.getByTestId('setup-step-lead').click()
  await (await reach(titlePage, setup.getByTestId('setup-lead'))).fill('Ines')
  // No second line: the tension alone, on the last step, the first contact to place along it.
  await setup.getByTestId('setup-step-shape').click()
  await expect(await reach(titlePage, setup.getByTestId('setup-curve'))).toBeVisible()
  await expect(setup.getByTestId('setup-drag-first-contact')).toBeVisible()
  await lastLook(titlePage)
  await expect(titlePage.getByTestId('create-review')).toContainText('First contact')
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByText('First contact').first()).toBeVisible()
  await expect(page.getByText('The world as it is').first()).toBeVisible()
})

test('a fantasy’s curve calls the mentor the mentor until named, and its labels never overlap', async ({
  page,
}) => {
  const { titlePage, setup } = await setUp(page, 'The Last Ember', 'fantasy')
  const curve = setup.getByTestId('setup-curve')
  await reach(titlePage, curve)
  // Not named yet: by its role (docs/templates/README.md, “Setup screens”).
  await expect(curve).toContainText('the mentor')
  await expect(curve).not.toContainText('of Mentor')
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/fantasy-curve.png` })
  // No two of its labels share a spot.
  // Nor a name another card's dot.
  const boxes = await curve.locator('.handle .name, .handle .dot').evaluateAll((els) =>
    els
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
  )
  const overlaps = boxes.filter((a, i) =>
    boxes.some(
      (b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h,
    ),
  )
  expect(boxes.length).toBeGreaterThan(1)
  expect(overlaps).toEqual([])
})
