import { expect, test, type Page } from '@playwright/test'

// An entry's cover (docs/world/pictures.md, "Cover"), as on a profile: a wide picture across the
// top of the page, the portrait round over its lower edge for a character, the name beside it.
// Add a cover uploads one; Reposition moves the part that shows and keeps it; Remove takes it off
// with Undo; an image dropped on the cover replaces it.
const SHOTS = process.env.COVER_SHOTS

function seed(page: Page, locale: 'en' | 'fr', theme: 'paper' | 'ink') {
  return page.addInitScript(
    ([locale, theme]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    },
    [locale, theme] as const,
  )
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${SHOTS}/${name}` })
}

/** A painted JPEG, `w` × `h`: a sky over a shore, so the part shown can be seen to move. */
async function painted(page: Page, w: number, h: number) {
  const b64 = await page.evaluate(
    async ([w, h]) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const g = c.getContext('2d')!
      const sky = g.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, '#f2c48d')
      sky.addColorStop(0.5, '#9cc0d6')
      sky.addColorStop(1, '#2f5d73')
      g.fillStyle = sky
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#e9dcc0'
      g.beginPath()
      g.ellipse(w * 0.5, h * 0.72, w * 0.6, h * 0.08, 0, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#fff6e0'
      g.beginPath()
      g.arc(w * 0.72, h * 0.3, Math.min(w, h) * 0.08, 0, Math.PI * 2)
      g.fill()
      return c.toDataURL('image/jpeg', 0.9).split(',')[1]!
    },
    [w, h] as const,
  )
  return Buffer.from(b64, 'base64')
}

/** Picks a file in the next file dialog the page opens, after `open` opens it. */
async function upload(page: Page, open: () => Promise<void>, name: string, data: Buffer) {
  const chooser = page.waitForEvent('filechooser')
  await open()
  await (await chooser).setFiles({ name, mimeType: 'image/jpeg', buffer: data })
}

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const) {
  test(`a character takes a cover over a round portrait (${locale})`, async ({ page }) => {
    const fr = locale === 'fr'
    await seed(page, locale, theme)
    await page.setViewportSize({ width: 1440, height: 900 })
    // Joss Tamberlane, a character of the sample World with no picture yet.
    await page.goto('/#/p/sample/world?entry=SAMPLEW002')
    const article = page.locator('article.entry')
    await expect(article.getByTestId('media-slot')).toBeVisible({ timeout: 30_000 })

    // A portrait, from the slot: round, as a face on a profile.
    await upload(
      page,
      async () => {
        await article.getByTestId('media-slot').click()
        await page.getByRole('menuitem', { name: fr ? 'Importer' : 'Upload' }).click()
      },
      'joss.jpg',
      await painted(page, 600, 800),
    )
    const main = article.getByTestId('media-main')
    await expect(main.locator('img')).toBeVisible()
    await expect(main).toHaveCSS('border-radius', '50%')
    const face = (await main.boundingBox())!
    expect(Math.round(face.width)).toBe(Math.round(face.height))

    // Add a cover shows while the page's head is pointed at.
    const add = article.getByTestId('cover-add')
    await article.locator('.title').hover()
    await expect(add).toBeVisible()
    await shot(page, `${locale}-1-portrait.png`)
    await upload(
      page,
      async () => {
        await add.click()
        await page.getByTestId('cover-upload').click()
      },
      'harbour.jpg',
      await painted(page, 1800, 1200),
    )
    const cover = article.getByTestId('entry-cover')
    const wide = cover.getByTestId('entry-cover-image')
    await expect(wide).toBeVisible()
    await expect(add).toHaveCount(0)
    // The cover is not a file under the name, and the portrait is still Joss's.
    await expect(article.getByTestId('media-file')).toHaveCount(0)
    await expect(main.locator('img')).toBeVisible()
    // The portrait sits over the cover's lower edge, the name beside it, under the cover.
    const band = (await cover.boundingBox())!
    const ring = (await main.boundingBox())!
    expect(band.width).toBeGreaterThan(band.height * 2)
    expect(ring.y).toBeLessThan(band.y + band.height)
    expect(ring.y + ring.height).toBeGreaterThan(band.y + band.height)
    const name = (await article.getByTestId('entry-name').boundingBox())!
    expect(name.y).toBeGreaterThan(band.y + band.height)
    expect(name.x).toBeGreaterThan(ring.x + ring.width)
    await article.locator('.title').hover()
    await shot(page, `${locale}-2-cover.png`)

    // Reposition: the keys move the picture, Done keeps where it is.
    await expect(wide).toHaveCSS('object-position', '50% 50%')
    await cover.hover()
    await cover.getByTestId('cover-reposition').click()
    await expect(cover).toHaveAttribute('role', 'slider')
    await expect(cover).toBeFocused()
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown')
    await expect(cover).toHaveAttribute('aria-valuenow', '40')
    await shot(page, `${locale}-3-reposition.png`)
    await cover.getByTestId('cover-done').click()
    await expect(cover).not.toHaveAttribute('role', 'slider')
    await expect(wide).toHaveCSS('object-position', '50% 40%')
    // Escape puts it back as it was.
    await cover.hover()
    await cover.getByTestId('cover-reposition').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Escape')
    await expect(wide).toHaveCSS('object-position', '50% 40%')

    // A picture dropped on the cover replaces it; the one before stays among the files.
    const data = await page.evaluateHandle(async () => {
      const c = document.createElement('canvas')
      c.width = 1600
      c.height = 600
      const g = c.getContext('2d')!
      g.fillStyle = '#5d8a3a'
      g.fillRect(0, 0, 1600, 600)
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
      const dt = new DataTransfer()
      dt.items.add(new File([blob], 'fields.png', { type: 'image/png' }))
      return dt
    })
    await cover.dispatchEvent('dragenter', { dataTransfer: data })
    await cover.dispatchEvent('dragover', { dataTransfer: data })
    await cover.dispatchEvent('drop', { dataTransfer: data })
    await expect(wide).toHaveAttribute('data-file', /fields/)
    await expect(article.getByTestId('media-file')).toHaveCount(1)
    // A new cover shows from the middle.
    await expect(wide).toHaveCSS('object-position', '50% 50%')

    // Remove takes it off the entry, and Undo brings it back.
    await cover.hover()
    await cover.getByTestId('cover-remove').click()
    await expect(cover).toHaveCount(0)
    await article.getByTestId('media-undo').click()
    await expect(article.getByTestId('entry-cover-image')).toHaveAttribute('data-file', /fields/)

    // One of its images can become the cover from the menu.
    await article.getByTestId('entry-cover').hover()
    await article.getByTestId('cover-change').click()
    await page.getByTestId('cover-from-files').hover()
    await page.getByTestId('cover-pick').first().click()
    await expect(article.getByTestId('entry-cover-image')).toHaveAttribute('data-file', /harbour/)
  })
}

test('a place takes a cover over its framed picture', async ({ page }) => {
  await seed(page, 'en', 'paper')
  await page.setViewportSize({ width: 1440, height: 900 })
  // Port Laurent, a place of the sample World.
  await page.goto('/#/p/sample/world?entry=SAMPLEW010')
  const article = page.locator('article.entry')
  await expect(article.getByTestId('media-slot')).toBeVisible({ timeout: 30_000 })
  await upload(
    page,
    async () => {
      await article.locator('.title').hover()
      await article.getByTestId('cover-add').click()
      await page.getByTestId('cover-upload').click()
    },
    'coast.jpg',
    await painted(page, 1800, 1000),
  )
  await expect(article.getByTestId('entry-cover-image')).toBeVisible()
  // With no picture yet, its slot sits over the cover’s edge.
  const band = (await article.getByTestId('entry-cover').boundingBox())!
  const slot = (await article.getByTestId('media-slot').boundingBox())!
  expect(slot.y).toBeLessThan(band.y + band.height)
  await shot(page, 'place-cover.png')
})
