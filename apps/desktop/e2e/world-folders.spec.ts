import { expect, test, type Locator, type Page } from '@playwright/test'

// Folders dropped on World (docs/world/README.md, "Dropping files"): a folder comes in whole, its
// folders made inside, a name already there taking "(copy 1)" and on, its images entries of the
// folder rather than pictures. Hidden files are left out; a large drop asks first; a drop past
// the limits is turned away whole; Undo takes it all back.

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

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

/**
 * Drops files as a dropped folder gives them: each with its path inside the folder. (A test
 * cannot make the browser's own folder entries; the app reads the same paths from them.)
 */
async function dropFolder(
  target: Locator,
  files: { path: string; text?: string; png?: boolean }[],
) {
  const data = await target.page().evaluateHandle(
    ({ list, png }) => {
      const dt = new DataTransfer()
      for (const f of list) {
        const name = f.path.slice(f.path.lastIndexOf('/') + 1)
        const body = f.png ? Uint8Array.from(atob(png), (c) => c.charCodeAt(0)) : (f.text ?? '')
        const file = new File([body], name)
        Object.defineProperty(file, 'webkitRelativePath', { value: f.path })
        dt.items.add(file)
      }
      // Entries from a test's own DataTransfer carry no folders: the paths are what counts.
      for (const item of dt.items)
        Object.defineProperty(item, 'webkitGetAsEntry', { value: () => null })
      return dt
    },
    { list: files, png: PNG },
  )
  await target.dispatchEvent('dragover', { dataTransfer: data })
  await target.dispatchEvent('drop', { dataTransfer: data })
}

const outline = (page: Page) => page.getByTestId('world-outline')
const INTERVIEWS = [
  { path: 'Interviews/Ines.md', text: 'She kept the lamp.\n' },
  { path: 'Interviews/2019/Mara.txt', text: 'Two sleeps a night.\n' },
  { path: 'Interviews/2019/Harbour.png', png: true },
  { path: 'Interviews/.DS_Store', text: 'x' },
]

test('a dropped folder comes in whole, named apart from the one already there', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await expect(outline(page)).toBeVisible()
  const root = page.getByTestId('world-root-drop')
  await dropFolder(root, INTERVIEWS)
  const note = page.getByTestId('world-note')
  await expect(note).toContainText('Interviews added to World, with 3 entries.')
  await expect(note).toContainText('1 hidden file was left out.')
  const folder = outline(page).getByRole('region', { name: 'Interviews', exact: true })
  await expect(folder).toBeVisible()
  await expect(folder.getByTestId('outline-shelf')).toContainText('2019')
  // The image is an entry of the folder, not a picture in Pictures.
  await expect(folder.getByRole('link', { name: 'Harbour', exact: true })).toBeVisible()
  await folder.getByRole('link', { name: 'Ines', exact: true }).click()
  await expect(
    page.getByRole('article', { name: 'Ines', exact: true }).getByRole('textbox', { name: 'Text' }),
  ).toHaveText('She kept the lamp.')

  // The same folder again: a copy, then the next copy.
  await dropFolder(root, INTERVIEWS)
  await expect(note).toContainText('Interviews (copy 1) added to World')
  await dropFolder(root, INTERVIEWS)
  await expect(note).toContainText('Interviews (copy 2) added to World')
  const copy = outline(page).getByRole('region', { name: 'Interviews (copy 2)', exact: true })
  await expect(copy).toBeVisible()

  // Undo takes the folder back off, with its entries and files.
  await page.getByTestId('world-note-undo').click()
  await expect(copy).toHaveCount(0)
  await expect(
    outline(page).getByRole('region', { name: 'Interviews (copy 1)', exact: true }),
  ).toBeVisible()
})

test('a large drop asks first, and one past the limits is turned away whole', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await expect(outline(page)).toBeVisible()
  const root = page.getByTestId('world-root-drop')
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ path: `Letters/Letter ${i + 1}.txt`, text: 'Dear M.' }))

  await dropFolder(root, many(101))
  const ask = page.getByRole('alertdialog', { name: 'Add 101 files?' })
  await expect(ask).toContainText('101 files come into World')
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(outline(page).getByRole('region', { name: 'Letters', exact: true })).toHaveCount(0)

  await dropFolder(root, many(501))
  await expect(page.getByTestId('notices')).toContainText(
    'This drop holds 501 files. Shiro takes at most 500 at a time',
  )
  await expect(outline(page).getByRole('region', { name: 'Letters', exact: true })).toHaveCount(0)

  // Asked and agreed: it comes in, counted by a notice while it does.
  await dropFolder(root, many(101))
  await page
    .getByRole('alertdialog', { name: 'Add 101 files?' })
    .getByRole('button', { name: 'Add 101 files' })
    .click()
  await expect(page.getByTestId('world-note')).toContainText(
    'Letters added to World, with 101 entries.',
    { timeout: 20000 },
  )
})

test('a folder dropped on an entry joins it, every file attached or in its notes', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = page.getByRole('article', { name: 'Mara Vey', exact: true })
  await expect(mara).toBeVisible()
  await dropFolder(mara, INTERVIEWS)
  await expect(page.getByRole('status').filter({ hasText: 'added to' })).toContainText(
    '3 files added to Mara Vey. 1 hidden file was left out.',
  )
  await expect(mara.getByRole('textbox', { name: 'Text' })).toContainText(/Two sleeps a night\./)
})
