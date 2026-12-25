import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

// Publish › Trash: what was moved to the trash, with the files that went with it, restored or
// deleted for good, and how long the trash keeps things. And World's New › Upload files and
// Upload a folder, for writers who do not drag.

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

const outline = (page: Page) => page.getByTestId('world-outline')
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

/** World's New menu, then one of its upload items. */
async function newItem(page: Page, testid: string) {
  await page.getByTestId('world-new').click()
  await page.getByTestId(testid).click()
}

test('New uploads files and a folder, as a drop would', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await expect(outline(page)).toBeVisible()

  const files = page.waitForEvent('filechooser')
  await newItem(page, 'new-upload-files')
  await (
    await files
  ).setFiles([
    { name: 'Tide table.txt', mimeType: 'text/plain', buffer: Buffer.from('High at six.') },
  ])
  await expect(page.getByTestId('world-note')).toContainText('Tide table added to World.')

  const dir = mkdtempSync(join(tmpdir(), 'shiro-upload-'))
  mkdirSync(join(dir, 'Harbour', 'Boats'), { recursive: true })
  writeFileSync(join(dir, 'Harbour', 'Quay.md'), 'Stone, and gulls.\n')
  writeFileSync(join(dir, 'Harbour', 'Boats', 'Kestrel.png'), PNG)
  const folder = page.waitForEvent('filechooser')
  await newItem(page, 'new-upload-folder')
  await (await folder).setFiles(join(dir, 'Harbour'))
  await expect(page.getByTestId('world-note')).toContainText(
    'Harbour added to World, with 2 entries.',
  )
  const harbour = outline(page).getByRole('region', { name: 'Harbour', exact: true })
  await expect(harbour.getByTestId('outline-shelf')).toContainText('Boats')
  await expect(harbour.getByRole('link', { name: 'Kestrel', exact: true })).toBeVisible()
})

test('the trash shows what went there with its files, restores it and deletes it for good', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await expect(outline(page)).toBeVisible()
  // An entry with a file of its own, then to the trash.
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = page.getByRole('article', { name: 'Mara Vey', exact: true })
  await mara.getByTestId('media-file-input').setInputFiles({
    name: 'Ledger.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('year,salt\n1802,40'),
  })
  await expect(mara.getByTestId('media-file').filter({ hasText: 'CSV' })).toBeVisible()
  await mara.getByRole('button', { name: 'Options for Mara Vey' }).click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()

  await page.goto('/#/p/sample/publish?section=trash')
  const trash = page.getByTestId('trash')
  const item = trash.getByTestId('trash-item').filter({ hasText: 'Mara Vey' })
  await expect(item).toContainText('Entry')
  await expect(trash.getByTestId('trash-count')).toContainText('1 item in the trash')

  await item.getByTestId('trash-restore').click()
  await expect(trash.getByTestId('trash-item')).toHaveCount(0)
  await expect(trash.getByTestId('trash-count')).toHaveText('The trash is empty')
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  // Back with the file that went with it.
  await expect(mara.getByTestId('media-file').filter({ hasText: 'CSV' })).toBeVisible()

  // Trashed again, then deleted for good after a question.
  await mara.getByRole('button', { name: 'Options for Mara Vey' }).click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()
  await page.goto('/#/p/sample/publish?section=trash')
  await trash
    .getByTestId('trash-item')
    .filter({ hasText: 'Mara Vey' })
    .getByTestId('trash-delete')
    .click()
  const ask = page.getByRole('alertdialog', { name: 'Delete “Mara Vey” for good?' })
  await ask.getByRole('button', { name: 'Delete for good' }).click()
  await expect(trash.getByTestId('trash-item')).toHaveCount(0)

  // How long it keeps things is the book's.
  await trash.getByTestId('trash-days').click()
  await page.getByRole('option', { name: 'Never' }).click()
  await expect(trash.getByTestId('trash-days')).toContainText('Never')
})
