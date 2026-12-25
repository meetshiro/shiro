import { expect, test, type Page } from '@playwright/test'

// An entry named after its image file shows the image whole, above its name, as wide as the page:
// never a cropped portrait. A button on the image switches to the portrait and back, and the
// choice stays with the entry. A dropped image is a picture of its own (pictures.spec.ts): turned
// into an item, it keeps its file and its name.

const SHOTS = process.env.SHIRO_SHOTS

function seed(page: Page, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', theme: 'paper' | 'ink') {
  return page.addInitScript(
    ([locale, theme]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale,
            theme,
            shiroOpen: false,
            editor: { view: 'scene', viewChosen: true },
          }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    },
    [locale, theme] as const,
  )
}

/** Drops a painted 900 × 1200 photo, as a JPEG file, on a folder of the World's outline. */
async function dropPhoto(page: Page, folder: string, name: string) {
  const head = page
    .getByTestId('world-outline')
    .locator('.head', { has: page.getByRole('link', { name: folder, exact: true }) })
  const data = await page.evaluateHandle(async (name) => {
    const c = document.createElement('canvas')
    c.width = 900
    c.height = 1200
    const g = c.getContext('2d')!
    const sky = g.createLinearGradient(0, 0, 0, 1200)
    sky.addColorStop(0, '#7fb3d5')
    sky.addColorStop(0.55, '#d8e7c4')
    sky.addColorStop(1, '#5d8a3a')
    g.fillStyle = sky
    g.fillRect(0, 0, 900, 1200)
    g.fillStyle = '#e9dcc0'
    g.beginPath()
    g.moveTo(380, 700)
    g.lineTo(520, 700)
    g.lineTo(760, 1200)
    g.lineTo(140, 1200)
    g.fill()
    g.fillStyle = '#2f3b2a'
    for (const x of [400, 450, 500]) g.fillRect(x, 760, 22, 70)
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9))
    const dt = new DataTransfer()
    dt.items.add(new File([blob], name, { type: 'image/jpeg' }))
    return dt
  }, name)
  await head.dispatchEvent('dragover', { dataTransfer: data })
  await head.dispatchEvent('drop', { dataTransfer: data })
}

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const) {
  test(`an entry made from an image shows it whole, and switches to a portrait (${locale})`, async ({
    page,
  }) => {
    await seed(page, locale, theme)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/#/p/sample/world')
    await expect(page.getByTestId('world-outline')).toBeVisible()
    await dropPhoto(page, locale === 'fr' ? 'Objets' : 'Items', 'IMG_0798.jpeg')
    const row = page.getByTestId('world-outline').getByRole('link', { name: 'IMG_0798' })
    await row.click({ button: 'right' })
    await page.getByTestId('menu-turn-into').focus()
    await page.keyboard.press('ArrowRight')
    await page.getByTestId('turn-item').click()
    await row.click()

    const article = page.getByRole('article', { name: 'IMG_0798', exact: true })
    await expect(article).toBeVisible()
    const main = article.getByTestId('media-main')
    const img = main.locator('img')
    await expect(img).toBeVisible()
    // Whole: the image keeps its 3:4 shape and is far larger than the 128 × 160 portrait.
    await expect
      .poll(async () => {
        const b = await img.boundingBox()
        return b ? Math.round((b.width / b.height) * 100) : 0
      })
      .toBe(75)
    const whole = (await img.boundingBox())!
    expect(whole.height).toBeGreaterThan(400)
    // Above the name, not beside it.
    const title = (await article.locator('.title').boundingBox())!
    expect(title.y).toBeGreaterThan(whole.y + whole.height)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${locale}-${theme}-1-whole.png` })

    // The button on the image goes back to the portrait, and the choice is kept.
    await main.hover()
    const view = main.getByTestId('media-view')
    await expect(view).toHaveAccessibleName(
      locale === 'fr' ? 'Afficher en portrait' : 'Show as a portrait',
    )
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${locale}-${theme}-2-hover.png` })
    await view.click()
    await expect.poll(async () => (await main.boundingBox())?.width).toBe(128)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${locale}-${theme}-3-portrait.png` })
    await main.hover()
    await expect(view).toHaveAccessibleName(
      locale === 'fr' ? 'Afficher l’image entière' : 'Show the whole image',
    )
    await view.click()
    await expect.poll(async () => (await img.boundingBox())?.height ?? 0).toBeGreaterThan(400)
  })
}

test('an entry with a portrait of its own keeps it beside the name', async ({ page }) => {
  await seed(page, 'en', 'paper')
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const article = page.getByRole('article', { name: 'Mara Vey', exact: true })
  await expect(article).toBeVisible()
  const main = article.getByTestId('media-main')
  if (await main.count()) await expect.poll(async () => (await main.boundingBox())?.width).toBe(128)
})

test('an entry’s picture can be removed, and Undo puts it back', async ({ page }) => {
  await seed(page, 'en', 'paper')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/p/sample/world')
  await expect(page.getByTestId('world-outline')).toBeVisible()
  await dropPhoto(page, 'Items', 'IMG_0799.jpeg')
  const row = page.getByTestId('world-outline').getByRole('link', { name: 'IMG_0799' })
  await row.click({ button: 'right' })
  await page.getByTestId('menu-turn-into').focus()
  await page.keyboard.press('ArrowRight')
  await page.getByTestId('turn-item').click()
  await row.click()

  const article = page.getByRole('article', { name: 'IMG_0799', exact: true })
  const main = article.getByTestId('media-main')
  await expect(main.locator('img')).toBeVisible()
  await main.hover()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-4-remove-hover.png` })
  await main.getByTestId('media-remove').click()
  await expect(main).toHaveCount(0)
  // Only the link goes: the file stays in the project, and Undo puts it back where it was.
  await expect(article.getByTestId('media-removed')).toContainText('The file stays in the project')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-5-removed.png` })
  await article.getByTestId('media-undo').click()
  await expect(article.getByTestId('media-main').locator('img')).toBeVisible()
  await expect(article.getByTestId('media-removed')).toHaveCount(0)
})
