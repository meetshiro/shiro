import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

// One-time purchases in Extras (docs/extras.md): a nook Shiro sells once. Its first backdrop and
// first track are free for everyone; Buy needs an account, opens checkout in the browser, and once
// the writer holds it the rest comes down from the owners' route and stays on the device.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
    // Checkout opens in the browser; keep it here instead.
    ;(window as unknown as { opened: string[] }).opened = []
    // The app keeps a tab during the click and sends it to the page once Shiro Cloud has
    // answered (stores/checkout.ts `reserve`): the page it ends on is what counts.
    window.open = (url?: string | URL) => {
      const list = (window as unknown as { opened: string[] }).opened
      if (url) {
        list.push(String(url))
        return null
      }
      const tab = {
        closed: false,
        opener: window as unknown,
        close: () => void (tab.closed = true),
        location: {
          set href(to: string) {
            list.push(to)
          },
        },
      }
      return tab as unknown as Window
    }
  })
})

// Each file is a few distinct bytes: the installer checks sizes and sha256, not what they hold.
const bytes = (s: string) => Buffer.from(s)
const FILES = {
  'cover.png': bytes('cover, free'),
  'scenes/lamps.html': bytes('<p>lamps, paid</p>'),
  'music/first.wav': bytes('first track, free'),
  'music/second.wav': bytes('second track, paid'),
}
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const FREE = ['cover.png', 'music/first.wav']
const PAID_HASHES = Object.entries(FILES)
  .filter(([p]) => !FREE.includes(p))
  .map(([, b]) => sha(b))

const collection = {
  id: 'lantern',
  version: 1,
  name: { en: 'Lantern' },
  description: { en: 'A lantern on a sill' },
  author: 'Shiro',
  cover: 'cover.png',
  scenes: [
    { id: 'sill', name: 'Sill', kind: 'image', file: 'cover.png' },
    { id: 'lamps', name: 'Lamps', kind: 'html', file: 'scenes/lamps.html' },
  ],
  music: [
    { id: 'first', title: 'First', file: 'music/first.wav' },
    { id: 'second', title: 'Second', file: 'music/second.wav' },
  ],
  credits: { art: 'Mina', music: 'Jo' },
  keys: 'wood',
  typing: 'ink',
}
const files = Object.fromEntries(
  Object.entries(FILES).map(([p, b]) => [p, { sha256: sha(b), bytes: b.length }]),
)
const listing = {
  id: 'L1',
  type: 'collection',
  pluginId: null,
  categories: [],
  permissions: [],
  runsCode: false,
  reviewed: true,
  ai: false,
  repository: null,
  semver: null,
  name: 'collection:lantern',
  title: 'Lantern',
  titleFr: null,
  description: 'A lantern on a sill',
  descriptionFr: null,
  kind: 'collection',
  languages: [],
  status: 'official',
  tier: 'official',
  author: { name: 'Shiro' },
  inspiredBy: null,
  installs: 0,
  version: 1,
  hash: 'h',
  note: null,
  mine: false,
  pendingVersion: null,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
}
const PRICES = { usd: 900, eur: 900, gbp: 800, cad: 1200, chf: 900, aud: 1400 }
const product = {
  sku: 'lantern',
  listingId: 'L1',
  kind: 'retreat',
  tier: 'item',
  access: 'sale',
  freePaths: FREE,
  status: 'live',
  createdAt: '2026-11-01T00:00:00Z',
}
const account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

async function cloud(page: Page, opts: { freePart?: boolean } = {}) {
  const seen: { path: string; auth: boolean }[] = []
  const state = { owned: false, refunded: false, polls: 0 }
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    seen.push({ path, auth: !!r.headers()['authorization'] })
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    const blob = (b: Buffer) =>
      route.fulfill({ headers: CORS, body: b, contentType: 'application/octet-stream' })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++state.polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account },
      )
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/public/gallery') return json([listing])
    if (path === '/v1/public/catalogue')
      return json([
        {
          product,
          listing,
          prices: PRICES,
          ...(opts.freePart === false ? { freePart: false } : {}),
        },
      ])
    if (path === '/v1/public/gallery/L1/collection') return json({ listing, collection, files })
    if (path === '/v1/me/entitlements')
      return json({
        entitlements: state.owned
          ? [
              {
                sku: 'lantern',
                source: 'purchase',
                createdAt: '2026-11-04T00:00:00Z',
                revokedAt: state.refunded ? '2026-11-05T00:00:00Z' : null,
              },
            ]
          : [],
      })
    if (path === '/v1/catalogue/lantern/checkout') {
      // Paying happens in the browser; by the time the writer comes back, they hold it.
      state.owned = true
      return json({ url: 'https://checkout.stripe.test/item' })
    }
    const pub = /^\/v1\/public\/focus\/files\/([0-9a-f]{64})$/.exec(path)
    if (pub) {
      // The public route never gives a paid file.
      const hit = Object.values(FILES).find((b) => sha(b) === pub[1])
      if (!hit || PAID_HASHES.includes(pub[1]!)) return json({ code: 'not_found' }, 404)
      return blob(hit)
    }
    const own = /^\/v1\/focus\/files\/([0-9a-f]{64})$/.exec(path)
    if (own) {
      const hit = Object.values(FILES).find((b) => sha(b) === own[1])
      if (!hit || !state.owned || !r.headers()['authorization'])
        return json({ code: 'not_found' }, 404)
      return blob(hit)
    }
    if (r.method() === 'POST') return route.fulfill({ status: 204, headers: CORS })
    return json({ code: 'missing', message: path }, 404)
  })
  return { seen, state }
}

