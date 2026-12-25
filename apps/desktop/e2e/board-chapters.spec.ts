import { expect, test } from '@playwright/test'

// A chapter's heading on the Board (docs/board, "Chapters"): its name typed in place from a
// double-click or its menu, its ⋯ and right-click menu, and Move to trash with Undo.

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

const column = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('listitem', { name, exact: true })

test('a chapter is renamed in place from a double-click or its ⋯ menu', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const third = column(page, 'Chapter 3')
  await expect(third).toBeVisible()

  // From the ⋯ menu: Rename types the name in the heading.
  await third.getByTestId('column-title').hover()
  await third.getByTestId('column-more').click()
  const menu = page.getByTestId('column-more-menu')
  await expect(menu.getByTestId('menu-trash-chapter')).toBeVisible()
  await menu.getByTestId('menu-rename').click()
  const input = third.getByTestId('column-name-input')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('Chapter 3')
  await input.fill('Chapter 3 The Tap')
  await input.press('Enter')

  // A name that starts with "Chapter 3" says its number: no number before it.
  const tap = column(page, 'Chapter 3 The Tap')
  await expect(tap.getByTestId('column-title')).toHaveText('Chapter 3 The Tap')
  await expect(tap.getByTestId('column-number')).toHaveCount(0)

  // A double-click on the name; Escape puts the name back.
  const second = column(page, 'Chapter 2')
  await second.getByTestId('column-title').dblclick()
  await second.getByTestId('column-name-input').fill('Nope')
  await second.getByTestId('column-name-input').press('Escape')
  await expect(second.getByTestId('column-title')).toHaveText('Chapter 2')

  // A name of the writer's own: the number comes before it.
  await second.getByTestId('column-title').dblclick()
  await second.getByTestId('column-name-input').fill('The Harbour')
  await second.getByTestId('column-name-input').press('Enter')
  const harbour = column(page, 'The Harbour')
  await expect(harbour.getByTestId('column-number')).toHaveText('2')

  // Rename from the right-click menu types in the heading too.
  const first = column(page, 'Chapter 1')
  await first.getByTestId('column-title').click({ button: 'right' })
  await page.getByTestId('column-menu').getByTestId('menu-rename').click()
  await expect(first.getByTestId('column-name-input')).toBeFocused()
  await first.getByTestId('column-name-input').press('Escape')
  await expect(first.getByTestId('column-title')).toHaveText('Chapter 1')
})

test('a chapter goes to the trash from its right-click menu, and Undo brings it back', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  const fourth = column(page, 'Chapter 4')
  await expect(fourth).toBeVisible()
  const cards = await fourth.locator('[data-scene]').count()
  expect(cards).toBeGreaterThan(0)

  await fourth.getByTestId('column-title').click({ button: 'right' })
  await page.getByTestId('column-menu').getByTestId('menu-trash-chapter').click()
  await expect(column(page, 'Chapter 4')).toHaveCount(0)

  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(column(page, 'Chapter 4')).toBeVisible()
  await expect(column(page, 'Chapter 4').locator('[data-scene]')).toHaveCount(cards)
})
