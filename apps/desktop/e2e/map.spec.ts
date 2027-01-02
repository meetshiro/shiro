import { expect, test, type Page } from '@playwright/test'
import { pickOption } from './select'

// The relationship map (docs/world/relationship-map.md): Web, Focus, Grid, story time and the
// empty map.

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

async function openMap(page: Page) {
  await page.goto('/#/p/sample/world')
  await page.getByTestId('world-outline').getByRole('link', { name: 'Relationship map' }).click()
  const map = page.getByRole('region', { name: 'Relationship map' })
  await expect(map.getByRole('heading', { name: 'Relationship map', level: 1 })).toBeVisible()
  return map
}

/** Adds a relationship through the add form. */
async function addInForm(page: Page, from: string | null, kind: string, to: string | null) {
  const form = page.getByRole('dialog', { name: 'Add a relationship' })
  await expect(form).toBeVisible()
  if (from)
    await pickOption(form.getByRole('combobox', { name: 'From', exact: true }), { label: from })
  await form.getByRole('combobox', { name: 'Relationship' }).fill(kind)
  if (to) await pickOption(form.getByRole('combobox', { name: 'To', exact: true }), { label: to })
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(form).toBeHidden()
}

test('the relationship map shows, adds, moves and removes relationships', async ({ page }) => {
  const map = await openMap(page)
  const canvas = map.getByRole('group', { name: 'Relationship map, web view' })
  await expect(canvas.getByRole('button', { name: 'Mara Vey', exact: true })).toBeVisible()
  await expect(
    map.getByText(
      /Mara Vey and Joss Tamberlane: old friend|Joss Tamberlane and Mara Vey: old friend/,
    ),
  ).toBeVisible()
  // The summary counts what is shown, as of a scene of the book.
  await expect(map.getByText(/6 characters · 1 group · 2 relationships · as of /)).toBeVisible()

  await map.getByRole('button', { name: 'Add a relationship' }).click()
  await addInForm(page, 'Rousse', 'mentor', 'Mara Vey')
  await expect(map.getByText('Rousse to Mara Vey: mentor')).toBeVisible()

  // The keyboard arranges the map.
  const rousse = canvas.getByRole('button', { name: 'Rousse', exact: true })
  const before = await rousse.getAttribute('transform')
  await rousse.focus()
  await page.keyboard.press('ArrowRight')
  await expect(rousse).not.toHaveAttribute('transform', before!)

  // The relation lives in Rousse's entry: O opens it.
  await rousse.press('o')
  await expect(page.getByRole('button', { name: /Mara Vey · mentor/ })).toBeVisible()
  await page.getByRole('link', { name: 'Relationship map' }).click()
  await map
    .getByRole('button', { name: 'Remove the relationship between Rousse and Mara Vey' })
    .click()
  await expect(map.getByText('Rousse to Mara Vey: mentor')).toHaveCount(0)
})

test('focus puts a person in the middle, walks to their people and reads a sentence', async ({
  page,
}) => {
  const map = await openMap(page)
  const canvas = map.getByRole('group', { name: 'Relationship map, web view' })
  await canvas.getByRole('button', { name: 'Mara Vey', exact: true }).click()
  const panel = map.getByTestId('focus-panel')
  await expect(panel.getByRole('heading', { name: 'Mara Vey' })).toBeVisible()
  await expect(map.getByRole('navigation', { name: 'Map path' })).toContainText('Mara Vey')
  // Only her people stay on the canvas.
  await expect(canvas.getByRole('button', { name: 'Ada Quill', exact: true })).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Walk to Elin Vey' })).toContainText('Daughter of')

  // Walking adds to the trail; the trail walks back.
  await panel.getByRole('button', { name: 'Walk to Joss Tamberlane' }).click()
  await expect(panel.getByRole('heading', { name: 'Joss Tamberlane' })).toBeVisible()
  const trail = map.getByRole('navigation', { name: 'Map path' })
  await expect(trail.getByRole('button', { name: 'Mara Vey' })).toBeVisible()

  // A sentence adds a relationship: a known label goes straight in.
  await panel.getByTestId('quick-relation').fill('friend of Rousse')
  await expect(panel).toContainText('Joss Tamberlane is friend of Rousse.')
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Walk to Rousse' })).toContainText('Friend of')
  await expect(map.getByTestId('line-allies')).toContainText('Allies')

  await trail.getByRole('button', { name: 'Mara Vey' }).click()
  await expect(panel.getByRole('heading', { name: 'Mara Vey' })).toBeVisible()
  await canvas.getByRole('button', { name: 'Mara Vey', exact: true }).press('Escape')
  await expect(panel).toBeHidden()
  await expect(canvas.getByRole('button', { name: 'Ada Quill', exact: true })).toBeVisible()
})

