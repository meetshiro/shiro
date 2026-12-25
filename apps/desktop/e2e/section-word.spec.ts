import { expect, test } from '@playwright/test'
import { pickOption } from './select'

// A book whose scenes are sections (non-fiction, or Settings › Book › Names) says "section"
// wherever the interface says "scene": the Board, Write's drawer and menus, the palette.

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

test('a book of sections says section everywhere, and scene again once switched back', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('button', { name: 'Suggest scenes' })).toBeVisible()

  await page.goto('/#/p/sample/publish?section=book')
  await pickOption(page.getByTestId('book-scene-word'), 'section')

  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('button', { name: 'Suggest sections' })).toBeVisible()
  await expect(page.getByText('Section', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Scene', { exact: true })).toHaveCount(0)

  await page.goto('/#/p/sample/publish?section=book')
  await pickOption(page.getByTestId('book-scene-word'), '')
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('button', { name: 'Suggest scenes' })).toBeVisible()
})
