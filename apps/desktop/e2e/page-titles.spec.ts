import { expect, test } from '@playwright/test'

// The window's title says where the writer is, in the app's language, and always ends "- Shiro".

const seed =
  (locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  async ({ page }: { page: import('@playwright/test').Page }) => {
    await page.route('**/api.meetshiro.com/**', (r) => r.abort())
    await page.addInitScript((l) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem('shiro.ui', JSON.stringify({ locale: l, theme: 'paper' }))
        sessionStorage.setItem('seeded', '1')
      }
    }, locale)
  }

test.describe('in English', () => {
  test.beforeEach(seed('en'))

  test('Home, a book’s lenses and You each name the page', async ({ page }) => {
    await page.goto('/#/')
    await expect(page).toHaveTitle('Home - Shiro')

    await page.goto('/#/p/sample/write')
    await expect(page).toHaveTitle(/^.+ · Write - Shiro$/)
    const book = (await page.title()).replace(/ · Write - Shiro$/, '')
    expect(book.length).toBeGreaterThan(0)

    await page.goto('/#/p/sample/board')
    await expect(page).toHaveTitle(`${book} · Board - Shiro`)
    await page.goto('/#/p/sample/publish')
    await expect(page).toHaveTitle(`${book} · Publish - Shiro`)

    await page.goto('/#/settings/appearance')
    await expect(page).toHaveTitle('Appearance · You - Shiro')
    await page.goto('/#/settings/shortcuts')
    await expect(page).toHaveTitle('Shortcuts · You - Shiro')
  })
})

test.describe('in French', () => {
  test.beforeEach(seed('fr'))

  test('the titles follow the app’s language', async ({ page }) => {
    await page.goto('/#/')
    await expect(page).toHaveTitle('Accueil - Shiro')
    await page.goto('/#/p/sample/write')
    await expect(page).toHaveTitle(/^.+ · Écrire - Shiro$/)
    await page.goto('/#/settings/appearance')
    await expect(page).toHaveTitle(/^.+ · Vous - Shiro$/)
  })
})
