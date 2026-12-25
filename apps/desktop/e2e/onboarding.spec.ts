import { expect, test, type Page } from '@playwright/test'

// The guided first run (docs/onboarding), asked over the app, which waits out of focus behind a
// veil: a welcome in the system's language, how much the writer has written and what they write,
// AI or not, then Shiro's defaults or the page to write on (a font and a size shown on a page of a
// book), a line saying the shelf is ready, and the veil lifts on Home with two
// sample books on the shelf, the Home tour, the Write tour in a sample, and tips.
// The in-memory build skips all of it unless asked, so every spec here asks with `shiro.firstRun`.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      localStorage.setItem('shiro.firstRun', 'show')
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const ACCOUNT = {
  id: 'ines',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-11-10T08:00:00Z',
}
const ANSWERED_ACCOUNT = {
  ...ACCOUNT,
  onboarding: { at: '2026-11-10T09:00:00Z', locale: 'en', ai: true, level: 'some', toured: 'home' },
}

async function mockAccount(page: Page, restoring?: Promise<void>) {
  await page.route('https://api.meetshiro.com/v1/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/v1/auth/password')
      return route.fulfill({ json: { token: 'test-session', account: ANSWERED_ACCOUNT } })
    if (pathname === '/v1/auth/sign-up')
      return route.fulfill({ json: { token: 'test-session', account: ACCOUNT } })
    if (pathname === '/v1/me') {
      await restoring
      return route.fulfill({ json: ANSWERED_ACCOUNT })
    }
    if (pathname === '/v1/projects' || pathname === '/v1/devices')
      return route.fulfill({ json: [] })
    return route.fulfill({ status: 404, json: { code: 'missing', message: pathname } })
  })
}

async function watchForFirstRun(page: Page) {
  await page.addInitScript(() => {
    const selector = '[data-testid="first-run"]'
    new MutationObserver((records) => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector)))
            document.documentElement.dataset.firstRunMounted = 'true'
        }
      }
    }).observe(document, { childList: true, subtree: true })
  })
}

test('a returning account skips the first run on a fresh browser', async ({ page }) => {
  await mockAccount(page)
  await watchForFirstRun(page)
  await page.goto('/#/sign-in?mode=return')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill(ACCOUNT.email)
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  await expect(page).toHaveURL(/#\/$/)
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  await expect(page.locator('html[data-first-run-mounted]')).toHaveCount(0)
})

test('a saved session does not show the first run while the account loads', async ({ page }) => {
  let resolve!: () => void
  const promise = new Promise<void>((r) => (resolve = r))
  await mockAccount(page, promise)
  await watchForFirstRun(page)
  await page.addInitScript(() =>
    sessionStorage.setItem('shiro.secret.shiro.session', 'test-session'),
  )

  const requestedAccount = page.waitForRequest('https://api.meetshiro.com/v1/me')
  await page.goto('/#/')
  await requestedAccount
  try {
    await expect(page.getByTestId('new-project-card')).toBeVisible()
    await expect(page.locator('html[data-first-run-mounted]')).toHaveCount(0)
  } finally {
    resolve()
  }
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').account),
    )
    .toBe(ACCOUNT.id)
  await expect(page.locator('html[data-first-run-mounted]')).toHaveCount(0)
})

