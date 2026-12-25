import { expect, test, type Page } from '@playwright/test'

// Webhooks (spec section 13, Cloud): Settings › Webhooks adds a URL for chosen events, shows the
// signing secret once, sends a test and turns a webhook off.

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
  })
})

const account = (plan: string) => ({
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan,
  storage: { used: 120e6, limit: 50e9 },
  createdAt: '2026-10-28T00:00:00Z',
})

async function cloud(page: Page, plan = 'cloud') {
  const seen: { method: string; path: string; body: unknown }[] = []
  let polls = 0
  let hooks: Record<string, unknown>[] = []
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    let body: unknown = null
    try {
      body = r.postDataJSON()
    } catch {
      // No JSON body.
    }
    seen.push({ method: r.method(), path, body })
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++polls < 2
          ? { state: 'waiting' }
          : { state: 'done', token: 'tok', account: account(plan) },
      )
    if (path === '/v1/me') return json(account(plan))
    if (path === '/v1/devices' || path === '/v1/projects' || path === '/v1/invites') return json([])
    if (path === '/v1/webhooks' && r.method() === 'POST') {
      const b = body as { url: string; events: string[]; project: string | null }
      const h = {
        id: 'w1',
        url: b.url,
        events: b.events,
        project: b.project,
        active: true,
        secretHint: 'f00d',
        createdAt: '2026-10-29T09:00:00Z',
        lastDelivery: null,
      }
      hooks = [h]
      return json({ webhook: h, secret: 'whsec_testsecretf00d' }, 201)
    }
    if (path === '/v1/webhooks') return json(hooks)
    if (path === '/v1/webhooks/w1/test') {
      hooks = hooks.map((h) => ({
        ...h,
        lastDelivery: { at: '2026-10-29T09:05:00Z', status: 200, ok: true },
      }))
      return json({ status: 200, ok: true })
    }
    if (path === '/v1/webhooks/w1' && r.method() === 'DELETE') {
      hooks = []
      return json({ ok: true })
    }
    if (path === '/v1/webhooks/w1' && r.method() === 'PATCH') {
      hooks = hooks.map((h) => ({ ...h, ...(body as object) }))
      return json(hooks[0])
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

test('a webhook is added for chosen events, tested and turned off', async ({ page }) => {
  const seen = await cloud(page)
  await signIn(page)
  await page.goto('/#/settings/webhooks')
  await expect(page.getByText('No webhooks yet.')).toBeVisible()

  await page.getByRole('textbox', { name: 'URL' }).fill('http://hooks.example.com')
  await page.getByRole('button', { name: 'Add webhook' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Enter a public address that starts with https://',
  )

  await page.getByRole('textbox', { name: 'URL' }).fill('https://hooks.example.com/shiro')
  await page.getByRole('checkbox', { name: 'A scene or note changes' }).uncheck()
  await page.getByRole('button', { name: 'Add webhook' }).click()
  const hook = page.getByRole('region', { name: 'https://hooks.example.com/shiro' })
  await expect(hook.getByTestId('webhook-secret')).toContainText('whsec_testsecretf00d')
  await expect(hook).toContainText('All cloud projects')
  expect(seen.find((s) => s.path === '/v1/webhooks' && s.method === 'POST')!.body).toEqual({
    url: 'https://hooks.example.com/shiro',
    events: [
      'scene.status_changed',
      'comment.added',
      'goal.reached',
      'compile.finished',
      'alternative.changed',
    ],
    project: null,
  })

  await hook.getByRole('button', { name: 'Send test' }).click()
  await expect(hook.getByTestId('webhook-tested')).toHaveText('Test sent. The URL answered.')
  await expect(hook).toContainText('Last sent')

  const on = hook.getByRole('switch', { name: 'https://hooks.example.com/shiro on' })
  await expect(on).toHaveAttribute('aria-checked', 'true')
  await on.click()
  await expect(on).toHaveAttribute('aria-checked', 'false')

  // Removing asks first; Keep leaves it, Remove takes it away.
  await hook.getByRole('button', { name: 'Remove' }).click()
  const ask = page.getByRole('alertdialog', { name: 'Remove https://hooks.example.com/shiro?' })
  await expect(ask).toContainText('Shiro stops sending events to this address.')
  if (process.env.SHIRO_SHOTS) {
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/en-paper-5-webhook.png` })
  }
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(hook).toBeVisible()
  await hook.getByRole('button', { name: 'Remove' }).click()
  await page.getByTestId('confirm').click()
  await expect(page.getByText('No webhooks yet.')).toBeVisible()
  expect(seen.some((x) => x.path === '/v1/webhooks/w1' && x.method === 'DELETE')).toBe(true)
})

test('without Shiro Cloud, webhooks point to the plans', async ({ page }) => {
  await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/settings/webhooks')
  await expect(page.getByTestId('webhooks-plan')).toContainText('Webhooks come with Shiro Cloud')
  await page.getByRole('button', { name: 'See plans' }).click()
  await expect(page).toHaveURL(/settings\/plan/)
})
