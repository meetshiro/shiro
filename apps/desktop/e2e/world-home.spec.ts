import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHIRO_SHOTS
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const lensKey = process.platform === 'darwin' ? 'Control' : 'Alt'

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

const home = (page: Page) => page.getByTestId('world-home')
const outline = (page: Page) => page.getByTestId('world-outline')
const entry = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

test('World opens on its home the first time: folders, pages, and New on each folder', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('link', { name: /^Salt Flats,/ })).toBeVisible()
  await page.keyboard.press(`${lensKey}+3`)
  await expect(home(page).getByRole('heading', { name: 'World', level: 1 })).toBeVisible()
  await expect(outline(page).getByTestId('world-home-row')).toHaveAttribute('aria-current', 'page')
  await expect(home(page)).not.toContainText('12 entries')
  const characters = home(page).getByRole('link', { name: 'Characters, 6 entries' })
  await expect(characters).toBeVisible()
  await expect(home(page).getByRole('navigation', { name: 'Pages' })).toContainText(
    'Relationship map',
  )
  // An empty folder's tile offers its first entry; a started one shows + in its corner on hover.
  const items = home(page).getByTestId('world-home-folder').filter({ hasText: 'Items' })
  await expect(items.getByRole('button', { name: 'New item' })).toBeVisible()
  const add = home(page).getByRole('button', { name: 'New character' })
  await expect(add).toHaveCSS('opacity', '0')
  await characters.hover()
  await expect(add).toHaveCSS('opacity', '1')
  await expect(home(page)).toContainText('The entries and boards you open show up here.')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-home.png` })

  // A folder's New makes an entry in it.
  await items.getByRole('button', { name: 'New item' }).click()
  await expect(entry(page, 'New item')).toBeVisible()
})

test('a folder opens as a page, in a grid or a list, and its way back is the home', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await home(page).getByRole('link', { name: 'Characters, 6 entries' }).click()
  const folder = page.getByTestId('world-folder')
  await expect(folder.getByRole('heading', { name: 'Characters', level: 1 })).toBeVisible()
  await expect(folder.getByTestId('folder-entry')).toHaveCount(6)
  await expect(folder).toContainText('Keeper of the north light')
  // The New card comes first, before the entries.
  await expect(folder.locator('.cards > *').first()).toHaveClass(/\badd\b/)
  // The outline's row for the folder is lit; its arrow still only folds it.
  const row = outline(page)
    .getByRole('region', { name: 'Characters' })
    .getByTestId('outline-folder')
  await expect(row).toHaveAttribute('aria-current', 'page')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-folder.png` })

  await folder.getByTestId('folder-view-list').click()
  await expect(folder.getByRole('listitem')).toHaveCount(6)
  await folder.getByTestId('folder-view-grid').click()

  await folder.getByTestId('folder-new').click()
  await expect(entry(page, 'New character')).toBeVisible()

  await page.goto('/#/p/sample/world?folder=place')
  await expect(page.getByTestId('world-folder')).toContainText('Port Laurent')
  await page.getByTestId('world-folder').getByRole('link', { name: 'World' }).click()
  await expect(home(page)).toBeVisible()
})

test('the home lists what was opened last, and World named again goes home', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await outline(page).getByRole('link', { name: 'Rousse', exact: true }).click()
  await expect(entry(page, 'Rousse')).toBeVisible()
  await outline(page).getByRole('link', { name: 'Mara Vey', exact: true }).click()
  await expect(entry(page, 'Mara Vey')).toBeVisible()

  // Away and back, the rail goes to what was open; named again, World goes to its home.
  await page.keyboard.press(`${lensKey}+2`)
  await page.keyboard.press(`${lensKey}+3`)
  await expect(entry(page, 'Mara Vey')).toBeVisible()
  await page.keyboard.press(`${lensKey}+3`)
  const recent = home(page).getByTestId('world-home-recent')
  await expect(recent.locator('.ell')).toHaveText(['Mara Vey', 'Rousse'])
  await expect(recent).toContainText('Characters')
  await recent.getByRole('link', { name: 'Rousse' }).click()
  await expect(entry(page, 'Rousse')).toBeVisible()
})

test('with tabs open the home is a tab named World, and what it opens takes its place', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await expect(home(page)).toBeVisible()
  await page.evaluate(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem('shiro.ui', JSON.stringify({ ...ui, tabs: { sample: ['view:home'] } }))
  })
  await page.reload()
  const tabs = page.getByRole('navigation', { name: 'Open tabs' })
  await expect(home(page)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-3-tab.png` })
  await expect(tabs.getByRole('link', { name: 'World' })).toHaveAttribute('aria-current', 'page')

  // A Cmd click opens beside the home; a plain click takes the home's tab.
  await home(page)
    .getByRole('link', { name: 'Places, 3 entries' })
    .click({ modifiers: [mod] })
  await expect(tabs.getByRole('link', { name: 'Places' })).toBeVisible()
  await expect(tabs.getByRole('link', { name: 'World' })).toBeVisible()
  await tabs.getByRole('link', { name: 'World' }).click()
  await home(page).getByRole('link', { name: 'Characters, 6 entries' }).click()
  await expect(tabs.getByRole('link', { name: 'Characters' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(tabs.getByRole('link', { name: 'World' })).toHaveCount(0)
})
