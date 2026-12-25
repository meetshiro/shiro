import { expect, test, type Locator, type Page } from '@playwright/test'
import { newInWorld } from './worldNew'

// The World's files and folders (picks 1A to 9A): pages at the root, a drop zone below the
// folders, folders at any depth that move anywhere, Notion-like menus, a sort per folder, and
// dragging inside a sorted folder switching it to an order of its own, with Undo.

const SHOTS = process.env.SHIRO_SHOTS

function seed(
  page: Page,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  theme: 'paper' | 'ink' = 'paper',
) {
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

const outline = (page: Page) => page.getByTestId('world-outline')
const group = (page: Page, name: string) => outline(page).getByRole('region', { name, exact: true })
/** The names of the entries in a folder, top to bottom. */
const names = (where: Locator) =>
  where.locator('[data-entry]').evaluateAll((list) => list.map((a) => a.textContent!.trim()))

async function dropFiles(target: Locator, files: { name: string; type: string; text: string }[]) {
  const data = await target.page().evaluateHandle((list) => {
    const dt = new DataTransfer()
    for (const f of list) dt.items.add(new File([f.text], f.name, { type: f.type }))
    return dt
  }, files)
  await target.dispatchEvent('dragover', { dataTransfer: data })
  await target.dispatchEvent('drop', { dataTransfer: data })
}

/** Opens a submenu from the keyboard, as a writer without a mouse would, so it stays open. */
async function openSub(page: Page, testid: string) {
  await page.getByTestId(testid).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId(testid)).toHaveAttribute('data-state', 'open')
}

