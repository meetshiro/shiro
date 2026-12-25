import { expect, test, type Page } from '@playwright/test'

// Extras (docs/extras.md): one place for everything a writer can add to Shiro. Signed out, it
// lists what is on this device and asks Shiro Cloud nothing until "See what's online".

const outside = (page: Page) => {
  const seen: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (
      !['localhost', '127.0.0.1'].includes(url.hostname) &&
      !['data:', 'blob:'].includes(url.protocol)
    )
      seen.push(r.url())
  })
  return seen
}

const STYLE = {
  id: 'L7',
  type: 'style',
  pluginId: null,
  categories: [],
  permissions: [],
  runsCode: false,
  reviewed: false,
  ai: false,
  repository: null,
  semver: null,
  name: 'style:harbour',
  title: 'Harbour',
  titleFr: null,
  description: 'Salt and rope for a sea story',
  descriptionFr: null,
  kind: 'style',
  languages: ['en'],
  status: 'community',
  tier: 'community',
  author: { name: 'Tom' },
  inspiredBy: null,
  installs: 4,
  version: 1,
  hash: 'h',
  note: null,
  mine: false,
  pendingVersion: null,
  createdAt: '2026-10-30T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
}

test('Extras opens from the rail, searches every shelf, filters, and closes', async ({ page }) => {
  const seen = outside(page)
  await page.goto('/#/')
  await page.getByTestId('rail-extras').click()
  const extras = page.getByTestId('extras')
  await expect(extras).toBeVisible()
  await expect(page).toHaveURL(/extras=discover/)
  await expect(extras.getByTestId('extras-tab-discover')).toHaveAttribute('aria-selected', 'true')
  // What ships with Shiro is here, on its shelves, with no request to anyone.
  await expect(extras.getByTestId('extras-card-retreat:still-water')).toContainText('The Heron')

  // Arrow keys move between tabs.
  await extras.getByTestId('extras-tab-discover').focus()
  await page.keyboard.press('ArrowDown')
  await expect(extras.getByTestId('extras-tab-retreats')).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/extras=retreats/)

  // One search across every tab, from Discover.
  await extras.getByTestId('extras-tab-discover').click()
  await extras.getByTestId('extras-search').fill('three act')
  await expect(extras.getByTestId('extras-card-structure:book:three-act')).toBeVisible()
  await expect(extras.getByTestId('extras-card-retreat:still-water')).toHaveCount(0)
  await extras.getByTestId('extras-search').fill('')

  // By Shiro or by the community: everything here today is Shiro's.
  await extras.getByTestId('extras-tab-structures').click()
  await extras.getByTestId('extras-filters').click()
  await extras.getByTestId('extras-filter-maker').click()
  await page.getByRole('option', { name: 'Community' }).click()
  await expect(extras.getByText('Nothing here matches.')).toBeVisible()
  await extras.getByTestId('extras-filter-maker').click()
  await page.getByRole('option', { name: 'Anyone' }).click()

  // Escape goes back from an item's page, then closes, and the link goes with it.
  await extras.getByTestId('extras-tab-retreats').click()
  await extras.getByTestId('extras-card-retreat:still-water').click()
  await expect(extras.getByTestId('extras-detail')).toContainText('7 backdrops')
  await page.keyboard.press('Escape')
  await expect(extras.getByTestId('extras-detail')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(extras).toHaveCount(0)
  await expect(page).not.toHaveURL(/extras=/)
  expect(seen).toEqual([])
})

test('a deep link and Cmd+K open Extras on a shelf inside a project', async ({ page }) => {
  await page.goto('/#/p/sample/write?extras=styles/hearth')
  const extras = page.getByTestId('extras')
  await expect(extras.getByTestId('extras-detail')).toContainText('Hearth')
  await extras.getByTestId('extras-close').click()
  await expect(extras).toHaveCount(0)

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  await page.keyboard.type('Find structures')
  await page.keyboard.press('Enter')
  await expect(extras.getByTestId('extras-tab-structures')).toHaveAttribute('aria-selected', 'true')
})