test('a newly created account is taken through the first run', async ({ page }) => {
  await mockAccount(page)
  await page.goto('/#/sign-in?mode=join')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill(ACCOUNT.email)
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  await expect(page).toHaveURL(/#\/$/)
  await expect(
    page.getByTestId('first-run').getByRole('heading', { name: 'Welcome to Shiro' }),
  ).toBeVisible()
})

async function answer(
  page: Page,
  o: {
    level: string
    /** AI everywhere, in the chat only (`'chat'`), or off. */
    ai?: boolean | 'chat'
    name?: string
    font?: string
    size?: number
    writes?: string[]
    /** How they heard of Shiro; skipped when left out. */
    heard?: string
    /** Where exactly, for an answer that asks one tap more. */
    heardFrom?: string
    /** How they keep count (docs/goals); every day when left out. */
    rhythm?: 'daily' | 'weekly'
    perWeek?: number
  },
) {
  const run = page.getByTestId('first-run')
  await expect(run).toBeVisible()
  await expect(run.getByRole('heading', { name: 'Welcome to Shiro' })).toBeVisible()
  // The name field has the focus, and Enter goes on to the next page (only one).
  await expect(run.getByTestId('first-run-name')).toBeFocused()
  if (o.name) await run.getByTestId('first-run-name').fill(o.name)
  await run.getByTestId('first-run-name').press('Enter')
  // One answer, so picking it goes on. Continue is there all the same, waiting for an answer, Back
  // at the left edge and Continue at the right. The question calls them by name.
  await expect(
    run.getByRole('heading', {
      name: o.name
        ? `Nice to meet you, ${o.name}. Where are you with your writing?`
        : 'Nice to meet you. Where are you with your writing?',
    }),
  ).toBeVisible()
  await expect(run.getByTestId('first-run-next')).toBeDisabled()
  const backBox = (await run.getByTestId('first-run-back').boundingBox())!
  const nextBox = (await run.getByTestId('first-run-next').boundingBox())!
  expect(backBox.x).toBeLessThan(nextBox.x - 200)
  await expect(run.getByTestId('first-run-skip')).toHaveCount(0)
  await run.getByTestId(`first-run-level-${o.level}`).click()
  // What they write, as books on a shelf: one or more, and Continue waits for one (or Skip).
  await expect(run.getByRole('heading', { name: 'What do you write?' })).toBeVisible()
  await expect(run.getByRole('checkbox')).toHaveCount(4)
  await expect(run.getByTestId('first-run-next')).toBeDisabled()
  for (const k of o.writes ?? ['fiction']) await run.getByTestId(`first-run-writes-${k}`).click()
  await run.getByTestId('first-run-next').click()
  // The pace they want: no plan, a few times a week, or every day.
  await expect(run.getByRole('heading', { name: /^Picture your ideal writing week/ })).toBeVisible()
  await expect(run.getByRole('radio')).toHaveCount(3)
  await run.getByTestId(`first-run-rhythm-${o.rhythm ?? 'daily'}`).click()
  if (o.rhythm === 'weekly') {
    // Sessions a week only follow a weekly rhythm: 3 to start with, two spare days shown.
    await expect(
      run.getByRole('heading', { name: 'How many times a week can you write?' }),
    ).toBeVisible()
    await expect(run.getByRole('radio')).toHaveCount(7)
    // A pick goes on at once, so nothing is picked before the writer picks.
    await expect(run.getByRole('radio', { checked: true })).toHaveCount(0)
    await run.getByTestId(`first-run-per-week-${o.perWeek ?? 3}`).click()
  }
  // AI or not, asked of everyone before the defaults.
  await expect(run.getByRole('heading', { name: /^How do you feel about AI/ })).toBeVisible()
  await run
    .getByTestId(`first-run-ai-${o.ai === false ? 'off' : o.ai === 'chat' ? 'chat' : 'on'}`)
    .click()
  // The page, or Shiro's defaults: neither is picked to start with, a pick goes on.
  await expect(run.getByRole('heading', { name: 'Customize your experience?' })).toBeVisible()
  await expect(run.getByTestId('first-run-customize')).toHaveAttribute('aria-checked', 'false')
  await expect(run.getByTestId('first-run-next')).toBeDisabled()
  await run.getByTestId('first-run-customize').click()
  // One page for the font and the size: three of each, shown on a page of a book. Literata at
  // 19 px is picked to start with, and the page follows what is picked.
  await expect(run.getByRole('heading', { name: 'How should your pages look?' })).toBeVisible()
  await expect(run.getByRole('radio')).toHaveCount(6)
  await expect(run.getByTestId('first-run-font-literata')).toHaveAttribute('aria-checked', 'true')
  await expect(run.getByTestId('first-run-size-19')).toHaveAttribute('aria-checked', 'true')
  const page1 = run.getByTestId('first-run-preview').locator('.text').first()
  await expect(page1).toContainText('The ferry left at six')
  await expect(page1).toHaveCSS('font-size', '19px')
  if (o.font) await run.getByTestId(`first-run-font-${o.font}`).click()
  if (o.size) {
    await run.getByTestId(`first-run-size-${o.size}`).click()
    await expect(page1).toHaveCSS('font-size', `${o.size}px`)
  }
  await run.getByTestId('first-run-next').click()
  // How they heard of Shiro comes last, where nothing else says where they came from. One
  // answer, or none: Skip, quiet beside Done, which waits for one. Each answer is a postcard,
  // stamped when picked; where it can say more, one row of chips follows (or Done), else it ends
  // the run. The AI assistant names the ones meant.
  await expect(run.getByRole('heading', { name: /How did you find us\?$/ })).toBeVisible()
  await expect(run.getByRole('radio')).toHaveCount(6)
  await expect(run.getByTestId('first-run-heard-ai')).toContainText('ChatGPT, Claude or Gemini')
  await expect(run.getByTestId('first-run-heard-video')).toContainText('YouTube')
  await expect(run.getByTestId('first-run-next')).toHaveText('Done')
  await expect(run.getByTestId('first-run-next')).toBeDisabled()
  await expect(run.getByTestId('first-run-skip')).toHaveText('Skip')
  if (o.heard) {
    await run.getByTestId(`first-run-heard-${o.heard}`).click()
    await expect(run.getByTestId(`first-run-heard-${o.heard}`).locator('.stamp')).toBeVisible()
    if (o.heardFrom) {
      await expect(run.getByTestId(`first-run-heard-from-${o.heardFrom}`)).toBeVisible()
      await expect(run.getByTestId('first-run-next')).toHaveText('Done')
      await run.getByTestId(`first-run-heard-from-${o.heardFrom}`).click()
    }
  } else await run.getByTestId('first-run-skip').click()
  // A last line, by name when one was given, while the samples go on the shelf; then the veil lifts.
  await expect(
    run.getByRole('heading', {
      name: o.name ? `Your shelf is ready, ${o.name}.` : 'Your shelf is ready.',
    }),
  ).toBeVisible()
  // Thanked for how they heard, when they said.
  if (o.heard === 'friend') await expect(run.getByText('Thank them for us.')).toBeVisible()
  await expect(run).toBeHidden()
}

test('the first run asks its questions, shelves two samples, and tours Home once', async ({
  page,
}) => {
  await page.goto('/#/')
  await answer(page, {
    level: 'first',
    name: 'Ines',
    font: 'hyperlegible',
    size: 21,
    heard: 'friend',
    heardFrom: 'group',
  })
  // The name is kept with the answers, for the account and for comments.
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers?.name,
    ),
  ).toBe('Ines')
  // How they heard of Shiro is kept with the other answers.
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers?.heard,
    ),
  ).toBe('friend')
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers?.heardFrom,
    ),
  ).toBe('group')
  // The AI question was answered, not left to the defaults.
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers?.aiChosen,
    ),
  ).toBe(true)
  // The font and size picked are Write's.
  expect(
    await page.evaluate(() => {
      const e = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}').editor
      return [e?.font, e?.size]
    }),
  ).toEqual(['hyperlegible', 21])

  // Both samples are real books on the shelf, marked as samples: the same two with AI on.
  await expect(page.getByRole('button', { name: 'Open Shiro: A Practical Guide' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Open The Light at Heron Point' }).last(),
  ).toBeVisible()
  await expect(page.getByTestId('sample-tag')).toHaveCount(2)

  // The Home tour: one lit step at a time, then gone for good.
  const tour = page.getByTestId('lens-tour')
  await expect(tour).toBeVisible()
  await expect(tour).toContainText('Start a book')
  await tour.getByTestId('tour-next').click()
  // The shelf step lights both samples at once, not just one of them.
  await expect(tour).toContainText('Your shelf')
  await page.waitForTimeout(400)
  const hole = (await tour.locator('.hole').boundingBox())!
  for (const item of await page.locator('.item[data-sample]').all()) {
    const b = (await item.boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(hole.x)
    expect(b.y).toBeGreaterThanOrEqual(hole.y)
    expect(b.x + b.width).toBeLessThanOrEqual(hole.x + hole.width)
    expect(b.y + b.height).toBeLessThanOrEqual(hole.y + hole.height)
  }
  for (let i = 0; i < 3; i++) await tour.getByTestId('tour-next').click()
  await expect(tour).toContainText('You and Settings')
  await tour.getByTestId('tour-next').click()
  await expect(tour).toBeHidden()
  await page.reload()
  await expect(page.getByTestId('first-run')).toBeHidden()
  await page.waitForTimeout(1500)
  await expect(tour).toBeHidden()
})

test('the first run lies over the app and keeps the keyboard to itself', async ({ page }) => {
  await page.goto('/#/')
  const run = page.getByTestId('first-run')
  await expect(run.getByTestId('first-run-name')).toBeFocused()
  // Home is in the page behind the veil, out of reach: Tab goes round the first run only.
  await expect(page.getByTestId('new-project-card')).toBeAttached()
  await expect(run.getByRole('progressbar', { name: 'Step 1 of 8' })).toBeVisible()
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab')
    expect(await run.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }
  // Back plays a scene the other way and keeps what was answered; the defaults end the run sooner.
  await run.getByTestId('first-run-name').fill('Ines')
  await run.getByTestId('first-run-name').press('Enter')
  await run.getByTestId('first-run-level-pro').click()
  // The pick goes on by itself; Back from the next scene comes back to it.
  await expect(run.getByRole('heading', { name: 'What do you write?' })).toBeVisible()
  await run.getByTestId('first-run-back').click()
  await expect(
    run.getByRole('heading', { name: /Where are you with your writing\?/ }),
  ).toBeVisible()
  await expect(run.getByTestId('first-run-level-pro')).toHaveAttribute('aria-checked', 'true')
  // The picked answer has the focus, so Enter takes it again; Escape goes back.
  await expect(run.getByTestId('first-run-level-pro')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(run.getByTestId('first-run-name')).toHaveValue('Ines')
  await expect(run.getByTestId('first-run-name')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(run.getByTestId('first-run-level-pro')).toBeFocused()
  await page.keyboard.press('Enter')
  await run.getByTestId('first-run-writes-fiction').click()
  await run.getByTestId('first-run-next').click()
  await run.getByTestId('first-run-rhythm-daily').click()
  await run.getByTestId('first-run-ai-on').click()
  await expect(run.getByRole('progressbar', { name: 'Step 6 of 8' })).toBeVisible()
  // The defaults drop the page: how they heard is next, and last.
  await run.getByTestId('first-run-defaults').click()
  await expect(run.getByRole('progressbar', { name: 'Step 7 of 7' })).toBeVisible()
})

test('the defaults skip the questions and go straight to Home', async ({ page }) => {
  await page.goto('/#/')
  const run = page.getByTestId('first-run')
  await run.getByTestId('first-run-next').click()
  await run.getByTestId('first-run-level-first').click()
  await run.getByTestId('first-run-writes-script').click()
  await run.getByTestId('first-run-writes-fiction').click()
  // The kinds are books on a shelf, each named upright under it; a picked one wears a tick.
  await expect(run.getByRole('checkbox', { name: 'Novels' })).toBeChecked()
  await expect(run.getByRole('checkbox', { name: 'Non-fiction' })).not.toBeChecked()
  await expect(run.getByRole('checkbox', { name: 'Scripts and plays' })).toBeChecked()
  await run.getByTestId('first-run-next').click()
  // How they keep count is asked before the defaults, so taking them never skips it.
  await run.getByTestId('first-run-rhythm-weekly').click()
  await run.getByTestId('first-run-per-week-4').click()
  // AI or not is asked of everyone, before the defaults.
  await run.getByTestId('first-run-ai-on').click()
  await expect(run.getByTestId('first-run-defaults')).toContainText(
    'Literata at 19 px, with AI as a helper.',
  )
  await run.getByTestId('first-run-defaults').click()
  // Skipped: how they heard of Shiro is never required.
  await run.getByTestId('first-run-skip').click()
  await expect(run).toBeHidden()
  await expect(page.getByTestId('sample-tag')).toHaveCount(2)
  expect(
    await page.evaluate(() => {
      const a = JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers
      const e = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}').editor
      const r = JSON.parse(localStorage.getItem('shiro.rhythm') ?? '{}').rhythm
      return [
        a?.ai,
        a?.level,
        a?.writes,
        e?.font,
        e?.size,
        'aiChosen' in (a ?? {}),
        r?.mode,
        r?.perWeek,
      ]
    }),
    // AI is asked of everyone, so its answer is kept even with the defaults.
  ).toEqual([true, 'first', ['fiction', 'script'], 'literata', 19, true, 'weekly', 4])
})

test('a sample opens in Write with its own tour; Escape skips it', async ({ page }) => {
  await page.goto('/#/')
  await answer(page, { level: 'some' })
  const tour = page.getByTestId('lens-tour')
  await tour.getByTestId('tour-skip-all').click()
  // Skipping all tours on Home skips the lens tours too.
  await page.getByRole('button', { name: 'Open The Light at Heron Point' }).last().click()
  await expect(page.locator('.ProseMirror').first()).toContainText('Port Sorrel')
  await page.waitForTimeout(1500)
  await expect(tour).toBeHidden()

  // Shown again from Settings › Getting started: Home's tour comes back first (Escape ends it),
  // then the Write tour on the next visit to a book.
  await page.goto('/#/settings/start')
  await page.getByRole('button', { name: 'Show them again' }).click()
  await page.goto('/#/')
  await expect(tour).toHaveAttribute('data-tour-id', 'home')
  await page.keyboard.press('Escape')
  await expect(tour).toBeHidden()
  await page.getByRole('button', { name: 'Open The Light at Heron Point' }).last().click()
  await expect(tour).toHaveAttribute('data-tour-id', 'write')
  await expect(tour).toContainText('The outline')
  await page.keyboard.press('Escape')
  await expect(tour).toBeHidden()
})

test('a tour step asks to try it, and doing it ticks it and goes on', async ({ page }) => {
  await page.goto('/#/')
  await answer(page, { level: 'some' })
  const tour = page.getByTestId('lens-tour')
  await expect(tour).toContainText('Start a book')
  for (let i = 0; i < 3; i++) await tour.getByTestId('tour-next').click()
  await expect(tour).toContainText('Find anything')
  await expect(tour.getByTestId('tour-try')).toBeVisible()
  // The shortcut does its work (the palette opens over the tour), and the tour goes on under it.
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox')).toBeVisible()
  await page.waitForTimeout(1200)
  await page.keyboard.press('Escape')
  await expect(tour).toContainText('You and Settings')
  await tour.getByTestId('tour-next').click()
  await expect(tour).toBeHidden()

  // In Write, the drawer step lets its button be clicked, and that is the step done.
  await page.getByRole('button', { name: 'Open The Light at Heron Point' }).last().click()
  await expect(tour).toHaveAttribute('data-tour-id', 'write')
  await tour.getByTestId('tour-next').click()
  await expect(tour).toContainText('The drawer')
  await page.getByTestId('scene-page-toggle').click()
  await expect(tour.getByTestId('tour-try')).toContainText('That’s it')
  await expect(tour).toContainText('Focus')
})

test('No AI turns AI off app-wide', async ({ page }) => {
  await page.goto('/#/')
  await answer(page, { level: 'pro', ai: false })
  // The same samples as with AI: a practical guide and a novel, nothing about AI.
  await expect(page.getByRole('button', { name: 'Open Shiro: A Practical Guide' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Open The Light at Heron Point' }).last(),
  ).toBeVisible()
  await expect(page.getByTestId('sample-tag')).toHaveCount(2)
  await page.getByTestId('lens-tour').getByTestId('tour-skip-all').click()
  await page.goto('/#/settings/ai')
  const reach = (name: string) =>
    page.getByRole('radiogroup', { name: 'Use AI' }).getByRole('radio', { name })
  await expect(reach('Off')).toHaveAttribute('aria-checked', 'true')
  // AI switched on later changes no sample: Getting started offers the same two.
  await reach('Everywhere').click()
  await expect(reach('Everywhere')).toHaveAttribute('aria-checked', 'true')
  await page.goto('/#/settings/start')
  await expect(page.getByTestId('open-sample-practical')).toBeVisible()
  await expect(page.getByTestId('open-sample-heron')).toBeVisible()
  await expect(page.getByTestId('open-sample-guide')).toHaveCount(0)
})

test('Little bit. Chat only keeps the chat and nothing else', async ({ page }) => {
  await page.goto('/#/')
  const run = page.getByTestId('first-run')
  await run.getByTestId('first-run-next').click()
  await run.getByTestId('first-run-level-pro').click()
  await run.getByTestId('first-run-writes-fiction').click()
  await run.getByTestId('first-run-next').click()
  await run.getByTestId('first-run-rhythm-daily').click()
  // Three answers from 0 to max, left to right: far away, the chat only, magic.
  await expect(run.getByRole('heading', { name: /^How do you feel about AI/ })).toBeVisible()
  const answers = run.getByRole('radiogroup').getByRole('radio')
  await expect(answers).toHaveText([
    /Keep it far away/,
    /Little bit\. Chat only/,
    /I think it’s magic/,
  ])
  await run.getByTestId('first-run-ai-chat').click()
  await expect(run.getByTestId('first-run-ai-chat')).toHaveAttribute('aria-checked', 'true')
  await run.getByTestId('first-run-defaults').click()
  await run.getByTestId('first-run-skip').click()
  await expect(run).toBeHidden()
  expect(
    await page.evaluate(() => [
      JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers?.aiChat,
      JSON.parse(localStorage.getItem('shiro.ai') ?? '{}').chatOnly,
    ]),
  ).toEqual([true, true])
  await page.getByTestId('lens-tour').getByTestId('tour-skip-all').click()
  await page.goto('/#/settings/ai')
  const reach = (name: string) =>
    page.getByRole('radiogroup', { name: 'Use AI' }).getByRole('radio', { name })
  await expect(reach('Chat only')).toHaveAttribute('aria-checked', 'true')
})

test('the in-memory build skips the first run unless asked', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('shiro.firstRun'))
  await page.goto('/#/')
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  await expect(page.getByTestId('first-run')).toBeHidden()
})

test('⌘K lists the help pages that answer a question', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('shiro.firstRun'))
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('how do I turn AI off')
  const help = page.getByRole('group', { name: 'Help' })
  await expect(help.getByRole('option').first()).toContainText('Turn AI off')
  // The help opens on the website, in a new window.
  await page.evaluate(() => {
    const w = window as unknown as { opened: string[] }
    w.opened = []
    window.open = (url) => (w.opened.push(String(url)), null)
  })
  await help.getByRole('option').first().click()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { opened: string[] }).opened))
    .toEqual(['https://meetshiro.com/help/turn-ai-off/'])
})

