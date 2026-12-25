import { expect, test, type Page } from '@playwright/test'

// Publish's Readers group: Feedback (reviews and beta reads) and Copies to give, each opening on
// what is out with readers, a count of what is new beside each, the way to the reader list in You,
// and, without a paid plan, a faded sample under one card.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const SHOTS = process.env.SHOTS
const FR = process.env.LOCALE === 'fr'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    (o) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: o.locale,
            theme: o.theme,
            editor: { view: 'scene', viewChosen: true },
          }),
        )
        sessionStorage.setItem('seeded', '1')
      }
      window.open = () => null
    },
    { locale: process.env.LOCALE ?? 'en', theme: process.env.THEME ?? 'paper' },
  )
})

const account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 120e6, limit: 50e9 },
  kindle: null,
  createdAt: '2026-10-28T00:00:00Z',
}

const base = {
  project: 'sample',
  title: 'Salt and Silence',
  protected: false,
  expiresAt: null,
  createdAt: '2026-10-29T09:00:00Z',
  revokedAt: null,
  penName: null,
  gets: 'whole',
  schedule: [],
  questions: [],
  open: true,
  updatedAt: null,
  files: {},
  note: '',
  cover: null,
  maxDownloads: null,
  perReader: 3,
  signups: false,
  agreement: null,
}

/** Shiro Cloud with one beta read and one copy out; `bump` brings in more from readers. */
async function cloud(page: Page) {
  let polls = 0
  const beta = {
    ...base,
    id: 'l1',
    kind: 'beta',
    access: 'comment',
    url: 'https://api.meetshiro.com/r/l1',
    chapters: [
      { id: 'c1', title: 'The Harbour', scenes: [] },
      { id: 'c2', title: 'Crossing', scenes: [] },
    ],
    released: 2,
    comments: 5,
    readers: 6,
    downloads: 0,
  }
  const copy = {
    ...base,
    id: 'l2',
    kind: 'copy',
    access: 'view',
    url: 'https://api.meetshiro.com/d/l2',
    chapters: [],
    released: 0,
    comments: 0,
    readers: 6,
    downloads: 18,
    files: { epub: { bytes: 420_000 } },
  }
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/billing')
      return json({
        plan: 'cloud',
        interval: 'month',
        status: 'active',
        allowance: 6000,
        used: 10,
        credits: 0,
        fairUse: { limit: 1900, used: 0 },
        renewsAt: '2026-11-12T10:00:00Z',
      })
    if (path === '/v1/reviews') return json([beta, copy])
    if (/^\/v1\/reviews\/l\d\/(readers|comments)$/.test(path)) return json([])
    return json({ code: 'missing', message: path }, 404)
  })
  return {
    bump() {
      beta.comments = 8
      copy.downloads = 20
    },
  }
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}
const nav = (page: Page) => page.locator('nav.sections')
const FEEDBACK = FR ? 'Retours' : 'Feedback'
const COPIES = FR ? 'Exemplaires à offrir' : 'Copies to give'

test('without a plan, the Readers group shows what readers give back under one card', async ({
  page,
}) => {
  // An old link to Publish › Readers lands on Feedback.
  await page.goto('/#/p/sample/publish?section=review')
  const section = page.getByRole('region', { name: FEEDBACK, exact: true })
  await expect(section.getByTestId('readers-needs-plan')).toBeVisible()
  await expect(section).toContainText(
    FR ? 'Demande une offre Shiro Cloud' : 'Needs a Shiro Cloud plan',
  )
  await expect(nav(page).getByRole('link', { name: COPIES })).toBeVisible()
  await expect(
    nav(page).getByRole('link', { name: FR ? 'Liste de lecteurs' : 'Reader list' }),
  ).toBeVisible()
  await shot(page, '1-needs-plan')
})

test('Feedback and Copies to give open on what is out, with a count of what is new', async ({
  page,
}) => {
  const readers = await cloud(page)
  await signIn(page)
  await page.goto('/#/p/sample/publish?section=details')
  // The links arrive: what is there already counts as seen.
  await expect(nav(page).getByRole('link', { name: FEEDBACK })).toBeVisible()
  readers.bump()

  // Copies to give: only the copy, and the New button; the form waits behind it.
  await nav(page).getByRole('link', { name: COPIES }).click()
  const copies = page.getByRole('region', { name: COPIES, exact: true })
  await expect(copies.getByTestId('review-link')).toHaveCount(1)
  await expect(copies.getByTestId('readers-new-copies')).toBeVisible()
  await expect(copies.getByTestId('review-files')).toHaveCount(0)
  // Three comments came in on the beta read meanwhile: Feedback says so.
  await expect(nav(page).getByRole('link', { name: FEEDBACK })).toContainText('3')
  await shot(page, '2-copies-and-count')

  await nav(page).getByRole('link', { name: FEEDBACK }).click()
  const feedback = page.getByRole('region', { name: FEEDBACK, exact: true })
  await expect(feedback.getByTestId('review-link')).toHaveCount(1)
  await expect(nav(page).getByRole('link', { name: FEEDBACK })).not.toContainText('3')
  await expect(feedback.getByTestId('review-kind-beta')).toHaveCount(0)
  await shot(page, '3-feedback')
  await feedback.getByTestId('readers-new-feedback').click()
  await expect(feedback.getByTestId('review-kind-beta')).toBeVisible()
  await expect(feedback.getByTestId('review-kind-copy')).toHaveCount(0)
  await shot(page, '4-new-feedback')

  // The reader list is the pen name's, in You.
  await nav(page)
    .getByRole('link', { name: FR ? 'Liste de lecteurs' : 'Reader list' })
    .click()
  await expect(page).toHaveURL(/settings\/readers/)
})
