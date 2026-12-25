import { expect, test, type Page } from '@playwright/test'
import { wholeProject } from './whole-project'
import { openPart } from './drawer'

// Beta rounds (docs/reader-delivery, "Beta rounds"): terms readers accept before reading, where
// each reader is, a chapter-by-chapter view of how far readers got, the passages several readers
// flagged made Worklist tasks once, and readers' notes sorted by kind and by reader.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const SHOTS = process.env.SHOTS

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    (o) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: o.locale,
            theme: o.theme,
            editor: { view: 'scene', viewChosen: true },
          }),
        )
        sessionStorage.setItem('seeded', '1')
      }
      window.open = () => null
    },
    { locale: process.env.LOCALE ?? 'en', theme: process.env.THEME ?? 'paper' },
  )
})

const account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 120e6, limit: 50e9 },
  kindle: null,
  createdAt: '2026-10-28T00:00:00Z',
}
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

/** Shiro Cloud with one beta read: its readers, their notes, and the terms. */
async function cloud(page: Page) {
  const seen: { method: string; path: string; body: unknown }[] = []
  let polls = 0
  let link: Record<string, unknown> | null = null
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    let body: unknown
    try {
      body = r.postDataJSON()
    } catch {
      body = null
    }
    seen.push({ method: r.method(), path, body })
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/billing')
      return json({
        plan: 'cloud',
        interval: 'month',
        status: 'active',
        allowance: 6000,
        used: 10,
        credits: 0,
        fairUse: { limit: 1900, used: 0 },
        renewsAt: '2026-11-12T10:00:00Z',
      })
    if (path === '/v1/reviews' && r.method() === 'POST') {
      const b = body as {
        chapters: { id: string; title: string; scenes: { id: string }[] }[]
        agreement?: string
        kind: string
      }
      link = {
        id: 'l1',
        project: 'sample',
        title: 'Salt and Silence',
        access: 'comment',
        url: 'https://api.meetshiro.com/r/l1',
        chapters: b.chapters.map((c) => ({
          id: c.id,
          title: c.title,
          scenes: c.scenes.map((s) => s.id),
        })),
        protected: false,
        expiresAt: null,
        createdAt: '2026-10-29T09:00:00Z',
        revokedAt: null,
        comments: 5,
        penName: null,
        kind: b.kind,
        gets: 'whole',
        released: b.chapters.length,
        schedule: [],
        questions: [],
        open: true,
        updatedAt: null,
        readers: 5,
        files: {},
        note: '',
        cover: null,
        downloads: 0,
        maxDownloads: null,
        perReader: 3,
        signups: false,
        agreement: b.agreement ?? null,
      }
      return json(link, 201)
    }
    if (path === '/v1/reviews') return json(link ? [link] : [])
    if (path === '/v1/reviews/l1' && r.method() === 'PATCH') {
      Object.assign(link!, body)
      return json(link)
    }
    if (path === '/v1/reviews/l1/readers') {
      const reader = (id: string, name: string, furthest: number, seen: number | null, o = {}) => ({
        id,
        name,
        url: `https://api.meetshiro.com/r/l1/${id}`,
        via: 'invite',
        invitedAt: daysAgo(30),
        openedAt: seen === null ? null : daysAgo(25),
        seenAt: seen === null ? null : daysAgo(seen),
        furthest,
        comments: 1,
        downloads: 0,
        agreed: seen === null ? null : { at: daysAgo(25), name, current: true },
        revokedAt: null,
        ...o,
      })
      return json([
        reader('a', 'Ana Ruiz', 3, 1),
        reader('b', 'Ben Okafor', 2, 2),
        reader('c', 'Cleo Marsh', 1, 18),
        reader('o', 'Olga P.', 1, 14, { via: 'link', invitedAt: null }),
        reader('d', 'Dev Shah', -1, null),
      ])
    }
    if (path === '/v1/reviews/l1/comments') {
      const note = (o: Record<string, unknown>) => ({ link: 'l1', at: daysAgo(3), text: '', ...o })
      return json([
        note({
          id: 'rc1',
          scene: 'SAMPLE0301',
          paragraph: 1,
          quote: 'She looked everywhere for the ferry',
          reaction: 'confusing',
          text: 'Why the pier first? I thought the ferry left from the beach.',
          name: 'Ana Ruiz',
          reader: 'a',
        }),
        note({
          id: 'rc2',
          scene: 'SAMPLE0301',
          paragraph: 1,
          quote: 'She looked everywhere for the ferry',
          topic: 'unclear',
          text: 'Lost track of where she is.',
          name: 'Ben Okafor',
          reader: 'b',
        }),
        note({
          id: 'rc3',
          scene: 'SAMPLE0202',
          paragraph: 0,
          quote: 'There was no moon.',
          reaction: 'slow',
          topic: 'pacing',
          text: 'The crossing drags a little.',
          name: 'Cleo Marsh',
          reader: 'c',
        }),
        note({
          id: 'rc4',
          scene: 'SAMPLE0101',
          paragraph: 1,
          quote: 'the way you’d wave at weather',
          reaction: 'love',
          name: 'Ana Ruiz',
          reader: 'a',
        }),
        note({
          id: 'rc5',
          scene: 'SAMPLE0101',
          paragraph: 1,
          quote: 'the way you’d wave at weather',
          reaction: 'love',
          name: 'Olga P.',
          reader: 'o',
        }),
      ])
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

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test('a beta read with terms, its readers’ progress and spots made tasks', async ({ page }) => {
  const seen = await cloud(page)
  await signIn(page)
  await page.goto('/#/p/sample/publish?section=feedback')
  const section = page.getByRole('region', { name: /^(Feedback|Retours)$/ })
  await section.getByTestId('review-kind-beta').click()
  await section.getByTestId('review-ask-terms').check()
  const terms = section.getByRole('textbox', { name: /^(The terms|Les conditions)$/ })
  await expect(terms).toHaveValue(/^(Before you read|Avant de lire) Salt and Silence/)
  await terms.scrollIntoViewIfNeeded()
  await shot(page, '1-terms-on-create')
  await section.getByRole('button', { name: /^(Create link|Créer un lien)$/ }).click()
  await expect(section.getByTestId('review-link')).toBeVisible()
  const made = seen.find((s) => s.path === '/v1/reviews' && s.method === 'POST')!.body as {
    agreement: string
    kind: string
  }
  expect(made.kind).toBe('beta')
  expect(made.agreement).toMatch(/not to share, copy, forward or post|de n’en partager/)

  const copy = section.getByTestId('review-link')
  await copy.getByTestId('review-link-more').click()
  await expect(copy).toContainText(/Ana Ruiz/)
  if (!process.env.LOCALE) {
    await expect(copy).toContainText('Finished')
    await expect(copy).toContainText('Stopped at Chapter 2')
    await expect(copy).toContainText('joined through the shared link')
    await expect(copy).toContainText('Invited, not opened yet')
    await expect(copy).toContainText('Readers accept your terms before the first page')
  }

  const round = copy.getByTestId('beta-round')
  await expect(round.getByTestId('beta-chart')).toBeVisible()
  const spots = round.getByTestId('beta-spots').locator('li')
  // Two readers stopped in chapter 2, two found the harbour unclear: ticked; one found it slow.
  await expect(spots).toHaveCount(3)
  await expect(spots.nth(0).getByRole('checkbox')).toBeChecked()
  await expect(spots.nth(1).getByRole('checkbox')).toBeChecked()
  await expect(spots.nth(2).getByRole('checkbox')).not.toBeChecked()
  await round.scrollIntoViewIfNeeded()
  await shot(page, '2-readers-and-round')
  await round.getByTestId('beta-make-tasks').click()
  await expect(round.getByRole('status')).toContainText(/2 tasks|2 tâches/)
  // Made once: the spots show as tasks, and nothing is ticked.
  await expect(round.getByTestId('beta-make-tasks')).toBeDisabled()
  await shot(page, '3-tasks-made')

  // Editing the terms later.
  await copy
    .getByTestId('review-terms')
    .getByRole('button', { name: /^(Edit terms|Modifier les conditions)$/ })
    .click()
  await copy.getByTestId('review-terms-text').fill('Keep it to yourself.')
  await copy.getByRole('button', { name: /^(Save terms|Enregistrer les conditions)$/ }).click()
  await expect
    .poll(() => seen.find((s) => s.method === 'PATCH')?.body)
    .toEqual({ agreement: 'Keep it to yourself.' })
})

test('two readers’ notes on the same passage both stay on it', async ({ page }) => {
  test.skip(!!process.env.LOCALE, 'English names')
  await cloud(page)
  await signIn(page)
  await page.goto('/#/p/sample/publish?section=feedback')
  const section = page.getByRole('region', { name: 'Feedback', exact: true })
  await section.getByTestId('review-kind-beta').click()
  await section.getByRole('button', { name: 'Create link' }).click()
  await expect(section.getByTestId('review-link')).toBeVisible()

  // In the scene: Ana and Ben both quoted the same words of The Harbour.
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'comments')
  const panel = page.getByTestId('scene-page').or(page.getByTestId('project-drawer'))
  await panel.getByRole('button', { name: 'Check for reviewers’ comments' }).click()
  await expect(panel.getByRole('status')).toHaveText('5 new comments from reviewers.')
  await expect(panel.getByRole('article')).toHaveCount(2)
  const ana = panel.getByRole('article', { name: 'Comment by Ana Ruiz' })
  const ben = panel.getByRole('article', { name: 'Comment by Ben Okafor' })
  await expect(ana).toContainText('She looked everywhere for the ferry')
  await expect(ben).toContainText('She looked everywhere for the ferry')
  const marks = page.locator('.ProseMirror .comment-mark')
  await expect(marks.first()).toBeVisible()
  expect((await marks.allTextContents()).join('')).toBe('She looked everywhere for the ferry')
  await expect(panel.getByTestId('detached')).toHaveCount(0)
  // Either note shows the passage as the one it is on.
  const active = page.locator('.ProseMirror .comment-mark.active')
  for (const note of [ana, ben]) {
    await note.getByRole('button', { name: 'She looked everywhere for the ferry' }).click()
    await expect(note).toHaveClass(/active/)
    await expect(active.first()).toBeVisible()
    expect((await active.allTextContents()).join('')).toBe('She looked everywhere for the ferry')
  }
  await expect(panel.getByTestId('detached')).toHaveCount(0)

  // In the whole book: those two, and Ana's and Olga's on the same words of another scene.
  // The panel stays on its comments, now the book's.
  await wholeProject(page)
  await expect(panel.getByRole('article')).toHaveCount(5)
  await expect(marks).toHaveCount(3)
  expect(await marks.allTextContents()).toEqual([
    "the way you'd wave at weather",
    'There was no moon.',
    'She looked everywhere for the ferry',
  ])
  await expect(panel.getByTestId('detached')).toHaveCount(0)
})

test('readers’ notes sort by kind and by reader in the comments panel', async ({ page }) => {
  test.skip(!!process.env.LOCALE, 'English names')
  await cloud(page)
  await signIn(page)
  // The link exists once Publish › Readers made it.
  await page.goto('/#/p/sample/publish?section=feedback')
  const section = page.getByRole('region', { name: 'Feedback', exact: true })
  await section.getByTestId('review-kind-beta').click()
  await section.getByRole('button', { name: 'Create link' }).click()
  await expect(section.getByTestId('review-link')).toBeVisible()

  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await wholeProject(page)
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'comments')
  const panel = page.getByTestId('scene-page').or(page.getByTestId('project-drawer'))
  await panel.getByRole('button', { name: 'Check for reviewers’ comments' }).click()
  await expect(panel.getByRole('status')).toHaveText('5 new comments from reviewers.')
  const ben = panel.getByRole('article', { name: 'Comment by Ben Okafor' })
  await expect(ben).toContainText('Unclear')
  await panel.getByTestId('comments-whose').click()
  await page.getByRole('menuitemradio', { name: 'Pacing' }).click()
  await expect(panel.getByRole('article')).toHaveCount(1)
  await expect(panel.getByRole('article', { name: 'Comment by Cleo Marsh' })).toContainText(
    'Pacing · Slow',
  )
  await panel.getByTestId('comments-whose').click()
  await page.getByRole('menuitemradio', { name: 'Any', exact: true }).click()
  await panel.getByTestId('comments-whose').click()
  await page.getByRole('menuitemradio', { name: 'Ana Ruiz' }).click()
  await expect(panel.getByRole('article')).toHaveCount(2)
})
