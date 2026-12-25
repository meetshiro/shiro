import { expect, test } from '@playwright/test'
import { boardView } from './board'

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

test('Grid: write a beat, move it with the keyboard, and filter to one plotline', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await boardView(page, 'Grid')
  const grid = page.getByRole('table', { name: 'Plot grid' })
  await expect(grid).toBeVisible()
  await grid.getByRole('button', { name: 'Add a beat for Main plot in Salt Flats' }).click()
  await page.getByRole('textbox', { name: 'Beat for Main plot in Salt Flats' }).fill('Mara leaves')
  await page.keyboard.press('Enter')
  const beat = grid.getByRole('button', { name: 'Main plot in Salt Flats: Mara leaves' })
  await expect(beat).toBeFocused()

  await page.keyboard.press('Alt+ArrowRight')
  await expect(
    grid.getByRole('button', { name: 'Main plot in The Ferry: Mara leaves' }),
  ).toBeFocused()
  await expect(page.getByText('Main plot moved to The Ferry.')).toBeAttached()

  // A new plotline becomes a row; filtering to Main plot keeps only The Ferry.
  await page.getByRole('button', { name: 'Plotline', exact: true }).click()
  await page.getByRole('textbox', { name: 'Plotline name' }).fill("Mara's arc")
  await page.keyboard.press('Enter')
  await expect(grid.getByRole('rowheader', { name: "Mara's arc" })).toBeVisible()
  await grid.getByRole('button', { name: 'Main plot', exact: true }).click()
  await expect(grid.getByRole('columnheader')).toHaveCount(2)
  await expect(page.getByText('Only Main plot')).toBeVisible()

  // The beat is in the scene's front matter, so it is still there after another view.
  await grid.getByRole('button', { name: 'Main plot', exact: true }).click()
  await page.getByRole('radio', { name: 'Cards' }).click()
  await boardView(page, 'Grid')
  await expect(
    page.getByRole('button', { name: 'Main plot in The Ferry: Mara leaves' }),
  ).toBeVisible()
})

test('Timeline: scenes in story order, a column per moment, moved by days with the keyboard', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await boardView(page, 'Timeline')
  const mara = page.getByRole('region', { name: 'Lane Mara' })
  await expect(mara).toBeVisible()
  await expect(page.getByRole('region', { name: 'Lane Rousse' })).toBeVisible()
  const flats = mara.getByRole('button', { name: 'Salt Flats, Day 1, dawn' })
  await flats.focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(mara.getByRole('button', { name: 'Salt Flats, Day 2, dawn' })).toBeFocused()
  await expect(page.getByText('Salt Flats moved to Day 2, dawn.')).toBeAttached()

  // The reading path: the book's order drawn through the lanes. Salt Flats now comes after
  // The Ferry in story time, and nothing says it is a flashback.
  await page.getByTestId('timeline-path').click()
  await expect(page.getByTestId('timeline-path-line')).toBeVisible()
  const back = page.getByRole('status').filter({ hasText: 'Story time goes back' })
  await expect(back).toContainText('“The Ferry” happens before “Salt Flats”')
  await expect(page.getByTestId('timeline-path-line').locator('line.flash')).toHaveCount(0)

  // Salt Flats opens the book and is set after the scene that follows it: framed as a
  // flash-forward, the way back from it is the frame's doing, drawn like a flashback's.
  await page.evaluate(() =>
    (
      window as unknown as {
        __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
      }
    ).__shiroOutside('sample', 'Manuscript/01 Chapter 1/01 Salt Flats.md', (old) =>
      old.replace(/^type: scene\n/m, 'type: scene\nframe: flash-forward\n'),
    ),
  )
  await expect(mara.getByRole('button', { name: 'Salt Flats, Day 2, dawn' })).toContainText(
    'Flash-forward',
  )
  await expect(back).toHaveCount(0)
  await expect(page.getByTestId('timeline-path-line').locator('line.flash')).toHaveCount(1)

  // Lanes by label and by plotline.
  await page.getByRole('radio', { name: 'Labels' }).click()
  await expect(page.getByRole('region', { name: 'Lane Main plot' })).toBeVisible()
  await page.getByRole('radio', { name: 'Plotlines' }).click()
  await expect(page.getByRole('region', { name: 'Lane No plotline' })).toBeVisible()
})

