import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

// Images in the manuscript: inserted from this device, a media board, or pasted; given alt text,
// a caption, a width and a placement beside the image; kept in the scene's Markdown and the
// project's assets; carried into the EPUB.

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

// A 4 × 3 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGPY4GAARww4OQANdg2BKuj5GAAAAABJRU5ErkJggg==',
  'base64',
)

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })

test('an image from this device gets alt text, a caption, a width and a placement', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/image')
  await expect(page.getByRole('option', { name: /^Image/ })).toBeVisible()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Insert an image' })
  await expect(dialog).toBeVisible()
  await dialog
    .getByTestId('image-file')
    .setInputFiles({ name: 'Low tide.png', mimeType: 'image/png', buffer: PNG })
  await expect(dialog).toBeHidden()

  // The image is in the text, and opened for its alt text.
  const figure = text(page).locator('figure.manuscript-image')
  await expect(figure).toHaveCount(1)
  await expect(figure.locator('img')).toHaveAttribute('src', /^blob:/)
  const popover = page.getByRole('dialog', { name: 'Image' })
  await expect(popover.getByRole('textbox', { name: 'Alt text' })).toBeFocused()
  await expect(popover).toContainText('Without alt text')
  await page.keyboard.type('The salt flats at low tide')
  await popover.getByRole('textbox', { name: 'Caption' }).fill('Low tide, 1911')
  await popover.getByRole('radio', { name: /Medium/ }).check({ force: true })
  await popover.getByRole('radio', { name: 'Page of its own' }).check({ force: true })
  await expect(popover).toContainText('Prints alone on a page')
  await popover.getByRole('button', { name: 'Done' }).click()
  await expect(popover).toBeHidden()
  await expect(figure.locator('img')).toHaveAttribute('alt', 'The salt flats at low tide')
  await expect(figure.locator('figcaption')).toHaveText('Low tide, 1911')
  await expect(figure.locator('.image-badge')).toHaveText('Page of its own')
  await saved(page)

  // Kept in the scene: it comes back when the scene is read again.
  await page.getByRole('link', { name: /^The Harbour, Chapter 3/ }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Harbour')
  await page.getByRole('link', { name: /^Low Tide, Chapter 3/ }).click()
  await expect(figure.locator('img')).toHaveAttribute('alt', 'The salt flats at low tide')
  await figure.click()
  await expect(popover.getByRole('textbox', { name: 'Caption' })).toHaveValue('Low tide, 1911')
  await expect(popover.getByRole('radio', { name: 'Page of its own' })).toBeChecked()

  // Removed from the text, it stays in the project for the next insert.
  await popover.getByRole('button', { name: 'Remove image' }).click()
  await expect(figure).toHaveCount(0)
  await page.keyboard.type('/image')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'low-tide.png' })).toBeVisible()
  await dialog.getByRole('button', { name: 'low-tide.png' }).click()
  await expect(figure).toHaveCount(1)
})

test('a picture from a media board is copied into the book', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/image')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Insert an image' })
  await expect(dialog.getByRole('heading', { name: 'From media boards' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Harbour at dusk' }).first().click()
  await expect(dialog).toBeHidden()
  const figure = text(page).locator('figure.manuscript-image')
  // The board's SVG is kept as a PNG, which every output can carry.
  await expect(figure.locator('img')).toHaveAttribute('src', /^blob:/)
  const popover = page.getByRole('dialog', { name: 'Image' })
  await expect(popover.getByRole('textbox', { name: 'Alt text' })).toHaveValue('Harbour at dusk')
  await page.keyboard.press('Escape')
  await expect(popover).toBeHidden()
  await page.keyboard.type('/image')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'harbour-at-dusk.png' })).toBeVisible()
})

test('a pasted image goes into the text and the EPUB carries it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).click()
  await page.keyboard.press('Control+Home')
  await text(page).evaluate(
    (el, bytes) => {
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }))
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
    },
    [...PNG],
  )
  const popover = page.getByRole('dialog', { name: 'Image' })
  await expect(popover.getByRole('textbox', { name: 'Alt text' })).toBeFocused()
  await page.keyboard.type('A map of the flats')
  await page.keyboard.press('Enter')
  await expect(popover).toBeHidden()
  await expect(text(page).locator('figure.manuscript-image img')).toHaveAttribute(
    'alt',
    'A map of the flats',
  )
  await saved(page)

  await page.goto('/#/p/sample/publish?section=export')
  await expect(page.getByTestId('preview').locator('iframe')).toBeVisible()
  await expect(
    page.getByTestId('preview').frameLocator('iframe').locator('img[alt="A map of the flats"]'),
  ).toHaveAttribute('src', /^data:image\/png;base64,/)
  const download = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const bytes = readFileSync(await (await download).path()).toString('latin1')
  expect(bytes).toContain('OEBPS/images/img1.png')
})

test('a spread shows its print resolution, and the KDP checklist flags it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/image')
  await page.keyboard.press('Enter')
  await page
    .getByTestId('image-file')
    .setInputFiles({ name: 'bay.png', mimeType: 'image/png', buffer: PNG })
  const popover = page.getByRole('dialog', { name: 'Image' })
  // 4 px across a paperback page is far below what print asks for.
  await expect(popover).toContainText('4 × 3 px')
  await expect(popover).toContainText('print asks for 300')
  await popover.getByRole('textbox', { name: 'Alt text' }).fill('The bay')
  await popover.getByRole('radio', { name: 'Two-page spread' }).check({ force: true })
  await expect(popover).toContainText('across two facing pages')
  await expect(popover.getByRole('radio', { name: /Medium/ })).toBeDisabled()
  await popover.getByRole('button', { name: 'Done' }).click()
  const figure = text(page).locator('figure.manuscript-image')
  await expect(figure.locator('.image-badge')).toHaveText('Two-page spread')
  await saved(page)

  await page.goto('/#/p/sample/publish?section=kdp')
  // Print resolution is a print check: it shows on the paperback's tab.
  await page.getByTestId('kdp-format-paperback').click()
  await expect(page.locator('[data-check="images"] .state')).toHaveText('Done')
  await expect(page.locator('[data-check="imageResolution"] .state')).toHaveText('To do')
  await expect(page.locator('[data-check="imageResolution"]')).toContainText('below 300 dpi')
})

test('images pasted from a web page are saved into the book', async ({ page }) => {
  await page.route('https://pictures.example/bay.png', (r) =>
    r.fulfill({
      body: PNG,
      headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' },
    }),
  )
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press('Control+End')
  await text(page).evaluate((el, b64) => {
    const data = new DataTransfer()
    data.setData(
      'text/html',
      `<p>From the archive:</p><img src="https://pictures.example/bay.png" alt="The bay"><img src="data:image/png;base64,${b64}" alt="Inline">`,
    )
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, PNG.toString('base64'))
  const imgs = text(page).locator('figure.manuscript-image img')
  await expect(imgs).toHaveCount(2)
  // Both are copies in the book now, shown from the project's files.
  await expect(imgs.first()).toHaveAttribute('src', /^blob:/)
  await expect(imgs.last()).toHaveAttribute('src', /^blob:/)
  await expect(imgs.first()).toHaveAttribute('alt', 'The bay')
  await saved(page)
  await text(page).locator('p').first().click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' /image')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Insert an image' })
  await expect(dialog.getByRole('button', { name: 'bay.png' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'image.png' })).toBeVisible()
})
