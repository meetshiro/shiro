import { expect, test, type Locator, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'

// Files brought into the open book from Write (docs/specs/2026-11-22-write-new.md): the
// outline's Upload and files dropped on its rows. One scene comes in at once; anything more is
// previewed; a note says what came in, with Open and Undo; what can't come in is said.

test.beforeEach(async ({ page }) => {
  await page.route('**/api.meetshiro.com/**', (r) => r.abort())
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          shiroOpen: false,
          editor: { view: 'scene', viewChosen: true, outline: 'tree' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

/** A Word file: `[level, text]`, level 1 and 2 headings (outline levels 0 and 1), 0 a paragraph. */
function docx(paragraphs: [number, string][]): Buffer {
  const body = paragraphs
    .map(([level, text]) => {
      const pPr = level ? `<w:pPr><w:outlineLvl w:val="${level - 1}"/></w:pPr>` : ''
      return `<w:p>${pPr}<w:r><w:t>${text}</w:t></w:r></w:p>`
    })
    .join('')
  return Buffer.from(
    zipSync({
      'word/document.xml': strToU8(
        `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
      ),
    }),
  )
}

/** Drops files from the computer on a spot, as a drag from the desktop does. */
async function dropFiles(target: Locator, files: { name: string; type: string; text: string }[]) {
  const data = await target.page().evaluateHandle((list) => {
    const dt = new DataTransfer()
    for (const f of list) dt.items.add(new File([f.text], f.name, { type: f.type }))
    return dt
  }, files)
  await target.dispatchEvent('dragover', { dataTransfer: data })
  await target.dispatchEvent('drop', { dataTransfer: data })
}

const tree = (page: Page) => page.getByTestId('outline-tree')
const notices = (page: Page) => page.getByTestId('notices')
const chapters = async (page: Page) =>
  (await tree(page).getByTestId('outline-chapter').allInnerTexts()).map((s) => s.trim())
const names = async (page: Page, chapter: string) =>
  (
    await tree(page).getByRole('region', { name: chapter }).locator('a[data-scene]').allInnerTexts()
  ).map((s) => s.trim())

test('a text file of one scene comes in at once, after the scene open', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  await page.getByTestId('outline-upload-files-input').setInputFiles({
    name: 'Rain.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Rain on the deck, and nothing else.'),
  })
  await expect(notices(page)).toContainText('Rain.txt added: 1 scene.')
  await expect(page.getByTestId('upload-preview')).toHaveCount(0)
  await expect.poll(() => names(page, 'Chapter 1')).toEqual(['Salt Flats', 'Rain', 'The Ferry'])
})

test('a Word file of chapters is previewed, comes in after the chapter, and Undo takes it out', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  const before = await chapters(page)
  await page.getByTestId('outline-upload-files-input').setInputFiles({
    name: 'Draft.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx([
      [1, 'The Crossing'],
      [2, 'Dawn'],
      [0, 'The ferry left at dawn.'],
      [2, 'Noon'],
      [0, 'By noon the coast was gone.'],
      [1, 'Landfall'],
      [2, 'Harbour'],
      [0, 'Gulls, then rope, then the quay.'],
    ]),
  })
  const preview = page.getByTestId('upload-preview')
  await expect(preview).toBeVisible()
  await expect(page.getByTestId('upload-counts')).toHaveText('2 chapters, 3 scenes, 17 words')
  await expect(page.getByTestId('upload-where')).toHaveText('Where it goes: After Chapter 1')
  await page.getByTestId('upload-add').click()
  await expect(preview).toBeHidden()
  await expect(notices(page)).toContainText('Draft.docx added: 2 chapters and 3 scenes.')
  // The book's own chapters after them are named by their place again: Chapter 2 is Chapter 4.
  await expect
    .poll(() => chapters(page))
    .toEqual(['Chapter 1', 'The Crossing', 'Landfall', 'Chapter 4', 'Chapter 5', 'Chapter 6'])
  await notices(page).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => chapters(page)).toEqual(before)
})

test('a file dropped on a scene comes in after it; a PDF is turned away with a word of why', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  const ferry = tree(page).locator('a[data-scene]', { hasText: 'The Ferry' })
  await dropFiles(ferry, [
    { name: 'Wake.md', type: 'text/markdown', text: 'The wake closed behind them.' },
    { name: 'Chart.pdf', type: 'application/pdf', text: '%PDF-1.4' },
  ])
  await expect(notices(page)).toContainText('Chart.pdf is a PDF. PDFs go in Research')
  await expect(notices(page)).toContainText('Wake.md added: 1 scene.')
  await expect.poll(() => names(page, 'Chapter 1')).toEqual(['Salt Flats', 'The Ferry', 'Wake'])
})

test('a heading named Dedication becomes the dedication page, its switch on by default', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  await page.getByTestId('outline-upload-files-input').setInputFiles({
    name: 'Front.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx([
      [1, 'Dedication'],
      [0, 'For the ferrymen.'],
      [1, 'Crossing'],
      [0, 'The ferry left at dawn.'],
    ]),
  })
  await expect(page.getByTestId('upload-page-dedication')).toBeChecked()
  await page.getByTestId('upload-add').click()
  await expect(notices(page)).toContainText('Front.docx added: 1 chapter, 1 scene and 1 page.')
  await expect(page.getByTestId('outline-pages-front')).toContainText('Dedication')
  await expect.poll(() => chapters(page)).toContain('Crossing')
})

test('an OpenDocument file comes in by its headings', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  const content = `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:h text:outline-level="1">Landfall</text:h><text:h text:outline-level="2">Quay</text:h><text:p>Rope, then the quay.</text:p><text:h text:outline-level="2">Inn</text:h><text:p>A fire, at last.</text:p></office:text></office:body></office:document-content>`
  await page.getByTestId('outline-upload-files-input').setInputFiles({
    name: 'Landfall.odt',
    mimeType: 'application/vnd.oasis.opendocument.text',
    buffer: Buffer.from(zipSync({ 'content.xml': strToU8(content) })),
  })
  await expect(page.getByTestId('upload-counts')).toHaveText('1 chapter, 2 scenes, 8 words')
  await page.getByTestId('upload-add').click()
  await expect.poll(() => names(page, 'Landfall')).toEqual(['Quay', 'Inn'])
})

test('an image alone is a full-page illustration; Move to World pictures makes it a picture', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  await page.getByTestId('outline-upload-files-input').setInputFiles({
    name: 'Harbour at dawn.png',
    mimeType: 'image/png',
    buffer: png,
  })
  await expect(notices(page)).toContainText(
    'Harbour at dawn.png added as a full-page illustration.',
  )
  await expect
    .poll(() => names(page, 'Chapter 1'))
    .toEqual(['Salt Flats', 'Harbour at dawn', 'The Ferry'])
  await notices(page).getByRole('button', { name: 'Move to World pictures' }).click()
  await expect.poll(() => names(page, 'Chapter 1')).toEqual(['Salt Flats', 'The Ferry'])
  await expect(notices(page)).toContainText('1 image went to Pictures in World.')
})

test('a whole book uploaded into another is offered as a new book, read in Home’s import', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree(page)).toBeVisible()
  const book: [number, string][] = []
  for (let i = 1; i <= 21; i++) book.push([1, `Chapter ${i}`], [0, `Scene ${i} of the long book.`])
  await page.getByTestId('outline-upload-files-input').setInputFiles({
    name: 'Novel.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(book),
  })
  await expect(page.getByTestId('upload-whole-book')).toContainText('Is this a whole book?')
  await page.getByRole('button', { name: 'Make it a new book instead' }).click()
  await expect(page.getByTestId('import-counts')).toContainText('21 chapters')
})
