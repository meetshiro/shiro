import { expect, test, type Page } from '@playwright/test'
import { newWhiteboard } from './whiteboard'
import { newInWorld } from './worldNew'

// A locked entry (docs/world, "Locks"): the page reads as it is. The lock shows beside the kind
// line and in a note under the name, never as a "Locked: true" field; nothing on the page can be
// changed, empty fields are left out, and Unlock gives the page back.

const SHOTS = process.env.SHIRO_SHOTS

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

test('a locked entry reads as it is, and neither the writer nor a drop changes it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const entry = page.locator('article.entry')
  const name = entry.getByRole('textbox', { name: 'Name' })
  await expect(name).toBeVisible()
  const before = await name.inputValue()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/entry-unlocked.png` })

  const menu = entry.getByRole('button', { name: `Options for ${before}` })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Lock', exact: true }).click()

  // The lock shows by the kind line and in the note, not as a field.
  await expect(entry.getByTestId('entry-locked-mark')).toBeVisible()
  await expect(entry.getByTestId('entry-lock-note')).toBeVisible()
  await expect(entry.locator('dt', { hasText: /^Locked$/ })).toHaveCount(0)
  await expect(entry.getByText('true', { exact: true })).toHaveCount(0)

  // Nothing to fill in: no empty fields, no Add a field, no slot for an image.
  await expect(entry.getByRole('button', { name: 'Add a field' })).toHaveCount(0)
  await expect(entry.getByTestId('media-slot')).toHaveCount(0)
  for (const box of await entry.locator('textarea').all()) await expect(box).toHaveValue(/\S/)

  // The name is read, not edited.
  await expect(name).toHaveAttribute('readonly', '')
  await name.click()
  await page.keyboard.type('Changed')
  await name.blur()
  await expect(name).toHaveValue(before)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/entry-locked.png` })

  // Moving to the trash waits for Unlock.
  await menu.click()
  await expect(page.getByRole('menuitem', { name: 'Move to trash' })).toHaveAttribute(
    'data-disabled',
    '',
  )
  await page.keyboard.press('Escape')

  // Unlock gives the page back.
  await entry.getByTestId('entry-unlock').click()
  await expect(entry.getByTestId('entry-lock-note')).toHaveCount(0)
  await expect(name).not.toHaveAttribute('readonly', '')
})

/** Locks the page open in World from its ⋯ menu (the lock lives there, not in the header). */
async function lockFromMenu(page: Page, from = 'entry-menu', unlock = 'entry-unlock') {
  await page.getByTestId(from).click()
  await page.getByRole('menuitem', { name: 'Lock', exact: true }).click()
  await expect(page.getByTestId(unlock)).toBeVisible()
}

test('a locked mind map is read and folded, never changed', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Mind map')
  const map = page.getByRole('tree', { name: 'New mind map' })
  const centre = map.getByRole('treeitem', { name: 'What if…' })
  await expect(centre).toBeVisible()
  const ideas = await map.getByRole('treeitem').count()
  await lockFromMenu(page)

  // No tools to add, no keys that add or take away, no typing over an idea.
  await centre.click()
  await expect(page.getByRole('toolbar').getByRole('button', { name: /^Add under/ })).toHaveCount(0)
  for (const key of ['Tab', 'Enter', 'x']) await page.keyboard.press(key)
  await expect(map.getByRole('textbox')).toHaveCount(0)
  await expect(map.getByRole('treeitem')).toHaveCount(ideas)
  await expect(centre).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mindmap-locked.png` })

  // The outline reads the same ideas, and none of them can be typed into.
  await page.getByTestId('mindmap-view-outline').click()
  const outline = page.getByTestId('mindmap-outline')
  const who = outline.getByRole('textbox', { name: 'Idea' }).first()
  await expect(who).toHaveAttribute('readonly', '')
  await who.click()
  await page.keyboard.type('Changed')
  await page.keyboard.press('Enter')
  await expect(who).toHaveValue('Who')
  await expect(outline.getByRole('textbox')).toHaveCount(ideas)
})

test('a locked whiteboard is looked at, never changed', async ({ page }) => {
  const board = await newWhiteboard(page)
  await board.getByRole('button', { name: 'Lay out every scene' }).click()
  const flats = board.getByRole('button', { name: /^Salt Flats, scene/ })
  await expect(flats).toBeVisible()
  const cards = await board.locator('[data-node]').count()
  await lockFromMenu(page)

  // Nothing to add from, and a card neither moves nor goes.
  await expect(page.getByRole('button', { name: 'Note', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lay out every scene' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Commit to manuscript' })).toHaveCount(0)
  const at = await flats.boundingBox()
  await flats.focus()
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Delete')
  await expect(flats).toBeVisible()
  expect(await flats.boundingBox()).toEqual(at)
  expect(await board.locator('[data-node]').count()).toBe(cards)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/whiteboard-locked.png` })
})

test('a locked picture keeps its file, its caption and its name', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  const head = page
    .getByTestId('world-outline')
    .locator('.head', { has: page.getByRole('link', { name: 'Items', exact: true }) })
  const data = await page.evaluateHandle(async () => {
    const c = document.createElement('canvas')
    c.width = 600
    c.height = 400
    const g = c.getContext('2d')!
    g.fillStyle = '#7fb3d5'
    g.fillRect(0, 0, 600, 400)
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9))
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'IMG_0900.jpeg', { type: 'image/jpeg' }))
    return dt
  })
  await head.dispatchEvent('dragover', { dataTransfer: data })
  await head.dispatchEvent('drop', { dataTransfer: data })
  await page.getByTestId('world-outline').getByRole('link', { name: 'IMG_0900' }).click()
  const article = page.getByTestId('picture-page')
  const caption = article.getByRole('textbox', { name: 'Caption' })
  await caption.fill('The harbour at dawn.')
  await caption.blur()
  await lockFromMenu(page, 'picture-menu', 'picture-unlock')

  await expect(article.getByTestId('picture-locked-mark')).toBeVisible()
  await expect(article.getByTestId('picture-lock-note')).toBeVisible()
  await expect(caption).toHaveAttribute('readonly', '')
  await expect(article.getByRole('textbox', { name: 'Name' })).toHaveAttribute('readonly', '')
  // Empty, What's in it and Notes are left out: no one can fill them.
  await expect(article.getByTestId('picture-description')).toHaveCount(0)
  await caption.click()
  await page.keyboard.type(' Changed')
  await caption.blur()
  await expect(caption).toHaveValue('The harbour at dawn.')

  // Replace is gone and the trash waits; the picture can still be used by another entry.
  await article.getByTestId('picture-menu').click()
  await expect(page.getByTestId('picture-replace')).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Move to trash' })).toHaveAttribute(
    'data-disabled',
    '',
  )
  await page.keyboard.press('Escape')
  await expect(article.getByTestId('picture-use-as')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/picture-locked.png` })

  await article.getByTestId('picture-unlock').click()
  await expect(caption).not.toHaveAttribute('readonly', '')
})