test('the type chips filter the lines, and the grid adds from an empty cell', async ({ page }) => {
  const map = await openMap(page)
  await map.getByRole('button', { name: 'Add a relationship' }).click()
  await addInForm(page, 'Rousse', 'enemy of', 'Harbour master')
  await expect(map.getByText('Rousse to Harbour master: enemy of')).toBeVisible()
  const enemies = map.getByTestId('line-enemies')
  await expect(enemies).toHaveAttribute('aria-pressed', 'true')
  await enemies.click()
  await expect(map.getByText('Rousse to Harbour master: enemy of')).toHaveCount(0)
  await enemies.click()

  await map.getByTestId('map-layout-grid').click()
  const grid = map.getByTestId('relation-grid')
  await expect(grid.getByRole('row', { name: /^Rousse/ })).toContainText('enemy of')
  await grid.getByRole('button', { name: 'Add a relationship from Ada Quill to Rousse' }).click()
  const form = page.getByRole('dialog', { name: 'Add a relationship' })
  await expect(form.getByRole('combobox', { name: 'From', exact: true })).toHaveValue('Ada Quill')
  await expect(form.getByRole('combobox', { name: 'To', exact: true })).toHaveValue('Rousse')
  // A label Shiro knows is listed under the family the map draws it in.
  const label = form.getByRole('combobox', { name: 'Relationship' })
  await label.fill('riv')
  const labels = page.getByTestId('relation-labels')
  await expect(labels.getByRole('option', { name: 'rival of' })).toBeVisible()
  await expect(labels).toContainText('Enemies')
  // "student of" is new: its kind is picked from the list's last row, never while typing.
  await label.fill('student of')
  await expect(form).not.toContainText('student of” is new')
  await page.getByTestId('new-relation-kind').click()
  await page.getByRole('option', { name: 'Ally', exact: true }).click()
  await expect(form).toContainText('“student of” is new to this World, drawn as Ally.')
  await expect(form).toContainText('Rousse reads: student of Ada Quill.')
  await addInForm(page, null, 'student of', null)
  // The grid shows it.
  await expect(grid.getByRole('row', { name: /^Ada Quill/ })).toContainText('student of')
})

test('story time shows the map as of a scene and what changed there', async ({ page }) => {
  const map = await openMap(page)
  const time = map.getByRole('slider', { name: 'Story time' })
  await expect(time).toHaveAttribute('aria-valuetext', /^9 The Wreck/)
  await time.focus()
  await page.keyboard.press('Home')
  await expect(time).toHaveAttribute('aria-valuenow', '0')
  await expect(map.getByRole('switch', { name: 'Follow the scene I’m writing' })).not.toBeChecked()

  // A relationship from this scene on: a dot on the strip, and the change beside the map.
  await map.getByRole('button', { name: 'Add a relationship' }).click()
  const form = page.getByRole('dialog', { name: 'Add a relationship' })
  await form.getByRole('radio', { name: 'From here' }).click()
  await expect(form).toContainText(/From .+ on\./)
  await addInForm(page, 'Rousse', 'rival of', 'Joss Tamberlane')
  const changes = map.getByTestId('map-changes')
  await expect(changes).toContainText('Rousse becomes rival of Joss Tamberlane')
  await expect(map.getByTestId('story-time').locator('[data-dot]')).toHaveCount(1)

  await time.focus()
  await page.keyboard.press('End')
  await expect(changes).toBeHidden()
  await expect(map.getByText('Rousse to Joss Tamberlane: rival of')).toBeVisible()
  await page.getByTestId('time-prev').click()
  await expect(time).toHaveAttribute('aria-valuenow', '0')
  await expect(changes).toBeVisible()
})

