// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'
import { reach, lastLook } from './setupScreens'
import { newInWorld } from './worldNew'

// Kinds a book template brings, and their typed properties (docs/templates/README.md, “Kinds”): a
// Fantasy has Magic and Faction as kinds of its own, each a list of its own in the World with its
// icon, and a new Faction shows the properties the kind brings, a leader among the characters.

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
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('a fantasy’s Magic and Faction are kinds of their own, with their icons and properties', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('The Last Ember')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="fantasy"]').click()
  await titlePage.getByTestId('create-go').click()
  const setup = titlePage.getByTestId('setup-screen')
  await (
    await reach(titlePage, setup.getByTestId('setup-rule'))
  ).fill('Singers call fire out of anything that has burned.')
  await lastLook(titlePage)
  await expect(titlePage).toHaveAttribute('data-step', 'review')
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/board/)

  // In the World, Magic and Faction are lists of their own, each with its kind's icon, and the
  // setup's answer is on the Magic entry, on several lines.
  await page.goto(page.url().replace(/\/board.*$/, '/world'))
  const outline = page.getByTestId('world-outline')
  const magic = outline.getByRole('region', { name: 'Magic', exact: true })
  const faction = outline.getByRole('region', { name: 'Faction', exact: true })
  await expect(magic.locator('.kind-icon.lucide-gem')).toBeVisible()
  await expect(faction.locator('.kind-icon.lucide-users')).toBeVisible()
  const entry = magic.locator('[data-entry]').first()
  if (!(await entry.isVisible())) await magic.getByTestId('outline-fold').click()
  await entry.click()
  const rule = page.getByTestId('entry-properties').locator('[data-field="rule"] textarea')
  await expect(rule).toHaveValue('Singers call fire out of anything that has burned.')

  // A new Faction starts from the book's own template, and shows the kind's typed properties.
  await newInWorld(page, 'Faction')
  const start = page.getByTestId('entry-start')
  await start.getByTestId('entry-start-name').fill('The Ash Court')
  await start.getByTestId('entry-start-go').click()
  await expect(page.locator('.kind-line')).toContainText('Faction')
  const props = page.getByTestId('entry-properties')
  for (const key of ['purpose', 'leader', 'members', 'allies', 'enemies'])
    await expect(props.locator(`[data-field="${key}"]`)).toBeVisible()
  await expect(props.locator('[data-field="leader"]')).toContainText('Led by')
  // The purpose is a long answer, its prompt from the template where it is empty.
  await expect(props.locator('[data-field="purpose"] textarea')).toHaveAttribute(
    'placeholder',
    'What do they want, for the world and for themselves?',
  )
  await expect(props.locator('[data-field="leader"] input')).toHaveAttribute(
    'placeholder',
    'Who leads them?',
  )
})
