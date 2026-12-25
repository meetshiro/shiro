import { expect, test, type Page } from '@playwright/test'
import { claudeSse, CLAUDE_PATH, isChat } from './cloudClaude'

// Shiro Cloud (spec section 2): plans and credits in Settings, hosted AI with no setup, and the
// card that asks before credits are used.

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
    // Checkout pages open in the browser; keep them here instead.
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

/** `freeAi`: Shiro Cloud gives the account the free monthly allowance of hosted AI. */
const account = (plan: string, freeAi = false, extra: Record<string, unknown> = {}) => ({
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan,
  storage: { used: 120e6, limit: plan === 'free' ? 1e9 : 50e9 },
  createdAt: '2026-10-28T00:00:00Z',
  ...(freeAi ? { freeAi } : {}),
  ...extra,
})

const BILLING = {
  plan: 'cloud',
  interval: 'month',
  status: 'active',
  allowance: 6000,
  used: 5000,
  credits: 1200,
  fairUse: { limit: 1900, used: 0 },
  // Half way through the period, so Plan and usage can tell the pace.
  periodStart: new Date(Date.now() - 15 * 86_400_000).toISOString(),
  renewsAt: new Date(Date.now() + 16 * 86_400_000).toISOString(),
  spent: [
    { task: 'chat', credits: 3000 },
    { task: 'rewrite', credits: 2000 },
  ],
  currency: 'usd',
  gift: null,
}

const GIFTS = [
  {
    id: 'g1',
    plan: 'cloud-max',
    months: 12,
    currency: 'usd',
    amount: 94800,
    to: { name: 'Camille', email: null },
    from: 'Inès',
    message: '',
    sendAt: null,
    status: 'paid',
    code: 'SHRO-7KQ4-M2XD-9WPA',
    card: 'https://api.meetshiro.com/gift/g1?t=x',
    createdAt: '2026-11-04T08:00:00Z',
    redeemedAt: null,
  },
]

function sse(text: string) {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'm', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  return `${chunk({ content: text })}${chunk({}, 'stop')}data: [DONE]\n\n`
}

type Seen = { method: string; path: string; body: unknown; headers: Record<string, string> }

/** Shiro Cloud's API, answered in the test. `ai` answers hosted AI calls. */
async function cloud(
  page: Page,
  plan: string,
  ai?: (s: Seen) => { status: number; body: string },
  freeAi = false,
  extra: Record<string, unknown> = {},
) {
  const seen: Seen[] = []
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const s = { method: r.method(), path, body: r.postDataJSON(), headers: r.headers() }
    seen.push(s)
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++polls < 2
          ? { state: 'waiting' }
          : { state: 'done', token: 'tok', account: account(plan, freeAi, extra) },
      )
    if (path === '/v1/me') return json(account(plan, freeAi, extra))
    if (path === '/v1/devices') return json([])
    if (path === '/v1/projects') return json([])
    if (path === '/v1/billing') return json(BILLING)
    if (path === '/v1/billing/checkout') return json({ url: 'https://checkout.stripe.test/1' })
    if (path === '/v1/billing/credits') return json({ url: 'https://checkout.stripe.test/2' })
    if (path === '/v1/billing/portal') return json({ url: 'https://billing.stripe.test/c' })
    if (path === '/v1/billing/switch') return json({ url: 'https://billing.stripe.test/s' })
    if (path === '/v1/gifts' && r.method() === 'GET') return json({ gifts: GIFTS })
    if (path === '/v1/gifts') return json({ url: 'https://checkout.stripe.test/3' })
    if (path === '/v1/gifts/redeem')
      return json({
        ...BILLING,
        plan: 'cloud',
        gift: { endsAt: '2027-05-04T08:00:00Z', next: null },
      })
    if (isChat(path) && ai) {
      const a = ai(s)
      return route.fulfill({
        status: a.status,
        headers: {
          ...CORS,
          'content-type': a.status === 200 ? 'text/event-stream' : 'application/json',
        },
        // Claude answers in Anthropic's own stream; refusals are the same JSON in both formats.
        body: a.status === 200 && path === CLAUDE_PATH ? claudeSse(a.body) : a.body,
      })
    }
    return json({ code: 'missing', message: path }, 404)
  })
  return seen
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
}

