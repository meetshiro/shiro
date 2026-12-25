import { expect, test, type Page } from '@playwright/test'

// Recently deleted (docs/trash.md, Deleted cloud projects): a cloud project deleted from Home waits
// at the foot of Home for 30 days, where it can be restored or deleted for good.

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

const account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 120e6, limit: 50e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

const LIGHTHOUSE = {
  id: 'p1',
  title: 'The lighthouse',
  type: 'novel',
  language: 'en',
  words: 1200,
  size: 4000,
  updatedAt: '2026-11-01T09:00:00Z',
  role: 'owner',
}

/** Shiro Cloud with one project; `full` refuses restoring it for storage. */
async function cloud(page: Page, o: { full?: boolean } = {}) {
  const seen: { method: string; path: string }[] = []
  let polls = 0
  let deletedAt: string | null = null
  let erased = false
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    seen.push({ method: r.method(), path })
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    const none = () => route.fulfill({ status: 204, headers: CORS })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/invites') return json([])
    if (path === '/v1/projects') return json(deletedAt || erased ? [] : [LIGHTHOUSE])
    if (path === '/v1/projects/deleted')
      return json(
        deletedAt
          ? [
              {
                ...LIGHTHOUSE,
                deletedAt,
                eraseAt: new Date(Date.parse(deletedAt) + 30 * 86_400_000).toISOString(),
              },
            ]
          : [],
      )
    if (path === '/v1/projects/p1' && r.method() === 'DELETE') {
      deletedAt = '2026-11-08T10:00:00Z'
      return none()
    }
    if (path === '/v1/projects/p1/restore') {
      if (o.full)
        return json(
          { code: 'storage', message: 'Cloud storage is too full to restore this project' },
          413,
        )
      deletedAt = null
      return json(LIGHTHOUSE)
    }
    if (path === '/v1/projects/p1/forever') {
      deletedAt = null
      erased = true
      return none()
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

async function deleteFromHome(page: Page) {
  await page.goto('/#/')
  const card = page.getByRole('button', { name: 'Open The lighthouse' })
  await expect(card).toBeVisible()
  await page.getByRole('button', { name: 'Actions for The lighthouse' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(page.getByRole('dialog')).toContainText('Recently deleted')
  await page.getByTestId('confirm-remove').click()
  await expect(card).toHaveCount(0)
}

test('a deleted cloud project waits in Recently deleted and comes back', async ({ page }) => {
  const seen = await cloud(page)
  await signIn(page)
  await deleteFromHome(page)

  const section = page.getByTestId('recently-deleted')
  await section.getByRole('button', { name: 'Recently deleted (1)' }).click()
  await expect(section).toContainText('wait here for 30 days')
  const row = section.getByTestId('deleted-project')
  await expect(row).toContainText('The lighthouse')
  await expect(row).toContainText('Deleted November 8, 2026 · erased December 8, 2026')

  await row.getByRole('button', { name: 'Restore' }).click()
  await expect(section).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open The lighthouse' })).toBeVisible()
  expect(seen.some((s) => s.method === 'POST' && s.path === '/v1/projects/p1/restore')).toBe(true)
})

test('restoring says so when the cloud storage is too full', async ({ page }) => {
  await cloud(page, { full: true })
  await signIn(page)
  await deleteFromHome(page)
  const section = page.getByTestId('recently-deleted')
  await section.getByRole('button', { name: 'Recently deleted (1)' }).click()
  await section.getByRole('button', { name: 'Restore' }).click()
  await expect(section.getByRole('alert')).toHaveText(
    'Your cloud storage is too full to restore it. Free some space first.',
  )
  await expect(section.getByTestId('deleted-project')).toHaveCount(1)
})

test('a project of Recently deleted can be deleted for good, after asking', async ({ page }) => {
  const seen = await cloud(page)
  await signIn(page)
  await deleteFromHome(page)
  const section = page.getByTestId('recently-deleted')
  await section.getByRole('button', { name: 'Recently deleted (1)' }).click()
  await section.getByTestId('erase-project').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Delete “The lighthouse” for good?')
  await expect(dialog).toContainText('This cannot be undone.')
  await dialog.getByTestId('confirm-erase').click()
  await expect(section).toHaveCount(0)
  expect(seen.some((s) => s.method === 'DELETE' && s.path === '/v1/projects/p1/forever')).toBe(true)
})