test('Timeline: a scene with no story time waits after the scene before it, dashed', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await boardView(page, 'Timeline')
  const ferry = page.getByRole('button', { name: 'The Ferry, Day 1, morning' })
  await ferry.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Show in the panel' }).click()
  const time = page.getByTestId('scene-page').getByRole('textbox', { name: 'Story time' })
  await time.fill('')
  await time.press('Tab')
  await page.keyboard.press('Escape')
  const placed = page.getByRole('button', {
    name: 'The Ferry, no story time yet, after the scene before it in the book',
  })
  await expect(placed).toHaveAttribute('data-testid', 'timeline-placed')
  // Alt with an arrow gives it the time of the moment beside it.
  await placed.focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(page.getByRole('button', { name: 'The Ferry, Day 1, noon' })).toBeFocused()
})

test('Timeline: the whole series in one story order when the books are dated, a lane per book', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await boardView(page, 'Timeline')
  // Story days do not line up across books: one book's Day 1 is not another's.
  await expect(page.getByRole('region', { name: 'Lane Mara' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Whole series' })).toHaveCount(0)

  const date = (id: string, path: string, time: string) =>
    page.evaluate(
      ([id, path, time]) =>
        (
          window as unknown as {
            __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
          }
        ).__shiroOutside(id, path, (old) =>
          old.replace(/^story_time: .*$/m, `story_time: ${time}`),
        ),
      [id, path, time] as const,
    )
  const scenes = [
    '01 Chapter 1/01 Salt Flats',
    '01 Chapter 1/02 The Ferry',
    '02 Chapter 2/01 Rousse',
    '02 Chapter 2/02 Night Crossing',
    '02 Chapter 2/03 The Letter',
    '03 Chapter 3/01 The Harbour',
    '03 Chapter 3/02 What Joss Kept',
    '03 Chapter 3/03 Low Tide',
    '04 Chapter 4/01 The Wreck',
  ]
  for (const [i, s] of scenes.entries())
    await date('sample', `Manuscript/${s}.md`, `1912-04-${String(14 + i).padStart(2, '0')}`)
  await date('drowned-bell', 'Manuscript/01 Chapter 1/01 The Bell.md', '1911-10-02')
  await date('drowned-bell', 'Manuscript/01 Chapter 1/02 Ada.md', '1911-10-03')

  await page.getByRole('radio', { name: 'Whole series' }).click()
  const first = page.getByRole('region', { name: 'Lane The Drowned Bell' })
  const open = page.getByRole('region', { name: 'Lane Salt and Silence' })
  const bell = first.getByRole('button', { name: 'The Bell, 1911-10-02' })
  await expect(bell).toBeVisible()
  await expect(open.getByRole('button', { name: 'Salt Flats, 1912-04-14' })).toBeVisible()
  // Another book's scenes are shown, not moved; the open book's still move.
  await expect(bell).toHaveAttribute('aria-disabled', 'true')
  await bell.focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(first.getByRole('button', { name: 'The Bell, 1911-10-02' })).toBeVisible()
  await open.getByRole('button', { name: 'Salt Flats, 1912-04-14' }).focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(open.getByRole('button', { name: 'Salt Flats, 1912-04-15' })).toBeFocused()
})

test('Timeline: a new book says what it needs, and sets the first scene’s story time', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const title = page.getByTestId('new-project-page').getByLabel('Title')
  await expect(title).toBeFocused()
  await title.fill('Salt Marsh')
  await title.press('Enter')
  await page.getByTestId('new-project-page').getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/p\//)
  await page
    .getByRole('navigation', { name: 'Lens' })
    .getByRole('button', { name: 'Board' })
    .click()
  await boardView(page, 'Timeline')
  const empty = page.getByTestId('timeline-empty')
  await expect(empty).toContainText('Your book, in story order')
  // What the Timeline draws, on an example book.
  await expect(empty.getByTestId('timeline-sample')).toBeVisible()
  // Nothing to choose between yet: no lanes, no reading path.
  await expect(page.getByTestId('timeline-path')).toHaveCount(0)
  await empty.getByRole('button', { name: 'Set the first scene’s story time' }).click()
  const time = page.getByTestId('scene-page').getByRole('textbox', { name: 'Story time' })
  await expect(time).toBeFocused()
  await time.fill('Day 1')
  await time.press('Tab')
  await expect(page.getByTestId('timeline-block')).toHaveCount(1)
  await expect(page.getByTestId('timeline-empty')).toHaveCount(0)
})

test('Timeline: a scene dropped between two moments asks for its time, halfway filled in', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await boardView(page, 'Timeline')
  const flats = page.getByRole('button', { name: 'Salt Flats, Day 1, dawn' })
  const ferry = await page.getByRole('button', { name: 'The Ferry, Day 1, morning' }).boundingBox()
  const rousse = await page.getByRole('button', { name: 'Rousse, Day 1, noon' }).boundingBox()
  const from = (await flats.boundingBox())!
  // Between The Ferry (morning) and Rousse (noon): the gutter between their columns.
  const x = (ferry!.x + ferry!.width + rousse!.x) / 2
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, from.y + from.height / 2, { steps: 12 })
  await expect(page.getByTestId('timeline-insert')).toHaveText('Day 1 10:30')
  await page.mouse.up()
  const ask = page.getByTestId('timeline-ask')
  const field = ask.getByRole('textbox', { name: 'Story time of “Salt Flats”' })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('Day 1 10:30')
  // What Shiro cannot read is said, and nothing is written.
  await field.fill('soon')
  await field.press('Enter')
  await expect(ask.getByRole('alert')).toContainText('Shiro cannot read this as a story time')
  await field.fill('Day 1 10:00')
  await field.press('Enter')
  await expect(page.getByRole('button', { name: 'Salt Flats, Day 1 10:00' })).toBeFocused()
  await expect(ask).toHaveCount(0)
})

