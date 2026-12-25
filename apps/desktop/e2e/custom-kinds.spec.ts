import { expect, test } from '@playwright/test'
import { fieldsFilter } from './board'
import { newInWorld } from './worldNew'

// Kinds of the writer's own (docs/book, "The Notebook"): made on purpose from New, kept as files,
// their entries in a folder named after them, with a Fields tab each that can remove them.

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

test('a kind of the writer’s own: made from New, its properties, then removed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/p/sample/world')
  const outline = page.getByTestId('world-outline')
  await expect(outline).toBeVisible()

  await newInWorld(page, 'New kind…')
  await page.getByRole('textbox', { name: 'Kind name' }).fill('Ships')
  await page.getByRole('textbox', { name: 'Kind name' }).press('Enter')
  // Its first entry opens, of that kind, in a folder named after it.
  await expect(page.locator('.kind-line')).toContainText('Ships')
  await expect(outline.getByRole('region', { name: 'Ships', exact: true })).toBeVisible()

  // New now offers it beside Shiro's kinds.
  await page.getByTestId('world-new').click()
  await page.getByTestId('world-new-search').fill('Ships')
  await expect(page.getByTestId('new-kind-ships')).toBeVisible()
  await page.keyboard.press('Escape')

  // A field of its own, from its tab in Fields.
  await page.goto('/#/p/sample/board')
  const filter = await fieldsFilter(page)
  await filter.getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  await dialog.getByTestId('properties-tab-kind-ships').click()
  await dialog.getByTestId('new-property-name').fill('Home port')
  await dialog.getByRole('button', { name: 'Add' }).click()
  await expect(dialog.locator('[data-kind="ships"] [data-field="home_port"]')).toBeVisible()

  // Its entries show it, with the properties every entry has.
  await dialog.getByRole('button', { name: 'Done' }).click()
  await page.goto('/#/p/sample/world')
  await outline
    .getByRole('region', { name: 'Ships', exact: true })
    .locator('[data-entry]')
    .first()
    .click()
  await expect(
    page.getByTestId('entry-properties').locator('[data-field="home_port"]'),
  ).toBeVisible()

  // Removing the kind takes its tab away; its entries stay.
  await page.goto('/#/p/sample/board')
  await (await fieldsFilter(page)).getByRole('button', { name: 'Edit fields' }).click()
  await dialog.getByTestId('properties-tab-kind-ships').click()
  await dialog.getByTestId('remove-custom-kind').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove kind' }).click()
  await expect(dialog.getByTestId('properties-tab-kind-ships')).toHaveCount(0)
})
