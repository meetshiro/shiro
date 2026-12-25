import { expect, test, type Page } from '@playwright/test'

// A book's menu on Home changes it without opening it: its title (also by a double-click on it),
// its pen name, its cover's colour, and whether it is pinned to the top.

const menu = (page: Page, title: string) =>
  page.getByRole('button', { name: `Actions for ${title}`, exact: true })
/** A book's card in Projects, the last section on Home. */
const card = (page: Page, title: string) =>
  page
    .locator('.item')
    .filter({ has: page.getByRole('button', { name: `Open ${title}`, exact: true }) })
    .last()
/** The titles in Projects, in their order. */
const titles = (page: Page) => page.locator('.projects .item .title .name').allTextContents()

test('a book is renamed from its menu, and Esc keeps the old title', async ({ page }) => {
  await page.goto('/#/')
  await menu(page, 'The Long Shift').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const field = page.getByRole('textbox', { name: 'New title for The Long Shift' })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('The Long Shift')
  await field.fill('The Night Shift')
  await field.press('Enter')
  await expect(menu(page, 'The Night Shift')).toBeVisible()
  await expect(menu(page, 'The Long Shift')).toHaveCount(0)

  // A double-click on the title renames it in place too; Esc leaves it as it was.
  await card(page, 'The Night Shift').locator('.name').dblclick()
  const again = page.getByRole('textbox', { name: 'New title for The Night Shift' })
  await again.fill('Something else')
  await again.press('Escape')
  await expect(again).toHaveCount(0)
  await expect(menu(page, 'The Night Shift')).toBeVisible()

  // And from the cover's own menu, on a right-click.
  await card(page, 'The Night Shift')
    .getByRole('button', { name: 'Open The Night Shift' })
    .click({ button: 'right' })
  await page.getByTestId('project-context').getByRole('menuitem', { name: 'Rename' }).click()
  const third = page.getByRole('textbox', { name: 'New title for The Night Shift' })
  await expect(third).toBeFocused()
  await third.press('Escape')

  // The book itself has the new title.
  await card(page, 'The Night Shift').getByRole('button', { name: 'Open The Night Shift' }).click()
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await page.goto('/#/')
  await expect(menu(page, 'The Night Shift')).toBeVisible()
})

test('a pinned book comes first in Projects until it is unpinned', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.locator('.projects .item .title .name').first()).toBeVisible()
  const before = await titles(page)
  const last = before[before.length - 1]!
  expect(before[0]).not.toBe(last)
  await menu(page, last).last().click()
  await page.getByRole('menuitem', { name: 'Pin to the top' }).click()
  await expect.poll(() => titles(page).then((t) => t[0])).toBe(last)
  await expect(card(page, last).getByTestId('project-pinned')).toBeVisible()

  await menu(page, last).last().click()
  await page.getByRole('menuitem', { name: 'Unpin' }).click()
  await expect.poll(() => titles(page)).toEqual(before)
  await expect(card(page, last).getByTestId('project-pinned')).toHaveCount(0)
})

test('a cover takes the colour picked for it', async ({ page }) => {
  await page.goto('/#/')
  const cover = card(page, 'The Long Shift').locator('.cover').first()
  const tone = () => cover.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--tone'))
  const was = await tone()
  const pick = was.includes('moss') ? 'Ochre' : 'Moss'
  await menu(page, 'The Long Shift').click()
  await page.getByRole('menuitem', { name: 'Cover colour' }).hover()
  await page.getByRole('menuitemradio', { name: pick }).click()
  await expect.poll(tone).toBe(`var(--label-${pick.toLowerCase()})`)
  // The menu says which colour it has now.
  await menu(page, 'The Long Shift').click()
  await page.getByRole('menuitem', { name: 'Cover colour' }).hover()
  await expect(page.getByRole('menuitemradio', { name: pick })).toHaveAttribute(
    'aria-checked',
    'true',
  )
})

test('a book takes a new pen name from its menu', async ({ page }) => {
  await page.goto('/#/')
  await menu(page, 'The Long Shift').click()
  await page.getByRole('menuitem', { name: 'Author' }).hover()
  await page.getByRole('menuitem', { name: 'New pen name…' }).click()
  const dialog = page.getByRole('dialog', { name: 'A new pen name for The Long Shift' })
  await dialog.getByRole('textbox', { name: 'Name of the new pen name' }).fill('Mara Vell')
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(dialog).toHaveCount(0)

  // The book has it: its menu checks it, and Publish says it.
  await menu(page, 'The Long Shift').click()
  await page.getByRole('menuitem', { name: 'Author' }).hover()
  const mara = page.getByRole('menuitem', { name: 'Mara Vell' })
  await expect(mara.locator('svg')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await card(page, 'The Long Shift').getByRole('button', { name: 'Open The Long Shift' }).click()
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  const id = new URL(page.url()).hash.split('/')[2]
  await page.goto(`/#/p/${id}/publish`)
  await expect(page.getByTestId('publish-pen-select')).toContainText('Mara Vell')
})
