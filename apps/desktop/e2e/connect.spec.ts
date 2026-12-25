import { expect, test, type Page } from '@playwright/test'

// The connect screen (docs/agents/mcp.md 7.4), where a writer allows a chat app or an agent to
// reach their books. Anyone may ask to connect, so the screen says a word of care for a client
// Shiro does not know by where it is sent back, and none for Claude or ChatGPT.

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

/** Who Shiro Cloud says each client is: its name is its own choice, the rest is where it goes. */
const CLIENTS: Record<string, unknown> = {
  claude: {
    name: 'Claude',
    brand: 'claude',
    sentTo: { kind: 'site', host: 'claude.ai' },
    scope: 'shiro',
  },
  site: {
    name: 'Claude',
    brand: null,
    sentTo: { kind: 'site', host: 'claude.evil.example' },
    scope: 'shiro',
  },
  local: { name: 'Claude Code', brand: null, sentTo: { kind: 'computer' }, scope: 'shiro' },
  app: {
    name: 'Cursor',
    brand: null,
    sentTo: { kind: 'app', scheme: 'cursor' },
    scope: 'shiro.read',
  },
}

async function cloud(page: Page) {
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const url = new URL(r.url())
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (url.pathname === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-12-28T01:00:00Z' })
    if (url.pathname === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (url.pathname === '/v1/me') return json(account)
    if (url.pathname === '/v1/oauth/client') {
      const known = CLIENTS[url.searchParams.get('client_id') ?? '']
      return known ? json(known) : json({ error: 'not_found' }, 404)
    }
    return json([])
  })
}

async function asks(page: Page, client: string) {
  // Through Home, so that the screen is made anew for each client.
  await page.goto('/#/')
  await page.goto(
    `/#/connect?${new URLSearchParams({ client_id: client, redirect_uri: 'x', code_challenge: 'c', state: 's' })}`,
  )
  await expect(page.getByTestId('connect-allow')).toBeVisible()
}

test('says a word of care for a client Shiro does not know, and none for one it does', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await cloud(page)
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', {
    timeout: 10000,
  })
  const care = page.getByTestId('connect-care')

  await asks(page, 'claude')
  await expect(page.getByTestId('connect-heading')).toHaveText(
    'Allow Claude to work on your books?',
  )
  await expect(care).toHaveCount(0)

  // The same name, sent back to another site: the name is the client's own choice.
  await asks(page, 'site')
  await expect(care).toHaveText(
    'Shiro does not know claude.evil.example. Allow only if you started this connection yourself.',
  )
  await expect(page.getByTestId('connect-go')).toBeEnabled()

  for (const client of ['local', 'app']) {
    await asks(page, client)
    await expect(care).toHaveText(
      'Shiro cannot tell which app on this computer is asking. Allow only if you started this connection yourself.',
    )
  }
})
