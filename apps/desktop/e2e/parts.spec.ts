import { expect, test } from '@playwright/test'

// Parts of the book (Vault.outline): a part is a folder that holds everything under it. New › Part
// in Write's outline takes in what follows it (the whole book for the first part); what it holds
// sits a step in under its name; chapters and scenes move into and out of parts; Settings › Book
// numbers chapters on through the book or in each part; the Board heads a part's columns with its
// name.

test.beforeEach(async ({ page }) => {
  await page.route('**/api.meetshiro.com/**', (r) => r.abort())
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true, outline: 'tree' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('New makes a part that takes the book in, chapters move out of it and in, and number in each part', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const tree = page.getByTestId('outline-tree')
  await expect(tree).toBeVisible()
  const chapters = async () =>
    (await tree.getByTestId('outline-chapter').allInnerTexts()).map((s) => s.trim())
  const inPart = async () =>
    (await tree.locator('section.in-part [data-testid="outline-chapter"]').allInnerTexts()).map(
      (s) => s.trim(),
    )
  const names = async (chapter: string) =>
    (
      await tree.getByRole('region', { name: chapter }).locator('a[data-scene]').allInnerTexts()
    ).map((s) => s.trim())

  // New › Part, in a book with no part yet: the part starts at the first chapter and takes the
  // book in. Its page opens, its name selected to be named; no chapter is made.
  await page.getByTestId('outline-new').click()
  await expect(page.getByTestId('outline-new-part').locator('.new-name')).toHaveText('Part')
  await page.getByTestId('outline-new-part').click()
  await expect(page.getByTestId('part-page')).toBeVisible()
  await expect(page.getByTestId('part-name')).toHaveValue('Part 1')
  await expect(page.getByTestId('part-name')).toBeFocused()
  await expect(tree.getByTestId('outline-part')).toHaveText('Part 1')
  await expect.poll(chapters).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])
  await expect.poll(inPart).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])
  await expect.poll(() => names('Chapter 1')).toEqual(['Salt Flats', 'The Ferry'])

  // Alt+Down on the part's last chapter takes it out, just after the part.
  await tree.getByRole('link', { name: 'Chapter 4', exact: true }).focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(inPart).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3'])
  await expect(tree.getByRole('status')).toHaveText('Chapter 4 moved to 2 of 2 chapters.')
  await expect.poll(() => names('Chapter 4')).toEqual(['The Wreck'])
  // What the part holds sits a step in under its name; the chapter outside it is back at the edge.
  const left = async (chapter: string) =>
    (await tree.getByRole('link', { name: chapter, exact: true }).locator('.label').boundingBox())!
      .x
  expect((await left('Chapter 3')) - (await left('Chapter 4'))).toBe(12)
  // And Alt+Up, on the chapter after the part, takes it in again, at the part's end.
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(inPart).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])
  await expect(tree.getByRole('status')).toHaveText('Chapter 4 moved to Part 1, 4 of 4 chapters.')
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(inPart).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3'])

  // A folded part hides its chapters.
  const fold = tree.getByRole('button', { name: 'Fold or unfold Part 1' })
  await fold.click()
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(inPart).toEqual([])
  await fold.click()

  // A double-click names the part in place.
  await tree.getByTestId('outline-part').dblclick()
  await tree.getByTestId('outline-part-name').fill('Arrival')
  await tree.getByTestId('outline-part-name').press('Enter')
  await expect(tree.getByTestId('outline-part')).toHaveText('Arrival')

  // Settings › Book: chapter numbers from 1 in each part, the ones outside parts among themselves.
  await page.goto('/#/p/sample/publish?section=book')
  await page.getByTestId('book-chapter-numbers-part').click()
  await expect(page.getByTestId('book-chapter-numbers-part')).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect.poll(chapters).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 1'])
  await expect.poll(inPart).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3'])

  // The part's page is its own page, as it prints: its place, its name, an epigraph the writer adds,
  // and its contents lower down, each chapter opening its own page with the part in its path.
  await tree.getByTestId('outline-part').click()
  await expect(page.getByTestId('part-page')).toBeVisible()
  await expect(page.getByTestId('chapter-page')).toHaveCount(0)
  await expect(page.getByTestId('part-label')).toHaveText('Part One')
  await expect(page.getByTestId('part-name')).toHaveValue('Arrival')
  await expect(page.getByTestId('part-total')).toContainText('3 chapters')
  const epigraph = page.getByTestId('part-epigraph')
  await epigraph.fill('All that we see is a dream.')
  await epigraph.blur()

  // The panel beside it is the part's: its summary and target, not the scene opened before.
  await page.getByTestId('scene-page-toggle').click()
  const details = page.getByTestId('part-details')
  await expect(details).toBeVisible()
  await expect(page.getByTestId('scene-card')).toHaveCount(0)
  await page.getByTestId('part-summary').fill('They arrive.')
  await page.getByTestId('part-summary').blur()
  await page.getByTestId('part-target').fill('5000')
  await page.getByTestId('part-target').press('Enter')
  await expect(page.getByTestId('part-words')).toContainText('/ 5,000')
  // The outline makes way for the panel at this width: closed, it comes back.
  await page.getByTestId('scene-page-toggle').click()
  await expect(details).toHaveCount(0)

  await page.getByTestId('part-chapter').nth(1).click()
  await expect(page.getByTestId('chapter-part')).toHaveText('Arrival')
  // Back on the part's page, what the writer typed is still there.
  await page.getByTestId('chapter-part').click()
  await expect(page.getByTestId('part-epigraph')).toHaveText('All that we see is a dream.')

  // Folded, the part's divider says how many chapters it holds.
  const folds = tree.getByRole('button', { name: 'Fold or unfold Arrival' })
  await folds.click()
  await expect(tree.getByTestId('outline-part-count')).toHaveText('3 chapters')
  await folds.click()
  await expect(tree.getByTestId('outline-part-count')).toHaveCount(0)

  // The Board heads the part's first column with its name, on a line that runs over the columns
  // the part holds and stops with it: the chapter after the part, outside it, has none.
  await page.goto('/#/p/sample/board')
  const band = page.getByTestId('column-part')
  await expect(band.locator('.colpart-name')).toHaveText('Arrival')
  await expect(band).toHaveCount(4)
  await expect(band.nth(2)).toHaveClass(/\bon\b/)
  await expect(band.nth(2)).toHaveClass(/\bjoined\b/)
  await expect(band.nth(3)).not.toHaveClass(/\bon\b/)
})

