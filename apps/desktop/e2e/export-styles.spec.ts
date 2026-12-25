import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { pickOption } from './select'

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

const exportPage = (page: import('@playwright/test').Page) =>
  page.goto('/#/p/sample/publish?section=export')

test('a style dresses the edition, and changing a shipped one makes the writer’s copy', async ({
  page,
}) => {
  await exportPage(page)
  await page.locator('[data-tab="design"]').click()
  await page.locator('[data-style="fantasy"]').click()
  await expect(page.locator('[data-style="fantasy"]')).toHaveAttribute('aria-checked', 'true')
  // The preview carries the style's fonts.
  const body = page.getByTestId('preview').frameLocator('iframe').locator('body')
  await expect(body).toHaveCSS('font-family', /Alegreya/)
  await expect(
    page.getByTestId('preview').frameLocator('iframe').locator('h1.heading').first(),
  ).toBeVisible()
  // A chapter opening and an element: the first change copies the shipped style.
  await page.locator('[data-opening="band"]').click()
  await expect(page.getByTestId('style-gallery')).toContainText('Fantasy (custom)')
  await expect(page.getByTestId('style-gallery')).toContainText('In the series')
  await page.locator('[data-element="title"]').click()
  await pickOption(page.getByTestId('element-size'), '2.4')
  await expect(page.locator('[data-opening="band"]')).toHaveAttribute('aria-checked', 'true')
})

test('an ebook edition comes out once per store, in one zip', async ({ page }) => {
  await exportPage(page)
  const stores = page.getByTestId('stores')
  await stores.locator('[data-store="kindle"]').check()
  await stores.locator('[data-store="kobo"]').check()
  await expect(page.locator('[data-edition="kdp-ebook"]')).toContainText('Kindle, Kobo')
  const download = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Salt and Silence (Kindle ebook).zip')
  const names = Object.keys(unzipSync(readFileSync(await file.path())))
  expect(names.sort()).toEqual(['Salt and Silence (Kindle).epub', 'Salt and Silence (Kobo).epub'])
})

test('checks before export lead to their fix, and store links live in Details', async ({
  page,
}) => {
  await exportPage(page)
  const checks = page.getByTestId('export-checks')
  await expect(checks).toContainText('Before you export')
  await page.getByTestId('stores').locator('[data-store="apple"]').check()
  const links = checks.locator('[data-check="store-links"]')
  await expect(links).toContainText('No Apple Books link for')
  await links.getByRole('button').click()
  await expect(page).toHaveURL(/section=details/)
  await page.getByTestId('publish-add-store-kindle').click()
  await page.getByTestId('store-link-kindle').fill('https://amzn.example/salt')
  await page.keyboard.press('Enter')
  await page
    .getByRole('navigation', { name: 'Publish' })
    .getByRole('link', { name: 'Export' })
    .click()
  await page
    .getByRole('navigation', { name: 'Publish' })
    .getByRole('link', { name: 'Details' })
    .click()
  await expect(page.getByTestId('store-link-kindle-value')).toHaveText('https://amzn.example/salt')
})

test('editions: make one, rename it, and delete it', async ({ page }) => {
  await exportPage(page)
  await page.getByTestId('new-edition').click()
  await page.getByTestId('new-edition-word').click()
  const edition = page.getByTestId('edition')
  await expect(edition.locator('h2')).toHaveText('New Word document')
  await expect(edition).toContainText('Starts from Manuscript for agents')
  await page.getByTestId('edition-more').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByRole('dialog').locator('input').fill('For my editor')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Save|Rename|OK/ })
    .click()
  await expect(page.getByRole('radio', { name: 'For my editor' })).toBeVisible()
  await page.getByTestId('edition-more').click()
  await page.getByTestId('edition-delete').click()
  await page.getByTestId('confirm').click()
  await expect(page.getByRole('radio', { name: 'For my editor' })).toHaveCount(0)
})

test('a series bible is a series edition, for a reader of a given book', async ({ page }) => {
  await exportPage(page)
  await page.getByTestId('new-edition').click()
  await page.getByTestId('new-edition-bible').click()
  await expect(page.getByTestId('edition').locator('h2')).toContainText('bible')
  await pickOption(page.getByTestId('bible-audience'), 'narrator')
  await pickOption(page.getByTestId('bible-as-of'), '1')
  await pickOption(page.getByTestId('format'), 'html')
  const download = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/bible\.html$/)
  expect(readFileSync(await file.path(), 'utf8')).toContain('Voices and names')
})

test('what to include ticks a chapter half when part of it is left out, and puts it all back', async ({
  page,
}) => {
  await exportPage(page)
  const include = page.getByTestId('include')
  const summary = page.getByTestId('include-summary')
  await expect(summary).toContainText('The whole book')
  // A long outline folds the chapters that go in whole.
  await expect(include.getByRole('checkbox', { name: 'What Joss Kept' })).toHaveCount(0)
  await include.getByRole('button', { name: 'What is in Chapter 3' }).click()
  await include.getByRole('checkbox', { name: 'What Joss Kept' }).uncheck()
  const chapter3 = include.getByRole('checkbox', { name: 'Chapter 3' })
  await expect(chapter3).not.toBeChecked()
  expect(await chapter3.evaluate((x: HTMLInputElement) => x.indeterminate)).toBe(true)
  await expect(summary).toContainText('with 1 left out')
  // Left out whole, a chapter leaves out what is in it; ticking one scene brings back only it.
  const chapter1 = include.getByRole('checkbox', { name: 'Chapter 1' })
  await chapter1.uncheck()
  await include.getByRole('button', { name: 'What is in Chapter 1' }).click()
  await expect(include.getByRole('checkbox', { name: 'Salt Flats' })).not.toBeChecked()
  await expect(include.getByRole('checkbox', { name: 'The Ferry' })).not.toBeChecked()
  await include.getByRole('checkbox', { name: 'Salt Flats' }).check()
  await expect(include.getByRole('checkbox', { name: 'The Ferry' })).not.toBeChecked()
  expect(await chapter1.evaluate((x: HTMLInputElement) => x.indeterminate)).toBe(true)
  await include.getByTestId('include-all').click()
  await expect(summary).toContainText('The whole book')
  await expect(chapter1).toBeChecked()
  await expect(chapter3).toBeChecked()
})

test('the edition’s settings scroll with the page, the tabs staying at the top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  await exportPage(page)
  const notes = page.getByText('Notes and sources')
  await notes.scrollIntoViewIfNeeded()
  await expect(notes).toBeInViewport()
  await expect(page.locator('[data-tab="design"]')).toBeInViewport()
  await page.locator('[data-tab="content"]').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-tab="design"]')).toBeFocused()
  await expect(page.locator('[data-tab="design"]')).toHaveAttribute('aria-selected', 'true')
})
