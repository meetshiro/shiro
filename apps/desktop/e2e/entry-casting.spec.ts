import { expect, test, type Page } from '@playwright/test'
import { reach, lastLook } from './setupScreens'
import { expectValue, pickOption } from './select'

// A romance's cast as its template knows it (docs/world, "A new entry"; docs/templates): World's
// New makes a character where nothing is open, the start offers the book's parts, a part asks who
// it is to, and a lead's page says its role, its archetype, who they fall for and what to try.

const SHOTS = process.env.SHIRO_SHOTS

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

const shot = (page: Page, name: string) =>
  SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve()

/** Sugar Rush: Nell is sunshine, Theo is grumpy, fake dating. */
async function sugarRush(page: Page) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const tp = page.getByTestId('new-project-page')
  await tp.getByLabel('Title').fill('Sugar Rush')
  await tp.getByRole('radio', { name: /From a template/ }).click()
  await tp.getByTestId('create-go').click()
  await tp.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(tp.locator('.rack')).toHaveClass(/landed/)
  await tp.locator('[data-cover="romance"]').click()
  await tp.getByTestId('create-go').click()
  const setup = tp.getByTestId('setup-screen')
  await setup.getByTestId('setup-step-leads').click()
  await (await reach(tp, setup.getByTestId('setup-lead-1'))).fill('Nell')
  await (await reach(tp, setup.getByTestId('setup-lead-2'))).fill('Theo')
  await (await reach(tp, setup.getByTestId('setup-lead-1-type-sunshine'))).click()
  await (await reach(tp, setup.getByTestId('setup-lead-2-type-grumpy'))).click()
  await setup.getByTestId('setup-step-tropes').click()
  await (await reach(tp, setup.getByTestId('setup-trope-fake-dating'))).click()
  await lastLook(tp)
  await tp.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/board/)
  await page.goto(page.url().replace(/\/board.*$/, '/world'))
}

test('a lead’s page says who they are in the book, and what to try', async ({ page }) => {
  await sugarRush(page)
  const outline = page.getByRole('navigation', { name: 'Entries' })
  await outline.getByRole('link', { name: 'Theo', exact: true }).first().click()
  const entry = page.getByRole('article', { name: 'Theo' })
  // The kind line is the kind alone: the role and the archetype are rows of their own.
  await expect(entry.locator('.kind-line')).toHaveText(/^Character$/)
  const origin = entry.getByTestId('entry-origin')
  await expect(origin).toHaveText(
    'A lead of Sugar Rush, grumpy, love interest of Nell, in a fake dating romance.',
  )
  await shot(page, 'theo')
  // What to try in the empty Wound: one click takes it.
  const wound = entry.locator('[data-field="wound"]')
  await wound.getByRole('button', { name: /Opened up once/ }).click()
  await expect(wound.getByTestId('entry-tries')).toHaveCount(0)
  // Another archetype changes the prompts of what is still empty.
  await origin.getByTestId('entry-origin-archetype').click()
  await page.getByRole('menuitemradio', { name: 'Ice cold' }).click()
  await expect(origin).toContainText('ice cold')
  await expectValue(entry.getByTestId('entry-archetype'), 'lead-ice-cold')
  // The Role row: another one changes the sentence.
  const role = entry.getByTestId('entry-role')
  await expectValue(role, 'lead')
  await pickOption(role, 'supporting')
  await expect(origin).toContainText('In the cast of Sugar Rush')
  await pickOption(role, 'out')
  await expect(origin).not.toContainText('A lead of')
  await pickOption(role, 'lead')
  await expect(origin).toContainText('A lead of Sugar Rush')
  // The archetype is a row too: None goes back to the base, another one changes the prompts.
  const archetype = entry.getByTestId('entry-archetype')
  await pickOption(archetype, { label: 'None' })
  await expect(origin).not.toContainText('ice cold')
  await pickOption(archetype, { label: 'Sunshine' })
  await expect(origin).toContainText('sunshine')
  // The map has the relationships the setup knew.
  await outline.getByRole('link', { name: 'Relationship map' }).first().click()
  await expect(page.getByText(/4 characters · 1 group · [4-9] relationships/)).toBeVisible()
  await shot(page, 'map')
})

test('World’s New makes a character where nothing is open, and a part asks who it is to', async ({
  page,
}) => {
  await sugarRush(page)
  // On World's home there is nothing to follow: New is the book's first kind.
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'World' })
    .click()
  const main = page.getByTestId('new-page')
  await expect(main).toHaveAttribute('data-makes', 'character')
  await main.click()
  const start = page.getByTestId('entry-start')
  await expect(start.getByRole('heading', { name: 'New character' })).toBeVisible()
  // The book's parts, under the doors: no archetype among them.
  const parts = start.getByTestId('entry-start-parts')
  await expect(parts.getByRole('button', { name: 'Romance lead' })).toBeVisible()
  await expect(parts.getByRole('button', { name: 'Lead: grumpy' })).toHaveCount(0)
  await shot(page, 'start')
  await start.getByTestId('entry-start-name').fill('Marguerite')
  await parts.getByRole('button', { name: 'The ex' }).click()
  // The list: the role's default first, archetypes under their base, a search.
  const list = start.getByTestId('entry-start-templates')
  await expect(list.locator('[data-template]').first()).toHaveAttribute(
    'data-template',
    'romance-lead',
  )
  await expect(list.locator('[data-template="lead-grumpy"]')).toHaveClass(/under/)
  await expect(list.locator('[data-template="the-ex"]')).toHaveAttribute('aria-pressed', 'true')
  const who = start.getByTestId('entry-start-relation')
  await expect(who).toContainText('Whose ex?')
  await who.getByRole('button', { name: 'Theo' }).click()
  await expect(who).toContainText('On the map: Marguerite, ex of Theo.')
  await expect(start.getByTestId('entry-start-template')).toContainText('How did it end with Theo?')
  await shot(page, 'template')
  await start.getByTestId('entry-start-go').click()
  const entry = page.getByRole('article', { name: 'Marguerite' })
  await expect(entry.getByTestId('entry-origin')).toContainText('ex of Theo')
  // The search finds a template by name.
  await page.getByTestId('new-page').click()
  await page
    .getByTestId('entry-start')
    .getByRole('radio', { name: /From a template/ })
    .click()
  await page.getByTestId('entry-start-go').click()
  await page.getByTestId('entry-start-search').fill('voice')
  await expect(page.getByTestId('entry-start-templates').locator('[data-template]')).toHaveCount(1)
})
