import { expect, test, type Page } from '@playwright/test'

// Pictures (docs/world/pictures.md, picks 1A 2A 3A 4A 5A 6C 7A 8A): an image dropped into World is
// a picture of its own, kept in Pictures with a thumbnail in the outline. Its page shows it whole on
// a mat with a caption, its name, what's in it, notes, where it is used, and a file line; a click
// opens the viewer. Use as… makes it a character's portrait.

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

/** Drops painted 1200 × 900 JPEG photos on a folder of the World's outline. */
async function dropPhotos(page: Page, folder: string, names: string[]) {
  const head = page
    .getByTestId('world-outline')
    .locator('.head', { has: page.getByRole('link', { name: folder, exact: true }) })
  const data = await page.evaluateHandle(async (names) => {
    const dt = new DataTransfer()
    for (const [i, name] of names.entries()) {
      const c = document.createElement('canvas')
      c.width = 1200
      c.height = 900
      const g = c.getContext('2d')!
      g.fillStyle = '#cbb79c'
      g.fillRect(0, 0, 1200, 900)
      const sky = g.createLinearGradient(0, 120, 0, 780)
      sky.addColorStop(0, i ? '#e8c9a0' : '#cfdce6')
      sky.addColorStop(1, i ? '#7a4a2a' : '#3e6b2f')
      g.save()
      g.translate(600, 450)
      g.rotate(-0.1)
      g.fillStyle = '#efe9dc'
      g.fillRect(-420, -330, 840, 660)
      g.fillStyle = sky
      g.fillRect(-400, -310, 800, 620)
      g.fillStyle = '#2e3a46'
      g.font = '56px Georgia'
      g.textAlign = 'center'
      g.fillText(i ? 'LE PORT' : 'LES PRAIRIES', 0, -200)
      g.restore()
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9))
      dt.items.add(new File([blob], name, { type: 'image/jpeg' }))
    }
    return dt
  }, names)
  await head.dispatchEvent('dragover', { dataTransfer: data })
  await head.dispatchEvent('drop', { dataTransfer: data })
}

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const) {
  test(`a dropped image is a picture with a page of its own (${locale})`, async ({ page }) => {
    const fr = locale === 'fr'
    await seed(page, locale, theme)
    await page.goto('/#/p/sample/world')
    await expect(page.getByTestId('world-outline')).toBeVisible()
    await dropPhotos(page, fr ? 'Objets' : 'Items', ['IMG_0798.jpeg', 'IMG_0811.jpeg'])

    // Kept in Pictures, whatever folder it was dropped on, with a thumbnail before its name.
    const pictures = page
      .getByTestId('world-outline')
      .getByRole('region', { name: fr ? 'Images' : 'Pictures', exact: true })
    const row = pictures.getByRole('link', { name: 'IMG_0798' })
    await expect(row).toBeVisible()
    await expect(row.locator('img')).toBeVisible()
    await row.click()

    const article = page.getByTestId('picture-page')
    await expect(article).toBeVisible()
    await expect(article).toContainText(fr ? 'Image' : 'Picture')
    await expect(
      article.getByRole('button', { name: fr ? 'Ajouter un champ' : 'Add a field' }),
    ).toHaveCount(0)
    await expect(article.getByTestId('media-slot')).toHaveCount(0)
    // The file line: its name, type, size in pixels and on disk.
    await expect(article.getByTestId('picture-file')).toContainText('IMG_0798.jpeg')
    await expect(article.getByTestId('picture-file')).toContainText(/JPEG\s*·\s*1200 × 900/)

    // A caption under the picture, and notes.
    const caption = article.getByRole('textbox', { name: fr ? 'Légende' : 'Caption' })
    await caption.fill(
      fr ? 'Le livre qu’Inès lit sur le ferry.' : 'The book Inès reads on the ferry.',
    )
    await caption.blur()
    await article
      .getByRole('textbox', { name: fr ? 'Ce qu’on y voit' : 'What’s in it' })
      .fill(
        fr
          ? 'Un livre de poche usé posé sur une chaise en osier.'
          : 'A worn paperback on a wicker seat.',
      )
    await article
      .getByRole('textbox', { name: fr ? 'Nom' : 'Name' })
      .fill(fr ? 'Livre de poche sur la chaise' : 'Paperback on the wicker chair')
    await page.keyboard.press('Tab')
    await expect(
      pictures.getByRole('link', {
        name: fr ? 'Livre de poche sur la chaise' : 'Paperback on the wicker chair',
      }),
    ).toBeVisible()

    // Use as… the portrait of a character: it shows under Used as, and on the character.
    await article.getByTestId('picture-use-as').click()
    await page.getByTestId('use-portrait').click()
    const pick = page.getByTestId('entry-pick')
    await pick.getByRole('textbox').fill('Mara')
    await page.keyboard.press('Enter')
    await expect(article.getByTestId('picture-uses')).toContainText(
      fr ? 'Portrait de Mara Vey' : 'Portrait of Mara Vey',
    )
    await expect(article.getByTestId('picture-file')).toContainText(/(KB|Ko)/)
    if (SHOTS) {
      await page.mouse.move(0, 0)
      await page.screenshot({ path: `${SHOTS}/${locale}-${theme}-1-page.png` })
    }

    // The viewer: over the app, steps to the other picture, closes with Esc.
    await article.getByTestId('picture-image').click()
    const viewer = page.getByTestId('image-viewer')
    await expect(viewer).toBeVisible()
    await expect(viewer).toContainText(fr ? '2 sur 2 dans Images' : '2 of 2 in Pictures')
    await expect(viewer).toContainText(
      fr ? 'Le livre qu’Inès lit sur le ferry.' : 'The book Inès reads on the ferry.',
    )
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${locale}-${theme}-2-viewer.png` })
    await page.keyboard.press('ArrowRight')
    await expect(viewer).toContainText(fr ? '1 sur 2 dans Images' : '1 of 2 in Pictures')
    await expect(viewer).toContainText('IMG_0811')
    await viewer.getByTestId('viewer-zoom').click()
    await expect(viewer.getByTestId('viewer-zoom')).toHaveText('100%')
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)

    // The ⋯ menu: file actions, and Turn into.
    await article.getByTestId('picture-menu').click()
    await expect(page.getByTestId('picture-replace')).toBeVisible()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${locale}-${theme}-3-menu.png` })
    await page.keyboard.press('Escape')

    // On the character, the picture is the portrait; a click opens the viewer there too.
    await article
      .getByTestId('picture-uses')
      .getByRole('button', { name: /Mara Vey/ })
      .first()
      .click()
    const mara = page.getByRole('article', { name: 'Mara Vey', exact: true })
    await expect(mara.getByTestId('media-main-image')).toBeVisible()
    await mara.getByTestId('media-main-image').click()
    await expect(page.getByTestId('image-viewer')).toBeVisible()
    await page.keyboard.press('Escape')
  })
}
