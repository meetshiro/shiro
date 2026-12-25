import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

// The Practice Deck (docs/decks.md, "The Practice Deck"): Shiro's gift once the welcome checklist
// is done, played before a session. A pile for how the writer feels, one card drawn from it, and
// that card kept as today's. The deck here is made up: real decks are paid content and never
// live in this repository.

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
  })
})

const files = new Map<string, Buffer>()
function face(label: string, fill = '#78aeb4'): string {
  const b = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 70 120"><rect width="70" height="120" fill="${fill}"/><text x="6" y="20" font-size="8" fill="#fff">${label}</text></svg>`,
  )
  const sha = createHash('sha256').update(b).digest('hex')
  files.set(sha, b)
  return sha
}
const PILES = [
  { id: 'new', name: 'New', hint: 'Starting out', fill: '#173a40' },
  { id: 'ready', name: 'Ready', hint: 'Normal day', fill: '#d3dcc8' },
  { id: 'restless', name: 'Restless', hint: 'Can’t settle', fill: '#86b5b2' },
  { id: 'stuck', name: 'Stuck', hint: 'Blocked', fill: '#bccbc8' },
  { id: 'away', name: 'Away', hint: 'Been away', fill: '#e6ece4' },
]
const KINDS = [
  ['tip', 'Tip'],
  ['technique', 'Technique'],
  ['experiment', 'Experiment'],
  ['profile', 'Profile'],
  ['master', 'Master'],
] as const
const cards = PILES.flatMap((p, i) =>
  KINDS.map(([kind, type], k) => {
    const id = `P-${String(i * 5 + k + 1).padStart(2, '0')}`
    return {
      id,
      name: `${p.name} ${type.toLowerCase()}`,
      category: p.id,
      kind,
      type,
      for: `For a ${p.hint.toLowerCase()} kind of day.`,
      steps: ['Do the one thing.', 'Then write.'],
      next: [],
      then: 'Where it comes from.',
      front: face(`${id} front`, p.fill),
      reverse: face(`${id} back`, '#f6f1e6'),
      ...(kind === 'master' ? { who: 'A. Writer, 1800–1870' } : {}),
    }
  }),
)
const box = face('box', '#0a1619')
const practice = {
  id: 'practice',
  sku: 'deck-practice',
  version: 1,
  numeral: '0',
  play: 'practice',
  colours: { ink: '#1f5a5c', night: '#173a40', glow: '#78aeb4', deep: '#0a1619' },
  editions: {
    en: {
      title: 'The Practice Deck',
      tagline: 'A book that gets written.',
      patron: { name: 'Shiro', years: 'The starter deck' },
      box,
      patronCard: { front: box, reverse: face('patron back') },
      howCard: { front: face('how'), reverse: face('how back') },
      howTo: { name: 'Before you write', steps: ['Ask how you feel.', 'Take one card.'] },
      categories: PILES.map(({ id, name, hint }) => ({ id, name, hint })),
      cards,
      total: 25,
    },
  },
}

const day = 86_400_000
function account(onboarding: Record<string, string | boolean>) {
  return {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: 'en',
    plan: 'free',
    storage: { used: 0, limit: 1e9 },
    createdAt: new Date(Date.now() - 2 * day).toISOString(),
    onboarding: { at: new Date(Date.now() - day).toISOString(), locale: 'en', ...onboarding },
  }
}

async function cloud(page: Page, opts: { checked: string; owned?: boolean }) {
  const state = { owned: !!opts.owned, claims: 0 }
  const me = account({ level: 'first', ai: true, checked: opts.checked })
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2030-12-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll') return json({ state: 'done', token: 'tok', account: me })
    if (path === '/v1/me') return json(me)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/me/decks') return json({ decks: state.owned ? [practice] : [] })
    if (path === '/v1/me/courses') return json({ courses: [] })
    if (path === '/v1/me/decks/welcome') {
      state.claims++
      state.owned = true
      return json({ deck: practice })
    }
    const f = /^\/v1\/decks\/files\/([0-9a-f]{64})$/.exec(path)
    if (f) {
      const b = files.get(f[1]!)
      if (!b || !state.owned) return json({ code: 'not_found' }, 404)
      return route.fulfill({ headers: CORS, body: b, contentType: 'image/svg+xml' })
    }
    if (r.method() === 'GET') return json([])
    return route.fulfill({ status: 204, headers: CORS, body: '' })
  })
  return state
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', {
    timeout: 10000,
  })
}

