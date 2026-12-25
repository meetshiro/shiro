import { expect, test, type Page } from '@playwright/test'
import { boardView } from './board'
import { pickOption } from './select'

// Story analysis, phase 5 (docs/analysis section 26): a book with its own calendar shows its
// scenes on a month grid with two moons, and the family tree hides a child born in book 3 while
// book 1 is open.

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

/** Moves within the app, as a link would, so the in-memory projects stay as they are. */
const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h
  }, hash)

/** Another app writes a file of a project or of the series around it. */
const outside = (page: Page, id: string, path: string, text: string) =>
  page.evaluate(
    ([id, path, text]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: string) => Promise<void>
        }
      ).__shiroOutside(id, path, text),
    [id, path, text] as const,
  )

/** Another app changes a scene's story time. */
const dated = (page: Page, path: string, time: string) =>
  page.evaluate(
    ([path, time]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside('sample', path, (old) =>
        old.replace(/^story_time: .*$/m, `story_time: ${time}`),
      ),
    [path, time] as const,
  )

const RECKONING = `---
id: SAMPLECAL001
type: calendar
day: { hours: 24, minutes: 60 }
week: [Moonday, Ashday, Tideday, Thornday, Starday, Restday]
months:
  - { name: Frostmoon, days: 30 }
  - { name: Thaw, days: 31 }
  - { name: Seedfall, days: 30, leap_days: 1 }
leap_years: { every: 4, except: 100, unless: 400 }
start: { weekday: Moonday }
eras:
  - { name: Before the Reckoning, short: BR, backwards: true }
  - { name: After the Reckoning, short: AR, first_year: 1 }
moons:
  - { name: Sel, cycle: 29.53, full: 3 }
  - { name: Vash, cycle: 11, full: 0 }
seasons:
  - { name: Winter, starts: { month: Frostmoon, day: 1 } }
  - { name: Spring, starts: { month: Thaw, day: 15 } }
format: '{day} {month} {year} {era}'
formats: ['{day} {month} {year}', '{month} {day}, {year} {era}']
---

The calendar of the islands, counted from the Reckoning.
`

test('a book with its own calendar shows its scenes on a month grid with two moons', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  await outside(page, 'tide-keepers', 'World/Calendars/The Reckoning.md', RECKONING)
  const entry = page.getByRole('article', { name: 'The Reckoning', exact: true })
  await go(page, '#/p/sample/world')
  await page.getByRole('link', { name: 'The Reckoning' }).first().click()
  await expect(entry.getByTestId('calendar-summary')).toContainText(
    '3 months, 91 days a year.92 days in a leap year.',
  )
  await expect(entry.getByTestId('calendar-summary')).toContainText(
    'Moons: Sel (29.53 days), Vash (11 days).',
  )

  // Publish › Story time: the book reads its story times in The Reckoning.
  await go(page, '#/p/sample/publish?section=storyTime')
  const settings = page.getByTestId('story-time-settings')
  await pickOption(settings.getByRole('combobox', { name: 'Calendar' }), 'The Reckoning')
  await expect(settings).toContainText('Dates read like 1 Frostmoon 1 AR.')

  // Three scenes are dated in it; The Ferry leaves its year out and takes Salt Flats'.
  await dated(page, 'Manuscript/01 Chapter 1/01 Salt Flats.md', '4 Thaw 12 AR, dawn')
  await dated(page, 'Manuscript/01 Chapter 1/02 The Ferry.md', '6 Thaw')
  await dated(page, 'Manuscript/03 Chapter 3/01 The Harbour.md', 'Thaw 20, 12 AR')

  // Most scenes are still in story days, so on the Board's Timeline the three dated ones say
  // their date and wait after the scene before them.
  await go(page, '#/p/sample/board')
  await boardView(page, 'Timeline')
  await expect(
    page.getByRole('button', {
      name: 'Salt Flats, 4 Thaw 12 AR, dawn, dated unlike most scenes, after the scene before it in the book',
    }),
  ).toBeVisible()

  // The calendar's months are on its page in the World, with the book's scenes on their days.
  await go(page, '#/p/sample/world')
  await page.getByRole('link', { name: 'The Reckoning' }).first().click()
  const cal = entry.getByTestId('calendar-view')
  await expect(cal.getByTestId('calendar-month')).toHaveText('Thaw 12 AR')
  const days = cal.getByTestId('calendar-day')
  await expect(days).toHaveCount(31)
  // The month starts on the right weekday: six days to a week, in the calendar's names.
  await expect(cal.getByRole('columnheader')).toHaveText([
    'Moonday',
    'Ashday',
    'Tideday',
    'Thornday',
    'Starday',
    'Restday',
  ])
  const day = (n: number) => cal.locator(`[data-testid="calendar-day"][data-day="${n}"]`)
  await expect(day(4).getByTestId('calendar-scene')).toHaveText('1 Salt Flats')
  await expect(day(6).getByTestId('calendar-scene')).toHaveText('2 The Ferry')
  await expect(day(20).getByTestId('calendar-scene')).toHaveText('6 The Harbour')
  // Two moons in the corner of every day, Vash full every eleven days.
  for (const n of [1, 15, 31]) await expect(day(n).getByTestId('moon')).toHaveCount(2)
  await expect(day(1).locator('[data-moon="Sel"]')).toBeVisible()
  await expect(day(1).locator('[data-moon="Vash"]')).toBeVisible()
  await expect(cal.locator('[data-moon="Vash"][data-phase="full"]').first()).toBeVisible()
  expect(await cal.locator('[data-moon="Vash"][data-phase="full"]').count()).toBeGreaterThanOrEqual(
    2,
  )
  await expect(day(4).locator('[data-moon="Sel"]')).toHaveAttribute('aria-label', /^Sel: /)
  // Spring starts as a band on the 15th.
  await expect(day(15).getByTestId('calendar-season')).toHaveText('Spring')
  // The year strip zooms out to every month; Seedfall has no scene.
  await page.getByRole('button', { name: 'Seedfall, no scenes' }).click()
  await expect(cal.getByTestId('calendar-month')).toHaveText('Seedfall 12 AR')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(cal.getByTestId('calendar-month')).toHaveText('Thaw 12 AR')
  // The other scenes keep their story days, which have no day on this calendar.
  await expect(cal).toContainText('scenes are dated in story days and have no day on the calendar')
})

