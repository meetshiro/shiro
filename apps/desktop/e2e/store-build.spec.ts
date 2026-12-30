import { expect, test, type Page } from '@playwright/test'

// The phone apps, installed from a store (backend.store): they say which companies Shiro's AI
// sends words to and wait for a yes before anything goes (ai-consent.ts), and they show no price.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const ACCOUNT = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

test.use({ viewport: { width: 402, height: 874 }, hasTouch: true })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as { __shiroStore?: boolean }).__shiroStore = true
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
    sessionStorage.setItem('seeded', '1')
  })
})

async function signIn(page: Page, projects: unknown[] = []) {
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
    if (path === '/v1/projects') return json(projects)
    if (path === '/v1/devices') return json([])
    return json({ code: 'missing', message: path }, 404)
  })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
}

test('asks once before hosted AI runs, and a no keeps it off until asked again', async ({
  page,
}) => {
  await signIn(page)
  const consent = page.getByTestId('ai-consent')
  await expect(consent).toBeVisible({ timeout: 10_000 })
  await expect(consent).toContainText('Anthropic, OpenRouter, Replicate')
  // It waits for an answer: Escape is not one.
  await page.keyboard.press('Escape')
  await expect(consent).toBeVisible()
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/ai-consent.png` })
  await page.getByTestId('ai-consent-no').click()
  await expect(consent).toHaveCount(0)
  await page.goto('/#/settings/privacy')
  await page.reload()
  await expect(page.getByTestId('ai-reach-off')).toHaveAttribute('aria-checked', 'true')
  await expect(consent).toHaveCount(0)
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/privacy.png`, fullPage: true })
  // Turning AI on asks again, and a yes is kept.
  await page.getByTestId('ai-reach-all').click()
  await page.getByTestId('ai-consent-yes').click()
  await expect(page.getByTestId('ai-reach-all')).toHaveAttribute('aria-checked', 'true')
  await page.reload()
  await expect(page.getByTestId('ai-reach-all')).toHaveAttribute('aria-checked', 'true')
  await expect(consent).toHaveCount(0)
})

test('Settings › Plan shows no price and nothing to buy', async ({ page }) => {
  await signIn(page)
  await page.getByTestId('ai-consent-yes').click({ timeout: 10_000 })
  await page.goto('/#/settings/plan')
  await expect(page.getByTestId('plan-store')).toBeVisible()
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/plan.png`, fullPage: true })
  expect(await page.locator('main, body').first().innerText()).not.toMatch(/[$€£]\s?\d/)
})

test('the iPhone app lists an encrypted book and says where it opens', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as { __shiroNoEncryptedBooks?: boolean }).__shiroNoEncryptedBooks = true
  })
  await signIn(page, [
    {
      id: 'p_sealed',
      title: 'Encrypted book',
      type: 'novel',
      language: 'en',
      words: 0,
      size: 0,
      updatedAt: '2026-12-01T00:00:00Z',
      role: 'owner',
      e2e: true,
      key: 'AAAA',
    },
  ])
  await page.getByTestId('ai-consent-yes').click({ timeout: 10_000 })
  await page.goto('/#/')
  await expect(page.getByText('Not in this app')).toBeVisible()
  await page.getByText('Encrypted book', { exact: true }).first().click()
  await expect(page.getByTestId('encryption-elsewhere')).toBeVisible()
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/encrypted-book.png` })
  await page.getByRole('button', { name: 'Close' }).last().click()
  await expect(page.getByTestId('encryption-elsewhere')).toHaveCount(0)
  // Nothing to set up either.
  await page.goto('/#/settings/encryption')
  await expect(page.getByTestId('encryption-page')).toHaveCount(0)
})

test('offers only the plugins built into it, and says so', async ({ page }) => {
  await page.goto('/#/settings/plugins')
  await expect(page.getByTestId('plugins-store-only')).toContainText(
    'runs only the plugins built into it',
  )
  await expect(page.getByTestId('plugin-builtin').first()).toBeVisible()
  // No link, no folder: nothing brings code from outside.
  await expect(page.getByTestId('plugins-developers')).toHaveCount(0)
  await expect(page.getByTestId('plugin-folder')).toHaveCount(0)
  await page.goto('/#/?extras=tools')
  await expect(page.getByTestId('extras-built-in-only')).toBeVisible()
})
