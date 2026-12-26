import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'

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
      // The reminder offer would stand over the drawer.
      localStorage.setItem('shiro.reminders', JSON.stringify({ state: { offered: true } }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Shiro' })

/** Selects words of the scene's text as the writer would, through the editor. */
async function select(page: Page, words: string) {
  await page.evaluate((words) => {
    type Ed = {
      state: {
        doc: { descendants(f: (n: { isText: boolean; text?: string }, pos: number) => void): void }
      }
      chain(): {
        focus(): { setTextSelection(r: { from: number; to: number }): { run(): void } }
      }
    }
    const ed = (document.querySelector('.ProseMirror') as unknown as { editor: Ed }).editor
    let from = -1
    ed.state.doc.descendants((n, pos) => {
      if (from < 0 && n.isText && n.text!.includes(words)) from = pos + n.text!.indexOf(words)
    })
    ed.chain()
      .focus()
      .setTextSelection({ from, to: from + words.length })
      .run()
  }, words)
  await expect(bar(page)).toBeVisible()
}

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-word-save', 'saved', {
    timeout: 5000,
  })

/** Opens the scene's drawer at one of its parts. The book's own drawer has neither: markers and
 * the stash belong to scenes, and Publish lists what is left in the whole book. */
async function openPanel(page: Page, part: 'markers' | 'stash') {
  const panel = page.getByTestId('scene-page')
  if (!(await panel.isVisible())) await page.getByTestId('scene-page-toggle').click()
  await openPart(page, part)
}

test('highlights in colours, a TK, and a scene’s markers filtered by colour', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await select(page, 'white')
  await bar(page).getByTestId('highlight-colours').click()
  await bar(page).getByRole('button', { name: 'Green', exact: true }).click()
  await expect(text(page).locator('mark[data-color="green"]')).toHaveText('white')
  await text(page).press('End')
  await page.keyboard.type(' [[TK: check the tide]]')
  await expect(text(page).locator('.tk-marker')).toHaveText('[[TK: check the tide]]')
  await saved(page)

  // The colour key names what green means; the toolbar says it.
  await openPanel(page, 'markers')
  const panel = page.getByTestId('markers-panel')
  await expect(panel.getByTestId('marker-item')).toHaveCount(2)
  await panel.getByText('Colour key').click()
  await panel.getByRole('textbox', { name: 'What Green means' }).fill('Check facts')
  await panel.getByRole('textbox', { name: 'What Green means' }).press('Enter')
  await panel.getByRole('textbox', { name: 'What Green means' }).blur()
  // The key is saved to the project before leaving the scene, or the next one may not have it.
  await expect(panel.getByTestId('markers-filter-green')).toHaveAttribute(
    'title',
    'Green: Check facts',
  )

  // Filtered by colour; a marker is scrolled to, and selected.
  await panel.getByTestId('markers-filter-green').click()
  await expect(panel.getByTestId('marker-item')).toHaveText([/white/])
  await text(page).press('End')
  await panel.getByTestId('marker-item').click()
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe('white')

  // In another scene, a yellow highlight, named by the key; that scene's drawer lists only it.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await select(page, 'tar')
  await bar(page).getByTestId('highlight-colours').click()
  await expect(bar(page).getByRole('button', { name: 'Green: Check facts' })).toBeVisible()
  await bar(page).getByRole('button', { name: 'Yellow', exact: true }).click()
  await expect(text(page).locator('mark.highlight')).toHaveText('tar')
  await saved(page)
  await openPanel(page, 'markers')
  await expect(panel.getByTestId('marker-item')).toHaveText([/tar/])

  // Publish lists what is left before export, each opening its place.
  await page.goto('/#/p/sample/publish?section=export')
  const left = page.getByTestId('markers-left')
  await expect(left).toContainText('3 markers are left in the text')
  await left.getByRole('button', { name: 'Show them' }).click()
  await left.getByTestId('marker-left').filter({ hasText: 'tar' }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe('tar')
})

test('the stash keeps cut passages and puts them back', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(text(page)).toBeFocused()
  await select(page, 'and answered every question with the weather')
  await bar(page).getByTestId('selection-more').click()
  await bar(page).getByTestId('cut-to-stash').click()
  await expect(text(page)).not.toContainText('answered every question')

  await openPanel(page, 'stash')
  const stash = page.getByTestId('stash-panel')
  await expect(stash.getByTestId('stash-item')).toHaveCount(1)
  await expect(stash.getByTestId('stash-item')).toContainText(
    'and answered every question with the weather',
  )
  await expect(stash.getByTestId('stash-item')).toContainText('From The Ferry')

  // Dragged back into the text. With Shiro closed there is room for the drawer beside it.
  await page.getByRole('button', { name: /^Hide Shiro/ }).click()
  // Once the drawer and the text have slid to their new places.
  let was = ''
  await expect
    .poll(
      async () => {
        const now = JSON.stringify([
          await stash.boundingBox(),
          await text(page).locator('p').first().boundingBox(),
        ])
        const still = now === was
        was = now
        return still
      },
      { intervals: [300] },
    )
    .toBe(true)
  await stash.getByTestId('stash-item').dragTo(text(page).locator('p').first(), {
    targetPosition: { x: 4, y: 6 },
  })
  await expect(text(page).locator('p').first()).toContainText(
    'and answered every question with the weather',
  )
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
  await expect(text(page)).not.toContainText('answered every question')

  // Back at the caret; the passage stays in the stash until removed.
  await text(page).click()
  await text(page).press('End')
  await stash.getByTestId('stash-insert').click()
  await expect(text(page)).toContainText('and answered every question with the weather')
  await expect(stash.getByTestId('stash-item')).toHaveCount(1)
  await stash.getByTestId('stash-remove').click()
  await expect(stash.getByTestId('stash-item')).toHaveCount(0)
  await expect(stash).toContainText('Passages cut here are kept for later')
})

test('the selection toolbar stays inside a narrow window, its More menu too', async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 800 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await select(page, 'Rousse')
  const inside = async (box: { x: number; width: number } | null) => {
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(8)
    expect(box!.x + box!.width).toBeLessThanOrEqual(560 - 8)
  }
  await expect.poll(async () => (await bar(page).boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(8)
  await inside(await bar(page).boundingBox())
  await bar(page).getByTestId('selection-more').click()
  const menu = bar(page).getByRole('menu', { name: 'More' })
  await expect(menu).toBeVisible()
  await inside(await menu.boundingBox())
})

test('a colour’s name being typed survives the panel redrawing', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await select(page, 'white')
  await bar(page).getByTestId('highlight-colours').click()
  await bar(page).getByRole('button', { name: 'Green', exact: true }).click()
  await saved(page)
  await openPanel(page, 'markers')
  const panel = page.getByTestId('markers-panel')
  await panel.getByText('Colour key').click()
  const name = panel.getByRole('textbox', { name: 'What Green means' })
  await name.fill('Check facts')
  // Anything that redraws the panel before the name is saved keeps it: here a filter, picked
  // without leaving the field (a save or a count redraws it the same way).
  await panel.getByTestId('markers-filter-green').evaluate((b: HTMLElement) => b.click())
  await expect(panel.getByTestId('markers-filter-green')).toHaveAttribute('aria-checked', 'true')
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('Check facts')
  await name.press('Enter')
  await expect(panel.getByTestId('markers-filter-green')).toHaveAttribute(
    'title',
    'Green: Check facts',
  )
})