test('an empty map asks who is in the story and starts with one name', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  await page.getByTestId('new-project-page').getByLabel('Title').fill('Salt Marsh')
  await page.getByTestId('new-project-page').getByLabel('Title').press('Enter')
  await page.getByTestId('new-project-page').getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/p\/[^/]+\/write/)
  const id = /#\/p\/([^/]+)\//.exec(page.url())![1]
  await page.evaluate((h) => (location.hash = h), `#/p/${id}/world?view=map`)
  const map = page.getByRole('region', { name: 'Relationship map' })
  const start = map.getByTestId('map-start')
  await expect(start.getByRole('heading', { name: 'Who’s in this story?' })).toBeVisible()
  await expect(map.getByRole('button', { name: 'Add a relationship' })).toHaveCount(0)

  const name = start.getByRole('textbox', { name: 'Name' })
  await name.fill('Aurèle Danz')
  await start.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(start).toContainText('Aurèle Danz')
  await expect(start).toContainText('on the map')
  await name.fill('Noé Laval')
  await start.getByRole('button', { name: 'Add', exact: true }).click()
  // Two people: the map itself.
  const canvas = map.getByRole('group', { name: 'Relationship map, web view' })
  await expect(canvas.getByRole('button', { name: 'Noé Laval', exact: true })).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'Aurèle Danz', exact: true })).toBeVisible()
})

test('the sample’s own family is on the family tree', async ({ page }) => {
  // Mara is “daughter of” Elin in the sample. It once said “mother”, a word the tree could not
  // read as a parent, and Family showed “No family yet” beside a panel that said Mother.
  const map = await openMap(page)
  await map.getByRole('radio', { name: 'Family' }).click()
  const tree = map.getByRole('group', { name: 'Family tree. Enter opens a person.' })
  await expect(tree.getByRole('button', { name: 'Elin Vey, generation 1' })).toBeVisible()
  await expect(tree.getByRole('button', { name: 'Mara Vey, generation 2' })).toBeVisible()
  await expect(map).not.toContainText('No family yet')
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the map names itself in the top bar and folds its controls into one row', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/world')
    await page.getByRole('button', { name: 'Show the outline' }).click()
    await page.getByTestId('world-outline').getByRole('link', { name: 'Relationship map' }).click()
    const map = page.getByRole('region', { name: 'Relationship map' })
    // The big title gives its room to the map: the top bar names the page.
    await expect(page.getByTestId('world-place').locator('.name')).toHaveText('Relationship map')
    await expect(map.getByRole('heading', { name: 'Relationship map', level: 1 })).toHaveCSS(
      'width',
      '1px',
    )
    await expect(map.getByText(/2 relationships · as of scene \d+$/)).toBeVisible()

    // One row: views, Find, Options, Add. The options fold under it.
    const bar = page.getByTestId('map-phone-bar')
    await expect(bar.getByRole('radio', { name: 'Web' })).toBeVisible()
    await expect(map.getByRole('button', { name: 'Hide minor characters' })).toBeHidden()
    await bar.getByRole('button', { name: 'Options' }).click()
    await map.getByRole('button', { name: 'Hide minor characters' }).click()
    await expect(bar.getByRole('button', { name: 'Options' })).toHaveClass(/dot/)
    await bar.getByRole('button', { name: 'Find a character' }).click()
    await expect(map.getByPlaceholder('Find a character')).toBeFocused()
    await bar.getByRole('button', { name: 'Add a relationship' }).click()
    await expect(page.getByRole('dialog', { name: 'Add a relationship' })).toBeVisible()
    await page.keyboard.press('Escape')

    // Taps, not clicks.
    await expect(page.getByText('Tap someone to focus them. Double-tap to open.')).toBeVisible()
  })
})
