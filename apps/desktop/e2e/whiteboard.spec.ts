import { expect, test } from '@playwright/test'
import { newWhiteboard, toLens } from './whiteboard'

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

test('Whiteboard: lay out the scenes, add a note and an arrow, then commit the order', async ({
  page,
}) => {
  const canvas = await newWhiteboard(page)
  await expect(canvas.getByText('An empty whiteboard.', { exact: false })).toBeVisible()
  await canvas.getByRole('button', { name: 'Lay out every scene' }).click()
  await expect(canvas.getByRole('button', { name: 'Group Chapter 1' })).toBeVisible()
  const flats = canvas.getByRole('button', { name: /^Salt Flats, scene/ })
  const ferry = canvas.getByRole('button', { name: /^The Ferry, scene/ })
  await expect(flats).toBeVisible()

  // The Ferry goes above Salt Flats, inside its chapter's group.
  await ferry.focus()
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowUp')
  await expect(ferry).toBeFocused()

  // A note, and an arrow from it to Salt Flats drawn with the keyboard.
  await page.getByRole('button', { name: 'Note', exact: true }).click()
  await page.getByRole('textbox', { name: 'Note text' }).fill('Why does Mara leave?')
  await page.keyboard.press('Escape')
  const note = canvas.getByRole('button', { name: 'Note: Why does Mara leave?' })
  await expect(note).toBeFocused()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Draw an arrow from here' }).click()
  await flats.focus()
  await page.keyboard.press('Enter')
  await expect(
    canvas.getByRole('button', { name: 'Arrow from Why does Mara leave? to Salt Flats' }),
  ).toBeAttached()

  // Commit: the two scenes swap in Chapter 1.
  await page.getByRole('button', { name: 'Commit to manuscript' }).click()
  const dialog = page.getByRole('dialog', { name: 'Commit to manuscript' })
  await expect(dialog.getByText('2 scenes move.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Commit', exact: true }).click()
  await expect(page.getByText('Manuscript order updated: 2 scenes moved.')).toBeAttached()

  await toLens(page, 'Board')
  // The Board shows the chapters, never the whiteboard's cards.
  await expect(page.getByRole('menuitemradio', { name: 'Canvas' })).toHaveCount(0)
  const chapter = page.getByRole('listitem', { name: 'Chapter 1' })
  await expect(chapter.locator('[data-scene]').first()).toHaveAttribute('aria-label', /^The Ferry/)

  // The whiteboard is kept, in World: the note and the arrow are still there.
  await toLens(page, 'World')
  await expect(canvas.getByRole('button', { name: 'Note: Why does Mara leave?' })).toBeVisible()
  await page.getByRole('button', { name: 'Commit to manuscript' }).click()
  await expect(dialog.getByText('The manuscript already follows the whiteboard.')).toBeVisible()
})

test('Whiteboard: a note opened for editing takes the caret, so typing lands in it', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const canvas = await newWhiteboard(page)
  await page.getByRole('button', { name: 'Note', exact: true }).click()
  const field = page.getByRole('textbox', { name: 'Note text' })
  await expect(field).toBeFocused()
  await page.keyboard.type('Who rows the ferry?')
  await page.keyboard.press('Escape')
  const note = canvas.getByRole('button', { name: 'Note: Who rows the ferry?' })
  await expect(note).toBeFocused()

  // Editing it again, from the keyboard, puts the caret back in it.
  await page.keyboard.press('Enter')
  await expect(field).toBeFocused()
  expect(errors).toEqual([])
})

test('Whiteboard: Shift and a drag pick several cards, which then move together', async ({
  page,
}) => {
  const canvas = await newWhiteboard(page)
  await canvas.getByRole('button', { name: 'Lay out every scene' }).click()
  const group = canvas.getByRole('button', { name: 'Group Chapter 2' })
  const rousse = canvas.getByRole('button', { name: /^Rousse, scene/ })
  const night = canvas.getByRole('button', { name: /^Night Crossing, scene/ })
  const letter = canvas.getByRole('button', { name: /^The Letter, scene/ })
  await expect(night).toBeVisible()

  // From the corner of the group to the middle of Night Crossing: two cards, not the group.
  const g = (await group.boundingBox())!
  const n = (await night.boundingBox())!
  await page.keyboard.down('Shift')
  await page.mouse.move(g.x + 4, g.y + 4)
  await page.mouse.down()
  await page.mouse.move(n.x + n.width / 2, n.y + n.height / 2, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(page.getByText('2 cards picked.')).toBeAttached()
  await expect(rousse).toHaveClass(/selected/)
  await expect(night).toHaveClass(/selected/)
  await expect(letter).not.toHaveClass(/selected/)
  await expect(group).not.toHaveClass(/selected/)

  // Dragging one moves both; The Letter stays.
  const r = (await rousse.boundingBox())!
  const l = (await letter.boundingBox())!
  await page.mouse.move(r.x + 30, r.y + 30)
  await page.mouse.down()
  await page.mouse.move(r.x + 230, r.y + 30, { steps: 8 })
  await page.mouse.up()
  expect((await night.boundingBox())!.x).toBeGreaterThan(n.x + 150)
  expect((await letter.boundingBox())!.x).toBeCloseTo(l.x, 0)
})
