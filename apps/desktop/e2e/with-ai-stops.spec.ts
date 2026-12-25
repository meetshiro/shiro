import { expect, test, type Locator, type Page } from '@playwright/test'
import { isChat } from './cloudClaude'
import { CORS, mockModel, seed, spark } from './with-ai.helpers'

// With AI where it stops and what stays in reach (docs/start-with-ai): a credit stop on Reading,
// the sheet in a narrow window, a comment sent from the paused draft, a double-click on an answer,
// and Not now from an idea in a book that was there before.

/** On through the questions to the last look, one Next at a time. */
async function toLastLook(sheet: Locator) {
  const next = sheet.getByTestId('setting-up-next')
  const screen = sheet.locator('.screen')
  await expect(screen).toBeVisible({ timeout: 20_000 })
  for (let i = 0; i < 20 && (await next.innerText()).trim() !== 'Make the outline'; i++) {
    const at = await screen.getAttribute('data-screen')
    await next.click()
    await expect(screen).not.toHaveAttribute('data-screen', at!)
  }
  await expect(next).toHaveText('Make the outline')
}

/** A book made With AI and its outline kept: on the Beats stage, the run started. */
async function toBeats(page: Page) {
  const sheet = await spark(page, 'The Island Not There')
  await toLastLook(sheet)
  await sheet.getByTestId('setting-up-next').click()
  await expect(sheet.getByTestId('setting-up-outline')).toBeVisible({ timeout: 20_000 })
  await sheet.getByTestId('setting-up-beats').click()
  await expect(sheet.getByTestId('with-ai-stage-title')).toHaveText('Beats', { timeout: 20_000 })
  return sheet
}

test('With AI: a double-click on an answer goes on once, the next question left as it was', async ({
  page,
}) => {
  await seed(page)
  await mockModel(page)
  const sheet = await spark(page, 'The Island Not There')
  const screen = sheet.getByTestId('setup-screen')
  await expect(screen).toBeVisible({ timeout: 20_000 })
  await expect(sheet.getByTestId('setup-crumb')).toContainText('1 of 3')
  await expect(screen.getByTestId('setup-kind-fiction')).toHaveAttribute('aria-checked', 'true')
  // Picked again it goes on; the second click lands on the template's question, now under it.
  await screen.getByTestId('setup-kind-fiction').dblclick()
  await expect(sheet.getByTestId('setup-crumb')).toContainText('2 of 3')
  await expect(screen.getByTestId('setup-template-horror')).toHaveAttribute('aria-checked', 'true')
  // A moment later it is still there: the template's question was neither answered nor passed.
  await expect(sheet.locator('.screen')).toHaveAttribute('data-screen', 'q:template')
  await expect(sheet.getByTestId('setup-crumb')).toContainText('2 of 3')
  await expect(sheet.getByTestId('setting-up-back')).toBeVisible()
})

test('With AI: Not now from an idea in a book already started leaves the book as it was', async ({
  page,
}) => {
  await seed(page)
  await mockModel(page)
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Dead Calm')
  await titlePage.getByLabel('Title').press('Enter')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  await page
    .getByRole('navigation', { name: 'Lens' })
    .getByRole('button', { name: 'Board' })
    .click()
  // The book's own first chapter and scene, there before the idea.
  await expect(page.getByTestId('board-start')).toBeVisible()
  await page.getByTestId('board-start-idea').click()
  const sheet = page.getByTestId('setting-up-sheet')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByTestId('start-spark')).toBeVisible()
  const notNow = sheet.getByTestId('start-not-now')
  await expect(notNow).toHaveText('Not now')
  await notNow.click()
  // The setting up is over: no sheet, no strip, the Board as it was, and nothing asked again.
  await expect(sheet).toBeHidden()
  await expect(page.getByTestId('setting-up-strip')).toHaveCount(0)
  await expect(page).toHaveURL(/\/board/)
  await expect(page.locator('.slot[data-scene]')).toHaveCount(1)
  await expect(page.getByTestId('board-start')).toHaveCount(0)
  await expect(page.locator('.shell .rail')).toBeVisible()
  // Home says nothing of a setting up either: the book is the writer's.
  await page.goto('/#/')
  await expect(page.getByText('Dead Calm').first()).toBeVisible()
  await expect(page.getByText(/Setting up/)).toHaveCount(0)
})

