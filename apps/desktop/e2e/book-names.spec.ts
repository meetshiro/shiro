import { expect, test } from '@playwright/test'
import { pickOption } from './select'

// Settings › Book: whether chapters are connected or independent, and what chapters and scenes
// are called. Shiro's own chapter names ("Chapter 2") take the book's word.

test.beforeEach(async ({ page }) => {
  await page.route('**/api.meetshiro.com/**', (r) => r.abort())
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('independent chapters become stories, and the Names row can call them otherwise', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish?section=book')
  const hint = page.getByTestId('book-names-hint')
  await expect(hint).toHaveText(
    'Shiro numbers the chapters it names: Chapter 1, Chapter 2. The names you give stay.',
  )
  await page.getByRole('radio', { name: 'Independent' }).click()
  await expect(hint).toContainText('Story 1, Story 2')
  await expect(page.getByTestId('book-chapter-word')).toContainText('Automatic: Stories')

  await page.goto('/#/p/sample/board')
  await expect(page.getByText('Story 1', { exact: true })).toBeVisible()
  await expect(page.getByText('Chapter 1', { exact: true })).toHaveCount(0)

  await page.goto('/#/p/sample/publish?section=book')
  await pickOption(page.getByTestId('book-chapter-word'), 'poem')
  await expect(hint).toContainText('Poem 1, Poem 2')
  await pickOption(page.getByTestId('book-scene-word'), 'section')
  await page.goto('/#/p/sample/board')
  await expect(page.getByText('Poem 1', { exact: true })).toBeVisible()

  // Back to connected chapters with the automatic word: chapters again.
  await page.goto('/#/p/sample/publish?section=book')
  await pickOption(page.getByTestId('book-chapter-word'), '')
  await page.getByRole('radio', { name: 'Connected' }).click()
  await expect(hint).toContainText('Chapter 1, Chapter 2')

  // A word of the writer's own: Shiro's chapters take it, numbered.
  await pickOption(page.getByTestId('book-chapter-word'), 'own')
  const own = page.getByTestId('book-chapter-own')
  await expect(own).toBeFocused()
  await own.fill('Lesson')
  await own.press('Enter')
  await expect(hint).toContainText('Lesson 1, Lesson 2')
  await page.goto('/#/p/sample/board')
  await expect(page.getByText('Lesson 1', { exact: true })).toBeVisible()
  await page.goto('/#/p/sample/publish?section=book')
  await expect(page.getByTestId('book-chapter-own')).toHaveValue('Lesson')
  await pickOption(page.getByTestId('book-chapter-word'), '')
  await expect(page.getByTestId('book-chapter-own')).toHaveCount(0)
  await expect(hint).toContainText('Chapter 1, Chapter 2')
})