const opened = (page: Page) =>
  page.evaluate(() => (window as unknown as { opened: string[] }).opened)

test('a free account picks a plan and pays in the browser', async ({ page }) => {
  const seen = await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/settings/plan')
  await expect(page.getByTestId('plan-name')).toHaveText('Free account')
  // The plan first, with a glance at its storage that opens Usage, then the plans.
  const tiles = page.getByTestId('plan-card')
  await expect(tiles).toContainText('Free, no card. Your books on every device.')
  await expect(page.getByTestId('plan-glance-storage')).toContainText('120 MB of 1 GB')
  // No free credits here: the AI side names the writer's own key.
  await expect(page.getByTestId('plan-glance-ai')).toContainText('Your own key (BYOK)')
  // What every plan has is said once, under the cards; the price is under Subscribe.
  await expect(page.getByTestId('plan-every')).toContainText('Real-time co-writing')
  await expect(page.getByTestId('plan-due')).toHaveText(
    'Cancel or change plan anytime. Your books stay yours either way.',
  )
  // Prices are before tax, said at the price.
  await expect(page.getByTestId('plan-card-cloud-pro')).toContainText('+ tax')
  // No free credits said or promised to an account the server gave none (an older server).
  await expect(page.getByTestId('free-ai-why')).toHaveCount(0)
  await expect(page.getByTestId('plan-card-cloud-core')).toContainText('Your own AI key')
  // The Cloud plans as cards. Yearly first: what is paid, the year's total, and what it saves.
  const pro = page.getByTestId('plan-card-cloud-pro')
  await expect(pro).toContainText('$372a year')
  await expect(pro).toContainText('Save $96 a year')
  await expect(pro).toContainText('12,000 credits a month')
  await expect(pro).toContainText('95 GB')
  // Pro is the recommended plan, its button the inked one.
  await expect(pro).toContainText('Recommended')
  await expect(page.getByTestId('plan-choose-cloud-pro')).toHaveClass(/primary/)
  await expect(page.getByTestId('plan-card-cloud')).toContainText('Plus')
  // The table waits behind Compare everything; there the writer's row is marked.
  await expect(page.getByTestId('plan-compare')).toHaveCount(0)
  await page.getByTestId('plan-compare-toggle').click()
  await expect(page.getByTestId('plan-account')).toContainText('You’re here')
  await expect(page.getByTestId('plan-local').getByRole('radio')).toHaveCount(0)
  await page.getByTestId('plan-compare-toggle').click()
  await page.getByRole('radio', { name: 'Monthly' }).click()
  await expect(page.getByTestId('plan-card-cloud')).toContainText('$19a month')
  await expect(pro).toContainText('$39a month')
  await expect(pro).toContainText('Billed monthly')
  await page.getByRole('radio', { name: 'Yearly' }).click()
  // Each card has its own button, straight to checkout.
  await pro.getByRole('button', { name: 'Choose Pro' }).click()
  await expect.poll(() => opened(page)).toEqual(['https://checkout.stripe.test/1'])
  expect(seen.find((s) => s.path === '/v1/billing/checkout')?.body).toEqual({
    plan: 'cloud-pro',
    interval: 'year',
    currency: 'usd',
  })
})

test('signed out, the plans show and a Cloud pick signs in then goes to checkout', async ({
  page,
}) => {
  const seen = await cloud(page, 'free')
  await page.goto('/#/settings/plan')
  const compare = page.getByTestId('plan-compare')
  await expect(page.getByTestId('plan-local')).toContainText('This computer')
  await expect(page.getByTestId('plan-local')).toContainText('You’re here')
  await expect(page.getByTestId('plan-cloud-core')).toContainText('$84 a year')
  await expect(page.getByTestId('plan-cloud-core')).toContainText('Save $24 a year')
  await expect(compare.getByRole('row')).toHaveCount(9)
  await expect(page.getByTestId('sign-in-email')).toHaveCount(0)

  await page.getByTestId('plan-account').click()
  await page.getByTestId('plan-pick-account').click()
  await expect(page.getByText('Create your free account')).toBeVisible()

  await page.getByTestId('plan-cloud-max').click()
  await page.getByRole('button', { name: 'Subscribe to Shiro Cloud Max' }).click()
  await expect(page.getByText('Sign in to choose Shiro Cloud Max')).toBeVisible()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('plan-name')).toHaveText('Free account', { timeout: 10000 })
  await expect.poll(() => opened(page)).toEqual(['https://checkout.stripe.test/1'])
  expect(seen.find((s) => s.path === '/v1/billing/checkout')?.body).toEqual({
    plan: 'cloud-max',
    interval: 'year',
    currency: 'usd',
  })
})