/** Shiro Cloud answered here: a free account whose month of free credits is used. */
async function cloudOutOfCredits(page: Page) {
  const asked: string[] = []
  let polls = 0
  const account = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: 'en',
    plan: 'free',
    storage: { used: 0, limit: 1e9 },
    createdAt: '2026-10-28T00:00:00Z',
    freeAi: true,
  }
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    const headers = { ...CORS, 'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS' }
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/billing')
      return json({
        plan: 'free',
        interval: null,
        status: 'none',
        allowance: 500,
        used: 500,
        credits: 0,
        fairUse: { limit: 0, used: 0 },
        periodStart: new Date(Date.now() - 15 * 86_400_000).toISOString(),
        renewsAt: new Date(Date.now() + 16 * 86_400_000).toISOString(),
        spent: [{ task: 'chat', credits: 500 }],
        currency: 'usd',
        gift: null,
      })
    if (isChat(path)) {
      asked.push(r.headers()['x-shiro-task'] ?? '')
      // As Shiro Cloud says it: 402, the month's free credits used.
      return route.fulfill({
        status: 402,
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({
          error: { code: 'plan', message: 'This month’s free credits are used', type: 'billing' },
        }),
      })
    }
    return json({ code: 'missing', message: path }, 404)
  })
  // Nothing runs on this computer: the hosted model is the one With AI reads with.
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  return asked
}

test('With AI: a credit stop on Reading waits for credits on the stage, the card above the sheet', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      localStorage.setItem('shiro.withAi', 'open')
      sessionStorage.setItem('seeded', '1')
    }
  })
  const asked = await cloudOutOfCredits(page)
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('The Island Not There')
  await titlePage.getByRole('radio', { name: /With AI/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage
    .getByTestId('start-spark-text')
    .fill('Maëlle, a retired mapmaker, finds her late husband’s maps of an island.')
  await titlePage.getByTestId('create-go').click()
  const sheet = page.getByTestId('setting-up-sheet')
  await expect(sheet).toBeVisible({ timeout: 20_000 })
  // Reading stopped for credits: said on the stage, with the card's own way on and Try again.
  await expect(sheet.getByTestId('start-credits')).toHaveText('Waiting for credits', {
    timeout: 20_000,
  })
  expect(asked.length).toBeGreaterThan(0)
  const go = sheet.getByTestId('start-credit-go')
  await expect(go).toHaveText('Upgrade now')
  await expect(sheet.getByTestId('start-failure-again')).toBeVisible()
  await expect(sheet.getByTestId('start-change-idea')).toBeVisible()
  await expect(sheet.getByTestId('start-blank')).toBeVisible()
  // The credit card is above the sheet, and takes a click there.
  const card = page.getByTestId('credit-card')
  await expect(card).toBeVisible()
  await expect(card).toContainText('This month’s free credits are used')
  const upgrade = card.getByRole('button', { name: 'Upgrade now' })
  await expect(upgrade).toBeVisible()
  const box = (await upgrade.boundingBox())!
  const hit = await page.evaluate(
    ({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-testid="credit-card"]'),
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  )
  expect(hit).toBe(true)
  await upgrade.click()
  const plans = page.getByTestId('plans-sheet')
  await expect(plans).toBeVisible()
  await plans.getByTestId('plans-not-now').click()
  await expect(plans).toBeHidden()
  // Try again reads again, and stops again the same way.
  const before = asked.length
  await sheet.getByTestId('start-failure-again').click()
  await expect.poll(() => asked.length).toBeGreaterThan(before)
  await expect(sheet.getByTestId('start-credits')).toHaveText('Waiting for credits')
})

test('With AI: in a 600px window the foot still says the run’s state, its question and the stop', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 600, height: 900 })
  await seed(page)
  let drafting = false
  let hold = new Promise<void>(() => {})
  // No scene gets its beats: the run ends with the scenes left without them.
  await mockModel(page, [], {
    replies: { fields: { beats: [] } },
    prose: () => drafting,
    holdProse: () => hold,
  })
  const sheet = await spark(page, 'The Island Not There')
  // On the questions, the Enter hint alone goes: Next stays.
  await expect(sheet.getByTestId('setting-up-next')).toBeVisible({ timeout: 20_000 })
  await expect(sheet.locator('.foot .enter-hint')).toHaveCount(1)
  await expect(sheet.locator('.foot .enter-hint')).toBeHidden()
  await toLastLook(sheet)
  await sheet.getByTestId('setting-up-next').click()
  await expect(sheet.getByTestId('setting-up-outline')).toBeVisible({ timeout: 20_000 })
  await sheet.getByTestId('setting-up-beats').click()
  await expect(sheet.getByTestId('with-ai-stage-title')).toHaveText('Beats', { timeout: 20_000 })
  // The run's state, in the foot.
  const state = sheet.getByTestId('setting-up-job-state')
  await expect(state).toHaveText('2 scenes could not be planned', { timeout: 20_000 })
  await expect(state).toBeVisible()
  await expect(sheet.getByTestId('setting-up-job-again')).toBeVisible()
  // The question before a draft of scenes without beats, in the foot too.
  const draft = sheet.getByTestId('setting-up-draft')
  await draft.click()
  await expect(state).toHaveText(/scenes? (has|have) no beats yet\. Write the draft anyway\?/)
  await expect(state).toBeVisible()
  await expect(draft).toHaveText('Write the draft anyway')
  await expect(draft).toBeVisible()
  // The draft, paused: the stop's line in the foot.
  drafting = true
  await draft.click()
  await expect(sheet.getByTestId('with-ai-stage-title')).toHaveText('First draft', {
    timeout: 20_000,
  })
  const pause = sheet.getByTestId('setting-up-job-pause')
  await expect(pause).toBeVisible()
  // Paused from the foot, no words of the scene come yet.
  await pause.click()
  await expect(state).toHaveText('The first draft is paused', { timeout: 20_000 })
  await expect(state).toBeVisible()
  await expect(sheet.getByTestId('draft-stop-go')).toBeVisible()
  await expect(sheet.getByTestId('setting-up-open-write')).toBeVisible()
  hold = Promise.resolve()
})