test('the Board shows what a part holds in Cards, List and Grid, and scenes outside chapters where they sit', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const tree = page.getByTestId('outline-tree')
  await expect(tree).toBeVisible()
  // A part that takes the book in; the first scene before it, a file of the book's own; the last
  // chapter after it, outside it.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-part').click()
  await expect(page.getByTestId('part-name')).toHaveValue('Part 1')
  await tree.getByRole('link', { name: /^Salt Flats,/ }).focus()
  await page.keyboard.press('Alt+ArrowUp')
  await page.keyboard.press('Alt+ArrowUp')
  await expect(tree.getByRole('status')).toHaveText(
    'Salt Flats moved out of the chapters, into the book.',
  )
  await tree.getByRole('link', { name: 'Chapter 4', exact: true }).focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(tree.getByRole('status')).toHaveText('Chapter 4 moved to 2 of 2 chapters.')

  // Cards: a column per chapter in reading order, the scene before the part in a column of its
  // own, named for what it is; the part's line runs over its three chapters only.
  await page.goto('/#/p/sample/board')
  const columns = page.locator('section.column[data-column]')
  const titles = async () =>
    columns.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  await expect
    .poll(titles)
    .toEqual(['Outside chapters', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])
  const band = page.getByTestId('column-part')
  await expect(band.locator('.colpart-name')).toHaveText('Part 1')
  await expect
    .poll(() => band.evaluateAll((els) => els.map((el) => el.classList.contains('on'))))
    .toEqual([false, true, true, true, false])

  // A scene added to that column lands after its last scene, still before the part.
  await page.getByRole('button', { name: 'New scene in Outside chapters' }).click()
  await page.getByTestId('scene-composer').fill('Preface')
  await page.getByTestId('scene-composer').press('Enter')
  await page.keyboard.press('Escape')
  await expect(columns.first().locator('.slot[data-scene]')).toHaveCount(2)
  await expect
    .poll(titles)
    .toEqual(['Outside chapters', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])

  // A card moved (Space, Left, Space) from a chapter of the part to the column before the part
  // leaves the part.
  const ferry = page.locator('.slot[data-scene="SAMPLE0102"]')
  await ferry.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')
  await expect(columns.first().locator('.slot[data-scene]')).toHaveCount(3)
  await expect(columns.nth(1).locator('.slot[data-scene]')).toHaveCount(0)

  // List: the part's name heads its chapters, which sit a step in; the chapter after it does not.
  await page.locator('[data-mode="list"]').first().click()
  await expect(page.getByTestId('list-part')).toHaveText('Part 1')
  const groups = page.locator('.list tbody')
  await expect
    .poll(() => groups.evaluateAll((els) => els.map((el) => el.classList.contains('in-part'))))
    .toEqual([false, true, true, true, false])
  await expect(groups.first().locator('tr.chapter .ctitle')).toHaveText('Outside chapters')

  // Grid: each scene says its part and its chapter.
  await page.getByTestId('board-more').click()
  await page.locator('[data-mode="grid"]').first().click()
  const where = page.locator('button.scene .chapter')
  await expect(where.first()).toHaveText('Part 1 › Chapter 2')
  await expect(where.last()).toHaveText('Chapter 4')

  // Back in Write, the outline has the same order.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(tree.locator('section.loose:not(.in-part) a[data-scene]')).toHaveText([
    'The Ferry',
    'Salt Flats',
    'Preface',
  ])
  await expect(tree.locator('section.in-part a[data-scene]').first()).toContainText('Rousse')
})

