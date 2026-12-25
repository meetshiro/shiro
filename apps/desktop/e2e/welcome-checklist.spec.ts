import { expect, test, type Page } from '@playwright/test'

// The welcome checklist (docs/onboarding/checklist.md): the first card of Home's right column for
// a registered writer's first two weeks, seven lines that tick themselves, kept on the account.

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

/** Shiro Cloud with one account, made `age` days ago, that answered the first run. */
async function cloud(
  page: Page,
  o: {
    age?: number
    locale?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    checked?: string
    ai?: boolean
  } = {},
) {
  const account: Record<string, unknown> = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: o.locale ?? 'en',
    plan: 'free',
    storage: { used: 0, limit: 1e9 },
    createdAt: new Date(Date.now() - (o.age ?? 2) * 86_400_000).toISOString(),
    onboarding: {
      locale: o.locale ?? 'en',
      ai: o.ai ?? true,
      level: 'first',
      at: '2026-11-01T00:00:00Z',
      ...(o.checked ? { checked: o.checked } : {}),
    },
  }
  const pushed: Record<string, unknown>[] = []
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2030-12-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me' && r.method() === 'PATCH') {
      const patch = r.postDataJSON() as Record<string, unknown>
      pushed.push(patch)
      Object.assign(account, patch)
      return json(account)
    }
    if (path === '/v1/me') return json(account)
    if (r.method() === 'GET') return json([])
    return route.fulfill({ status: 204, headers: CORS })
  })
  return { account, pushed }
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', {
    timeout: 10000,
  })
}

test('a guest sees no checklist', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.locator('.stats')).toBeVisible()
  await expect(page.getByTestId('home-welcome')).toHaveCount(0)
})

test('a new account gets seven lines on Home that tick themselves, kept on the account', async ({
  page,
}) => {
  const { pushed } = await cloud(page)
  await signIn(page)
  await page.goto('/#/')
  const card = page.getByTestId('home-welcome')
  await expect(card).toBeVisible()
  await expect(card.getByRole('heading', { name: 'Getting started checklist' })).toBeVisible()
  // The gift heads the card: the Practice Deck, and how many steps are left to it.
  await expect(page.getByTestId('home-welcome-gift')).toHaveText('A gift from Shiro')
  await expect(page.getByTestId('home-welcome-count')).toHaveText('4 steps to go')
  // A first book: the sample, a book of their own, words, Shiro continuing a scene, a goal, a
  // nook, a question to Shiro.
  // Every line stays in order; those done are struck through; only the next says what it gives.
  await expect(card.locator('.lines li .name')).toHaveText([
    'Look around The Margin',
    'Start your own book',
    'Write your first 250 words',
    'Let Shiro continue a scene',
    'Set a goal for your book',
    'Write in a nook',
    'Ask Shiro about your book',
  ])
  await expect(card.locator('.lines li.done')).toHaveCount(3)
  await expect(card.locator('.lines li.next')).toHaveAttribute('data-line', 'sample')
  await expect(card.locator('.why')).toHaveCount(1)
  await expect(card.locator('li[data-line="sample"] .why')).toContainText('A finished book')
  // The card heads the right column under the pond, whose column ends on Today's line of glass.
  const box = (await card.boundingBox())!
  const today = (await page.locator('.stats').boundingBox())!
  expect(box.y).toBeGreaterThan(today.y + today.height)
  expect(Math.abs(box.x + box.width - (today.x + today.width + 14))).toBeLessThan(2)
  // What ticked is sent to the account.
  await expect
    .poll(() => (pushed.at(-1)?.onboarding as Record<string, unknown> | undefined)?.checked)
    .toBe('start,words,goal')

  // Write in a nook: the latest book of their own opens in focus mode, the line is done, and a
  // notice says so there, in the gift's night: the box under its seal and the steps left.
  await card.locator('li[data-line="nook"] button').click()
  await expect(page).toHaveURL(/\/p\/.+\/write/)
  const notice = page.getByTestId('notice')
  await expect(notice).toContainText('Done: Write in a nook. 4 of 7.')
  await expect(notice).toHaveAttribute('data-look', 'gift')
  await expect(notice.getByTestId('notice-steps')).toHaveText('3 steps to the Practice Deck')
  await expect(notice.locator('.slots i.on, .slots i.now')).toHaveCount(4)
  await page.goto('/#/')
  await expect(page.getByTestId('home-welcome-count')).toHaveText('3 steps to go')
  await expect(card.locator('li[data-line="nook"]')).toHaveClass(/done/)

  // − makes it small: the box, the steps left and the next line, which still leads there. + opens
  // it again, and the choice stays.
  await page.getByTestId('home-welcome-fold').click()
  await expect(card.locator('.lines')).toHaveCount(0)
  await expect(page.getByTestId('home-welcome-count')).toHaveText('3 steps to the Practice Deck')
  await expect(page.getByTestId('home-welcome-next')).toContainText('Look around The Margin')
  await page.reload()
  await expect(card.locator('.lines')).toHaveCount(0)
  await page.getByTestId('home-welcome-fold').click()
  await expect(card.locator('.lines li')).toHaveCount(7)

  // Settings › Getting started puts it away and brings it back.
  await page.goto('/#/settings/start')
  const sw = page.getByTestId('checklist-switch')
  await expect(sw).toHaveAttribute('aria-checked', 'true')
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await page.goto('/#/')
  await expect(page.getByTestId('home-welcome')).toHaveCount(0)
  await page.goto('/#/settings/start')
  await page.getByTestId('checklist-switch').click()
  await page.goto('/#/')
  await expect(page.getByTestId('home-welcome')).toBeVisible()
})

