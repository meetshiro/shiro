import { expect, test, type Page } from '@playwright/test'

// You › Notifications (communications settings): the letters and the one email that can be turned
// off, what reaches For you, the writing reminders, Shiro's own notices, and the emails that always
// come. Profile and Getting started link to it; the old Reminders address opens it.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const SHOTS = process.env.SHOTS
const LOCALE = (process.env.LOCALE ?? 'en') as 'en' | 'fr'
const THEME = process.env.THEME ?? 'paper'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    (o) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem('shiro.ui', JSON.stringify({ locale: o.locale, theme: o.theme }))
        sessionStorage.setItem('seeded', '1')
      }
    },
    { locale: LOCALE, theme: THEME },
  )
})

/** Shiro Cloud with one account; what the app asked to change is kept. */
async function cloud(page: Page) {
  const account: Record<string, unknown> = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    creditsMail: 'on',
    locale: LOCALE,
    plan: 'cloud',
    storage: { used: 120e6, limit: 50e9 },
    kindle: null,
    createdAt: '2026-10-28T00:00:00Z',
  }
  const patches: Record<string, unknown>[] = []
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me' && r.method() === 'PATCH') {
      const p = r.postDataJSON() as Record<string, unknown>
      patches.push(p)
      if (p.newsletter === true) account.newsletter = 'pending'
      if (p.newsletter === false) account.newsletter = 'off'
      if (typeof p.creditsMail === 'boolean') account.creditsMail = p.creditsMail ? 'on' : 'off'
      return json(account)
    }
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    return json({})
  })
  return patches
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
}

const shot = async (page: Page, name: string) => {
  if (!SHOTS) return
  // The page fades in.
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${LOCALE}-${THEME}-${name}.png` })
}

test('one page for the letters, For you, reminders, notices and the emails that always come', async ({
  page,
}) => {
  const en = LOCALE === 'en'
  const patches = await cloud(page)
  await signIn(page)

  // Profile no longer holds the letters: it links to the page.
  await page.getByTestId('profile-notifications').click()
  await expect(page).toHaveURL(/settings\/notifications/)
  const notif = page.getByTestId('notifications-page')
  await expect(page.getByTestId('letters-switch')).toBeVisible()
  await shot(page, '1-page')

  // The letters ask for the double opt-in; the credits email turns off.
  await page.getByTestId('letters-switch').click()
  await expect(page.getByTestId('letters-switch')).toHaveAttribute('aria-checked', 'true')
  if (en) await expect(notif).toContainText('Confirm with the link we emailed you.')
  await page.getByTestId('credits-mail-switch').click()
  await expect(page.getByTestId('credits-mail-switch')).toHaveAttribute('aria-checked', 'false')
  expect(patches).toEqual([{ newsletter: true }, { creditsMail: false }])

  // For you's kinds, kept on this device.
  await page.getByTestId('people-takes').click()
  await expect(page.getByTestId('people-takes')).toHaveAttribute('aria-checked', 'false')
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('shiro.notifications') ?? '{}').people?.takes,
    ),
  ).toBe(false)

  // What's new can stop dealing itself.
  await page.getByTestId('whats-new-switch').click()
  await expect(page.getByTestId('whats-new-switch')).toHaveAttribute('aria-checked', 'false')

  // The emails that always come, by group.
  const always = page.getByTestId('always-sent')
  if (en) {
    await expect(always).toContainText('Sign-in and security')
    await expect(always).toContainText('Plan and payments')
    await expect(always).toContainText('Gifts')
    await expect(always).toContainText('Shared books and Kindle')
  }
  await always.scrollIntoViewIfNeeded()
  await shot(page, '2-always-sent')

  // Reminders moved here: it is gone from This computer, and its old address opens this page.
  if (en)
    await expect(page.getByTestId('you').locator('.nav-row', { hasText: 'Reminders' })).toHaveCount(
      0,
    )
  await page.goto('/#/settings/reminders')
  await expect(page).toHaveURL(/settings\/notifications/)
  await expect(page.getByTestId('reminders-page')).toBeVisible()
})

test('signed out, the page still holds this device’s notices', async ({ page }) => {
  await page.goto('/#/settings/notifications')
  await expect(page.getByTestId('notifications-page')).toBeVisible()
  await expect(page.getByTestId('letters-switch')).toHaveCount(0)
  await expect(page.getByTestId('always-sent')).toHaveCount(0)
  await expect(page.getByTestId('tips-switch')).toBeVisible()
  await shot(page, '3-signed-out')
})
