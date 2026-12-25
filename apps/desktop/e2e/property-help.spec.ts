import { expect, test, type Locator, type Page } from '@playwright/test'
import { fieldsFilter } from './board'
import { openDrawer } from './drawer'
import { pickOption } from './select'

// A property's help (docs/fields): a question mark beside its name, shown on the row pointed at,
// opens what the property is for. Shiro's own properties keep Shiro's words; the writer's own
// properties take the help the writer gives them in Fields, and show it in Scene details, on the
// Board list's column and in the Notebook.

const SHOTS = process.env.SHOTS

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

const opacity = (l: Locator) => l.evaluate((el) => Number(getComputedStyle(el).opacity))
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test('Shiro’s own property shows its question mark on the row pointed at, and its help', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await openDrawer(page)
  const row = page.locator('[data-detail="inBook"]')
  const dot = row.getByTestId('property-help')
  await expect(dot).toHaveAttribute('aria-label', 'About In the book')
  await expect.poll(() => opacity(dot)).toBe(0)
  await shot(page, 'en-paper-1-rest')
  await row.hover()
  await expect.poll(() => opacity(dot)).toBe(1)
  await dot.hover()
  const tip = page.getByTestId('tooltip')
  await expect(tip).toContainText('In the book')
  await expect(tip).toContainText('Whether the scene is part of the book')
  await shot(page, 'en-paper-2-hover-dot')
  // A click opens it at once and keeps it; a click elsewhere closes it.
  await page.mouse.move(0, 0)
  await expect(tip).toBeHidden()
  await dot.click()
  await expect(tip).toBeVisible()
  await page.mouse.click(5, 300)
  await expect(tip).toBeHidden()
  // From the keyboard too, and a screen reader hears the help with the button.
  await dot.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(tip).toBeVisible()
  await expect(dot).toHaveAccessibleDescription(/Whether the scene is part of the book/)
})

test('a property of the writer’s own takes help in Fields and shows it everywhere', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  // Shiro's own keep Shiro's words, read only.
  await dialog.locator('[data-detail="inBook"]').click()
  await expect(dialog.getByTestId('builtin-help')).toContainText('Whether the scene')
  await expect(dialog.getByTestId('field-help').locator('textarea')).toHaveCount(0)
  await shot(page, 'en-paper-3-fields-builtin')
  await dialog.getByRole('button', { name: 'New field' }).click()
  await dialog.getByRole('textbox', { name: 'New field' }).fill('Tension')
  await pickOption(dialog.getByRole('combobox', { name: 'Type' }), 'rating')
  await dialog.getByTestId('new-field-help').fill('How tight the scene feels, from 1 to 5.')
  await dialog.getByRole('button', { name: 'Add field' }).click()
  await expect(dialog.locator('[data-field="tension"]')).toBeVisible()
  await dialog.getByRole('button', { name: 'New field' }).click()
  await dialog.getByRole('textbox', { name: 'New field' }).fill('Clue planted')
  await pickOption(dialog.getByRole('combobox', { name: 'Type' }), 'checkbox')
  await dialog.getByRole('button', { name: 'Add field' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()

  // The Board list's column.
  const head = page.getByRole('columnheader', { name: /Tension/ })
  await head.hover()
  const colDot = head.getByTestId('property-help')
  await expect.poll(() => opacity(colDot)).toBe(1)
  await colDot.hover()
  await expect(page.getByTestId('tooltip')).toContainText('How tight the scene feels')
  await shot(page, 'en-paper-4-list-column')
  // No help, no question mark.
  await expect(
    page.getByRole('columnheader', { name: /Clue planted/ }).getByTestId('property-help'),
  ).toHaveCount(0)

  // Scene details.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await openDrawer(page)
  // An empty property waits in its category's tray until it is opened.
  const add = page.getByTestId('add-field:tension')
  await page.locator('.group', { has: add }).hover()
  await add.click()
  const row = page.locator('[data-detail="field:tension"]')
  await row.hover()
  await row.getByTestId('property-help').hover()
  await expect(page.getByTestId('tooltip')).toContainText('How tight the scene feels')
  await shot(page, 'en-paper-5-drawer-own')
  await expect(
    page.locator('[data-detail="field:clue_planted"]').getByTestId('property-help'),
  ).toHaveCount(0)
})