test('finishing the welcome checklist brings the Practice Deck as a gift', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const state = await cloud(page, { checked: 'sample,start,words,command,goal,nook,ask' })
  await signIn(page)
  await page.goto('/#/')
  // Every line is done: Cloud is asked once, the card is the gift, and the deck stands first on
  // the shelf, marked as the gift until it's opened.
  await expect(page.getByTestId('home-welcome-gifted')).toContainText('Yours now', {
    timeout: 10000,
  })
  await expect(page.getByTestId('home-welcome-gifted')).toContainText('The Practice Deck')
  await expect(page.getByTestId('home-welcome').locator('.lines')).not.toBeVisible()
  await expect(page.getByTestId('deck-gift')).toHaveText('A gift from Shiro')
  expect(state.claims).toBe(1)
  await expect(page.getByTestId('home-decks')).toContainText('The Practice Deck')
  await page.getByTestId('home-welcome-open-gift').click()
  await expect(page.getByTestId('deck-view')).toBeVisible()
})

test('an open checklist promises the gift and asks Cloud for nothing', async ({ page }) => {
  const state = await cloud(page, { checked: 'sample' })
  await signIn(page)
  await page.goto('/#/')
  await expect(page.getByTestId('home-welcome-gift')).toContainText('A gift from Shiro')
  await page.waitForTimeout(2000)
  expect(state.claims).toBe(0)
  await expect(page.getByTestId('home-decks')).toHaveCount(0)
})

test('the practice: a pile for how you feel, one card drawn from it, kept as today’s', async ({
  page,
}) => {
  // On the flat table (a machine without a graphics card); the 3D table plays the same below.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await cloud(page, { checked: 'sample,start,words,command,goal,nook,ask', owned: true })
  await signIn(page)
  await page.goto('/#/decks/practice')
  const opening = page.getByTestId('deck-opening')
  if (await opening.isVisible()) await opening.click()
  // The deck opens on its way of playing; it has no map.
  const play = page.getByTestId('deck-practice')
  await expect(play).toBeVisible()
  await expect(page.getByTestId('tab-map')).toHaveCount(0)
  await expect(page.getByTestId('practice-guess')).toContainText('Shiro’s guess is')

  // The writer names how they feel; that pile comes forward and is the one drawn from.
  await play.getByRole('radio', { name: /Stuck/ }).click()
  await expect(play).toHaveAttribute('data-chosen', 'stuck')
  await page.getByTestId('practice-draw').click()
  const drawn = page.getByTestId('practice-drawn')
  await expect(drawn).toContainText(/Stuck (tip|technique|experiment|profile|master)/)
  await expect(drawn).toContainText('· Stuck')
  const first = (await drawn.locator('b').textContent())!

  // Another card from the same pile is never the same one twice in a row.
  await page.getByTestId('practice-another').click()
  await expect(drawn.locator('b')).not.toHaveText(first)

  // Opened, the card shows the rest of its pile where Next would be, and no map.
  await page.getByTestId('practice-open').click()
  const view = page.getByTestId('deck-card-view')
  await expect(view).toContainText('The rest of this pile')
  await expect(view.getByTestId('next-cards').locator('li')).toHaveCount(4)
  await expect(view.getByTestId('card-on-map')).toHaveCount(0)
  await view.getByRole('button', { name: 'Close' }).click()

  // Laid down, it stays as today's card, also after a reload.
  await page.keyboard.press('Escape')
  await expect(play).toContainText('Today’s card')
  const today = (await play.locator('.name b').textContent())!
  await page.reload()
  await expect(page.getByTestId('deck-practice')).toContainText('Today’s card')
  await expect(page.getByTestId('deck-practice').locator('.name b')).toHaveText(today)
})

test('the practice on the 3D table: the pile that fits comes forward, a draw comes up to the eye', async ({
  page,
}) => {
  // Drawn in software here, so slower than on any machine that gets the 3D table.
  test.setTimeout(90_000)
  await page.addInitScript(() => localStorage.setItem('shiro.decks.table3d', 'on'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await cloud(page, { checked: 'sample,start,words,command,goal,nook,ask', owned: true })
  await signIn(page)
  await page.goto('/#/decks/practice')
  const opening = page.getByTestId('deck-opening')
  if (await opening.isVisible()) await opening.click()
  const play = page.getByTestId('deck-practice')
  await expect(play.locator('canvas.practice-canvas')).toBeVisible({ timeout: 20000 })
  await play.getByRole('radio', { name: /Away/ }).click()
  await expect(play).toHaveAttribute('data-chosen', 'away')
  await page.getByTestId('practice-draw').click()
  await expect(page.getByTestId('practice-drawn')).toContainText('· Away', { timeout: 20000 })
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(play).toContainText('Today’s card', { timeout: 20000 })
})
