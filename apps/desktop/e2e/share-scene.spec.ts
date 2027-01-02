import { expect, test, type Page } from '@playwright/test'
import { pickOption } from './select'

// Share this scene: a review link for one scene, from the
// scene's ⋯ menu and its right-click menu. A computer copies the link; a phone hands it to the share
// sheet. It is listed in Publish › Readers with the other links. Without a paid plan, it says so.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const SHOTS = 'test-results/share-scene'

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
    window.open = () => null
  })
})

type Sent = {
  access: string
  password?: string
  expiresAt: string | null
  chapters: { id: string; title: string; scenes: { id: string; blocks: unknown[] }[] }[]
}

/** Shiro Cloud, answered in the test, on a paid plan or the free one. */
async function cloud(page: Page, plan = 'cloud') {
  const sent: Sent[] = []
  const links: Record<string, unknown>[] = []
  let polls = 0
  const account = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: 'en',
    plan,
    storage: { used: 0, limit: 50e9 },
    kindle: null,
    createdAt: '2026-10-28T00:00:00Z',
  }
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/billing')
      return json({
        plan,
        interval: 'month',
        status: 'active',
        allowance: 6000,
        used: 0,
        credits: 0,
        fairUse: { limit: 1900, used: 0 },
        renewsAt: '2026-11-12T10:00:00Z',
      })
    if (path === '/v1/reviews' && r.method() === 'POST') {
      const b = r.postDataJSON() as Sent
      sent.push(b)
      const link = {
        id: 's1',
        project: 'sample',
        title: 'The Salt Flats',
        access: b.access,
        url: 'https://api.meetshiro.com/r/s1',
        chapters: b.chapters.map((c) => ({
          id: c.id,
          title: c.title,
          scenes: c.scenes.map((s) => s.id),
        })),
        protected: !!b.password,
        expiresAt: b.expiresAt,
        createdAt: '2027-01-02T09:00:00Z',
        revokedAt: null,
        comments: 0,
        penName: null,
        kind: 'review',
        gets: 'whole',
        released: b.chapters.length,
        schedule: [],
        questions: [],
        open: true,
        updatedAt: null,
        readers: 0,
        files: {},
        note: '',
        cover: null,
        downloads: 0,
        maxDownloads: null,
        perReader: 3,
        signups: false,
        agreement: null,
      }
      links.push(link)
      return json(link, 201)
    }
    if (path === '/v1/reviews') return json(links)
    if (/^\/v1\/reviews\/[^/]+\/comments$/.test(path)) return json([])
    return json({ code: 'missing', message: path }, 404)
  })
  return sent
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
}

test('the scene’s ⋯ menu shares that scene alone, copies the link and lists it in Readers', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const sent = await cloud(page)
  await signIn(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('share-scene-menu').click()

  const dialog = page.getByTestId('share-scene')
  await expect(dialog.getByRole('heading')).toContainText('Share “')
  await expect(dialog.getByRole('radio', { name: 'Comment' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  // A password and an end wait under More options.
  await expect(dialog.getByRole('textbox', { name: 'Password (optional)' })).toHaveCount(0)
  await dialog.getByTestId('share-scene-more').click()
  await dialog.getByRole('textbox', { name: 'Password (optional)' }).fill('harbour')
  await pickOption(dialog.getByRole('combobox', { name: 'Link ends' }), '7')
  await page.screenshot({ path: `${SHOTS}/en-paper-1-form.png` })
  await dialog.getByTestId('share-scene-create').click()

  await expect(dialog.getByTestId('share-scene-url')).toHaveValue('https://api.meetshiro.com/r/s1')
  await expect(dialog).toContainText('Link copied:')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'https://api.meetshiro.com/r/s1',
  )
  await page.screenshot({ path: `${SHOTS}/en-paper-2-made.png` })

  // One chapter of one scene, under the scene's own title: none of its chapter's other scenes.
  expect(sent).toHaveLength(1)
  const b = sent[0]!
  expect(b).toMatchObject({ access: 'comment', password: 'harbour' })
  expect(Date.parse(b.expiresAt!)).toBeGreaterThan(Date.now() + 6 * 86_400_000)
  expect(b.chapters).toHaveLength(1)
  expect(b.chapters[0]!.id).toBe('SAMPLE0201')
  expect(b.chapters[0]!.scenes.map((s) => s.id)).toEqual(['SAMPLE0201'])
  expect(b.chapters[0]!.scenes[0]!.blocks.length).toBeGreaterThan(0)

  // Listed with the other links, where it is turned off.
  await dialog.getByRole('button', { name: /Publish › Readers/ }).click()
  await expect(dialog).toHaveCount(0)
  const section = page.getByRole('region', { name: 'Feedback', exact: true })
  await expect(section.getByTestId('review-link')).toContainText(b.chapters[0]!.title)
})

test('the outline’s right-click menu shares a scene too', async ({ page }) => {
  const sent = await cloud(page)
  await signIn(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
  await page.locator('a[data-scene="SAMPLE0202"]').first().click({ button: 'right' })
  await page.getByTestId('menu-share-scene').click()
  await page.getByTestId('share-scene-create').click()
  await expect(page.getByTestId('share-scene-url')).toHaveValue('https://api.meetshiro.com/r/s1')
  expect(sent[0]!.chapters.map((c) => c.id)).toEqual(['SAMPLE0202'])
})

test('without a paid plan, it says so and points to the plans', async ({ page }) => {
  const sent = await cloud(page, 'free')
  await signIn(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('share-scene-menu').click()
  const dialog = page.getByTestId('share-scene')
  await expect(dialog).toContainText('on a paid plan')
  await expect(dialog.getByTestId('share-scene-create')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'See plans' }).click()
  await expect(page).toHaveURL(/settings\/plan/)
  expect(sent).toHaveLength(0)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the link goes to the share sheet', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { shared: unknown[] }
      w.shared = []
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (d: unknown) => void w.shared.push(d),
      })
    })
    await cloud(page)
    await signIn(page)
    await page.goto('/#/p/sample/write?scene=SAMPLE0201')
    await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
    await page.getByRole('button', { name: 'Scene options' }).tap()
    await page.getByTestId('share-scene-menu').tap()
    await page.getByTestId('share-scene-create').tap()
    const share = page.getByTestId('share-scene-sheet')
    await expect(share).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/phone-en-paper-made.png` })
    await share.tap()
    const shared = await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared)
    expect(shared).toEqual([expect.objectContaining({ url: 'https://api.meetshiro.com/r/s1' })])
  })
})