test('with AI off no line needs AI, and AI lines done before still count', async ({ page }) => {
  await cloud(page, { ai: false, checked: 'sample,command,ask' })
  await signIn(page)
  await page.goto('/#/')
  const card = page.getByTestId('home-welcome')
  await expect(card).toBeVisible()
  // Still seven lines: a version and the Inbox stand where the AI lines were, already done by
  // the command run and the question asked. Only the nook is left (the demo's books already tick
  // the start, words and goal lines).
  await expect(card.locator('.lines li .name')).toHaveText([
    'Look around The Margin',
    'Start your own book',
    'Write your first 250 words',
    'Take a snapshot of a scene',
    'Set a goal for your book',
    'Write in a nook',
    'Catch an idea in the Inbox',
  ])
  await expect(card.locator('li[data-line="command"], li[data-line="ask"]')).toHaveCount(0)
  await expect(card.locator('li[data-line="version"]')).toHaveClass(/done/)
  await expect(card.locator('li[data-line="inbox"]')).toHaveClass(/done/)
  await expect(card.locator('.lines li.done')).toHaveCount(6)
})

test('with AI off the Inbox line opens the Inbox, and a note kept ticks it', async ({ page }) => {
  await cloud(page, { ai: false, checked: 'sample' })
  await signIn(page)
  await page.goto('/#/')
  const card = page.getByTestId('home-welcome')
  await expect(card.locator('li[data-line="inbox"]')).not.toHaveClass(/done/)
  await card.locator('li[data-line="inbox"] button').click()
  const field = page.getByTestId('inbox-field')
  await field.fill('The ferryman owes Mara money.')
  await field.press('Enter')
  await expect(card.locator('li[data-line="inbox"]')).toHaveClass(/done/)
  // Its light goes into the seal, and the card says what the writer just did, for a moment.
  await expect(page.getByTestId('home-welcome-deck-line')).toHaveText(
    'Caught. It waits in the Inbox until you need it.',
  )
  await expect(page.getByTestId('home-welcome-deck-line')).toHaveText(
    'One card before each session, picked by how you feel.',
    { timeout: 10000 },
  )
})

test('a line done away from Home says so there, with what the writer just did', async ({
  page,
}) => {
  await cloud(page, { ai: false, checked: 'start' })
  await signIn(page)
  await page.goto('/#/')
  await page.getByTestId('home-welcome').locator('li[data-line="sample"] button').click()
  await expect(page).toHaveURL(/\/p\/.+\/board/, { timeout: 15000 })
  const gift = page.locator('[data-look="gift"]')
  await expect(gift).toContainText('4 of 7')
  await expect(page.getByTestId('notice-cheer')).toHaveText(
    'You know your way around now. Your own book is next.',
  )
  await expect(page.getByTestId('notice-steps')).toContainText('3 steps to the Practice Deck')
})

test('with AI off the version line asks to keep one, and keeping it ticks the line', async ({
  page,
}) => {
  await cloud(page, { ai: false, checked: 'sample' })
  await signIn(page)
  await page.goto('/#/')
  const card = page.getByTestId('home-welcome')
  await card.locator('li[data-line="version"] button').click()
  await expect(page).toHaveURL(/\/p\/.+\/write/)
  await page.locator('input[name="snapshot-name"]').press('Enter')
  await expect(
    page.getByTestId('notice').filter({ hasText: 'Done: Take a snapshot of a scene.' }),
  ).toBeVisible()
})

test('in its last days the checklist says how long is left for the gift', async ({ page }) => {
  await cloud(page, { age: 12 })
  await signIn(page)
  await page.goto('/#/')
  await expect(page.getByTestId('home-welcome-left')).toHaveText('2 days left for the gift.')
})

test('after fourteen days the checklist has gone', async ({ page }) => {
  await cloud(page, { age: 15 })
  await signIn(page)
  await page.goto('/#/')
  await expect(page.locator('.stats')).toBeVisible()
  await expect(page.getByTestId('home-welcome')).toHaveCount(0)
})

test('the last line done in a book says the gift there, and Home plays the reveal', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await cloud(page, { checked: 'sample,start,words,command,goal,ask' })
  await signIn(page)
  await page.goto('/#/')
  const card = page.getByTestId('home-welcome')
  await expect(page.getByTestId('home-welcome-count')).toHaveText('1 step to go')
  // The last line, a nook: the gift's notice waits until the writer leaves it.
  await card.locator('li[data-line="nook"] button').click()
  await expect(page).toHaveURL(/\/p\/.+\/write/)
  await page.waitForTimeout(500)
  await expect(page.locator('[data-look="gift"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  const gift = page.locator('[data-look="gift"]')
  await expect(gift).toContainText('The Practice Deck is yours.')
  await expect(gift).toContainText('A gift from Shiro')
  // It stays until dismissed.
  await page.waitForTimeout(6500)
  await expect(gift).toBeVisible()
  // Home: the card is the gift now, waiting for Cloud to give it.
  await page.goto('/#/')
  await expect(page.getByTestId('home-welcome-wrapping')).toContainText('Shiro is wrapping it')
})