test('a book in ISO dates shows its scenes on the Gregorian calendar in World’s Calendars', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  await dated(page, 'Manuscript/01 Chapter 1/01 Salt Flats.md', '1912-04-14')
  await dated(page, 'Manuscript/01 Chapter 1/02 The Ferry.md', '1912-04-15 09:00')
  await go(page, '#/p/sample/world?folder=calendar')
  const months = page.getByTestId('iso-months')
  await expect(months).toContainText('on the Gregorian calendar')
  const cal = months.getByTestId('calendar-view')
  await expect(cal.getByTestId('calendar-month')).toHaveText('April 1912')
  const day = (n: number) => cal.locator(`[data-testid="calendar-day"][data-day="${n}"]`)
  await expect(day(14).getByTestId('calendar-scene')).toHaveText('1 Salt Flats')
  await expect(day(15).getByTestId('calendar-scene')).toHaveText('2 The Ferry')
  // A click opens the scene in Write.
  await day(14).getByTestId('calendar-scene').click()
  await expect(page).toHaveURL(/\/write\?.*scene=/)
})

test('the family tree hides a child born in book 3 while book 1 is open', async ({ page }) => {
  await page.goto('/#/p/drowned-bell/world?view=map')
  await expect(page.getByRole('heading', { name: 'Relationship map', level: 1 })).toBeVisible()
  // Mara is Elin's daughter in the sample. Her own daughter is born at the start of Low Water
  // (book 3).
  await outside(
    page,
    'tide-keepers',
    'World/Characters/Tamsin Vey.md',
    '---\nid: SAMPLEW091\ntype: character\nborn: book:01JSAMPLELOWWATER00000001\nrelations:\n  - { to: "[[Mara Vey]]", kind: daughter of }\n---\n\nMara’s daughter.\n',
  )
  await page.getByTestId('map-layout-tree').click()
  const tree = page.getByTestId('family-tree')
  const person = (name: string) => tree.locator(`[data-person="${name}"]`)
  await expect(person('Elin Vey')).toBeVisible()
  await expect(person('Mara Vey')).toBeVisible()
  await expect(person('Mara Vey')).toHaveAttribute('aria-label', 'Mara Vey, generation 2')
  await expect(person('Tamsin Vey')).toHaveCount(0)
  // Mara's father is unknown: an empty slot beside Elin.
  await expect(tree.getByTestId('tree-slot')).toHaveCount(1)

  // In book 3 she is born, a generation below her mother.
  await go(page, '#/p/low-water/world?view=map')
  await page.getByTestId('map-layout-tree').click()
  await expect(person('Tamsin Vey')).toBeVisible()
  await expect(person('Tamsin Vey')).toHaveAttribute('aria-label', 'Tamsin Vey, generation 3')
  // Branches fold.
  await page.getByTestId('fold-Elin Vey').click()
  await expect(person('Mara Vey')).toHaveCount(0)
  await expect(person('Tamsin Vey')).toHaveCount(0)
  await page.getByTestId('fold-Elin Vey').click()
  await expect(person('Tamsin Vey')).toBeVisible()
  // Clicking a person opens the entry.
  await person('Tamsin Vey').click()
  await expect(page.getByRole('article', { name: 'Tamsin Vey', exact: true })).toBeVisible()
})
