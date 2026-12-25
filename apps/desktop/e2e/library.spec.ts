import { expect, test } from '@playwright/test'

// Search across projects from Home (docs/search/projects.md 4).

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

test('Home searches every book and opens a result at the words', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.getByRole('button', { name: 'Open Salt and Silence' }).first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('Mara')
  // Titles come first; the row under them takes the words to every book.
  await page.getByRole('option', { name: 'Search every book for “Mara”' }).click()
  const sheet = page.getByRole('dialog', { name: 'Every book' })
  await expect(sheet.getByTestId('library-query')).toHaveValue('Mara')
  const results = sheet.getByTestId('library-results')
  // Each book that names her, and the series' World, searched once.
  await expect(results.getByRole('heading', { name: /Salt and Silence/ })).toBeVisible()
  await expect(results.getByRole('heading', { name: /The Drowned Bell/ })).toBeVisible()
  await expect(results.getByRole('heading', { name: /The Tide Keepers/ })).toBeVisible()
  await expect(sheet.getByTestId('library-status')).toContainText(/Searched \d+ books\./)

  // A narrower query, then the result in the text opens its book at those words.
  await sheet.getByTestId('library-query').fill('Mara heard the bell')
  const bell = results.getByRole('heading', { name: /The Drowned Bell/ })
  await expect(bell).toBeVisible()
  await expect(results.getByRole('heading', { name: /Salt and Silence/ })).toHaveCount(0)
  await results.getByTestId('library-hit').first().click()
  await expect(sheet).toHaveCount(0)
  // Lit where the result showed them: her name is a World mention, so the light is in two parts.
  const spot = page.locator('.ProseMirror .search-spot')
  await expect(spot).toHaveText(['Mara', ' heard the bell'])
})

test('a filter keeps one kind: the World entries that name her', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.getByRole('button', { name: 'Open Salt and Silence' }).first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('Search every book')
  await page.getByRole('option', { name: 'Search every book', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Every book' })
  await sheet.getByRole('combobox', { name: 'Kind' }).click()
  await page.getByRole('option', { name: 'World and Research' }).click()
  await sheet.getByTestId('library-query').fill('Mara Vey')
  const results = sheet.getByTestId('library-results')
  await expect(results.getByRole('heading', { name: /The Tide Keepers/ })).toBeVisible()
  await expect(results.getByRole('heading', { name: /Salt and Silence/ })).toHaveCount(0)
  await results.getByTestId('library-hit').first().click()
  await expect(page).toHaveURL(/\/world\?entry=/)
})

test('Unfinished lists what is left in each book, with no model', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.getByRole('button', { name: 'Open Salt and Silence' }).first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('unfinished')
  await page.getByRole('option', { name: 'What is unfinished' }).click()
  const sheet = page.getByRole('dialog', { name: 'Every book' })
  await expect(sheet.getByRole('tab', { name: 'Unfinished' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  const list = sheet.getByTestId('library-unfinished')
  const salt = list.locator('li').filter({ hasText: 'Salt and Silence' }).first()
  await expect(salt).toContainText(/scenes? not final/)
  await salt.getByRole('button', { name: 'Open Salt and Silence' }).click()
  await expect(page).toHaveURL(/\/board/)
})
