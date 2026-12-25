import { expect, test, type Page } from '@playwright/test'

// A Carnet (docs/specs/2026-12-06-carnet.md): made from its door on the new project page, it opens
// on its outline, its only lens; its pages are written in Write's editor, saved as typed, and a
// link to a page that does not exist yet makes it.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

async function newCarnet(page: Page, name: string) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill(name)
  await titlePage.getByRole('radio', { name: /A Carnet/ }).click()
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/world/)
}

test('a Carnet opens on its outline, with one page to begin', async ({ page }) => {
  await newCarnet(page, 'Garden')
  // One lens: no switcher between lenses.
  await expect(page.getByRole('link', { name: /^Write/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /^Board/ })).toHaveCount(0)
  await page.getByRole('link', { name: 'Welcome', exact: true }).first().click()
  const text = page.getByTestId('page-text').locator('.ProseMirror')
  await expect(text).toContainText('This is your Carnet')
})

test('a page is written in Write’s editor and saved as typed', async ({ page }) => {
  await newCarnet(page, 'Journal')
  await page.getByRole('link', { name: 'Welcome', exact: true }).first().click()
  const text = page.getByTestId('page-text').locator('.ProseMirror')
  await expect(text).toContainText('This is your Carnet')
  await text.click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('A line of my own.')
  // Saved: another page and back shows it from the file.
  await page.goto(page.url().replace(/\?.*$/, ''))
  await page.getByRole('link', { name: 'Welcome', exact: true }).first().click()
  await expect(page.getByTestId('page-text').locator('.ProseMirror')).toContainText(
    'A line of my own.',
  )
})

test('a link to a page that does not exist yet makes it', async ({ page }) => {
  await newCarnet(page, 'Notes')
  await page.getByRole('link', { name: 'Welcome', exact: true }).first().click()
  const text = page.getByTestId('page-text').locator('.ProseMirror')
  await expect(text).toContainText('This is your Carnet')
  await text.click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('See [[Seeds]] ')
  await page.keyboard.press('Escape')
  const link = text.locator('.wikilink.missing', { hasText: 'Seeds' })
  await expect(link).toBeVisible()
  await link.click({ modifiers: ['ControlOrMeta'] })
  await expect(page).toHaveURL(/entry=/)
  await expect(page.getByRole('link', { name: 'Seeds', exact: true }).first()).toBeVisible()
})
