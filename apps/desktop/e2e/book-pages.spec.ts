import { expect, test, type Page } from '@playwright/test'
import { lastLook } from './setupScreens'

// The book's pages before and after the story (docs/write/book-pages.md): a book made from a
// template starts with the pages its kind has, in the outline's Front and Back groups; a page the
// writer writes opens in the whole book's text, a page Shiro makes shows its leaf; a page switched
// off waits greyed until opened; New › Book page adds one where it usually goes. A blank book keeps
// only its title page.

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
          editor: { view: 'book', viewChosen: true, outline: 'tree' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

/** A romance from the shelf, set up with its defaults, open in Write. */
async function romance(page: Page, name: string) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill(name)
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage).toHaveAttribute('data-step', 'setup')
  await lastLook(titlePage)
  await expect(titlePage).toHaveAttribute('data-step', 'review')
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/board/)
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  await expect(page.getByTestId('book-title-page')).toBeVisible()
}

const front = (page: Page) => page.getByTestId('outline-pages-front')
const back = (page: Page) => page.getByTestId('outline-pages-back')
const row = (page: Page, side: 'front' | 'back', name: string) =>
  (side === 'front' ? front(page) : back(page))
    .getByTestId('outline-page')
    .filter({ hasText: name })

test('a romance starts with its pages before and after the story', async ({ page }) => {
  test.setTimeout(60_000)
  await romance(page, 'Sugar Rush')
  // Front: the title page, then its pages in print order; the content note waits, greyed.
  await expect(front(page).getByTestId('outline-title-page')).toBeVisible()
  await expect(front(page).getByTestId('outline-page')).toHaveText([
    'Copyright',
    'Content note',
    'Dedication',
    'Epigraph',
    'Contents',
  ])
  await expect(row(page, 'front', 'Content note')).toHaveClass(/off/)
  await expect(row(page, 'front', 'Copyright')).toHaveClass(/made/)
  // Back starts folded, saying how many pages it holds.
  await expect(back(page).getByTestId('outline-page')).toHaveCount(0)
  await expect(back(page).locator('.count')).toHaveText('5')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-outline.png` })

  // A made page shows its leaf in the whole book.
  await row(page, 'front', 'Copyright').click()
  const leaf = page.locator('[data-testid="book-leaf"].copyright')
  await expect(leaf).toBeInViewport()
  await expect(row(page, 'front', 'Copyright')).toHaveClass(/on/)

  // The dedication is written in the text, and it is Details' dedication too.
  await row(page, 'front', 'Dedication').click()
  await expect(page.locator('section.matter-page[data-page="dedication"]')).toBeVisible()
  await page.locator('section.matter-page[data-page="dedication"] .scene-text p').first().click()
  await page.keyboard.type('For M., who read every draft.')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-dedication.png` })

  // Opening a page that waits puts it in the book.
  await row(page, 'front', 'Content note').click()
  await expect(row(page, 'front', 'Content note')).not.toHaveClass(/off/)
  await expect(page.locator('section.matter-page[data-page="content-note"]')).toBeInViewport()

  // Back unfolds: acknowledgements, then what Shiro makes.
  const unfold = back(page).getByTestId('outline-pages-fold-back')
  if ((await unfold.getAttribute('aria-expanded')) === 'false') await unfold.click()
  await expect(back(page).getByTestId('outline-page')).toHaveText([
    'Acknowledgements',
    'About the author',
    'Also by',
    'Next book',
    'Newsletter',
  ])

  // New › After the story › Afterword: before the acknowledgements, as books have it.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-pages-back').click()
  await page.getByTestId('outline-new-page-afterword').click()
  await expect(back(page).getByTestId('outline-page').first()).toHaveText('Afterword')
  await expect(page.locator('section.matter-page[data-page="afterword"]')).toBeVisible()
  if (SHOTS) {
    await page.locator('section.matter-page[data-page="afterword"]').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${SHOTS}/en-paper-3-back.png` })
  }

  // Details shows the dedication written in Write.
  await page.goto(page.url().replace(/\/write.*$/, '/publish?section=details'))
  await expect(
    page.getByRole('button', { name: 'Dedication: For M., who read every draft.' }),
  ).toBeVisible()
})

test('a blank book has only its title page, and gets pages from New', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByTestId('book-title-page')).toBeVisible()
  await expect(page.getByTestId('outline-title-page')).toBeVisible()
  await expect(page.getByTestId('outline-page')).toHaveCount(0)
  await expect(back(page)).toHaveCount(0)
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-pages-back').click()
  await page.getByTestId('outline-new-page-acknowledgements').click()
  await expect(back(page)).toBeVisible()
  // The page added opens, so Back unfolds to show it.
  await expect(row(page, 'back', 'Acknowledgements')).toBeVisible()
})

test('a page removed goes to the trash with Undo, from its menu or with Delete', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-pages-back').click()
  await page.getByTestId('outline-new-page-acknowledgements').click()
  const thanks = row(page, 'back', 'Acknowledgements')
  await expect(thanks).toBeVisible()

  await thanks.click({ button: 'right' })
  await page.getByTestId('menu-page-remove').click()
  await expect(page.getByTestId('outline-page')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(thanks).toBeVisible()

  await thanks.focus()
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('outline-page')).toHaveCount(0)
})

test('a cover, once added, is the first row and the whole book’s first leaf', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=cover')
  // A cover drawn here: a dusk sky with a sun, as an image file.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 600
    const g = c.getContext('2d')!
    const sky = g.createLinearGradient(0, 0, 0, 600)
    sky.addColorStop(0, '#2f4a5c')
    sky.addColorStop(1, '#d98b5f')
    g.fillStyle = sky
    g.fillRect(0, 0, 400, 600)
    g.fillStyle = '#f4d9a6'
    g.beginPath()
    g.arc(200, 380, 70, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#fff'
    g.font = '48px serif'
    g.textAlign = 'center'
    g.fillText('Low Water', 200, 120)
    return c.toDataURL('image/png').split(',')[1]!
  })
  await page.getByTestId('cover-input').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.locator('.cover-tile img')).toBeVisible()
  await page.goto('/#/p/sample/write')
  const cover = page.getByTestId('outline-cover')
  await expect(cover).toBeVisible()
  await expect(cover.locator('img')).toBeVisible()
  // Above the title page.
  const a = (await cover.boundingBox())!
  const b = (await page.getByTestId('outline-title-page').boundingBox())!
  expect(a.y).toBeLessThan(b.y)
  await cover.click()
  await expect(page.getByTestId('book-cover-leaf').locator('img')).toBeInViewport()
  await expect(cover).toHaveClass(/on/)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-4-cover.png` })
})
