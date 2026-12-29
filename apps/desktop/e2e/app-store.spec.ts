import { expect, test, type Page } from '@playwright/test'

// The iPhone and iPad app (`__shiroStore` and `__shiroAppStore`): Shiro Cloud's plans through Apple,
// with a stand-in for StoreKit and for Shiro Cloud. Each way a purchase can go, in English and in
// French, and on every screen no web address, no price of ours and no word on another way to buy.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
/** The cards open on a year. */
const PRO = 'com.meetshiro.app.pro.year'
const END = '2099-01-28T00:00:00Z'

type Source = 'apple' | 'stripe' | 'gift' | null

const billing = (plan: string, source: Source, over: object = {}) => ({
  plan,
  interval: plan === 'free' ? null : 'month',
  status: plan === 'free' ? 'none' : 'active',
  source,
  allowance: 1000,
  used: 100,
  credits: 0,
  fairUse: { limit: 0, used: 0 },
  renewsAt: END,
  periodEnd: plan === 'free' ? null : END,
  currency: null,
  gift: null,
  ...(source === 'apple'
    ? {
        apple: {
          plan,
          interval: 'month',
          role: 'plan',
          periodEnd: END,
          renews: true,
          next: null,
          sandbox: false,
        },
      }
    : {}),
  ...over,
})

/** What the stand-in for StoreKit answers. Read when it is asked, so a test can change it. */
interface Kit {
  outcome?: object
  owned?: string[]
  restored?: string[]
  products?: 'none'
  allowed?: boolean
}

/** Shiro Cloud's side. */
interface Cloud {
  billing: ReturnType<typeof billing>
  verdict: 'active' | 'waiting' | 'other_account' | 'refused'
  blocked: 'plan' | 'gift' | null
  /** Nothing about purchases gets through. */
  down: boolean
  claims: string[][]
}

type Lang = 'en' | 'fr'
type KitWindow = Window & { kit: Kit; sheets: string[]; finished: string[] }

test.use({ viewport: { width: 402, height: 874 }, hasTouch: true })

async function open(
  page: Page,
  lang: Lang,
  o: {
    cloud?: Partial<Cloud>
    kit?: Kit
    bridge?: boolean
    /** What Shiro Cloud answers besides, by path. */
    also?: Record<string, unknown>
  } = {},
) {
  const cloud: Cloud = {
    billing: billing('free', null),
    verdict: 'active',
    blocked: null,
    down: false,
    claims: [],
    ...o.cloud,
  }
  const account = () => ({
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: lang,
    plan: cloud.billing.plan,
    storage: { used: 0, limit: 1e9 },
    createdAt: '2026-10-28T00:00:00Z',
  })
  await page.addInitScript(
    ({ lang, kit, bridge }) => {
      const w = window as unknown as KitWindow & Record<string, unknown>
      w.__shiroStore = true
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem('shiro.ui', JSON.stringify({ locale: lang, theme: 'paper' }))
        sessionStorage.setItem('seeded', '1')
      }
      if (!bridge) return
      w.kit = kit
      w.sheets = []
      w.finished = []
      w.__shiroAppStore = {
        allowed: async () => w.kit.allowed ?? true,
        // Prices no country writes, so that one of ours would show.
        products: async (ids: string[]) =>
          w.kit.products === 'none'
            ? []
            : ids.map((id, i) => ({ id, displayPrice: `¤${(i + 1) * 100}` })),
        buy: async (id: string) => {
          w.sheets.push(id)
          return w.kit.outcome ?? { state: 'paid', signed: `${id}|bought` }
        },
        owned: async () => w.kit.owned ?? [],
        restore: async () => w.kit.restored ?? [],
        listen: () => () => {},
        finish: async (id: string) => void w.finished.push(id),
        manage: async () => {},
      }
    },
    { lang, kit: o.kit ?? {}, bridge: o.bridge ?? true },
  )
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2099-01-01T00:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account: account() },
      )
    if (path === '/v1/me') return json(account())
    if (path === '/v1/projects' || path === '/v1/devices') return json([])
    if (path === '/v1/billing') return json(cloud.billing)
    if (path.startsWith('/v1/billing/app-store') && cloud.down)
      return json({ code: 'down', message: 'down' }, 500)
    if (path === '/v1/billing/app-store')
      return json({
        open: true,
        accountToken: '0b0e6a52-6b1c-4c0e-9f59-0f6c7a3f1f11',
        blocked: cloud.blocked,
      })
    if (path === '/v1/billing/app-store/transactions') {
      const { transactions } = r.postDataJSON() as { transactions: string[] }
      cloud.claims.push(transactions)
      if (cloud.verdict === 'active') cloud.billing = billing('cloud-pro', 'apple')
      return json({
        results: transactions.map((transactionId) => ({
          transactionId,
          verdict: cloud.verdict,
          finish: cloud.verdict !== 'refused',
        })),
        billing: cloud.billing,
      })
    }
    if (o.also && path in o.also) return json(o.also[path])
    return json({ code: 'missing', message: path }, 404)
  })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await page.getByTestId('ai-consent-yes').click({ timeout: 10_000 })
  await page.goto('/#/settings/plan')
  return cloud
}