test('a new part takes what follows it, and a scene or chapter dragged out of a part is outside it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const tree = page.getByTestId('outline-tree')
  await expect(tree).toBeVisible()
  /** The outline's rows as they read, top to bottom: parts, chapters and scenes. */
  const rows = async () =>
    (
      await tree
        .locator(
          '[data-testid="outline-part"] .label, [data-testid="outline-chapter"], a[data-scene]',
        )
        .allTextContents()
    ).map((s) => s.trim())
  const inPart = async () =>
    (await tree.locator('section.in-part [data-testid="outline-chapter"]').allInnerTexts()).map(
      (s) => s.trim(),
    )
  const newPart = async () => {
    await page.getByTestId('outline-new').click()
    await page.getByTestId('outline-new-part').click()
  }

  // The first part takes the book in. A second one, made from a scene of Chapter 2, starts after
  // that chapter and takes the rest of the part with it.
  await newPart()
  await expect(page.getByTestId('part-name')).toHaveValue('Part 1')
  await tree.getByRole('link', { name: /^Night Crossing,/ }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Night Crossing')
  await newPart()
  await expect(page.getByTestId('part-name')).toHaveValue('Part 2')
  await expect(page.getByTestId('part-name')).toBeFocused()
  await expect(page.getByTestId('part-total')).toContainText('2 chapters')
  await expect
    .poll(rows)
    .toEqual([
      'Part 1',
      'Chapter 1',
      'Salt Flats',
      'The Ferry',
      'Chapter 2',
      'Rousse',
      'Night Crossing',
      'The Letter',
      'Part 2',
      'Chapter 3',
      'The Harbour',
      'What Joss Kept',
      'Low Tide',
      'Chapter 4',
      'The Wreck',
    ])
  await expect.poll(inPart).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4'])

  // From the last chapter of the book there is nothing to take: a first chapter and a scene.
  await tree.getByRole('link', { name: /^The Wreck,/ }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Wreck')
  await newPart()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveAttribute(
    'placeholder',
    '1',
  )
  await expect(tree.getByTestId('outline-part')).toHaveText(['Part 1', 'Part 2', 'Part 3'])
  await expect.poll(async () => (await rows()).slice(-3)).toEqual(['Part 3', 'Chapter 5', '1'])

  // The book's last scene, dragged to the left under itself, leaves its chapter and its part: the
  // line starts at the outline's edge, and the scene lands after the part, outside any chapter.
  const last = tree.getByRole('link', { name: /^1,/ })
  await last.dragTo(last, { targetPosition: { x: 12, y: 24 } })
  await expect(tree.getByRole('status')).toHaveText('1 moved out of the chapters, into the book.')
  await expect.poll(async () => (await rows()).slice(-3)).toEqual(['Part 3', 'Chapter 5', '1'])
  await expect(tree.locator('section.loose:not(.in-part) a[data-scene]')).toHaveText('1')

  // The keyboard's way out: Alt+Up from the book's first scene leaves its chapter, then its part,
  // and the scene sits before the part, a file of the book's own.
  await tree.getByRole('link', { name: /^Salt Flats,/ }).focus()
  await page.keyboard.press('Alt+ArrowUp')
  await expect(tree.getByRole('status')).toHaveText(
    'Salt Flats moved to Part 1, outside its chapters.',
  )
  await page.keyboard.press('Alt+ArrowUp')
  await expect(tree.getByRole('status')).toHaveText(
    'Salt Flats moved out of the chapters, into the book.',
  )
  await expect
    .poll(async () => (await rows()).slice(0, 4))
    .toEqual(['Salt Flats', 'Part 1', 'Chapter 1', 'The Ferry'])
  await expect(tree.getByRole('link', { name: /^Salt Flats,/ })).toBeFocused()
  // And Alt+Down takes it back into the chapter after it, at its start.
  await page.keyboard.press('Alt+ArrowDown')
  await expect
    .poll(async () => (await rows()).slice(0, 4))
    .toEqual(['Part 1', 'Chapter 1', 'Salt Flats', 'The Ferry'])

  // A chapter dropped on a part's row goes into that part, at its end.
  await tree
    .getByRole('link', { name: 'Chapter 5', exact: true })
    .dragTo(tree.getByTestId('outline-part').first(), { targetPosition: { x: 60, y: 22 } })
  await expect(tree.getByRole('status')).toHaveText('Chapter 3 moved to Part 1, 3 of 3 chapters.')
  // Part 3, which Shiro named and which holds nothing now, is still a part: Part 3.
  await expect(tree.getByTestId('outline-part')).toHaveText(['Part 1', 'Part 2', 'Part 3'])
  await expect
    .poll(inPart)
    .toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4', 'Chapter 5'])
})
