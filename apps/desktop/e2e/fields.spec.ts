import { expect, test, type Page } from '@playwright/test'
import { fieldsFilter, filterBy, pickField, showField } from './board'
import { pickOption } from './select'

// Scene keywords and the project's own scene fields (docs/fields): defined from the Board, set in
// Scene details, shown in List columns and on cards, and used by the Board's filters.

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

async function addFields(page: Page) {
  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  await expect(dialog.getByRole('heading', { name: 'Fields' })).toBeVisible()
  // Shiro's own details are listed with the project's fields, in their categories.
  await expect(dialog.locator('[data-group="story"] [data-detail="pov"]')).toBeVisible()
  await dialog.getByRole('button', { name: 'New field' }).click()
  await dialog.getByRole('textbox', { name: 'New field' }).fill('Tension')
  await pickOption(dialog.getByRole('combobox', { name: 'Type' }), 'rating')
  await dialog.getByRole('button', { name: 'Add field' }).click()
  await expect(dialog.locator('[data-field="tension"]')).toBeVisible()
  await dialog.getByRole('button', { name: 'New field' }).click()
  await dialog.getByRole('textbox', { name: 'New field' }).fill('Outcome')
  await pickOption(dialog.getByRole('combobox', { name: 'Type' }), 'list')
  await dialog.getByRole('button', { name: 'Add field' }).click()
  const choice = dialog.getByRole('textbox', { name: 'New choice for Outcome' })
  await choice.fill('Yes, but')
  await choice.press('Enter')
  await expect(dialog.getByRole('textbox', { name: 'Name of Yes, but' })).toBeVisible()
  await choice.fill('No, and')
  await choice.press('Enter')
  await expect(dialog.getByRole('textbox', { name: 'Name of No, and' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()
}

test('fields and keywords are set on a scene and shown in List, on cards and in filters', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await addFields(page)
  await expect(page.getByRole('columnheader', { name: 'Tension' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Outcome' })).toBeVisible()

  // Details open in the panel beside the Board, and each is saved as it changes.
  await page.getByRole('button', { name: 'Edit details' }).first().click()
  const details = page.getByTestId('scene-details')
  await showField(details, 'keywords')
  const keywords = details.getByRole('combobox', { name: 'Keywords' })
  await keywords.fill('Storm')
  await keywords.press('Enter')
  await keywords.fill('Letters,')
  await expect(details.getByTestId('scene-keywords')).toContainText('Letters')
  await details.locator('[data-keyword="Letters"]').hover()
  await details.getByRole('button', { name: 'Remove Letters' }).click()
  await expect(details.getByTestId('scene-keywords')).not.toContainText('Letters')
  // Leaving the box keeps what was typed in it.
  await keywords.fill('Ferry')
  await keywords.press('Tab')
  await expect(details.getByTestId('scene-keywords')).toContainText('Ferry')
  // Empty fields wait as chips under their group: choosing one shows its row.
  await expect(details.getByRole('combobox', { name: 'Tension' })).toHaveCount(0)
  await showField(details, 'field:tension')
  await pickOption(details.getByRole('combobox', { name: 'Tension' }), '8')
  await showField(details, 'field:outcome')
  await pickOption(details.getByRole('combobox', { name: 'Outcome' }), 'No, and')

  const table = page.getByRole('grid')
  const first = table.locator('[data-scene]').first()
  await expect(first.locator('[data-cell="tension"] [role="meter"]')).toHaveAttribute(
    'aria-valuenow',
    '8',
  )
  await expect(first.locator('[data-cell="outcome"]')).toHaveText('No, and')
  await expect(first).toContainText('Storm')
  await expect(first).toContainText('Ferry')
  await expect(first).not.toContainText('Letters')

  // Cards show keywords, and the rating since ratings show on cards by default: a field keyed
  // tension as the card's tension meter (docs/board).
  await page.getByRole('radio', { name: 'Cards' }).click()
  const tags = page.getByTestId('card-tags')
  await expect(tags).toHaveCount(1)
  await expect(tags).toContainText('Storm')
  await expect(tags).not.toContainText('Tension')
  await expect(tags).not.toContainText('Outcome')
  await expect(page.getByTestId('card-tension')).toHaveAttribute('aria-valuenow', '8')

  // The keyword filter, then a field range.
  const all = await page.locator('[data-scene]').count()
  const keywordMenu = await filterBy(page, 'keyword')
  // Letters joined the project's list as soon as it was typed, though no scene has it now.
  await expect(keywordMenu.getByRole('menuitemcheckbox')).toHaveText(['Storm', 'Letters', 'Ferry'])
  await keywordMenu.getByRole('menuitemcheckbox', { name: 'Storm' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-scene]')).toHaveCount(1)
  await (await filterBy(page, 'keyword')).getByRole('menuitemcheckbox', { name: 'Storm' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-scene]')).toHaveCount(all)

  await fieldsFilter(page)
  await pickOption(page.getByRole('combobox', { name: 'Tension, at least' }), '5')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-filter="menu"]')).toContainText('1')
  await expect(page.locator('[data-scene]')).toHaveCount(1)
  await fieldsFilter(page)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-scene]')).toHaveCount(all)
})

test('renaming a keyword or a choice changes every scene, deleting a field asks first', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await addFields(page)
  const table = page.getByRole('grid')
  for (const i of [0, 1]) {
    await page.getByRole('button', { name: 'Edit details' }).nth(i).click()
    const details = page.getByTestId('scene-details')
    await showField(details, 'keywords')
    const keywords = details.getByRole('combobox', { name: 'Keywords' })
    await keywords.fill('storm')
    await keywords.press('Enter')
    await expect(details.getByTestId('scene-keywords')).toContainText(/storm/i)
    await showField(details, 'field:outcome')
    await pickOption(details.getByRole('combobox', { name: 'Outcome' }), 'Yes, but')
    await expect(table.locator('[data-scene]').nth(i).locator('[data-cell="outcome"]')).toHaveText(
      'Yes, but',
    )
  }

  await (await filterBy(page, 'keyword')).locator('[data-edit="keyword"]').click()
  // Edit keywords opens Fields on Keywords, whose options are the project's keywords.
  const kw = page.getByTestId('edit-fields')
  const kwOptions = kw.getByTestId('property-options')
  // The second scene took the project's spelling of the keyword the first one added.
  await expect(kwOptions.locator('li')).toHaveCount(1)
  const name = kwOptions.getByRole('textbox', { name: 'Name of storm' })
  await name.fill('Tempest')
  await page.keyboard.press('Enter')
  await expect(kwOptions.locator('[data-option="Tempest"]')).toBeVisible()
  await kw.getByRole('button', { name: 'Done' }).click()
  await expect(table.locator('td.kws', { hasText: 'Tempest' })).toHaveCount(2)

  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  await pickField(dialog, 'outcome')
  const choice = dialog.getByRole('textbox', { name: 'Name of Yes, but' })
  await choice.fill('Yes, and')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('textbox', { name: 'Name of Yes, and' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete Outcome' }).click()
  const ask = page.getByRole('alertdialog', { name: 'Delete “Outcome”' })
  await expect(ask).toContainText('2 scenes have a value for Outcome')
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(table.locator('[data-cell="outcome"]', { hasText: 'Yes, and' })).toHaveCount(2)

  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  await pickField(dialog, 'outcome')
  await dialog.getByRole('button', { name: 'Delete Outcome' }).click()
  await ask.getByRole('button', { name: 'Delete' }).click()
  await expect(dialog.locator('[data-field="outcome"]')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('columnheader', { name: 'Outcome' })).toHaveCount(0)
})

test('Shiro’s details are renamed, moved, hidden and chosen for cards like the project’s', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await page.getByRole('button', { name: 'Edit details' }).first().click()
  const details = page.getByTestId('scene-details')
  // No count of filled details; empty ones wait out of sight until the group is pointed at.
  await expect(details.getByTestId('group-story')).not.toContainText('filled')
  await page.mouse.move(0, 0)
  await expect(details.getByTestId('add-frame')).toBeHidden()
  await details.locator('[data-group="story"]').hover()
  await expect(details.getByTestId('add-frame')).toBeVisible()

  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  // A new category, then Point of view renamed and moved into it, and Frame hidden.
  await dialog.getByRole('button', { name: 'New category' }).click()
  const catName = dialog.getByRole('textbox', { name: 'Category name' })
  await expect(catName).toBeFocused()
  await catName.fill('Voice')
  await catName.press('Enter')
  const pov = await pickField(dialog, 'pov')
  const name = pov.getByRole('textbox', { name: 'Name of Point of view' })
  await name.fill('Narrator')
  await name.press('Enter')
  await expect(pov.getByRole('button', { name: 'Reset name' })).toBeVisible()
  await pickOption(pov.getByRole('combobox', { name: 'Category' }), 'Voice')
  await expect(dialog.locator('[data-detail="pov"]')).toContainText('Narrator')
  const frame = await pickField(dialog, 'frame')
  await frame.getByRole('switch', { name: 'Show in Scene details' }).click()
  await expect(frame.getByRole('switch', { name: 'Show in Scene details' })).toHaveAttribute(
    'aria-checked',
    'false',
  )
  // With the keyboard, Alt+Up moves a detail.
  const target = dialog.locator('[data-detail="target"] .pick')
  await target.click()
  await target.press('Alt+ArrowUp')
  await target.press('Alt+ArrowUp')
  await expect(dialog.locator('[data-group="writing"] [data-detail]').first()).toHaveAttribute(
    'data-detail',
    'target',
  )
  await dialog.getByRole('button', { name: 'Done' }).click()

  await details.locator('[data-group="group-1"]').hover()
  await expect(details.locator('[data-group="group-1"]')).toContainText('Voice')
  await expect(details.locator('[data-group="group-1"]')).toContainText('Narrator')
  await expect(details.getByTestId('add-frame')).toHaveCount(0)

  // The Board's Cards menu takes the synopsis off every card.
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(page.locator('.card .synopsis').first()).toBeVisible()
  await page.getByTestId('cards-menu').click()
  await page.locator('[data-card="synopsis"]').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.card .synopsis')).toHaveCount(0)
})

test('a scene can have its own format, a screenplay scene in a novel', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await page.getByRole('button', { name: 'Edit details' }).first().click()
  const details = page.getByTestId('scene-details')
  // Format waits as a chip of Writing: the scene is the book's format until given its own.
  await details.locator('[data-group="writing"]').hover()
  await details.getByTestId('add-format').click()
  const row = details.getByTestId('scene-format')
  await expect(row).toContainText('As the book: Prose')
  await pickOption(row.getByRole('combobox'), 'screenplay')
  await expect(row).toContainText('Written in Fountain')
  // Back to the book's: the note goes.
  await pickOption(row.getByRole('combobox'), { index: 0 })
  await expect(row).not.toContainText('Fountain')
})

test('a keyword chip shows its pen and × on hover, and the pen renames and recolours it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  const table = page.getByRole('grid')
  for (const i of [0, 1]) {
    await page.getByRole('button', { name: 'Edit details' }).nth(i).click()
    const details = page.getByTestId('scene-details')
    await showField(details, 'keywords')
    const keywords = details.getByRole('combobox', { name: 'Keywords' })
    await keywords.fill('Storm')
    await keywords.press('Enter')
    await expect(details.getByTestId('scene-keywords')).toContainText('Storm')
  }
  const details = page.getByTestId('scene-details')
  const chip = details.locator('[data-keyword="Storm"]')
  const pen = chip.getByRole('button', { name: 'Edit Storm' })
  const x = chip.getByRole('button', { name: 'Remove Storm' })
  // At rest the chip is just its name.
  const acts = chip.locator('.kw-acts')
  await page.mouse.move(0, 0)
  await expect(acts).toHaveCSS('opacity', '0')
  await chip.hover()
  await expect(acts).toHaveCSS('opacity', '1')
  await expect(x).toBeVisible()

  await pen.click()
  const card = page.getByTestId('keyword-card')
  await card.getByRole('radio', { name: 'Plum' }).click()
  await expect(card.getByRole('radio', { name: 'Plum' })).toHaveAttribute('aria-checked', 'true')
  const name = card.getByRole('textbox', { name: 'Name' })
  await name.fill('Tempest')
  await name.press('Enter')
  await expect(card).toBeHidden()
  // Every scene with it follows, with its new colour.
  await expect(details.locator('[data-keyword="Tempest"]')).toHaveAttribute('style', /--label-plum/)
  await expect(table.locator('td.kws', { hasText: 'Tempest' })).toHaveCount(2)
})

test('Fields changes a type, sets a default, edits options and chooses what cards show', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  // Tabs carry their kind's icon; the cross closes like Done.
  await expect(dialog.getByTestId('properties-tab-character').locator('svg')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'New field' }).click()
  await dialog.getByRole('textbox', { name: 'New field' }).fill('Mood')
  await dialog.getByRole('button', { name: 'Add field' }).click()
  const mood = await pickField(dialog, 'mood')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()

  // Two scenes get a mood as text.
  for (const [i, m] of [
    [0, 'Calm'],
    [1, 'Dread'],
  ] as const) {
    await page.getByRole('button', { name: 'Edit details' }).nth(i).click()
    const details = page.getByTestId('scene-details')
    await showField(details, 'field:mood')
    const box = details.getByRole('textbox', { name: 'Mood' })
    await box.fill(m)
    await box.press('Tab')
  }

  // Text → Tags: it asks first, then every value becomes an option.
  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  await pickField(dialog, 'mood')
  await pickOption(mood.getByRole('combobox', { name: 'Type' }), 'tags')
  const ask = page.getByRole('alertdialog', { name: 'Make Mood Tags?' })
  await expect(ask).toContainText('2 files have a value. They are converted, nothing is lost.')
  await ask.getByRole('button', { name: 'Change type' }).click()
  await expect(ask).toBeHidden()
  const opts = mood.getByTestId('property-options')
  await expect(opts.locator('li')).toHaveCount(2)
  await expect(opts.locator('[data-option="Calm"]')).toContainText('1')
  // Options start without a colour; one can be given.
  await opts.getByRole('button', { name: 'Dread: no colour' }).click()
  await page.getByRole('menuitemradio', { name: 'Plum' }).click()
  await expect(opts.getByRole('button', { name: 'Colour of Dread: Plum' })).toBeVisible()
  // New scenes start calm.
  await mood.getByTestId('field-default').getByRole('button', { name: 'Calm' }).click()
  await expect(
    mood.getByTestId('field-default').getByRole('button', { name: 'Calm' }),
  ).toHaveAttribute('aria-pressed', 'true')
  // Shown on the board.
  const onBoard = mood.getByRole('switch', { name: /Show on the board/ })
  await expect(onBoard).toHaveAttribute('aria-checked', 'false')
  await onBoard.click()
  await expect(onBoard).toHaveAttribute('aria-checked', 'true')
  // Status has its options here too, and can be taken off the cards.
  const status = await pickField(dialog, 'status')
  await expect(status.getByTestId('property-options').locator('li')).toHaveCount(4)
  await status.getByRole('switch', { name: /Show on the board/ }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()

  const table = page.getByRole('grid')
  await expect(table.locator('[data-cell="mood"]').first()).toHaveText('Calm')
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(page.locator('.card', { hasText: 'Mood: Dread' })).toHaveCount(1)
  await expect(
    page.getByTestId('card-meta').filter({ hasText: /To do|First draft|Revised|Final/ }),
  ).toHaveCount(0)

  // A new scene starts with the default.
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  await column.getByRole('button', { name: 'New scene in Chapter 2' }).click()
  await page.getByTestId('scene-composer').fill('The quiet pier')
  await page.getByTestId('scene-composer').press('Enter')
  await page.getByTestId('scene-composer').press('Escape')
  await expect(page.locator('.card', { hasText: 'The quiet pier' })).toContainText('Mood: Calm')
})
