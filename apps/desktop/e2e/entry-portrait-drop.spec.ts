import { expect, test, type Locator, type Page } from '@playwright/test'

// A file dragged over an entry's page offers two places at once: the portrait (the round slot,
// or the main image) and the page around it. Only the one under the file lights. An image dropped
// on the portrait becomes the main image; one dropped on the page joins the entry's files and
// leaves the portrait empty, until a tile's button makes it the main image.
const SHOTS = process.env.DROP_SHOTS

function seed(page: Page) {
  return page.addInitScript(() => {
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
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}` })
}

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

/** A drag of these files, as the webview hands it to the page. */
function files(page: Page, list: { name: string; type: string }[]) {
  return page.evaluateHandle(
    ({ list, png }) => {
      const dt = new DataTransfer()
      for (const f of list) {
        const body =
          f.type === 'image/png' ? Uint8Array.from(atob(png), (c) => c.charCodeAt(0)) : 'x'
        dt.items.add(new File([body], f.name, { type: f.type }))
      }
      return dt
    },
    { list, png: PNG },
  )
}
type Drag = Awaited<ReturnType<typeof files>>
async function hold(target: Locator, data: Drag) {
  await target.dispatchEvent('dragenter', { dataTransfer: data })
  await target.dispatchEvent('dragover', { dataTransfer: data })
}
async function drop(target: Locator, data: Drag) {
  await hold(target, data)
  await target.dispatchEvent('drop', { dataTransfer: data })
}

/** Joss Tamberlane, a character of the sample World with no picture yet. */
async function joss(page: Page) {
  await seed(page)
  await page.goto('/#/p/sample/world?entry=SAMPLEW002')
  const article = page.locator('article.entry')
  await expect(article.getByTestId('media-slot')).toBeVisible()
  return article
}

test('a file over a character offers its portrait and its page, and lights the one under it', async ({
  page,
}) => {
  const article = await joss(page)
  const slot = article.getByTestId('media-slot')
  const png = await files(page, [{ name: 'joss.png', type: 'image/png' }])

  await hold(article.locator('.title'), png)
  // Both choices read at once: the page's label, and the portrait's beside its slot.
  await expect(article.getByText('Drop to add to Joss Tamberlane')).toBeVisible()
  await expect(page.getByText('Drop to use as Joss Tamberlane’s portrait')).toBeVisible()
  await expect(article.locator('.drop-spot.hot')).toHaveCount(1)
  await expect(slot.locator('.drop-spot.hot')).toHaveCount(0)
  await shot(page, 'en-paper-entry-page.png')

  await hold(slot, png)
  await expect(slot.locator('.drop-spot.hot')).toHaveCount(1)
  await expect(article.locator('.drop-spot.hot')).toHaveCount(1)
  await shot(page, 'en-paper-entry-portrait.png')
})

test('an image dropped on the portrait becomes the main image', async ({ page }) => {
  const article = await joss(page)
  await drop(
    article.getByTestId('media-slot'),
    await files(page, [{ name: 'joss.png', type: 'image/png' }]),
  )
  await expect(article.getByTestId('media-main-image')).toBeVisible()
  await expect(article.getByTestId('media-slot')).toHaveCount(0)
})

test('an image dropped on the page joins its files, and a tile makes it the portrait', async ({
  page,
}) => {
  const article = await joss(page)
  await drop(
    article.locator('.title'),
    await files(page, [{ name: 'sketch.png', type: 'image/png' }]),
  )
  const tile = article.getByTestId('media-file')
  await expect(tile).toHaveCount(1)
  // The page took it as a file: the portrait is still to fill, and still takes a drop.
  await expect(article.getByTestId('media-main')).toHaveCount(0)
  await expect(article.getByTestId('media-slot')).toBeVisible()
  await shot(page, 'en-paper-entry-dropped-on-page.png')

  await tile.hover()
  await article.getByTestId('media-make-main').click()
  await expect(article.getByTestId('media-main-image')).toBeVisible()
  await expect(article.getByTestId('media-file')).toHaveCount(0)
})

test('the portrait turns a PDF away, which the page still takes', async ({ page }) => {
  const article = await joss(page)
  const slot = article.getByTestId('media-slot')
  await hold(slot, await files(page, [{ name: 'letter.pdf', type: 'application/pdf' }]))
  await expect(page.getByText('Only an image can go here')).toBeVisible()
  await expect(slot.locator('.drop-spot.refuse')).toHaveCount(1)
  await expect(article.locator('.drop-spot.hot')).toHaveCount(0)
  await shot(page, 'en-paper-entry-portrait-refused.png')
})

test('an image dropped on a portrait replaces it, the old one kept among the files', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const article = page.locator('article.entry')
  const main = article.getByTestId('media-main')
  await expect(main.locator('img')).toHaveAttribute('alt', 'Main image of Mara Vey')
  await expect(article.getByTestId('media-file')).toHaveCount(2)

  const png = await files(page, [{ name: 'mara new.png', type: 'image/png' }])
  await hold(main, png)
  await expect(page.getByText('Drop to use as Mara Vey’s portrait')).toBeVisible()
  await expect(main.locator('.drop-spot.hot')).toHaveCount(1)
  await shot(page, 'en-paper-entry-replace.png')
  await main.dispatchEvent('drop', { dataTransfer: png })

  await expect(article.getByTestId('media-file')).toHaveCount(3)
  await expect(article.getByTestId('media-file').first()).toHaveAttribute(
    'title',
    'Mara portrait.svg',
  )
})
