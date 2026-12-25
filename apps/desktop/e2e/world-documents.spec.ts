import { expect, test, type Locator, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'

// Documents in World and Research: Word, OpenDocument, RTF, text and any other file are taken,
// dropped or uploaded. A document dropped on a folder becomes an entry with its text as notes; on
// an entry it is attached, and opens in the document viewer. A Source reads its document beside
// the text, with highlights, as a clipped page's article.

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

function docx(paragraphs: string[]): Buffer {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('')
  return Buffer.from(
    zipSync({
      'word/document.xml': strToU8(
        `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
      ),
    }),
  )
}

/** Drops files from the computer on a spot, as a drag from the desktop does. */
async function dropFiles(
  target: Locator,
  files: { name: string; type: string; bytes: number[] }[],
) {
  const data = await target.page().evaluateHandle((list) => {
    const dt = new DataTransfer()
    for (const f of list)
      dt.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.type }))
    return dt
  }, files)
  await target.dispatchEvent('dragover', { dataTransfer: data })
  await target.dispatchEvent('drop', { dataTransfer: data })
}
const bytes = (b: Buffer | string) => [...(typeof b === 'string' ? Buffer.from(b) : b)]

const outline = (page: Page) => page.getByRole('navigation', { name: 'Entries' })
const entry = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

test('a Word document dropped on a folder becomes an entry; other files join an entry', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  const lore = outline(page).getByRole('region', { name: 'Lore' })
  await dropFiles(lore.getByTestId('outline-folder'), [
    {
      name: 'Tithe ledger.docx',
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      bytes: bytes(docx(['Paid every spring, in salt.', 'Never in coin.'])),
    },
    { name: '.DS_Store', type: '', bytes: [0] },
  ])
  const note = page.getByTestId('world-note')
  await expect(note).toContainText('Tithe ledger added to Lore.')
  await expect(note).toContainText('1 hidden file was left out.')
  await note.getByRole('button', { name: 'Open' }).click()
  const ledger = entry(page, 'Tithe ledger')
  // Notes read as Markdown: two paragraphs.
  await expect(ledger.getByRole('textbox', { name: 'Text' }).locator('p')).toHaveText([
    'Paid every spring, in salt.',
    'Never in coin.',
  ])

  // The Word file is kept on the entry, and reads in the document viewer.
  await ledger.getByTestId('media-file').filter({ hasText: 'DOCX' }).click()
  const viewer = page.getByRole('dialog', { name: 'Tithe ledger.docx' })
  await expect(viewer.getByTestId('document-text')).toContainText('Never in coin.')
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)

  // A table of values and an RTF letter join the entry; the table reads as it is.
  await dropFiles(ledger, [
    { name: 'Tithes.csv', type: 'text/csv', bytes: bytes('year,salt\n1802,40') },
    {
      name: 'Letter.rtf',
      type: 'application/rtf',
      bytes: bytes('{\\rtf1\\ansi Dear {\\i Mara},\\par}'),
    },
  ])
  await expect(page.getByRole('status').filter({ hasText: 'added to' })).toContainText(
    '2 files added to Tithe ledger.',
  )
  await ledger.getByTestId('media-file').filter({ hasText: 'CSV' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Tithes.csv' }).getByTestId('document-text').locator('pre'),
  ).toHaveText('year,salt\n1802,40')
  await page.keyboard.press('Escape')
  await ledger.getByTestId('media-file').filter({ hasText: 'RTF' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Letter.rtf' }).getByTestId('document-text').locator('em'),
  ).toHaveText('Mara')
})

test('a source reads its Word document beside the text, with highlights', async ({ page }) => {
  await page.goto('/#/p/long-shift/research')
  await outline(page).getByRole('link', { name: 'At Day’s Close' }).click()
  const source = entry(page, 'At Day’s Close')
  await expect(source.getByTestId('source-attach-pdf')).toHaveText('Attach a PDF or a document')
  await source.getByTestId('source-pdf-file').setInputFiles({
    name: 'Interview.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(['The lamplighter began at dusk.', 'He slept twice a night.']),
  })
  await source.getByTestId('source-open-document').click()
  await expect(page).toHaveURL(/\/write/)
  const pane = page.getByTestId('beside-pane')
  await expect(pane).toContainText('Source · Document')
  const article = pane.getByTestId('clip-article')
  await expect(article).toContainText('He slept twice a night.')

  const p = article.locator('p', { hasText: 'slept twice' }).first()
  const r = await p.evaluate((el) => {
    const node = [...el.childNodes].find((n) => n.textContent?.includes('slept twice'))!
    const at = node.textContent!.indexOf('slept twice')
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + 'slept twice'.length)
    const b = range.getBoundingClientRect()
    return { x: b.left, y: b.top + b.height / 2, right: b.right }
  })
  await page.mouse.move(r.x + 1, r.y)
  await page.mouse.down()
  await page.mouse.move(r.right - 1, r.y, { steps: 6 })
  await page.mouse.up()
  await page.getByTestId('pdf-toolbar').getByTestId('pdf-highlight-quote').click()
  await expect(pane.getByTestId('clip-mark')).toHaveText('slept twice')
})
