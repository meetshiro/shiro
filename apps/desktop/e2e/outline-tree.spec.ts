import { expect, test } from '@playwright/test'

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

test('the manuscript outline turns into a tree that folds, and remembers it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = page.getByRole('navigation', { name: 'Outline' })
  await expect(outline.getByRole('link', { name: /^Salt Flats,/ })).toHaveAttribute(
    'aria-current',
    'page',
  )
  // In lines, the switch shows with the chapters, while the pointer is on the outline.
  await outline.hover()
  await page.getByRole('button', { name: 'Show as a tree' }).click()
  const tree = page.getByTestId('outline-tree')
  await expect(tree).toBeVisible()
  const chapter2 = tree.getByRole('button', { name: 'Fold or unfold Chapter 2' })
  await expect(chapter2).toHaveAttribute('aria-expanded', 'true')
  await chapter2.click()
  await expect(chapter2).toHaveAttribute('aria-expanded', 'false')
  await expect(tree.getByRole('link', { name: /^Rousse,/ })).toHaveCount(0)
  await tree.getByRole('link', { name: /^The Ferry,/ }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')

  // The view and the folding stay after a reload.
  await page.reload()
  await expect(page.getByTestId('outline-tree')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Fold or unfold Chapter 2' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  // Opening a scene in a folded chapter opens the chapter.
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(page.getByRole('button', { name: 'Fold or unfold Chapter 2' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )

  // And back to lines: in the tree the switch is always there, without hovering.
  await page.mouse.move(900, 500)
  await expect(page.getByRole('button', { name: 'Show as lines' })).toBeVisible()
  await page.getByRole('button', { name: 'Show as lines' }).click()
  await expect(page.getByTestId('outline-tree')).toHaveCount(0)
  await expect(outline.getByRole('link', { name: /^Rousse,/ })).toBeVisible()
})

test('scenes and chapters drag into a new order in the tree, or move with Alt+arrows', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('navigation', { name: 'Outline' }).hover()
  await page.getByRole('button', { name: 'Show as a tree' }).click()
  const tree = page.getByTestId('outline-tree')
  await expect(tree).toBeVisible()
  const scenesOf = (chapter: string) =>
    tree.getByRole('region', { name: chapter }).locator('a[data-scene]')
  const names = async (chapter: string) =>
    (await scenesOf(chapter).allInnerTexts()).map((s) => s.trim())

  // A scene dropped on the lower half of another lands after it.
  await tree
    .getByRole('link', { name: /^Salt Flats,/ })
    .dragTo(tree.getByRole('link', { name: /^The Ferry,/ }), { targetPosition: { x: 40, y: 20 } })
  await expect.poll(() => names('Chapter 1')).toEqual(['The Ferry', 'Salt Flats'])

  // Dropped on a chapter's row, it goes to that chapter's end.
  await tree
    .getByRole('link', { name: /^The Ferry,/ })
    .dragTo(tree.getByRole('link', { name: 'Chapter 2', exact: true }))
  await expect.poll(() => names('Chapter 1')).toEqual(['Salt Flats'])
  await expect
    .poll(() => names('Chapter 2'))
    .toEqual(['Rousse', 'Night Crossing', 'The Letter', 'The Ferry'])

  // Alt+Up from a chapter's first scene goes to the end of the chapter before.
  await tree.getByRole('link', { name: /^Rousse,/ }).focus()
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(() => names('Chapter 1')).toEqual(['Salt Flats', 'Rousse'])
  await expect(tree.getByRole('link', { name: /^Rousse,/ })).toBeFocused()
  await expect(tree.getByRole('status')).toHaveText('Rousse moved to Chapter 1, 2 of 2.')

  // Chapters reorder the same way, and the ones Shiro named take the number of their new place.
  const chapters = async () =>
    (await tree.getByTestId('outline-chapter').allInnerTexts()).map((s) => s.trim())
  await tree
    .getByRole('link', { name: 'Chapter 3', exact: true })
    .dragTo(tree.getByRole('link', { name: 'Chapter 1', exact: true }), {
      targetPosition: { x: 40, y: 2 },
    })
  await expect.poll(() => names('Chapter 1')).toEqual(['The Harbour', 'What Joss Kept', 'Low Tide'])
  await expect.poll(chapters).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])
  await expect.poll(() => names('Chapter 2')).toEqual(['Salt Flats', 'Rousse'])
  // A folded chapter stays folded as it moves, though its folder is renamed.
  await tree.getByRole('button', { name: 'Fold or unfold Chapter 4' }).click()
  await expect(tree.getByRole('button', { name: 'Fold or unfold Chapter 4' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(chapters).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])
  const wreck = tree.getByRole('button', { name: 'Fold or unfold Chapter 3' })
  await expect(wreck).toBeFocused()
  await expect(wreck).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(() => names('Chapter 4')).toEqual(['Night Crossing', 'The Letter', 'The Ferry'])

  // The scene being written stays open through it all.
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Salt Flats')

  // A double-click names a chapter in place (its page opens with the first click); the writer's
  // name stays as it moves.
  await tree.getByRole('link', { name: 'Chapter 2', exact: true }).dblclick()
  const field = tree.getByTestId('outline-chapter-name')
  await expect(field).toBeFocused()
  await field.fill('The Flats')
  await field.press('Enter')
  await expect.poll(chapters).toEqual(['Chapter 1', 'The Flats', 'Chapter 3', 'Chapter 4'])
  await expect(tree.getByRole('link', { name: 'The Flats', exact: true })).toBeFocused()
  await page.keyboard.press('Alt+ArrowDown')
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(chapters).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'The Flats'])
  await expect.poll(() => names('The Flats')).toEqual(['Salt Flats', 'Rousse'])
  // F2 names it too, and Escape leaves the name as it was.
  await page.keyboard.press('F2')
  await tree.getByTestId('outline-chapter-name').fill('Nothing')
  await page.keyboard.press('Escape')
  await expect.poll(chapters).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'The Flats'])
})

