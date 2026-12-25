import { expect, test, type Page } from '@playwright/test'

// Co-authors and collaborators (spec section 12): invites wait on Home for the invited writer,
// with their role, and Publish › Co-authors asks for a cloud project first.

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
  email: 'marc@example.com',
  name: 'Marc Duval',
  newsletter: 'off',
  locale: 'en',
  plan,
  storage: { used: 120e6, limit: 50e9 },
  createdAt: '2026-10-28T00:00:00Z',
})

async function cloud(page: Page, plan = 'cloud', invite: object = {}) {
  const seen: { method: string; path: string; body: unknown }[] = []
  let polls = 0
  let declined = false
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
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/invites')
      return json(
        declined
          ? []
          : [
              {
                id: 'i1',
                project: { id: 'p1', title: 'The lighthouse' },
                from: { name: 'Ines Marlowe', email: 'ines@example.com' },
                createdAt: '2026-10-29T09:00:00Z',
                ...invite,
              },
            ],
      )
    if (path === '/v1/invites/i1/decline') {
      declined = true
      return route.fulfill({ status: 204, headers: CORS })
    }
    return json({ code: 'missing', message: path }, 404)
  })
  return seen
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('marc@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('marc@example.com', { timeout: 10000 })
}

test('an invite waits on Home until it is answered', async ({ page }) => {
  const seen = await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/')
  const invite = page.getByTestId('invite')
  await expect(invite).toContainText('Ines Marlowe invited you to co-write The lighthouse')
  await invite.getByRole('button', { name: 'Decline' }).click()
  await expect(invite).toHaveCount(0)
  expect(seen.some((s) => s.path === '/v1/invites/i1/decline' && s.method === 'POST')).toBe(true)
})

test('an invite says what the role lets the invitee do', async ({ page }) => {
  await cloud(page, 'free', {
    role: 'commenter',
    chapters: { 'Manuscript/02 Storm': 'viewer' },
  })
  await signIn(page)
  await page.goto('/#/')
  const invite = page.getByTestId('invite')
  await expect(invite).toContainText('Ines Marlowe invited you to comment on The lighthouse')
  await expect(invite).toContainText('Commenters read the project and comment on it.')
  await expect(invite).toContainText('Some chapters have their own role.')
})

test('co-writing asks for a cloud project first', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=coauthors')
  const section = page.getByRole('region', { name: 'Co-authors' })
  await expect(section).toContainText('Co-writing needs a cloud project')
  await section.getByRole('button', { name: 'Storage' }).click()
  await expect(page).toHaveURL(/section=storage/)
})