test('a scene template goes into the project, and a structure is set for it', async ({ page }) => {
  await page.goto('/#/p/sample/write?extras=templates')
  const extras = page.getByTestId('extras')
  await extras.getByTestId('extras-card-template:scene:letter').click()
  const detail = extras.getByTestId('extras-detail')
  await detail.getByTestId('extras-action-use').click()
  await expect(detail.getByTestId('extras-state-in')).toHaveText('In this project')

  await extras.getByTestId('extras-back').click()
  await extras.getByTestId('extras-tab-structures').click()
  // A novel sees fiction's structures; Memoir Arc is for memoir and non-fiction.
  await expect(extras.getByTestId('extras-card-structure:book:memoir-arc')).toHaveCount(0)
  await extras.getByTestId('extras-card-structure:book:kishotenketsu').click()
  await detail.getByTestId('extras-action-set').click()
  await expect(detail.getByTestId('extras-state-in')).toHaveText('In this project')
})

test('the Shiro AI shelf goes when AI is off', async ({ page }) => {
  await page.goto('/#/?extras=discover')
  await expect(page.getByTestId('extras-tab-ai')).toBeVisible()
  await page.evaluate(() => localStorage.setItem('shiro.ai', JSON.stringify({ off: true })))
  await page.reload()
  await expect(page.getByTestId('extras')).toBeVisible()
  await expect(page.getByTestId('extras-tab-ai')).toHaveCount(0)
  await page.getByTestId('extras-search').fill('blurb')
  await expect(page.getByTestId('extras-no-match')).toContainText(
    'Nothing called “blurb” in the reeds.',
  )
})

test('what is online shows after one click, community items as such', async ({ page }) => {
  const asked: string[] = []
  const searches: string[] = []
  await page.route('https://api.meetshiro.com/**', (route) => {
    const { pathname: path, search } = new URL(route.request().url())
    asked.push(path)
    searches.push(search)
    if (path === '/v1/public/gallery') return route.fulfill({ json: [STYLE] })
    return route.fulfill({ status: 404, json: { code: 'not_found' } })
  })
  await page.goto('/#/p/sample/publish?extras=styles')
  const extras = page.getByTestId('extras')
  await expect(extras.getByTestId('extras-online-row')).toContainText(
    'Shiro’s extras online are one click away.',
  )
  expect(asked).toEqual([])
  await extras.getByTestId('extras-see-online').click()
  const card = extras.getByTestId('extras-card-listing:L7')
  await expect(card).toContainText('By Tom')
  await expect(card).toContainText('Community')
  await expect(card).toContainText('Free')
  await card.click()
  // Signed out, getting it leads to sign-in first.
  await expect(extras.getByTestId('extras-action-sign-in')).toHaveText('Sign in to get it')
  expect([...new Set(asked)].sort()).toEqual(['/v1/public/catalogue', '/v1/public/gallery'])
  // Cloud's gallery leaves nooks and styles out unless asked: each shelf is asked for by name.
  expect(searches).toEqual(expect.arrayContaining(['?type=collection', '?type=style']))
})

test('Extras sits under the search in the rail inside a book too', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const rail = page.locator('.rail-foot')
  await expect(rail.getByTestId('project-search')).toBeVisible()
  await rail.getByTestId('rail-extras').click()
  await expect(page.getByTestId('extras')).toBeVisible()
  await expect(page).toHaveURL(/\/p\/sample\/write.*extras=discover/)
})

test('Discover is a shop front: the week’s window, the heron who keeps it, a row per shelf', async ({
  page,
}) => {
  const seen = outside(page)
  await page.goto('/#/?extras=discover')
  const extras = page.getByTestId('extras')
  const window = extras.getByTestId('extras-window')
  await expect(window).toContainText('This week’s window')
  await expect(window).toContainText('Next window on Monday')
  // A nook leads the window, and the heron says a word about it.
  const first = await window.getByTestId('extras-window-title').textContent()
  await expect(extras.getByTestId('extras-keeper')).toContainText(`${first} is in the window`)
  await window.getByTestId('extras-window-dot-1').click()
  await expect(window.getByTestId('extras-window-title')).not.toHaveText(first!)
  // One row per shelf, each card in its kind, and See all opens the shelf.
  await expect(extras.getByTestId('extras-row-retreats')).toContainText('Places to write in')
  await expect(extras.getByTestId('extras-card-retreat:still-water')).toContainText(
    'Nook · By Shiro',
  )
  await extras.getByTestId('extras-see-all-templates').click()
  await expect(extras.getByTestId('extras-tab-templates')).toHaveAttribute('aria-selected', 'true')
  expect(seen).toEqual([])
})