test('Timeline: to scale, the columns stand as far apart as the time between them', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await boardView(page, 'Timeline')
  const left = async (name: string) => (await page.getByRole('button', { name }).boundingBox())!.x
  const even = (await left('Rousse, Day 1, noon')) - (await left('The Ferry, Day 1, morning'))
  await page.getByTestId('timeline-spacing-scale').click()
  // Three hours apart, the shortest gap but one: wider than a column. A day and more: folded.
  const scaled = (await left('Rousse, Day 1, noon')) - (await left('The Ferry, Day 1, morning'))
  expect(scaled).toBeGreaterThan(even)
  await expect(page.getByTitle('A long gap, folded').first()).toBeAttached()
  // The choice is this device's, and stays.
  await page.reload()
  await boardView(page, 'Timeline')
  await expect(page.getByTestId('timeline-spacing-scale')).toHaveAttribute('aria-checked', 'true')
})

test('Timeline: a book without the Timeline extension does not list it in Tools', async ({
  page,
}) => {
  test.setTimeout(60_000)
  // A how-to book is non-fiction: no Timeline extension, so no story times and no Timeline.
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Salt Marsh')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Non-fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="how-to"]').click()
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/board/)
  await page.getByTestId('board-more').click()
  await expect(page.getByRole('menuitemradio', { name: 'Grid', exact: true })).toBeVisible()
  await expect(page.getByRole('menuitemradio', { name: 'Timeline', exact: true })).toHaveCount(0)
})
