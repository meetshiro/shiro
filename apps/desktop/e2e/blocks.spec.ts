import { expect, test, type Page } from '@playwright/test'

// Blocking a person: from the invite they sent, asked first, then listed in Settings › Privacy,
// where it is undone.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const ACCOUNT = {
  id: 'u1',
  email: 'marc@example.com',
  name: 'Marc Duval',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}
const INES = {
  id: 'b1',
  name: 'Ines Marlowe',
  email: 'ines@example.com',
  createdAt: '2026-12-28T10:00:00Z',
}

/** Shiro Cloud with one invite from Ines: gone while she is blocked. */
async function cloud(page: Page) {
  const seen: { method: string; path: string; body: unknown }[] = []
  let polls = 0
  let blocked: (typeof INES)[] = []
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
      return json({ request: 'r1', code: '123 456', expiresAt: '2027-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account: ACCOUNT },
      )
    if (path === '/v1/me') return json(ACCOUNT)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/blocks' && r.method() === 'POST') {
      blocked = [INES]
      return json(INES, 201)
    }
    if (path === '/v1/blocks') return json(blocked)
    if (path === '/v1/blocks/b1') {
      blocked = []
      return route.fulfill({ status: 204, headers: CORS })
    }
    if (path === '/v1/invites')
      return json(
        blocked.length
          ? []
          : [
              {
                id: 'i1',
                project: { id: 'p1', title: 'The lighthouse' },
                from: { name: INES.name, email: INES.email },
                createdAt: '2026-12-28T09:00:00Z',
              },
            ],
      )
    return json({ code: 'missing', message: path }, 404)
  })
  return seen
}

test('a person is blocked from their invite, and unblocked in Settings', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
    sessionStorage.setItem('seeded', '1')
  })
  const seen = await cloud(page)
  await page.goto('/#/settings/profile')
  // Nothing is asked of Shiro Cloud before the writer signs in.
  expect(seen.filter((s) => s.path.startsWith('/v1/blocks'))).toEqual([])
  await page.getByTestId('sign-in-email').fill('marc@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('marc@example.com', { timeout: 10000 })

  await page.goto('/#/')
  const invite = page.getByTestId('invite')
  await invite.getByRole('button', { name: 'Block Ines Marlowe' }).click()
  const ask = page.getByRole('alertdialog')
  await expect(ask).toContainText('Block Ines Marlowe?')
  await expect(ask).toContainText('Shiro does not tell them.')
  await ask.getByRole('button', { name: 'Block', exact: true }).click()
  await expect(ask).toHaveCount(0)
  await expect(invite).toHaveCount(0)
  expect(seen.find((s) => s.path === '/v1/blocks' && s.method === 'POST')?.body).toEqual({
    invite: 'i1',
  })

  await page.goto('/#/settings/privacy')
  const people = page.getByTestId('blocked-people')
  await expect(people.getByTestId('blocked-person')).toContainText('Ines Marlowe')
  // The dialog stands over Settings, and Cancel changes nothing.
  await people.getByTestId('block-add').fill('someone@example.com')
  await people.getByRole('button', { name: 'Block', exact: true }).click()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toHaveCount(0)
  await expect(people.getByTestId('blocked-person')).toHaveCount(1)

  await people.getByRole('button', { name: 'Unblock Ines Marlowe' }).click()
  await expect(people).toContainText('You have not blocked anyone.')
  await page.goto('/#/')
  await expect(invite).toContainText('Ines Marlowe invited you')
})