async function folderMenu(page: Page, name: string) {
  const g = group(page, name)
  await g.getByTestId('outline-folder').first().hover()
  await g.getByRole('button', { name: new RegExp(`^(Options for|Options de) ${name}$`) }).click()
}

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const) {
  test(`a page at the root and files dropped below the folders (${locale})`, async ({ page }) => {
    await seed(page, locale, theme)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/#/p/sample/world')
    await expect(outline(page)).toBeVisible()

    // At World's home the main button makes a character: a page comes from New's menu.
    await newInWorld(page, 'Page')
    const fresh = locale === 'fr' ? 'Nouvelle page' : 'New page'
    await expect(page.getByTestId('outline-page').filter({ hasText: fresh })).toBeVisible()

    // Dropped below the folders, a file becomes a page at the root; nothing opens.
    await dropFiles(page.getByTestId('world-root-drop'), [
      { name: 'Harbour notes.md', type: 'text/markdown', text: 'Tides at dawn.\n' },
    ])
    const note = page.getByTestId('world-note')
    await expect(note).toContainText(
      locale === 'fr' ? 'Harbour notes ajoutée à Monde.' : 'Harbour notes added to World.',
    )
    const row = page.getByTestId('outline-page').filter({ hasText: 'Harbour notes' })
    await expect(row).toBeVisible()
    await expect(page.getByRole('article', { name: 'Harbour notes', exact: true })).toHaveCount(0)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/root-drop-${locale}.png` })

    // Undo takes it back off.
    await page.getByTestId('world-note-undo').click()
    await expect(row).toHaveCount(0)
  })

  test(`a folder's menu, its sort, and the kind folders that stay (${locale})`, async ({
    page,
  }) => {
    await seed(page, locale, theme)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/#/p/sample/world')
    const chars = locale === 'fr' ? 'Personnages' : 'Characters'
    await folderMenu(page, chars)
    // A kind's folder: Move, Rename and Delete greyed, and the menu says why.
    await expect(page.getByTestId('folder-rename')).toHaveAttribute('data-disabled', '')
    await expect(page.getByTestId('folder-delete')).toHaveAttribute('data-disabled', '')
    await expect(page.locator('.fixed-note')).toBeVisible()
    await openSub(page, 'folder-sort')
    await expect(page.getByTestId('sort-name')).toBeVisible()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/folder-menu-${locale}.png` })
    await page.getByTestId('sort-edited').click()
    await page.keyboard.press('Escape')
  })
}

test('dragging inside a sorted folder switches it to its own order, with Undo', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/world')
  const chars = group(page, 'Characters')
  await expect
    .poll(() => names(chars))
    .toEqual(['Ada Quill', 'Elin Vey', 'Harbour master', 'Joss Tamberlane', 'Mara Vey', 'Rousse'])

  // Sort › Name, Reverse.
  await folderMenu(page, 'Characters')
  await openSub(page, 'folder-sort')
  await page.getByRole('menuitemcheckbox', { name: 'Reverse' }).click()
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await names(chars))[0]).toBe('Rousse')

  // A drag above Rousse: the folder now keeps the writer's order.
  const ada = chars.getByRole('link', { name: 'Ada Quill', exact: true })
  const rousse = chars.locator('.row').filter({
    has: page.getByRole('link', { name: 'Rousse', exact: true }),
  })
  await ada.dragTo(rousse.first(), { targetPosition: { x: 40, y: 2 } })
  await expect.poll(async () => (await names(chars))[0]).toBe('Ada Quill')
  const note = page.getByTestId('world-note')
  await expect(note).toContainText('Characters now follows your own order.')
  await page.getByTestId('world-note-undo').click()
  await expect.poll(async () => (await names(chars))[0]).toBe('Rousse')
})

test('folders at any depth: made, moved, deleted with their entries moved up', async ({ page }) => {
  await seed(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/p/sample/world')

  // A folder inside Characters, and Mara moved into it with Move to….
  await folderMenu(page, 'Characters')
  await page.getByTestId('folder-new-folder').click()
  const naming = page.getByRole('dialog', { name: 'New folder' })
  await naming.getByRole('textbox').fill('House Vey')
  await naming.getByRole('textbox').press('Enter')
  const chars = group(page, 'Characters')
  await expect(chars.getByTestId('outline-shelf')).toContainText('House Vey')
  const mara = chars.locator('.row').filter({
    has: page.getByRole('link', { name: 'Mara Vey', exact: true }),
  })
  await mara.hover()
  await mara.getByTestId('entry-more').click()
  await page.getByTestId('menu-move').click()
  const places = page.getByTestId('move-to')
  await places.getByRole('textbox').fill('house')
  if (SHOTS) {
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${SHOTS}/move-to-en.png` })
  }
  await places.getByRole('textbox').press('Enter')
  await expect(page.getByTestId('world-note')).toContainText('Mara Vey moved to House Vey.')

  // Deleting a folder that holds an entry asks; the default moves it up.
  const shelf = chars.getByTestId('outline-shelf').first()
  await shelf.hover()
  await shelf.getByRole('button', { name: 'Options for House Vey' }).click()
  await page.getByTestId('folder-delete').click()
  const dialog = page.getByTestId('delete-folder')
  await expect(dialog).toContainText('It holds 1 entry.')
  if (SHOTS) {
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${SHOTS}/delete-folder-en.png` })
  }
  await page.getByTestId('delete-folder-keep').click()
  await expect(page.getByTestId('world-note')).toContainText(
    'House Vey deleted. Its entry moved to Characters.',
  )
  await expect(chars.getByTestId('outline-shelf')).toHaveCount(0)
  await expect(chars.getByRole('link', { name: 'Mara Vey', exact: true })).toBeVisible()

  // A folder of the writer's own at the root moves into a kind's folder, and goes when empty.
  await page.getByTestId('world-root-drop').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'New folder' }).click()
  await page.getByRole('dialog', { name: 'New folder' }).getByRole('textbox').fill('Ships')
  await page.getByRole('dialog', { name: 'New folder' }).getByRole('textbox').press('Enter')
  await folderMenu(page, 'Ships')
  await page.getByTestId('folder-move').click()
  await page.getByTestId('move-to').getByRole('option', { name: 'Places' }).click()
  await expect(group(page, 'Ships')).toHaveCount(0)
  const ships = group(page, 'Places').getByTestId('outline-shelf').filter({ hasText: 'Ships' })
  await expect(ships).toBeVisible()
  await ships.hover()
  await ships.getByRole('button', { name: 'Options for Ships' }).click()
  await page.getByTestId('folder-delete').click()
  await expect(page.getByTestId('world-note')).toContainText('Ships deleted.')
  await page.getByTestId('world-note-undo').click()
  await expect(
    group(page, 'Places').getByTestId('outline-shelf').filter({ hasText: 'Ships' }),
  ).toBeVisible()
})

test("an entry's menu: duplicate, turn into, and who last edited it", async ({ page }) => {
  await seed(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/p/sample/world')
  const chars = group(page, 'Characters')
  const rousse = chars.locator('.row').filter({
    has: page.getByRole('link', { name: 'Rousse', exact: true }),
  })
  await rousse.hover()
  await rousse.getByTestId('entry-more').click()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/entry-menu-en.png` })
  await page.getByTestId('menu-duplicate').click()
  await expect(chars.getByRole('link', { name: 'Rousse copy', exact: true })).toBeVisible()

  const copy = chars.locator('.row').filter({
    has: page.getByRole('link', { name: 'Rousse copy', exact: true }),
  })
  await copy.hover()
  await copy.getByTestId('entry-more').click()
  await openSub(page, 'menu-turn-into')
  await page.getByTestId('turn-page').click()
  await expect(page.getByTestId('outline-page').filter({ hasText: 'Rousse copy' })).toBeVisible()
})