test('New in the tree makes a scene or a chapter where the writer is', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('navigation', { name: 'Outline' }).hover()
  await page.getByRole('button', { name: 'Show as a tree' }).click()
  const tree = page.getByTestId('outline-tree')
  const names = async (chapter: string) =>
    (
      await tree.getByRole('region', { name: chapter }).locator('a[data-scene]').allInnerTexts()
    ).map((s) => s.trim())
  const before = await names('Chapter 1')

  // A scene, right after the one open: a novel numbers it by its place, and the caret is in its
  // text, its number faint in the title box (docs/specs/2026-11-22-scene-names.md).
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-scene').click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveAttribute(
    'placeholder',
    '2',
  )
  await expect(page.getByRole('textbox', { name: 'Scene title' })).not.toBeFocused()
  await expect.poll(() => names('Chapter 1')).toEqual([before[0], '2', ...before.slice(1)])

  // A chapter, after the current one, with its first scene: the chapters after it renumber.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter').click()
  await expect.poll(() => names('Chapter 2')).toEqual(['1'])
  await expect(tree.getByRole('region', { name: 'Chapter 3' })).toBeVisible()
  await expect(tree.getByRole('link', { name: /^Rousse,/ })).toHaveCount(1)

  // New follows the book's names (Settings › Book): outside fiction the unit is a section, and
  // independent chapters are essays.
  await page.goto('/#/p/sample/publish?section=book')
  await page.getByTestId('book-fiction-false').click()
  await page.getByRole('radio', { name: 'Independent' }).click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('outline-new').click()
  await expect(page.getByTestId('outline-new-scene').locator('.new-name')).toHaveText('Section')
  await expect(page.getByTestId('outline-new-chapter').locator('.new-name')).toHaveText('Essay')
  await page.getByTestId('outline-new-scene').click()
  // Outside fiction a new section is named first, "Section 2" until then, and the interface
  // says section too.
  const title = page.getByRole('textbox', { name: 'Section title' })
  await expect(title).toHaveAttribute('placeholder', 'Section 2')
  await expect(title).toBeFocused()
})