test('With AI: a comment on the paused draft’s words, sent with its button, stays on With AI', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await seed(page)
  let drafting = false
  // The first beat's words come; the next wait, so the draft is paused with words in the book.
  let n = 0
  let letGo = () => {}
  const held = new Promise<void>((r) => (letGo = r))
  await mockModel(page, [], {
    prose: () => drafting,
    holdProse: () => (n++ === 0 ? Promise.resolve() : held),
  })
  const sheet = await toBeats(page)
  const draft = sheet.getByTestId('setting-up-draft')
  await expect(draft).toBeEnabled({ timeout: 20_000 })
  drafting = true
  await draft.click()
  const book = sheet.getByTestId('draft-book')
  await expect(book.locator('.ProseMirror').first()).toContainText('The drawer stuck', {
    timeout: 20_000,
  })
  // Paused while the next words are on their way: they are let finish, then it waits.
  await sheet.getByTestId('setting-up-job-pause').click()
  letGo()
  const state = sheet.getByTestId('setting-up-job-state')
  await expect(state).toHaveText('The first draft is paused', { timeout: 20_000 })
  // A comment on the words, sent with its arrow, not Enter.
  await book
    .locator('.ProseMirror p', { hasText: 'The drawer stuck' })
    .first()
    .click({ clickCount: 3 })
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  const box = page.getByTestId('comment-draft')
  const text = box.getByRole('textbox', { name: 'Your comment' })
  await expect(text).toBeFocused()
  await page.keyboard.type('Slower here.')
  await box.getByTestId('comment-send').click()
  await expect(
    page.locator('[data-comment-card]').filter({ hasText: 'Slower here.' }),
  ).toBeVisible()
  // Still on With AI: the sheet up, the draft paused, Write not opened.
  await expect(sheet).toBeVisible()
  await expect(state).toHaveText('The first draft is paused')
  await expect(sheet.getByTestId('with-ai-stage-title')).toHaveText('First draft')
  // And it goes on from there, on the sheet, to the taste check after the first chapter: a send
  // that had ended With AI would have left nothing to go on with.
  await sheet.getByTestId('draft-stop-go').click()
  await expect(sheet.locator('[data-testid="draft-book"][data-tasting]')).toBeVisible({
    timeout: 20_000,
  })
  await expect(state).toHaveText('The rest waits for you')
  await expect(page).not.toHaveURL(/\/write/)
})