test.describe('in a French browser', () => {
  test.use({ locale: 'fr-FR' })

  test('the first run opens in French without asking', async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('fr')) {
        localStorage.setItem('shiro.ui', JSON.stringify({ theme: 'paper' }))
        sessionStorage.setItem('fr', '1')
      }
    })
    await page.goto('/#/')
    const run = page.getByTestId('first-run')
    await expect(run.getByRole('heading', { name: 'Bienvenue dans Shiro' })).toBeVisible()
    await expect(run.getByTestId('first-run-name')).toBeFocused()
    await expect(run.getByText('Facultatif')).toBeVisible()
  })
})

test('letters typed away from the name field land in it', async ({ page }) => {
  await page.goto('/')
  const run = page.getByTestId('first-run')
  const field = run.getByTestId('first-run-name')
  await expect(field).toBeFocused()
  // Focus leaves the field (a click elsewhere, the window coming back): typing still names.
  await field.evaluate((el) => (el as HTMLInputElement).blur())
  await expect(field).not.toBeFocused()
  await page.keyboard.type('Ada')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('Ada')
  // Shortcuts keep their keys.
  await field.evaluate((el) => (el as HTMLInputElement).blur())
  await page.keyboard.press('Alt+x')
  await expect(field).toHaveValue('Ada')
  // The window coming back puts the focus back in the field.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(field).toBeFocused()
  await page.keyboard.type(' Lovelace')
  await expect(field).toHaveValue('Ada Lovelace')
})

