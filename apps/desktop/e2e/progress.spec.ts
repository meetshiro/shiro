import { expect, test } from '@playwright/test'

// You › Progress: today against the day's goal, the period as a chart, each book, records, what
// the words were made of, sprints, and what Shiro's models did.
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

test('Progress opens on this week, with today against the day’s goal', async ({ page }) => {
  // A Thursday: the sample's days of writing end yesterday, and on a Monday the week opened on
  // holds none of them yet, so the card of what the words were made of has nothing to show.
  await page.clock.setFixedTime(new Date('2026-11-19T10:00:00'))
  await page.goto('/#/settings/progress')
  const you = page.getByTestId('you')
  // The window shows no title of its own any more (it keeps one for screen readers) and no Esc
  // hint: its header holds the close button alone.
  await expect(you.getByRole('heading', { name: 'Progress' })).toBeVisible()
  await expect(you.locator('header > *')).toHaveCount(2)
  await expect(you.locator('header > h2')).toHaveClass(/sr-only/)
  await expect(you.locator('header').getByRole('button', { name: 'Close' })).toBeVisible()
  await expect(you.getByText('Esc')).toHaveCount(0)

  await expect(you.getByTestId('progress-today')).toContainText('today')
  await expect(you.getByTestId('progress-today')).toContainText('words this week')
  // Week and Month draw a bar a day; the year keeps its grid.
  await expect(you.getByTestId('progress-bars')).toBeVisible()
  await expect(you.getByTestId('progress-heatmap')).toHaveCount(0)
  await expect(you.getByTestId('progress-books')).toContainText('Salt and Silence')
  await expect(you.getByTestId('progress-records')).toContainText('longest streak')
  await expect(you.getByTestId('progress-made')).toContainText('typed by you')
})

/** Mid-June of this year, or now if later: the sample's recent days then fall in this year. */
function midYear() {
  const now = new Date()
  const june = new Date(now.getFullYear(), 5, 15, 10)
  return now > june ? now : june
}

test('the year is a grid, and a day in it says where its words went', async ({ page }) => {
  // The year is the calendar year: on its first days the sample's recent words are last year's.
  await page.clock.setSystemTime(midYear())
  await page.goto('/#/settings/progress')
  const you = page.getByTestId('you')
  await you.getByRole('radio', { name: 'Year' }).click()
  const heat = you.getByTestId('progress-heatmap')
  await expect(heat).toBeVisible()
  await expect(you.getByTestId('progress-bars')).toHaveCount(0)

  // The days with words are the recent ones; the busiest is the writer's best day.
  const best = await you.getByTestId('progress-records').textContent()
  const words = /([\d,]+)\s*best day/.exec(best ?? '')?.[1]
  expect(words).toBeTruthy()
  const day = heat.locator(`button[title*="${words}"]`).first()
  await day.click()
  await expect(you.getByTestId('progress-day')).toContainText('Salt and Silence')
})

test('the hours card says when in the week the writing happens', async ({ page }) => {
  // The year is the calendar year: on its first days the sample's recent words are last year's.
  await page.clock.setSystemTime(midYear())
  await page.goto('/#/settings/progress')
  const you = page.getByTestId('you')
  await you.getByRole('radio', { name: 'Year' }).click()
  await expect(you.getByTestId('progress-hours')).toBeVisible()
  await expect(you.getByTestId('progress-made')).toContainText('You write most on')
})

test('a book’s cover opens it in Write', async ({ page }) => {
  await page.goto('/#/settings/progress')
  const you = page.getByTestId('you')
  await you
    .getByTestId('progress-books')
    .getByRole('button', { name: 'Open Salt and Silence' })
    .click()
  await expect(page).toHaveURL(/#\/p\/[^/]+\/write/)
  await expect(you).toHaveCount(0)
})