const opened = (page: Page) =>
  page.evaluate(() => (window as unknown as { opened: string[] }).opened)

/** Opens one of the tab's menus: the pointer comes near the page, the tab shows. */
async function menu(page: Page, name: 'backdrop') {
  const r = (await page.getByTestId('focus-page').boundingBox())!
  await page.mouse.move(r.x + r.width / 2, r.y + 80)
  await page.getByTestId(`focus-tab-${name}`).click()
  await expect(page.getByTestId(`focus-pop-${name}`)).toBeVisible()
}

test('a paid nook: its free part for anyone, Buy signs in, then checkout, then the rest', async ({
  page,
}) => {
  const { seen, state } = await cloud(page)
  await page.goto('/#/?extras=nooks')
  const extras = page.getByTestId('extras')
  await extras.getByTestId('extras-see-online').click()
  const card = extras.getByTestId('extras-card-listing:L1')
  await expect(card).toContainText('$9, once')
  await expect(card).toContainText('By Shiro')
  await card.click()
  const detail = extras.getByTestId('extras-detail')
  await expect(detail.getByTestId('extras-offer')).toContainText('$9, once')
  await expect(detail.getByTestId('extras-offer')).toContainText('First backdrop and track free')
  await expect(detail).toContainText('Made by people, for Shiro. No generated art or music.')
  await expect(detail.getByTestId('extras-refund')).toContainText('within 14 days')

  // The free part comes down without an account, and no paid file is asked for.
  await detail.getByTestId('extras-action-get').click()
  await expect(detail.getByTestId('extras-state-use')).toHaveText('In use')
  expect(seen.filter((s) => PAID_HASHES.some((h) => s.path.endsWith(h)))).toEqual([])
  const asked = new Set(
    seen.filter((s) => s.path.startsWith('/v1/public/focus/files/')).map((s) => s.path.slice(-64)),
  )
  expect([...asked].sort()).toEqual(FREE.map((p) => sha(FILES[p as keyof typeof FILES])).sort())

  // Buy, signed out, opens the sign-in here; once signed in, checkout follows in the browser.
  await detail.getByTestId('extras-action-buy').click()
  await expect(detail.getByTestId('extras-buy-sign-in')).toContainText(
    'Sign in to buy it. Checkout follows.',
  )
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect
    .poll(() => opened(page), { timeout: 10000 })
    .toEqual(['https://checkout.stripe.test/item'])
  expect(state.owned).toBe(true)

  // Back from checkout: what they hold is read again and the rest downloads, signed.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  // The sheet that waited for Stripe gives way to what was paid for.
  const thanks = page.getByTestId('paid-moment')
  await expect(thanks).toContainText('Lantern is yours')
  await thanks.getByTestId('paid-close').click()
  await expect(thanks).toBeHidden()
  await expect(detail.getByTestId('extras-offer')).toContainText('Yours')
  await expect(detail.getByTestId('extras-action-buy')).toHaveCount(0)
  await expect(detail.getByTestId('extras-refund')).toHaveCount(0)
  await expect.poll(() => seen.filter((s) => s.path.startsWith('/v1/focus/files/')).length).toBe(2)
  expect(seen.filter((s) => s.path.startsWith('/v1/focus/files/')).every((s) => s.auth)).toBe(true)
  await extras.getByTestId('extras-back').click()
  await expect(extras.getByTestId('extras-card-retreat:lantern')).toContainText('Yours')
  await extras.getByTestId('extras-tab-yours').click()
  await expect(extras.getByTestId('extras-card-retreat:lantern')).toBeVisible()

  // It plays offline for good: everything is on the device.
  await page.unrouteAll()
  await page.route('https://api.meetshiro.com/**', (r) => r.abort())
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-nook-lantern').click()
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    2,
  )
})

test('a refund takes a nook out of Yours on the next read', async ({ page }) => {
  const { state } = await cloud(page)
  state.owned = true
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
  await page.goto('/#/?extras=yours')
  const extras = page.getByTestId('extras')
  await expect(extras.getByTestId('extras-card-listing:L1')).toContainText('Yours')
  state.refunded = true
  await extras.getByTestId('extras-close').click()
  await page.goto('/#/?extras=nooks')
  await expect(extras.getByTestId('extras-card-listing:L1')).toContainText('$9, once')
})

test('a nook with no free part: buying is the only way in, and nothing comes down first', async ({
  page,
}) => {
  const { seen } = await cloud(page, { freePart: false })
  await page.goto('/#/?extras=nooks')
  const extras = page.getByTestId('extras')
  await extras.getByTestId('extras-see-online').click()
  const card = extras.getByTestId('extras-card-listing:L1')
  await expect(card).toContainText('$9, once')
  await card.click()
  const detail = extras.getByTestId('extras-detail')
  await expect(detail.getByTestId('extras-offer')).toContainText('$9, once')
  await expect(detail.getByTestId('extras-offer')).not.toContainText('free')
  await expect(detail.getByTestId('extras-refund')).toContainText('within 14 days')
  await expect(detail.getByTestId('extras-action-buy')).toBeVisible()
  await expect(detail.getByTestId('extras-action-get')).toHaveCount(0)
  expect(seen.filter((s) => PAID_HASHES.some((h) => s.path.endsWith(h)))).toEqual([])
})
