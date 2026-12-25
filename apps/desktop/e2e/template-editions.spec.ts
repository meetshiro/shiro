import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// Editions and styles in a book template (docs/templates/README.md, “Editions and styles”): a
// script template brings the edition its book is sent as, and Publish opens on it, its pages the
// industry's; a play also brings a reading edition dressed in the play's own style.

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

/** A book from a template of the Screen and stage shelf, then its Publish › Export. */
async function startAndPublish(page: Page, cover: string) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('The Long Night')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Screen and stage/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator(`[data-cover="${cover}"]`).click()
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/board/)
  await page.goto(page.url().replace(/\/board.*$/, '/publish?section=export'))
}

/** The first page the print preview shows: its width and height, in points. */
async function previewPage(page: Page) {
  const paper = page.getByTestId('preview').locator('.paper:not(.blank)').first()
  await expect(paper).toBeVisible({ timeout: 30_000 })
  await expect(paper).toHaveAttribute('style', /aspect-ratio/)
  return paper.getAttribute('style')
}

test('a TV hour opens Publish on its episode script, on industry pages', async ({ page }) => {
  test.setTimeout(90_000)
  await startAndPublish(page, 'tv-hour')
  const episode = page.locator('[data-edition="episode-script"]')
  await expect(episode).toHaveText(/Episode script/)
  await expect(episode).toHaveAttribute('aria-checked', 'true')
  // The shipped script editions are still there, and nothing of a prose book's.
  await expect(page.locator('[data-edition="final-draft"]')).toBeVisible()
  await expect(page.locator('[data-edition="kdp-ebook"]')).toHaveCount(0)
  await expect(page.getByTestId('edition')).toContainText('Starts from Script PDF')
  // US Letter, as the script is exported: 8.5 by 11 inches.
  expect(await previewPage(page)).toMatch(/aspect-ratio: 612(\.0+)? \/ 792/)
})

test('a full-length play brings a reading edition in its own style', async ({ page }) => {
  test.setTimeout(90_000)
  await startAndPublish(page, 'full-length-play')
  await expect(page.locator('[data-edition="submission-script"]')).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.locator('[data-edition="reading-edition"]').click()
  await expect(page.locator('[data-edition="reading-edition"]')).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.locator('[data-tab="design"]').click()
  const style = page.locator('[data-style="play-text"]')
  await expect(style).toHaveAttribute('aria-checked', 'true')
  await expect(style).toContainText('Play text')
  await expect(page.getByTestId('style-gallery')).toContainText('In this book')
  // An act opens on its title alone.
  await expect(page.locator('[data-opening="title"]')).toHaveAttribute('aria-checked', 'true')
  // A 5.5 by 8.5 inch page.
  expect(await previewPage(page)).toMatch(/aspect-ratio: 396(\.0+)? \/ 612/)
})