test('the whole first run can be answered from the keyboard', async ({ page }) => {
  await page.goto('/#/')
  const run = page.getByTestId('first-run')
  await expect(run.getByTestId('first-run-name')).toBeFocused()
  await page.keyboard.type('Ines')
  await page.keyboard.press('Enter')
  // Nothing is picked: the question has the focus, the first arrow reaches the first answer,
  // arrows move along the answers, Enter takes the one with the focus and goes on.
  await expect(
    run.getByRole('heading', { name: /Where are you with your writing\?/ }),
  ).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(run.getByTestId('first-run-level-first')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(run.getByTestId('first-run-level-some')).toBeFocused()
  await page.keyboard.press('Enter')
  // Spines: arrows move, Space ticks, Enter goes on.
  await expect(run.getByTestId('first-run-writes-fiction')).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(run.getByRole('checkbox', { name: 'Non-fiction' })).toBeChecked()
  await page.keyboard.press('Enter')
  // No plan comes first; the arrow goes on to a few times a week.
  await expect(run.getByRole('heading', { name: /writing week, Ines\.$/ })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(run.getByTestId('first-run-rhythm-free')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(
    run.getByRole('heading', { name: 'How many times a week can you write?' }),
  ).toBeVisible()
  await expect(
    run.getByRole('heading', { name: 'How many times a week can you write?' }),
  ).toBeFocused()
  for (const k of [1, 2, 3, 4]) {
    await page.keyboard.press('ArrowRight')
    await expect(run.getByTestId(`first-run-per-week-${k}`)).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await expect(run.getByRole('heading', { name: /^How do you feel about AI/ })).toBeFocused()
  // From 0 to max: the first answer is Keep it far away.
  await page.keyboard.press('ArrowDown')
  await expect(run.getByTestId('first-run-ai-off')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(run.getByTestId('first-run-ai-chat')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(run.getByRole('heading', { name: 'Customize your experience?' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(run.getByTestId('first-run-customize')).toBeFocused()
  await page.keyboard.press('Enter')
  // The page: arrows pick a font (the page follows), Enter finishes.
  await expect(run.getByTestId('first-run-font-literata')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(run.getByTestId('first-run-font-literata')).toHaveAttribute('aria-checked', 'false')
  await page.keyboard.press('Enter')
  // Last, how they heard: Enter stamps the postcard in focus; one with more to say takes the
  // focus to its chips, and Enter on one ends the run.
  await expect(run.getByRole('heading', { name: /How did you find us\?$/ })).toBeFocused()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await expect(run.getByTestId('first-run-heard-friend')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(run.getByTestId('first-run-heard-from-writer')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(run).toBeHidden()
  expect(
    await page.evaluate(() => {
      const a = JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers
      const r = JSON.parse(localStorage.getItem('shiro.rhythm') ?? '{}').rhythm
      return [a?.name, a?.level, a?.writes, a?.ai, a?.heard, a?.heardFrom, r?.mode, r?.perWeek]
    }),
  ).toEqual(['Ines', 'some', ['fiction', 'nonfiction'], false, 'friend', 'group', 'weekly', 4])
})

test('no plan keeps no run: Home shows the week’s words, Settings the free rhythm', async ({
  page,
}) => {
  await page.goto('/#/')
  const run = page.getByTestId('first-run')
  await run.getByTestId('first-run-name').press('Enter')
  await run.getByTestId('first-run-level-first').click()
  // What they write may be left out: Skip drops what was ticked and goes on.
  await run.getByTestId('first-run-writes-fiction').click()
  await run.getByTestId('first-run-skip').click()
  await run.getByTestId('first-run-rhythm-free').click()
  // No sessions a week to ask: straight on.
  await expect(run.getByRole('heading', { name: /^How do you feel about AI/ })).toBeVisible()
  await run.getByTestId('first-run-ai-on').click()
  await run.getByTestId('first-run-defaults').click()
  await run.getByTestId('first-run-skip').click()
  await expect(run).toBeHidden()
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('shiro.rhythm') ?? '{}').rhythm?.mode,
    ),
  ).toBe('free')
  // Skipped: nothing kept for what they write, nor how they heard.
  expect(
    await page.evaluate(() => {
      const a = JSON.parse(localStorage.getItem('shiro.onboarding') ?? '{}').answers
      return [a?.writes, a?.heard]
    }),
  ).toEqual([undefined, undefined])
  await expect(page.getByTestId('home-today')).toContainText('words this week')
  await page.goto('/#/settings/rhythm')
  await expect(page.getByTestId('rhythm-free')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('rhythm-free-note')).toBeVisible()
  await expect(page.getByTestId('rhythm-forgive')).toHaveCount(0)
})
