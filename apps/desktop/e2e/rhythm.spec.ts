import { expect, test, type Page } from '@playwright/test'

// The writer's rhythm (docs/goals): daily or weekly, for every book. The sample book wrote every
// day lately, so its days count in either rhythm.

async function weekly(page: Page, perWeek = 3) {
  await page.addInitScript((n) => {
    localStorage.setItem(
      'shiro.rhythm',
      JSON.stringify({ rhythm: { mode: 'weekly', perWeek: n, forgive: true } }),
    )
  }, perWeek)
}

test('a writer who counts by the week sees the week on Home, in Write and in Progress', async ({
  page,
}) => {
  await weekly(page)
  await page.goto('/#/')
  const today = page.getByTestId('home-today')
  await expect(today).toContainText('This week')
  await expect(today).toContainText(/of 3 this week|of 3 · the week holds/)
  // The planned sessions, then the two spare days.
  await expect(today.locator('.rings i')).toHaveCount(5)
  await expect(today.locator('.streak')).toContainText(/weeks?|Week 1/)

  await page.goto('/#/p/sample/write')
  await page.getByRole('button', { name: /^This week \d+%/ }).click()
  await expect(page.getByTestId('goal-sessions')).toContainText(/of 3 sessions/)

  await page.goto('/#/settings/progress')
  await page.getByRole('radio', { name: 'Year' }).click()
  await expect(page.getByTestId('progress-squares').locator('.square')).toHaveCount(
    await page.evaluate(() => {
      // The weeks this year touches, Monday first.
      const y = new Date().getFullYear()
      const first = new Date(y, 0, 1)
      first.setDate(first.getDate() - ((first.getDay() + 6) % 7))
      const last = new Date(y, 11, 31)
      return Math.round((last.getTime() - first.getTime()) / (7 * 86_400_000) + 0.5)
    }),
  )
  await expect(page.getByTestId('progress-records')).toContainText('most weeks in a row')
})

test('You › Rhythm switches the count, and a break keeps the run', async ({ page }) => {
  await page.goto('/#/settings/rhythm')
  const rhythm = page.getByTestId('rhythm-page')
  // Writers start by the day, as before.
  await expect(page.getByTestId('rhythm-daily')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('rhythm-weekly').click()
  await expect(page.getByTestId('rhythm-per-week')).toHaveText('3')
  await rhythm.getByRole('button', { name: 'More' }).click()
  await expect(page.getByTestId('rhythm-per-week')).toHaveText('4')
  await page.getByTestId('rhythm-take-break').click()
  await expect(page.getByTestId('rhythm-end-break')).toBeVisible()

  await page.goto('/#/')
  const today = page.getByTestId('home-today')
  await expect(today).toContainText('On a break')
  await expect(today).toContainText('kept')
  await today.getByRole('button', { name: 'End the break' }).click()
  await expect(today).toContainText(/of 4 this week|of 4 · the week holds/)
})

test('You › Notifications keeps the writing time on this device', async ({ page }) => {
  await weekly(page)
  // Reminders moved into Notifications; the old address still opens it.
  await page.goto('/#/settings/reminders')
  await expect(page).toHaveURL(/settings\/notifications/)
  await expect(page.getByTestId('reminders-page')).toBeVisible()
  // The day's word goal has its own notice only in a weekly rhythm.
  await expect(page.getByTestId('notice-wordGoal')).toBeVisible()
  await page.getByTestId('notice-records').click()
  await expect(page.getByTestId('notice-records')).toHaveAttribute('aria-checked', 'false')
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('shiro.reminders') ?? '{}').notices?.records,
    ),
  ).toBe(false)
})