const sheets = (page: Page) => page.evaluate(() => (window as unknown as KitWindow).sheets)
const finished = (page: Page) => page.evaluate(() => (window as unknown as KitWindow).finished)

/** What App Review looks for: no price but Apple's, no web address, no other way to buy. */
async function onlyApple(page: Page, name: string) {
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/${name}.png`, fullPage: true })
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(/[$€£]\s?\d|\d\s?[$€£]/)
  expect(text).not.toMatch(/https?:|www\.|\b(app\.)?meetshiro\.com(?!\w)(?<!@meetshiro\.com)/i)
  expect(text).not.toMatch(/website|on the web|site web|sur le web|navigateur|browser|Stripe/i)
}

const buyPro = (page: Page) => page.getByTestId('app-store-buy-cloud-pro').click()

/** The states that end in one line under the plans: what makes each, and its words. */
const NOTES: {
  name: string
  kit?: Kit
  cloud?: Partial<Cloud>
  says: Record<Lang, string>
  /** Apple's sheet opened. */
  sheet: boolean
}[] = [
  {
    name: 'pending',
    kit: { outcome: { state: 'pending' } },
    says: { en: 'has to approve this purchase', fr: 'doit approuver cet achat' },
    sheet: true,
  },
  {
    name: 'offline',
    kit: { outcome: { state: 'failed', why: 'offline' } },
    says: { en: 'Nothing was charged', fr: 'Rien n’a été débité' },
    sheet: true,
  },
  {
    name: 'not-sold-here',
    kit: { outcome: { state: 'failed', why: 'unavailable' } },
    says: { en: 'Nothing was charged', fr: 'Votre App Store ne propose pas encore cette offre' },
    sheet: true,
  },
  {
    name: 'failed',
    kit: { outcome: { state: 'failed', why: 'failed' } },
    says: { en: 'did not go through', fr: 'L’achat n’a pas abouti' },
    sheet: true,
  },
  {
    name: 'refused',
    cloud: { verdict: 'refused' },
    says: { en: 'could not confirm this purchase', fr: 'n’a pas pu confirmer cet achat' },
    sheet: true,
  },
  {
    name: 'other-account',
    kit: { owned: [`${PRO}|theirs`] },
    cloud: { verdict: 'other_account' },
    says: { en: 'another Shiro account', fr: 'un autre compte Shiro' },
    sheet: false,
  },
  {
    name: 'other-apple-account',
    cloud: { billing: billing('cloud', 'apple') },
    says: { en: 'Another Apple account pays', fr: 'Un autre compte Apple paie' },
    sheet: false,
  },
]

// The way the notes for App Review give: a reviewer who
// does not find the plans, the AI consent, the blocked people or Delete account sends the app back.
test.describe('what App Review is told to tap', () => {
  const settings = (page: Page, row: string) =>
    page.getByRole('dialog').getByRole('link', { name: row, exact: true })
  const same = async (page: Page, list: () => Promise<unknown>) => {
    await expect(page.getByTestId('app-store-plans')).toBeVisible()
    await list()
    await settings(page, 'Privacy').click()
    await expect(page.getByTestId('blocked-people')).toBeVisible()
    await expect(page.getByText('Use AI', { exact: true }).first()).toBeVisible()
    await list()
    await page.getByRole('dialog').getByRole('link', { name: 'ines@example.com' }).click()
    await expect(page.getByRole('button', { name: 'Delete account' })).toBeVisible()
  }

  test('on an iPhone, from the circle at the top of Home', async ({ page }) => {
    await open(page, 'en')
    const list = async () => {
      await page.goto('/#/')
      const circle = page.getByRole('link', { name: 'Account' })
      expect((await circle.boundingBox())!.y).toBeLessThan(120)
      await circle.click()
    }
    await list()
    await settings(page, 'Plan and billing').click()
    await same(page, list)
  })

  test('on an iPad, from the circle at the foot of the side rail', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 })
    await open(page, 'en')
    const menu = async (row: string | RegExp) => {
      await page.goto('/#/')
      const circle = page.locator('.rail-foot').getByRole('button', { name: /Account|Ines/ })
      expect((await circle.boundingBox())!.y).toBeGreaterThan(1000)
      await circle.click()
      await page.getByRole('button', { name: row }).click()
    }
    await menu('Plan and billing')
    await same(page, () => menu(/^All settings/))
  })
})

for (const lang of ['en', 'fr'] as const) {
  test.describe(`plans through Apple, ${lang}`, () => {
    test('Max is there beside the others’ year, sold by the month', async ({ page }) => {
      await open(page, lang)
      await expect(page.getByTestId('app-store-year')).toBeChecked()
      const max = page.getByTestId('app-store-card-cloud-max')
      await expect(max).toContainText(lang === 'fr' ? 'Facturé chaque mois' : 'Billed monthly')
      await onlyApple(page, `max-by-the-month-${lang}`)
      await page.getByTestId('app-store-buy-cloud-max').click()
      await expect.poll(() => sheets(page)).toEqual(['com.meetshiro.app.max.month'])
    })

    test('shows Apple’s prices, buys, and finishes once Shiro Cloud has it', async ({ page }) => {
      const cloud = await open(page, lang)
      await expect(page.getByTestId('app-store-card-cloud-pro')).toContainText('¤')
      await expect(page.getByTestId('app-store-charge')).toBeVisible()
      await expect(page.getByTestId('app-store-restore')).toBeVisible()
      await onlyApple(page, `${lang}-ready`)
      await buyPro(page)
      await expect.poll(() => finished(page)).toEqual([`${PRO}|bought`])
      expect(await sheets(page)).toEqual([PRO])
      expect(cloud.claims).toEqual([[`${PRO}|bought`]])
      await onlyApple(page, `${lang}-bought`)
    })

    test('says nothing when the sheet is closed', async ({ page }) => {
      const cloud = await open(page, lang, { kit: { outcome: { state: 'cancelled' } } })
      await buyPro(page)
      await expect.poll(() => sheets(page)).toEqual([PRO])
      await expect(page.getByTestId('app-store-buy-cloud-pro')).toBeEnabled()
      await expect(page.getByTestId('app-store-note')).toHaveCount(0)
      expect(cloud.claims).toEqual([])
      await onlyApple(page, `${lang}-cancelled`)
    })

    for (const s of NOTES)
      test(`says so: ${s.name}`, async ({ page }) => {
        await open(page, lang, { kit: s.kit, cloud: s.cloud })
        await buyPro(page)
        await expect(page.getByTestId('app-store-note')).toContainText(s.says[lang])
        expect(await sheets(page)).toHaveLength(s.sheet ? 1 : 0)
        await onlyApple(page, `${lang}-${s.name}`)
      })

    test('keeps a payment Shiro Cloud did not hear of, and tells it by itself', async ({
      page,
    }) => {
      const cloud = await open(page, lang)
      await expect(page.getByTestId('app-store-card-cloud-pro')).toBeVisible()
      // The payment goes through while Shiro Cloud is out of reach for what follows it.
      await page.evaluate(() => {
        const w = window as unknown as KitWindow & {
          __shiroAppStore: { buy: (id: string) => Promise<object> }
          paid?: () => void
        }
        w.__shiroAppStore.buy = (id) =>
          new Promise((yes) => (w.paid = () => yes({ state: 'paid', signed: `${id}|bought` })))
      })
      await buyPro(page)
      await expect
        .poll(() => page.evaluate(() => typeof (window as { paid?: () => void }).paid))
        .toBe('function')
      cloud.down = true
      await page.evaluate(() => (window as unknown as { paid: () => void }).paid())
      await expect(page.getByTestId('app-store-note')).toContainText(
        lang === 'en' ? 'Apple has your payment' : 'Apple a bien reçu votre paiement',
      )
      expect(await finished(page)).toEqual([])
      await onlyApple(page, `${lang}-unreached`)
      cloud.down = false
      await expect.poll(() => finished(page), { timeout: 15_000 }).toEqual([`${PRO}|bought`])
      await expect(page.getByTestId('app-store-note')).toHaveCount(0)
    })

    test('says what is out of reach or off, with a way to try again', async ({ page }) => {
      const cloud = await open(page, lang, { cloud: { down: true }, kit: { products: 'none' } })
      await expect(page.getByTestId('app-store-cloud')).toContainText('Shiro Cloud')
      await onlyApple(page, `${lang}-cloud-unreachable`)
      cloud.down = false
      await page.getByTestId('app-store-again').click()
      const plans = page.getByTestId('app-store-plans')
      await expect(plans).toContainText(
        lang === 'en' ? 'The App Store cannot be reached' : 'L’App Store est injoignable',
      )
      await onlyApple(page, `${lang}-store-unreachable`)
      await page.evaluate(() => {
        const { kit } = window as unknown as KitWindow
        kit.products = undefined
        kit.allowed = false
      })
      await plans.getByRole('button', { name: lang === 'en' ? 'Try again' : 'Réessayer' }).click()
      await expect(plans).toContainText(
        lang === 'en' ? 'Purchases are turned off' : 'Les achats sont désactivés',
      )
      await onlyApple(page, `${lang}-not-allowed`)
    })

    test('sells nothing beside a plan from elsewhere, and names no other place', async ({
      page,
    }) => {
      await open(page, lang, { cloud: { billing: billing('cloud', 'stripe'), blocked: 'plan' } })
      await expect(page.getByTestId('app-store-blocked')).toContainText(
        lang === 'en' ? 'Your account already has a plan' : 'Votre compte a déjà une offre',
      )
      await expect(page.getByTestId('app-store-buy-cloud-pro')).toHaveCount(0)
      await onlyApple(page, `${lang}-blocked`)
    })

    test('restores a plan, or says there is none', async ({ page }) => {
      await open(page, lang)
      await page.getByTestId('app-store-restore').click()
      await expect(page.getByTestId('app-store-note')).toContainText(
        lang === 'en' ? 'no plan to restore' : 'aucune offre à restaurer',
      )
      await onlyApple(page, `${lang}-nothing-to-restore`)
      await page.evaluate((id) => {
        ;(window as unknown as KitWindow).kit.restored = [`${id}|old`]
      }, PRO)
      await page.getByTestId('app-store-restore').click()
      await expect(page.getByTestId('app-store-note')).toContainText(
        lang === 'en' ? 'Your plan is back' : 'Votre offre est de retour',
      )
      await onlyApple(page, `${lang}-restored`)
    })
  })
}

// Shiro Cloud leaves what was bought elsewhere, or added with a code, out of this app's lists
// (its own tests hold it to that). What is left to the app: never
// to tell its owner that it is not theirs, and to offer no way to it.
for (const [lang, says] of [
  [
    'en',
    {
      deck: 'This deck does not open in this app. If you already have it, it stays on your account.',
      course:
        'This course does not open in this app. If you already have it, it stays on your account.',
      none: 'There are no courses to watch in this app yet.',
      codes: 'Codes cannot be used in this app.',
      palette: 'Courses',
    },
  ],
  [
    'fr',
    {
      deck: 'Ce jeu ne s’ouvre pas dans cette application. Si vous l’avez déjà, il reste sur votre compte.',
      course:
        'Ce cours ne s’ouvre pas dans cette application. Si vous l’avez déjà, il reste sur votre compte.',
      none: 'Il n’y a pas encore de cours à regarder dans cette application.',
      codes: 'Les codes ne peuvent pas être utilisés dans cette application.',
      palette: 'Cours',
    },
  ],
] as const)
  test(`a deck or a course bought elsewhere does not open here, ${lang}`, async ({ page }) => {
    const asked: string[] = []
    page.on('request', (r) => asked.push(new URL(r.url()).pathname))
    await open(page, lang, {
      also: { '/v1/me/decks': { decks: [] }, '/v1/me/courses': { courses: [] } },
    })
    await page.goto('/#/decks/story')
    await expect(page.getByTestId('deck-missing')).toContainText(says.deck)
    await onlyApple(page, `${lang}-deck`)
    await page.goto('/#/decks/story/buy')
    await expect(page.getByTestId('deck-buy-closed')).toHaveText(says.deck)
    await onlyApple(page, `${lang}-deck-buy`)
    await page.goto('/#/decks/add?code=ABCD')
    await expect(page.getByTestId('deck-add-store')).toHaveText(says.codes)
    await onlyApple(page, `${lang}-deck-add`)
    await page.goto('/#/courses/story')
    await expect(page.getByTestId('course-missing')).toHaveText(says.course)
    await onlyApple(page, `${lang}-course`)
    await page.goto('/#/courses')
    await expect(page.getByTestId('courses-view')).toContainText(says.none)
    await onlyApple(page, `${lang}-courses`)
    // Home shows no empty shelf, and nothing asked what a deck costs.
    await page.goto('/#/')
    await expect(
      page.getByRole('link', { name: lang === 'en' ? 'Account' : 'Compte' }),
    ).toBeVisible()
    await expect(page.getByTestId('home-decks')).toHaveCount(0)
    await expect(page.getByTestId('home-courses')).toHaveCount(0)
    expect(asked.filter((p) => /^\/v1\/(decks|courses)\//.test(p))).toEqual([])
    // Search leads to no empty page of courses.
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type(says.palette)
    await expect(page.getByRole('option', { name: says.palette, exact: true })).toHaveCount(0)
  })

test('a store’s app without Apple’s purchases sells nothing, as before', async ({ page }) => {
  await open(page, 'en', { bridge: false })
  await expect(page.getByTestId('plan-store')).toBeVisible()
  await expect(page.getByTestId('app-store-plans')).toHaveCount(0)
  await onlyApple(page, 'android')
})
