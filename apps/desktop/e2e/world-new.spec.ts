import { expect, test } from '@playwright/test'
import { newInWorld } from './worldNew'

test('World’s New keeps a few rows: pinned types, a flyout per group, a search and the gallery', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await expect(page.getByTestId('world-outline')).toBeVisible()
  await page.getByTestId('world-new').click()
  const menu = page.getByTestId('world-new-menu')
  await expect(page.getByTestId('world-new-search')).toBeFocused()
  await expect(menu.getByTestId('new-pin-page')).toBeVisible()
  await expect(menu.getByTestId('new-pin-character')).toBeVisible()
  await expect(menu.getByTestId('new-pin-whiteboard')).toBeVisible()
  // No counts beside the groups, and no kind of entry until its group opens.
  await expect(menu.getByTestId('new-group-kinds')).toHaveText('World')
  await expect(page.getByTestId('new-language')).toHaveCount(0)
  await page.getByTestId('new-group-boards').hover()
  await expect(page.getByTestId('new-mindmap')).toBeVisible()
  await page.getByTestId('new-group-pages').hover()
  await expect(page.getByTestId('new-world-note')).toBeVisible()

  const search = page.getByTestId('world-new-search')
  await search.fill('zzz')
  await expect(menu).toContainText('No type matches “zzz”.')
  await search.fill('mind')
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Mind map',
    'Browse all types…',
    'Upload files…',
    'Upload a folder…',
  ])
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  await page.getByTestId('world-new').click()
  await page.getByTestId('new-browse').click()
  const gallery = page.getByTestId('new-gallery')
  await expect(gallery.getByRole('heading', { name: 'All types' })).toBeVisible()
  await gallery.getByTestId('new-gallery-search').fill('white')
  await gallery.getByTestId('gallery-new-whiteboard').click()
  await expect(gallery).toBeHidden()
  await expect(page.getByRole('region', { name: 'Whiteboard', exact: true })).toBeVisible()
})

test('World’s New makes a note of the book from More pages', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await expect(page.getByTestId('world-outline')).toBeVisible()
  await newInWorld(page, 'Note')
  await expect(page.locator('.scene-title')).toHaveValue('Untitled note')
})

test('World’s New button makes what fits where the writer is', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  const outline = page.getByTestId('world-outline')
  await expect(outline).toBeVisible()
  const button = page.getByTestId('new-page')
  // At World's home there is nothing to follow: it makes the book's first kind, a character.
  await expect(button).toHaveAccessibleName('New character')
  await expect(button).toHaveAttribute('data-makes', 'character')

  // On a character, a character, in the Characters folder.
  await outline
    .getByRole('region', { name: 'Characters', exact: true })
    .locator('[data-entry]')
    .first()
    .click()
  await expect(button).toHaveAccessibleName('New character')
  await expect(button).toHaveAttribute('data-makes', 'character')
  // Said whole where it fits; in a column too narrow for it, the button says the kind and keeps
  // the rest as its tooltip.
  await expect(button).not.toHaveAttribute('title', /./)
  const bar = button.locator('..')
  await bar.evaluate((el) => (el.style.width = '130px'))
  await expect(button).toHaveAttribute('title', 'New character')
  await expect(button.locator('.new-label')).toContainText('Character')
  await bar.evaluate((el) => (el.style.width = ''))
  const characters = outline.getByRole('region', { name: 'Characters', exact: true })
  const before = await characters.locator('[data-entry]').count()
  await button.click()
  await expect(characters.locator('[data-entry]')).toHaveCount(before + 1)
  await expect(page.getByRole('heading', { name: 'New character', exact: true })).toBeVisible()
})

test('diagrams and mind maps are in World’s New only once the book turns them on', async ({
  page,
}) => {
  await page.goto('/#/p/drowned-bell/world')
  await expect(page.getByTestId('world-outline')).toBeVisible()
  await page.getByTestId('world-new').click()
  await page.getByTestId('new-group-boards').hover()
  await expect(page.getByTestId('new-whiteboard')).toBeVisible()
  await expect(page.getByTestId('new-mindmap')).toHaveCount(0)
  await expect(page.getByTestId('new-diagram')).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.goto('/#/p/drowned-bell/publish?section=notebook')
  const toggle = page.getByTestId('extension-diagrams')
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')

  await page.goto('/#/p/drowned-bell/world')
  await page.getByTestId('world-new').click()
  await page.getByTestId('new-group-boards').hover()
  await expect(page.getByTestId('new-mindmap')).toBeVisible()
  await expect(page.getByTestId('new-diagram')).toBeVisible()
})