test('a search that finds nothing, and an empty Yours, have the heron', async ({ page }) => {
  await page.goto('/#/?extras=discover')
  const extras = page.getByTestId('extras')
  await extras.getByTestId('extras-search').fill('lighthouse')
  const none = extras.getByTestId('extras-no-match')
  await expect(none).toContainText('Nothing called “lighthouse” in the reeds.')
  await none.getByRole('button', { name: 'See all nooks' }).click()
  await expect(extras.getByTestId('extras-tab-retreats')).toHaveAttribute('aria-selected', 'true')
  await expect(extras.getByTestId('extras-search')).toHaveValue('')

  // Yours is always there; empty, it says what lands in it.
  await extras.getByTestId('extras-tab-yours').click()
  const empty = extras.getByTestId('extras-yours-empty')
  await expect(empty).toContainText('Nothing of your own yet.')
  await empty.getByRole('button', { name: 'Browse this week’s window' }).click()
  await expect(extras.getByTestId('extras-window')).toBeVisible()
})

test('a nook is tried on a page first, and nothing of the writer’s changes', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&extras=nooks/retreat:hacker')
  const extras = page.getByTestId('extras')
  await extras.getByTestId('extras-detail').getByTestId('extras-try').click()
  const trial = extras.getByTestId('extras-trial')
  await expect(trial).toContainText('Trying Hacker')
  await expect(trial.getByTestId('focus-ambience').locator('canvas').last()).toBeVisible()
  const sheet = trial.getByTestId('extras-trial-page')
  await expect(sheet).toBeFocused()
  await page.keyboard.type('The terminal glowed. ')
  await expect(sheet).toHaveValue('The terminal glowed. ')
  // Escape leaves the trial, not Extras; the page's words go with it.
  await page.keyboard.press('Escape')
  await expect(trial).toHaveCount(0)
  await expect(extras.getByTestId('extras-detail')).toBeVisible()
  // The writer's own nook is still The Heron.
  await extras.getByTestId('extras-close').click()
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await page.getByTestId('focus-enso').click()
  await page.getByTestId('focus-enso-nook').click()
  await expect(page.getByTestId('focus-nook-still-water')).toHaveClass(/\bon\b/)
  expect(errors).toEqual([])
})

// On Home (docs/extras.md, "On Home"): one nook banner under Today, beside the projects, and it
// asks Shiro Cloud nothing to do it.
test('Home shows one nook banner: its page, and Try it now', async ({ page }) => {
  const seen = outside(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#/')
  const banner = page.getByTestId('home-extras')
  await expect(banner).toBeVisible()
  await expect(banner.locator('.extras-card')).toHaveCount(0)
  // The banner opens the nook in Extras.
  await banner.getByTestId('home-extras-open').click()
  await expect(page.getByTestId('extras').getByTestId('extras-detail')).toBeVisible()
  await page.getByTestId('extras-close').click()
  // Try it now goes straight to the trial; Escape leaves it for the nook's page.
  await banner.getByTestId('home-extras-try').click()
  const trial = page.getByTestId('extras-trial')
  await expect(trial).toContainText('Trying')
  await page.keyboard.press('Escape')
  await expect(trial).toHaveCount(0)
  await expect(page.getByTestId('extras').getByTestId('extras-detail')).toBeVisible()
  expect(seen).toEqual([])
  expect(errors).toEqual([])
})

test('Nooks is a bento, every nook with its picture', async ({ page }) => {
  await page.goto('/#/?extras=nooks')
  const bento = page.getByTestId('extras-bento')
  await expect(bento).toBeVisible()
  // The first nook leads big, and the shelf closes into a rectangle (bentoOf).
  await expect(bento.locator('> li').first()).toHaveClass(/\bbig\b/)
  // Monet shows its painting, My space an empty frame until the writer brings a picture.
  await expect(
    page.getByTestId('extras-card-retreat:monet').locator('img[src*="footbridge"]'),
  ).toBeVisible()
  await expect(page.getByTestId('extras-card-retreat:my-space').locator('.frame')).toBeVisible()
  // Without a plan, the nooks every Shiro Cloud plan includes say so; the free ones do not.
  await expect(page.getByTestId('extras-card-retreat:hacker')).toContainText('In Shiro Cloud')
  await expect(page.getByTestId('extras-card-retreat:mist')).not.toContainText('In Shiro Cloud')
})
