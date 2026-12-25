import { expect, test, type Page } from '@playwright/test'

// Extra credits after a top-up (composables/useCreditsArrival.ts): the thank you shows the moment
// Stripe says the payment went through, without waiting for its webhook, and back on Plan and
// usage the Extra credits number counts up from the old balance to the new one.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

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
    window.open = (() => null) as typeof window.open
  })
})

const ACCOUNT = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 120e6, limit: 50e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

const billing = (credits: number) => ({
  plan: 'cloud',
  interval: 'month',
  status: 'active',
  allowance: 6000,
  used: 0,
  credits,
  fairUse: { limit: 1900, used: 0 },
  periodStart: new Date(Date.now() - 15 * 86_400_000).toISOString(),
  renewsAt: new Date(Date.now() + 16 * 86_400_000).toISOString(),
  spent: [],
  currency: 'usd',
  gift: null,
})

/** Shiro Cloud, answered here; `state.credits` is the balance it reads. */
async function cloud(page: Page, state: { credits: number; confirms: unknown[]; reads: number }) {
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account: ACCOUNT },
      )
    if (path === '/v1/me') return json(ACCOUNT)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/billing') {
      state.reads++
      return json(billing(state.credits))
    }
    if (path === '/v1/billing/credits')
      return json({ url: 'https://checkout.stripe.test/2', id: 'cs_test_2' })
    if (path === '/v1/billing/confirm') {
      state.confirms.push(r.postDataJSON())
      // Stripe says paid: the server counts the credits there and then.
      state.credits = 13200
      return json({ paid: true })
    }
    return json({ code: 'missing', message: path }, 404)
  })
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
}

test('the thank you comes as soon as Stripe confirms, and the tile counts up', async ({ page }) => {
  const state = { credits: 1200, confirms: [] as unknown[], reads: 0 }
  await cloud(page, state)
  await signIn(page)
  await page.goto('/#/settings/usage')
  await expect(page.getByTestId('credits')).toHaveText('1,200')
  await page.getByRole('button', { name: '12,000 for $30' }).click()
  // The session is confirmed from Stripe on the first round, no webhook needed.
  const paid = page.getByTestId('paid-credits')
  await expect(paid).toContainText('13,200', { timeout: 6000 })
  expect(state.confirms[0]).toEqual({ session: 'cs_test_2' })
  // Just what came in, nothing after it.
  await expect(
    page.getByText('12,000 credits added to your balance.', { exact: true }),
  ).toBeVisible()
  await page.getByTestId('paid-close').click()
  // Behind it, the tile counts up once the thank you is closed.
  await expect(page.getByTestId('credits-added')).toHaveText('+12,000 just added')
  await expect(page.getByTestId('credits')).toHaveText('13,200')
})

test('back from Stripe before the webhook, the page waits, then counts up', async ({ page }) => {
  const state = { credits: 1200, confirms: [] as unknown[], reads: 0 }
  await cloud(page, state)
  await signIn(page)
  // Noted at the click, in the tab Stripe's page came from.
  await page.evaluate(() =>
    localStorage.setItem(
      'shiro.credits.topUp',
      JSON.stringify({ who: 'ines@example.com', before: 1200, at: Date.now() }),
    ),
  )
  await page.goto('/#/settings/usage?paid=credits')
  await expect(page.getByTestId('credits-arriving')).toHaveText('Adding your credits…')
  await expect(page).not.toHaveURL(/paid=/)
  // The webhook lands.
  const reads = state.reads
  state.credits = 13200
  await expect.poll(() => state.reads).toBeGreaterThan(reads)
  await expect(page.getByTestId('credits-added')).toHaveText('+12,000 just added')
  await expect(page.getByTestId('credits')).toHaveText('13,200')
  await expect(page.getByTestId('credits-arriving')).toHaveCount(0)
  // Read once: coming back to the page later counts nothing again.
  await page.reload()
  await expect(page.getByTestId('credits')).toHaveText('13,200')
  await expect(page.getByTestId('credits-added')).toHaveCount(0)
})