test('Cloud shows this month’s AI and credits on Usage, billing on its own page', async ({
  page,
}) => {
  const seen = await cloud(page, 'cloud')
  await signIn(page)
  await page.goto('/#/settings/usage')
  await expect(page.getByTestId('usage-card')).toContainText('120 MB')
  await expect(page.getByTestId('ai-allowance')).toContainText('5,000 used · renews')
  await expect(page.getByRole('meter', { name: 'AI this month' })).toContainText('1,000')
  await expect(page.getByText('At this pace, this month’s credits run out around')).toBeVisible()
  await expect(page.getByTestId('credits')).toHaveText('1,200')
  await expect(page.getByTestId('plan-went')).toContainText('Rewrite')
  await expect(page.getByTestId('pack-medium')).toContainText('+5%')
  await page.getByRole('button', { name: '12,000 for $30' }).click()
  // Stripe's page is open in its tab; a sheet waits here for the payment until it is closed.
  const waiting = page.getByTestId('checkout-sheet')
  await expect(waiting).toContainText('Finish paying on Stripe')
  await expect(waiting).toContainText('12,000 credits')
  // Over You, the sheet is the one dialog a screen reader finds, and it holds the keyboard.
  const sheet = page.getByRole('dialog', { name: 'Finish paying on Stripe' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByTestId('checkout-again')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(sheet.getByTestId('checkout-cancel')).toBeFocused()
  // Escape closes the sheet, never You under it.
  await page.keyboard.press('Escape')
  await expect(waiting).toBeHidden()
  await expect(page.getByTestId('you')).toBeVisible()
  // Nothing of the plan's billing here: it is on Plan and billing.
  await expect(page.getByRole('button', { name: 'Manage billing' })).toHaveCount(0)
  await page.getByTestId('usage-to-plan').click()
  await expect(page).toHaveURL(/#\/settings\/plan/)
  await expect(page.getByTestId('plan-name')).toHaveText('Shiro Cloud Plus')
  await expect(page.getByTestId('packs')).toHaveCount(0)
  await page.getByRole('button', { name: 'Manage billing' }).click()
  await expect
    .poll(() => opened(page))
    .toEqual(['https://checkout.stripe.test/2', 'https://billing.stripe.test/c'])
  expect(seen.find((s) => s.path === '/v1/billing/credits')?.body).toEqual({
    pack: 'small',
    currency: 'usd',
  })
  // The avatar menu says the same, under the name.
  await page.keyboard.press('Escape')
  await page.getByTestId('account-button').click()
  const credits = page.getByTestId('account-credits')
  await expect(credits).toContainText('5,000 used · 1,000 left')
  await expect(credits).toContainText('+ 1,200 extra')
  // It opens Usage.
  await credits.click()
  await expect(page).toHaveURL(/#\/settings\/usage/)
})

test('Shiro Cloud Core: the plan without hosted AI', async ({ page }) => {
  await cloud(page, 'cloud-core')
  // Registered last, so it answers before the Cloud plan's billing.
  await page.route('https://api.meetshiro.com/v1/billing', (route) =>
    route.fulfill({
      headers: CORS,
      json: {
        ...BILLING,
        plan: 'cloud-core',
        allowance: 0,
        used: 0,
        fairUse: { limit: 0, used: 0 },
      },
    }),
  )
  await signIn(page)
  await page.goto('/#/settings/plan')
  await expect(page.getByTestId('plan-name')).toHaveText('Shiro Cloud Core')
  await expect(page.getByTestId('no-hosted-ai')).toHaveText(
    'Hosted AI is not part of Shiro Cloud Core. Your own key and local models still work.',
  )
  // On Usage: no AI this month and no packs. A balance left from another plan still shows: the
  // credits stay the writer's, with no way to buy more here.
  await page.getByTestId('plan-to-usage').click()
  await expect(page.getByTestId('no-hosted-ai')).toContainText('See the plans')
  await expect(page.getByTestId('ai-allowance')).toHaveCount(0)
  await expect(page.getByTestId('credits')).toHaveText('1,200')
  await expect(page.getByRole('button', { name: 'Buy more' })).toHaveCount(0)
  await expect(page.getByRole('meter', { name: 'AI this month' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '12,000 for $30' })).toHaveCount(0)

  await page.getByTestId('usage-to-plan').click()
  await page.getByRole('button', { name: 'Change plan' }).click()
  const core = page.getByTestId('plan-cloud-core')
  await expect(core).toContainText('Current')
  // In the table Core reads as any account without hosted AI of its own: the free credits, and
  // only when the account has them (this one's billing gives none).
  await expect(core).not.toContainText('500 credits a month')
  await expect(core).toContainText('$84 a year')
  await page.getByRole('radio', { name: 'Monthly' }).click()
  await expect(core).toContainText('$9 a month')
})

test('the website’s plan button opens the plans on that plan and interval', async ({ page }) => {
  await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/settings/plan?switch=cloud-max&interval=month')
  // Max is the card inked and its button the filled one, at the monthly price.
  const max = page.getByTestId('plan-card-cloud-max')
  await expect(max).toHaveClass(/rec/)
  await expect(page.getByTestId('plan-choose-cloud-max')).toHaveClass(/primary/)
  await expect(page.getByTestId('plan-choose-cloud-pro')).not.toHaveClass(/primary/)
  await expect(max).toContainText('$99a month')
  await expect(page.getByRole('radio', { name: 'Monthly' })).toBeChecked()
})

test('from Core, the switch opens the plans on Shiro Cloud Plus', async ({ page }) => {
  await cloud(page, 'cloud-core')
  await signIn(page)
  await page.goto('/#/settings/plan?switch=cloud')
  // The plans open on Shiro Cloud Plus, yearly.
  await expect(page.getByTestId('plan-cloud').getByRole('radio')).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Yearly' })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Switch to Shiro Cloud Plus' })).toBeEnabled()
})

test('switching plan opens Stripe on confirming that plan and interval', async ({ page }) => {
  const seen = await cloud(page, 'cloud-core')
  await signIn(page)
  await page.goto('/#/settings/plan?switch=cloud')
  // Core, monthly: Core yearly is a switch too.
  await page.getByTestId('plan-cloud-core').click()
  await expect(page.getByRole('button', { name: 'Switch to Shiro Cloud Core' })).toBeEnabled()
  await page.getByRole('radio', { name: 'Monthly' }).click()
  await expect(page.getByRole('button', { name: 'Switch to Shiro Cloud Core' })).toBeDisabled()
  await page.getByTestId('plan-cloud').click()
  await page.getByRole('radio', { name: 'Yearly' }).click()
  await page.getByRole('button', { name: 'Switch to Shiro Cloud Plus' }).click()
  await expect
    .poll(() => seen.find((s) => s.path === '/v1/billing/switch')?.body)
    .toEqual({ plan: 'cloud', interval: 'year' })
  expect(seen.some((s) => s.path === '/v1/billing/portal')).toBe(false)
})

test('hosted AI works with no setup, and asks before using credits', async ({ page }) => {
  let n = 0
  const seen = await cloud(page, 'cloud', (s) =>
    s.headers['x-shiro-credits'] === 'yes'
      ? {
          status: 200,
          body: sse(
            JSON.stringify({
              answer: 'Rousse runs the ferry.',
              action: 'none',
              instruction: '',
            }),
          ),
        }
      : (n++,
        {
          status: 402,
          body: JSON.stringify({
            error: { code: 'credits', message: 'This month’s allowance is used', type: 'billing' },
          }),
        }),
  )
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await signIn(page)
  await page.goto('/#/p/sample/write')
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  const box = panel.getByRole('textbox', { name: /^Ask Shiro/ })
  await box.fill('Who is Rousse?')
  await box.press('Enter')

  const card = page.getByRole('alertdialog', { name: 'Use your extra credits?' })
  await expect(card).toContainText('You have 1,200 extra credits')
  await expect(card).toContainText('Your question waits and runs as soon as you go on.')
  // The card stands in the chat, under the question, in place of the line that says it waits.
  await expect(panel.getByRole('alertdialog', { name: 'Use your extra credits?' })).toBeVisible()
  await expect(panel.getByTestId('turn-waiting')).toHaveCount(0)
  // The new chat's opening goes first, as a background call; the writer's message is the chat.
  const first = seen.find((s) => isChat(s.path) && s.headers['x-shiro-task'] === 'chat')!
  expect(first.headers['x-shiro-task']).toBe('chat')
  expect(first.headers.authorization).toBe('Bearer tok')
  expect((first.body as { model: string }).model).toBe('claude-sonnet-5-5')
  expect(n).toBeGreaterThan(0)

  // Going on runs the question by itself, in place of the stopped reply.
  await card.getByTestId('use-credits').click()
  await expect(card).toBeHidden()
  await expect(panel).toContainText('Rousse runs the ferry.')
  await expect(panel.getByTestId('turn-waiting')).toHaveCount(0)
})

test('a free account has free AI credits, and a card that says when they are used', async ({
  page,
}) => {
  const seen = await cloud(
    page,
    'free',
    () => ({
      status: 402,
      body: JSON.stringify({
        error: { code: 'plan', message: 'This month’s free credits are used', type: 'billing' },
      }),
    }),
    true,
  )
  // Registered last, so it answers before the Cloud plan's billing.
  await page.route('https://api.meetshiro.com/v1/billing', (route) =>
    route.fulfill({
      headers: CORS,
      json: {
        ...BILLING,
        plan: 'free',
        interval: null,
        status: 'none',
        allowance: 500,
        used: 500,
        fairUse: { limit: 0, used: 0 },
        spent: [{ task: 'chat', credits: 500 }],
      },
    }),
  )
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await signIn(page)
  await page.goto('/#/settings/usage')
  // The free credits in the tiles, the way a plan shows its own.
  const free = page.getByTestId('usage-card')
  await expect(free).toContainText('Free AI credits')
  await expect(free.getByTestId('ai-allowance')).toContainText('500 used · renews')
  await expect(free.getByTestId('free-ai-covers')).toHaveText(
    'They cover text with every one of Shiro’s models, Max included. Shiro Cloud Plus has more credits, images and shorts.',
  )
  await expect(page.getByTestId('plan-went')).toContainText('Chat')
  // No packs. A balance left from another plan still shows, with no way to buy more here.
  await expect(page.getByTestId('credits')).toHaveText('1,200')
  await expect(page.getByRole('button', { name: 'Buy more' })).toHaveCount(0)
  await expect(page.getByTestId('packs')).toHaveCount(0)
  // The plans promise the free credits.
  await page.goto('/#/settings/plan')
  await expect(page.getByTestId('plan-name')).toHaveText('Free account')
  // The glance under the plan: what is left of the free credits.
  await expect(page.getByTestId('plan-glance-ai')).toContainText('Free AI credits0 of 500 left')
  await expect(page.getByTestId('plan-card-cloud-core')).toContainText('500 credits a month')
  await expect(page.getByTestId('plan-card-cloud-core')).toContainText('+ your own key (BYOK)')
  await page.getByTestId('plan-compare-toggle').click()
  await expect(page.getByTestId('plan-account')).toContainText('500 credits a month')

  // The avatar menu says the same, under the name.
  await page.keyboard.press('Escape')
  await page.getByTestId('account-button').click()
  const credits = page.getByTestId('account-credits')
  await expect(credits).toContainText('Free AI credits')
  await expect(credits).toContainText('This month’s credits are used')
  await expect(credits).not.toContainText('extra')
  await page.keyboard.press('Escape')

  // Shiro's everyday model answers the chat with no setup; past the free credits, the card says so.
  await page.goto('/#/p/sample/write')
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  await expect(panel.getByTestId('shiro-refill-free')).toContainText(
    'Shiro Cloud Plus has 6,000 credits a month',
  )
  const box = panel.getByRole('textbox', { name: /^Ask Shiro/ })
  await box.fill('Who is Rousse?')
  await box.press('Enter')
  const card = page.getByRole('alertdialog', { name: 'This month’s free credits are used' })
  await expect(card).toContainText('They come back on')
  await expect(card).toContainText('Shiro Cloud Plus gives you 6,000 credits a month')
  await expect(card.getByTestId('use-credits')).toHaveCount(0)
  await expect(
    panel.getByRole('alertdialog', { name: 'This month’s free credits are used' }),
  ).toBeVisible()
  // Upgrade now opens the plans over the book, Pro first, yearly.
  await card.getByRole('button', { name: 'Upgrade now' }).click()
  const plans = page.getByTestId('plans-sheet')
  await expect(plans).toContainText('Keep writing with Shiro')
  await expect(plans.getByTestId('plans-pick-cloud-pro')).toHaveAttribute('aria-checked', 'true')
  await expect(plans.getByTestId('plans-interval-year')).toHaveAttribute('aria-checked', 'true')
  // Yearly reads as what is paid: the year's total.
  await expect(plans.getByTestId('plans-pick-cloud-pro')).toContainText('$372a year')
  await expect(plans.getByTestId('plans-continue')).toHaveText('Continue with Pro')
  await plans.getByTestId('plans-not-now').click()
  await expect(plans).toBeHidden()
  // The card folded into the waiting line in the chat; the line opens it again.
  await expect(page.getByTestId('credit-folded')).toHaveCount(0)
  const waiting = panel.getByTestId('turn-waiting')
  await expect(waiting).toHaveText('Waiting for credits')
  await waiting.click()
  await expect(
    panel.getByRole('alertdialog', { name: 'This month’s free credits are used' }),
  ).toBeVisible()
  const sent = seen.find((s) => isChat(s.path) && s.headers['x-shiro-task'] === 'chat')!
  expect((sent.body as { model: string }).model).toBe('claude-sonnet-5-5')
})

test('Balanced and Best each offer their own models, and search finds the rest', async ({
  page,
}) => {
  await cloud(page, 'free', undefined, true)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await signIn(page)
  await page.goto('/#/p/sample/write')
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  await panel.getByTestId('model-mode').click()
  const lineup = page.getByTestId('model-lineup')
  const rows = lineup.locator('[data-model]')
  // Balanced: the setup's own models in its order, every one free.
  await expect(rows.first()).toHaveAttribute('data-model', 'gpt-6.2-sol')
  expect(await rows.evaluateAll((r) => r.map((x) => x.getAttribute('data-model')))).toEqual([
    'gpt-6.2-sol',
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'kimi-k3.1-pro',
    'grok-4.7',
  ])
  // By family, each model with how dear it is in four dots; never an estimate in credits.
  await expect(lineup.getByRole('group', { name: 'Claude' })).toContainText('Opus 5.5')
  await expect(lineup.getByRole('group', { name: 'Kimi' })).toContainText('K3.1 Pro')
  const sonnet = lineup.locator('[data-model="claude-sonnet-5-5"]')
  await expect(sonnet.getByRole('img', { name: 'Cost: 2 of 4' })).toBeVisible()
  await expect(sonnet.locator('.cost .dot.on')).toHaveCount(2)
  await expect(lineup).not.toContainText('credits')
  // Under the list, what the chosen model does best; the one under the pointer once there is one.
  const about = page.getByTestId('model-about')
  await expect(about).toContainText('Sonnet 5.5')
  await expect(about).toContainText('picks up your rhythm')
  await lineup.locator('[data-model="grok-4.7"]').hover()
  await expect(about).toContainText('mature and explicit writing')
  await expect(lineup.locator('[data-model="claude-sonnet-5-5"]')).toHaveAttribute(
    'data-state',
    'checked',
  )
  // Best, with the heron on the models that run Max.
  await page.getByTestId('model-setup-best').click()
  await expect(rows.first()).toHaveAttribute('data-model', 'gpt-6.3-astra')
  expect(await rows.evaluateAll((r) => r.map((x) => x.getAttribute('data-model')))).toEqual([
    'gpt-6.3-astra',
    'claude-fable-5-2',
    'claude-opus-5-5',
    'gemini-4-neon',
    'grok-4.7',
  ])
  await expect(lineup.locator('[data-model="claude-fable-5-2"] .runs-max')).toHaveCount(1)
  await expect(lineup.locator('[data-model="grok-4.7"] .runs-max')).toHaveCount(0)
  await expect(lineup.locator('[data-model="claude-fable-5-2"] .cost .dot.on')).toHaveCount(4)
  await lineup.locator('[data-model="claude-fable-5-2"]').hover()
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/model-lineup-best.png` })
  // A model outside the lineup is a search away.
  await page.getByTestId('model-search-open').click()
  await page.keyboard.type('haiku')
  await expect(page.getByRole('menuitem', { name: /Haiku 5\.5/ })).toBeVisible()
  await expect(lineup).toHaveCount(0)
})

test('prices follow the currency picked, in the amounts set for it', async ({ page }) => {
  await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/settings/plan')
  await page.getByRole('radio', { name: 'Monthly' }).click()
  await page.getByTestId('plan-currency').click()
  await page.getByRole('option', { name: 'Pounds' }).click()
  await expect(page.getByTestId('plan-card-cloud')).toContainText('£16a month')
  await expect(page.getByTestId('plan-card-cloud-max')).toContainText('£85a month')
})

test('a free account redeems a gift code, and gives one with a card', async ({ page }) => {
  const seen = await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/')
  // One field for any code, from the avatar menu: SHRO at the start makes it a gift's.
  await page.getByTestId('account-button').click()
  await page.getByTestId('account-redeem').click()
  const dialog = page.getByTestId('redeem-dialog')
  await dialog.getByTestId('redeem-code').fill('shro 7kq4 m2xd 9wpa')
  await dialog.getByTestId('redeem-use').click()
  await expect(dialog.getByTestId('redeem-gift-done')).toHaveText(
    'Your gift is on your account. Happy writing.',
  )
  expect(seen.find((s) => s.path === '/v1/gifts/redeem')?.body).toEqual({
    code: 'shro 7kq4 m2xd 9wpa',
  })
  await dialog.getByRole('button', { name: 'Close' }).click()

  // Giving has its own page in You, beside Plan and usage.
  await page.goto('/#/settings/gifts')

  await expect(page.getByTestId('gifts-given')).toContainText(
    'Shiro Cloud Max, 12 months, for Camille',
  )
  await expect(page.getByTestId('gifts-given')).toContainText('SHRO-7KQ4-M2XD-9WPA')
  await page.getByTestId('gift-start').click()
  await page.getByTestId('gift-plan-cloud-max').click()
  await page.getByTestId('gift-months-6').click()
  await expect(page.getByTestId('gift-price')).toHaveText('$520')
  await page.getByTestId('gift-to').fill('Noor')
  await page.getByTestId('gift-buy').click()
  await expect.poll(() => opened(page)).toContain('https://checkout.stripe.test/3')
  expect(seen.find((s) => s.path === '/v1/gifts' && s.method === 'POST')?.body).toMatchObject({
    plan: 'cloud-max',
    months: 6,
    currency: 'usd',
    to: { name: 'Noor' },
    from: 'Ines Marlowe',
    lang: 'en',
  })
})

test('a gift email’s link opens the code dialog with its code typed in', async ({ page }) => {
  await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/settings/plan?redeem=SHRO-7KQ4-M2XD-9WPA')
  await expect(page.getByTestId('redeem-code')).toHaveValue('SHRO-7KQ4-M2XD-9WPA')
})

test('with no free AI credits, Usage says why and what helps', async ({ page }) => {
  await cloud(page, 'free', undefined, false, { freeAiWhy: 'held' })
  await signIn(page)
  await page.goto('/#/settings/plan')
  // Nothing on the plans promises them meanwhile.
  await expect(page.getByTestId('plan-card-cloud-core')).toContainText('Your own AI key')
  await page.getByTestId('plan-compare-toggle').click()
  await expect(page.getByTestId('plan-account')).not.toContainText('500 credits a month')
  await page.goto('/#/settings/usage')
  const why = page.getByTestId('free-ai-why')
  await expect(why).toContainText('Free AI credits aren’t on for this account yet.')
  await why.getByTestId('free-ai-key').click()
  await expect(page).toHaveURL(/#\/settings\/keys/)
})

/** A free account with `used` of its 500 credits gone. */
async function freeWith(
  page: Page,
  used: number,
  ai: (s: Seen) => { status: number; body: string },
) {
  const seen = await cloud(page, 'free', ai, true)
  // Registered last, so it answers before the Cloud plan's billing.
  await page.route('https://api.meetshiro.com/v1/billing', (route) =>
    route.fulfill({
      headers: CORS,
      json: {
        ...BILLING,
        plan: 'free',
        interval: null,
        status: 'none',
        allowance: 500,
        used,
        credits: 0,
        fairUse: { limit: 0, used: 0 },
      },
    }),
  )
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  return seen
}

/** /continue on a new line at the end of the scene, then Write in its bar. */
async function slashContinue(page: Page) {
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/continue')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog', { name: 'Write with Shiro' }).getByRole('textbox').press('Enter')
}

test('Continue stopped for credits says so in a tooltip at the bottom right, without starting', async ({
  page,
}) => {
  const seen = await freeWith(page, 493, (s) =>
    (s.body as { model?: string }).model === 'claude-haiku-5-5'
      ? {
          status: 200,
          body: sse(
            'The ferry horn sounded twice across the flats, and she did not turn around to look at it.',
          ),
        }
      : {
          status: 402,
          body: JSON.stringify({
            error: {
              code: s.headers['x-shiro-background'] === 'yes' ? 'paused' : 'plan',
              message: 'Not enough free credits left for this call',
              type: 'billing',
            },
          }),
        },
  )
  await signIn(page)
  await page.goto('/#/p/sample/write')
  // Whether Shiro's writing mark ever showed in the text.
  await page.evaluate(() => {
    const w = window as unknown as { marked: boolean }
    w.marked = false
    new MutationObserver(() => {
      if (document.querySelector('.ai-ghost')) w.marked = true
    }).observe(document.body, { childList: true, subtree: true })
  })
  await slashContinue(page)

  const card = page.getByRole('alertdialog', { name: 'Not enough credits for this one' })
  // It leads with what was asked, and that it waits; then what is missing, and what is left.
  await expect(card.getByTestId('credit-asked')).toContainText('Continue')
  await expect(card.getByTestId('credit-asked')).toContainText('Waiting')
  await expect(card).toContainText('What’s left this month isn’t enough to run it.')
  await expect(card.getByTestId('credit-gauge')).toContainText('7 of 500 credits left')
  await expect(card.getByTestId('credit-gauge')).toContainText('Back on')
  await expect(card).not.toContainText('words left')
  // Not in the chat, and not the top right card: a tooltip in the bottom right, without the pond.
  await expect(card).toHaveClass(/\btip\b/)
  await expect(card.locator('.scene')).toHaveCount(0)
  const box = (await card.boundingBox())!
  const view = page.viewportSize()!
  expect(box.x + box.width).toBeGreaterThan(view.width - 64)
  expect(box.y + box.height).toBeGreaterThan(view.height - 64)
  // The call was turned down at once: the writing mark never started.
  expect(await page.evaluate(() => (window as unknown as { marked: boolean }).marked)).toBe(false)

  // Not now folds it into a pill in the same corner, which opens it again.
  await card.getByTestId('credit-not-now').click()
  await expect(card).toBeHidden()
  const folded = page.getByTestId('credit-folded')
  const pill = (await folded.boundingBox())!
  expect(pill.y + pill.height).toBeGreaterThan(view.height - 64)
  await folded.click()
  await expect(card).toBeVisible()

  // The lighter model costs a fraction: the same Continue runs on it, in the text.
  const tryIt = card.getByTestId('credit-try-lighter')
  await expect(tryIt).toHaveText('Try with Claude Haiku 5.5')
  await tryIt.click()
  await expect(card).toBeHidden()
  await expect(page.locator('.ai-ghost')).toContainText('The ferry horn sounded twice')
  const sent = seen.filter((s) => isChat(s.path) && s.headers['x-shiro-task'] === 'write')
  // Sonnet was turned down; everything after it (a retry for length included) went to Haiku.
  const models = sent.map((s) => (s.body as { model: string }).model)
  expect(models[0]).toBe('claude-sonnet-5-5')
  expect(models.slice(1).length).toBeGreaterThan(0)
  expect(new Set(models.slice(1))).toEqual(new Set(['claude-haiku-5-5']))
})

test('Continue that comes back with nothing says so', async ({ page }) => {
  await freeWith(page, 10, () => ({ status: 200, body: sse('') }))
  await signIn(page)
  await page.goto('/#/p/sample/write')
  await slashContinue(page)
  await expect(page.locator('.action-notice')).toContainText('Shiro came back with nothing to add')
  await expect(page.getByTestId('credit-card')).toHaveCount(0)
})
