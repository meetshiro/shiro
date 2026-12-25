import { expect, test, type Page } from '@playwright/test'
import { newInWorld } from './worldNew'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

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

/** A small PDF, one page per text, in Helvetica. */
function pdf(pages: string[]): Buffer {
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  for (const [i, text] of pages.entries()) {
    const stream = `BT /F1 18 Tf 24 120 Td (${text}) Tj ET`
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 240] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    )
  }
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const at of offsets) out += `${String(at).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

const entry = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

/** Selects the words of a PDF page's text layer, as a drag across them does. */
async function selectOn(page: Page, words: string) {
  const span = page.getByTestId('source-pdf').locator('.textLayer span', { hasText: words }).first()
  const box = (await span.boundingBox())!
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
}

test('a source takes a PDF, its highlights cite the page, and Research lists them', async ({
  page,
}) => {
  await page.goto('/#/p/long-shift/research')
  // Research opens on its home: the source is opened from the outline.
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'At Day’s Close' })
    .click()
  const source = entry(page, 'At Day’s Close')
  await source.getByTestId('source-pdf-file').setInputFiles({
    name: 'Ekirch.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['Sleep came in two parts', 'The first sleep ended near midnight']),
  })
  await expect(source.getByTestId('source-open-pdf')).toBeVisible()
  const offset = source.getByRole('textbox', { name: 'PDF page 1 is page' })
  await offset.fill('300')
  await offset.press('Enter')
  await source.getByTestId('source-open-pdf').click()

  await expect(page).toHaveURL(/\/write/)
  const pane = page.getByTestId('beside-pane')
  await expect(pane).toContainText('Source · PDF')
  await expect(pane.locator('.textLayer span', { hasText: 'first sleep' })).toBeVisible()

  const text = page.getByRole('textbox', { name: 'Text of Night Work' })
  await text.click()
  await page.keyboard.press(`${mod}+End`)

  // A selection brings the toolbar; a colour keeps it as a highlight.
  await selectOn(page, 'first sleep')
  await page.getByTestId('pdf-toolbar').getByTestId('pdf-highlight-evidence').click()
  const mark = pane.getByTestId('pdf-mark')
  await expect(mark).toHaveCount(1)
  await expect(mark.first()).toHaveClass(/hl-evidence/)

  // The highlight opens a card: a note, and Cite puts its page in the text.
  await mark.first().click()
  const card = page.getByTestId('pdf-mark-card')
  await expect(card).toContainText('p. 301')
  await card.getByTestId('pdf-mark-note').fill('The waking hour')
  await card.getByTestId('pdf-mark-cite').click()
  await expect(text).toContainText('[@ekirch2005, p. 301]')
  // The caret is after it, nothing selected: the next words would not take its place.
  expect(await page.evaluate(() => getSelection()?.isCollapsed)).toBe(true)

  // With the pen on, a selection is a highlight at once, in the colour picked.
  await page.keyboard.press('Escape')
  await pane.getByTestId('pdf-pen').click()
  await pane.getByRole('radio', { name: 'Idea' }).click()
  await selectOn(page, 'two parts')
  await expect(mark).toHaveCount(2)
  await expect(page.getByTestId('pdf-toolbar')).toHaveCount(0)

  // Research lists both after the one the source had, with their colours and the note.
  await page.goto('/#/p/long-shift/research')
  const listed = entry(page, 'At Day’s Close').getByTestId('source-highlight')
  await expect(listed).toHaveCount(3)
  await expect(listed.filter({ hasText: 'The waking hour' })).toHaveCount(1)
  await expect(listed.filter({ hasText: 'The waking hour' })).toHaveClass(/rule-evidence/)
  await entry(page, 'At Day’s Close').getByRole('radio', { name: 'Idea' }).click()
  await expect(listed).toHaveCount(1)
  await expect(listed.first().locator('textarea').first()).toHaveValue(/two parts/)
})

test('a PDF on a Research board becomes a source that owns it', async ({ page }) => {
  await page.goto('/#/p/long-shift/research')
  await newInWorld(page, 'Media board')
  const board = page.getByRole('region', { name: 'New board' })
  await board.locator('input[type=file]').setInputFiles({
    name: 'Night watchmen.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['Watchmen called the hours']),
  })
  await board.getByTestId('media-make-source').click()
  await expect(board.getByRole('status')).toHaveText('Made the source “Night watchmen”.')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Night watchmen' })
    .click()
  await expect(entry(page, 'Night watchmen').getByTestId('source-open-pdf')).toBeVisible()
})
