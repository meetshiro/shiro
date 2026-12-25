import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

// Wikilinks between scenes, notes and entries: `[[` in the text opens a menu, the link is kept as
// Markdown, opens its target with a modifier click, follows renames, and shows in "Linked from"
// with the mentions not linked yet.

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

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ }).first()
const title = (page: Page) => page.getByRole('textbox', { name: 'Scene title' })
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })

test('[[ links a scene from the text, opens it and follows its rename', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('Back at [[harb')
  const menu = page.getByRole('listbox', { name: 'Link to' })
  await expect(menu).toBeVisible()
  await menu.getByRole('option', { name: /The Harbour\s*Chapter 3/ }).click()
  await expect(menu).toBeHidden()
  await page.keyboard.type(' at dawn.')
  await expect(text(page)).toContainText('Back at [[The Harbour]] at dawn.')
  await saved(page)

  // Escape leaves what was typed as text.
  await page.keyboard.type(' [[Nobody')
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await page.keyboard.type(']]')
  await expect(text(page).locator('.wikilink.missing').first()).toBeVisible()
  await saved(page)

  // A modifier click opens the scene; "Linked from" lists Low Tide with its words.
  await text(page)
    .locator('.wikilink:not(.missing)')
    .first()
    .click({ modifiers: [mod] })
  await expect(title(page)).toHaveValue('The Harbour')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'notes')
  const linked = page.getByTestId('notes-panel').getByRole('region', { name: 'Linked from' })
  await expect(linked).toContainText('Low Tide')
  await expect(linked).toContainText('Back at The Harbour at dawn.')

  // Renamed, the scene keeps its links.
  await title(page).fill('The Port')
  await title(page).press('Enter')
  await saved(page)
  await linked.getByRole('button', { name: /Low Tide/ }).click()
  await expect(title(page)).toHaveValue('Low Tide')
  await expect(text(page)).toContainText('Back at [[The Port]] at dawn.')
})

test('an entry lists what links to it and links its unlinked mentions', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Rousse', exact: true })
    .click()
  const rousse = page.getByRole('article', { name: 'Rousse', exact: true })
  // Nothing links here yet, so the foot says only where it is named (1E); its panel has Links.
  await expect(rousse.getByRole('button', { name: 'Nothing links here yet' })).toHaveCount(0)
  await expect(rousse.getByTestId('entry-count-links')).toHaveCount(0)
  await rousse.getByTestId('entry-count-scenes').click()
  const panel = page.getByTestId('entry-panel')
  await panel.getByRole('button', { name: 'Back to Rousse' }).click()
  await panel
    .getByRole('button', { name: /^Links/ })
    .first()
    .click()
  const linked = page.getByTestId('entry-panel').getByRole('region', { name: 'Linked from' })
  await expect(linked).toContainText('Nothing links here yet.')
  await linked.getByTestId('unlinked-toggle').click()
  await linked.getByRole('button', { name: 'Link the mention in Salt Flats' }).click()
  await expect(page.getByRole('status')).toContainText('1 mention linked.')
  await expect(linked.getByRole('button', { name: /Salt Flats/ }).first()).toBeVisible()

  // The scene Rousse shares the name: the link names the entry, which opens with a click.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('[[Rousse]] raised one hand')
  await text(page)
    .locator('.wikilink')
    .first()
    .click({ modifiers: [mod] })
  await expect(page).toHaveURL(/\/world\?entry=/)
  await expect(rousse).toBeVisible()
})
