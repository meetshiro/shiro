import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { pickOption } from './select'

// Shiro Decks in the app (docs/decks.md): the decks a writer holds stand on Home, open as a box,
// and their cards lead to each other. The deck here is made up: real decks are paid content and
// never live in this repository.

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

/** A card face: a small picture with the card's name, so each file has its own bytes. */
const files = new Map<string, Buffer>()
function face(label: string): string {
  const b = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 70 120"><rect width="70" height="120" fill="#28306a"/><text x="6" y="20" font-size="8" fill="#fff">${label}</text></svg>`,
  )
  const sha = createHash('sha256').update(b).digest('hex')
  files.set(sha, b)
  return sha
}
const card = (id: string, name: string, category: string, more: Record<string, unknown> = {}) => ({
  id,
  name,
  category,
  kind: 'technique',
  type: 'Technique',
  for: `For the problem ${name.toLowerCase()} solves.`,
  steps: ['Do the first thing.', 'Then the second.'],
  next: [],
  front: face(`${id} front`),
  reverse: face(`${id} back`),
  ...more,
})
const patron = { front: face('patron'), reverse: face('patron back') }
const pack = {
  id: 'story',
  sku: 'deck-story',
  version: 1,
  numeral: 'I',
  play: 'spine',
  colours: { ink: '#1d2552', night: '#141a3c', glow: '#6270be', deep: '#0c1028' },
  editions: {
    en: {
      title: 'The Test Deck',
      tagline: 'A deck for the tests.',
      patron: { name: 'A. Patron', years: '1802–1870' },
      box: patron.front,
      patronCard: patron,
      howCard: { front: face('how'), reverse: face('how back') },
      howTo: { name: 'The spine', steps: ['Lay an opening.', 'Fill the line.'] },
      categories: [
        { id: 'openings', name: 'Openings', hint: 'First light' },
        { id: 'engines', name: 'Engines', hint: 'Morning' },
        { id: 'endings', name: 'Endings', hint: 'Night' },
      ],
      cards: [
        card('T-01', 'The world before', 'openings', {
          kind: 'anchor',
          type: 'Spine anchor',
          anchor: 1,
          next: ['T-10', 'T-54'],
        }),
        card('T-02', 'The grand entrance', 'openings', { next: ['T-03'] }),
        card('T-03', 'The cold open', 'openings', { next: ['T-10'] }),
        card('T-10', 'The spark', 'engines', {
          kind: 'anchor',
          type: 'Spine anchor',
          anchor: 2,
          next: ['T-11'],
        }),
        card('T-11', 'The want', 'engines', { next: ['T-54'] }),
        card('T-54', 'The world after', 'endings', {
          kind: 'anchor',
          type: 'Spine anchor',
          anchor: 3,
          next: ['T-01'],
        }),
      ],
      total: 54,
    },
  },
  course: 'story',
}

/** The course that comes with the deck (docs/courses.md): its lessons stream, none filmed here. */
const poster = face('poster')
const course = {
  id: 'story',
  sku: 'course-story',
  version: 1,
  free: false,
  unlockedBy: ['deck-story'],
  deck: 'story',
  colours: { night: '#141a3c', deep: '#0c1028', glow: '#6270be' },
  editions: {
    en: {
      title: 'The Test Deck: the course',
      tagline: 'A course for the tests.',
      patron: { name: 'A. Patron', years: '1802–1870' },
      poster,
      trailer: { video: face('trailer'), seconds: 90 },
      lessons: [
        { id: 'meet', title: 'Meet A. Patron', summary: 'Who kept this deck.', minutes: 5 },
        { id: 'openings', title: 'The grand entrance', summary: '', minutes: 6, card: 'T-02' },
      ],
    },
  },
}
const prices = { usd: 1900, eur: 1900, gbp: 1600, cad: 2500, chf: 1900, aud: 2900 }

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

/** The same deck with its extras beside the line and What's wrong: two made-up recipes. */
const en = pack.editions.en
const withRecipes = {
  ...pack,
  editions: {
    en: {
      ...en,
      categories: [
        ...en.categories,
        { id: 'knots', name: 'Knots', hint: 'Between two cards', extra: true },
        { id: 'logbooks', name: 'Logbooks', hint: 'Laid in full', extra: true },
      ],
      cards: [
        ...en.cards,
        card('T-15', 'Your cycles', 'engines', {
          kind: 'template',
          type: 'Template',
          steps: ['First try, and how it fails', 'Second try, and how it fails worse'],
        }),
        card('T-61', 'Because of that', 'knots', {
          kind: 'knot',
          type: '',
          knot: 'The reef knot: each half holds the other.',
          asks: 'What has it set loose?',
          turned: true,
        }),
        card('T-67', 'A Test Story', 'logbooks', {
          kind: 'logbook',
          type: '',
          by: 'A Test Story, An Author, 1844',
          line: [
            { card: 'T-01', text: 'At nineteen, a ship to command.' },
            { card: 'T-02', text: 'He walks in late.' },
            { card: 'T-10', text: 'Arrested at his feast.' },
          ],
        }),
      ],
      recipes: [
        {
          id: 'it-drags',
          problem: 'It drags in the middle',
          cause: 'Nothing is at stake between the turns.',
          read: ['T-11', 'T-99'],
          worksheet: { rows: ['When must your hero be done?', 'What could you take away?'] },
          tonight: 'Put a deadline in the first chapter of your middle.',
          see: { card: 'T-67', rows: [2] },
          words: ['slow', 'boring'],
        },
        {
          id: 'no-hook',
          problem: 'My opening does not hook',
          cause: 'The first page promises nothing.',
          read: ['T-02'],
          worksheet: { rows: ['What does your first page promise?'] },
          tonight: 'Cut the first paragraph.',
          words: ['start'],
        },
      ],
    },
  },
}

async function cloud(page: Page, opts: { owned?: boolean; deck?: unknown } = {}) {
  const seen: string[] = []
  const state = {
    owned: opts.owned ?? true,
    polls: 0,
    progress: null as null | Record<string, unknown>,
    checkout: 0,
  }
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    seen.push(path)
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-12-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++state.polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account },
      )
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects') return json([])
    if (path === '/v1/me/decks') return json({ decks: state.owned ? [opts.deck ?? pack] : [] })
    if (path === '/v1/me/courses')
      return json({
        courses: [
          state.owned
            ? {
                course,
                held: 'unlocked',
                via: 'deck-story',
                prices,
                ...(state.progress ? { progress: state.progress } : {}),
              }
            : { course, held: null, prices },
        ],
      })
    if (path === '/v1/courses/files/' + poster)
      return route.fulfill({
        headers: CORS,
        body: files.get(poster)!,
        contentType: 'image/svg+xml',
      })
    if (/^\/v1\/courses\/files\/[0-9a-f]{64}\/stream$/.test(path))
      return json({
        url: 'https://api.meetshiro.com/v1/courses/stream/x?t=1',
        expiresAt: '2030-01-01T00:00:00Z',
      })
    if (path === '/v1/me/courses/story/progress') {
      const b = r.postDataJSON() as { lesson: string; at: number; done: boolean }
      state.progress = {
        lessons: { [b.lesson]: { at: b.at, done: b.done } },
        last: b.lesson,
        updatedAt: new Date().toISOString(),
      }
      return json({ progress: state.progress })
    }
    if (path === '/v1/courses/story/checkout') {
      state.checkout++
      return json({ url: 'https://checkout.stripe.test/1' })
    }
    if (path === '/v1/decks/redeem') {
      const { code } = r.postDataJSON() as { code: string }
      if (code !== 'ABCD-EFGH-JKLM') return json({ code: 'code', message: 'No such code' }, 404)
      state.owned = true
      return json({ deck: pack })
    }
    const f = /^\/v1\/decks\/files\/([0-9a-f]{64})$/.exec(path)
    if (f) {
      const b = files.get(f[1]!)
      if (!b || !state.owned || !r.headers()['authorization'])
        return json({ code: 'not_found' }, 404)
      return route.fulfill({ headers: CORS, body: b, contentType: 'application/octet-stream' })
    }
    if (r.method() === 'GET') return json([])
    return route.fulfill({ status: 204, headers: CORS })
  })
  return { seen, state }
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', {
    timeout: 10000,
  })
}

test('a deck held stands on Home, opens with its lid the first time, and its cards lead on', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await cloud(page)
  await signIn(page)
  await page.goto('/#/')
  const shelf = page.getByTestId('home-decks')
  await expect(shelf).toContainText('The Test Deck')
  await expect(shelf).toContainText('New')
  await expect(shelf).toContainText('54 cards · 11-minute course')

  await shelf.locator('[data-deck="story"]').click()
  const deck = page.getByTestId('deck-view')
  await expect(deck).toBeVisible()
  // The course comes out of the box on a ticket the first time; Later goes on to the cards.
  const ticket = page.getByTestId('deck-ticket')
  await expect(ticket).toContainText('2 lessons with A. Patron · 11 min')
  // A deck already held opens face up: only one just added with its code turns over.
  await expect(page.getByTestId('deck-opening-back')).toHaveCount(0)
  await ticket.getByRole('button', { name: 'Later' }).click()
  await expect(page.getByTestId('deck-opening')).toBeHidden()
  await expect(deck).toContainText('A. Patron, the patron')
  await expect(page.getByTestId('deck-spread')).toContainText('T-02 · The grand entrance')
  // Only 6 of the 54 are in this pack: the deck says so.
  await expect(deck).toContainText('6 of the 54 cards are painted so far')

  // One card, large: where it sends you, what leads to it, and the trail.
  await deck.locator('[data-card="T-01"]').click()
  const view = page.getByTestId('deck-card-view')
  await expect(view.getByTestId('next-cards')).toContainText('T-10 The spark')
  await expect(view.getByTestId('next-cards')).toContainText('T-54 The world after')
  await expect(view).toContainText('Comes from')
  await expect(view).toContainText('T-54 The world after')
  await page.keyboard.press('1')
  await expect(view.getByTestId('next-cards')).toContainText('T-11 The want')
  await expect(view).toContainText('T-03 The cold open')
  await expect(view.getByTestId('trail')).toHaveText(/T-01\s*›?\s*T-10/)
  await view.getByTestId('trail-back').click()
  await expect(view.getByTestId('next-cards')).toContainText('T-10 The spark')
  // A card of the trail is gone back to, like a browser's history: the trail stays as it was.
  await page.keyboard.press('Alt+ArrowRight')
  await expect(view.getByTestId('next-cards')).toContainText('T-11 The want')
  await view.getByTestId('trail').getByRole('button', { name: 'T-01' }).click()
  await expect(view.getByTestId('next-cards')).toContainText('T-10 The spark')
  await expect(view.getByTestId('trail')).toHaveText(/T-01\s*›?\s*T-10/)
  await page.keyboard.press('Escape')
  await expect(view).toBeHidden()

  // The course's lesson on a card it teaches plays over the card: Escape closes the lesson only.
  await deck.locator('[data-card="T-02"]').click()
  await expect(view.getByTestId('card-lesson')).toHaveText(/Lesson 2 teaches this card/)
  await page.keyboard.press('Escape')
  await deck.locator('[data-card="patron"]').click()
  await view.getByTestId('card-lesson').click()
  const lesson = page.getByTestId('course-player')
  await expect(lesson).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(lesson).toBeHidden()
  await expect(view).toBeVisible()
  await expect(view).toHaveAttribute('aria-label', 'A. Patron')
  await page.keyboard.press('Escape')
  await expect(view).toBeHidden()

  // The map shows the same links.
  await page.getByTestId('tab-map').click()
  await expect(page.getByTestId('deck-map')).toContainText('The spark')

  // The spine: anchors in place, a card laid between two of them, kept on this device.
  await page.getByTestId('tab-play').click()
  const line = page.getByTestId('spine-line')
  await expect(line).toContainText('T-01')
  // Gaps before the first card, between each two, and after the last.
  await expect(page.getByTestId('spine-gap')).toHaveCount(4)
  await page.getByTestId('spine-gap').nth(1).click()
  await page.getByTestId('spine-chooser').getByText('The grand entrance').click()
  await expect(line.locator('.code')).toHaveText(['T-01', 'T-02', 'T-10', 'T-54'])
  await page.reload()
  await expect(page.getByTestId('spine-line').locator('.code')).toHaveText([
    'T-01',
    'T-02',
    'T-10',
    'T-54',
  ])

  // Opened once, it is no longer new.
  await page.goto('/#/')
  await expect(page.getByTestId('home-decks')).not.toContainText('New')
})

test('a deck with recipes opens on What’s wrong, and a worksheet goes to a book’s Inbox', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await cloud(page, { deck: withRecipes })
  await signIn(page)
  await page.goto('/#/p/sample/write')
  await page.goto('/#/decks/story')
  await page.getByTestId('deck-ticket').getByRole('button', { name: 'Later' }).click()
  await expect(page.getByTestId('deck-opening')).toBeHidden()

  // The front door: the problems, in the writer's words, narrowed by Find it.
  const wrong = page.getByTestId('deck-wrong')
  await expect(page.getByTestId('tab-wrong')).toHaveAttribute('aria-pressed', 'true')
  await expect(wrong).toContainText('What’s wrong with your novel?')
  await expect(wrong.locator('[data-recipe]')).toHaveText([
    'It drags in the middle',
    'My opening does not hook',
  ])
  // Words no problem holds still find the cards, without saying nothing was found.
  await page.getByTestId('wrong-find').fill('grand entrance')
  await expect(wrong.locator('[data-card="T-02"]')).toBeVisible()
  await expect(wrong).not.toContainText('Nothing for')
  await page.getByTestId('wrong-find').fill('boring')
  await expect(wrong.locator('[data-recipe]')).toHaveText(['It drags in the middle'])
  await wrong.locator('[data-recipe="it-drags"]').click()

  // One sitting: the cards to read (one the deck lacks is left out), the questions, tonight.
  const recipe = page.getByTestId('deck-recipe')
  await expect(recipe).toContainText('Nothing is at stake between the turns.')
  await expect(recipe.locator('[data-card]')).toHaveCount(1)
  await expect(recipe).toContainText('Put a deadline in the first chapter of your middle.')
  const fields = recipe.getByTestId('deck-worksheet').locator('textarea')
  await fields.nth(0).fill('By the harvest.')
  await fields.nth(1).fill('Her boat.')
  await page.reload()
  await expect(page.getByTestId('deck-recipe').locator('textarea').nth(0)).toHaveValue(
    'By the harvest.',
  )
  await pickOption(page.getByTestId('sheet-to'), 'sample')
  await page.getByTestId('sheet-save').click()
  await expect(page.getByTestId('sheet-saved')).toContainText('Saved to')

  // See it done: the logbook opens on its line, the row named marked; a row opens its card.
  await page.getByTestId('recipe-see').click()
  const view = page.getByTestId('deck-card-view')
  const log = view.getByTestId('log-line')
  await expect(log.locator('li')).toHaveCount(3)
  await expect(log.locator('li.marked')).toHaveCount(1)
  await expect(log.locator('li.marked')).toContainText('He walks in late.')
  await log.locator('[data-row="3"]').click()
  await expect(view).toHaveAttribute('aria-label', 'The spark')
  await page.keyboard.press('Escape')

  // The cards: the extras stand apart; a knot is shown turned; none is dealt on the line.
  await page.getByTestId('tab-cards').click()
  await expect(page.locator('[data-group="extras"]')).toContainText('Knots')
  await expect(page.locator('[data-group="cards"]')).not.toContainText('Knots')
  await page.locator('[data-pile="knots"]').click()
  await page.locator('[data-card="T-61"]').click()
  await expect(view.locator('.flipper.turned')).toBeVisible()
  await page.keyboard.press('Escape')

  // A template is filled in from its card; keys there type and press, never turn the card.
  await page.locator('[data-pile="engines"]').click()
  await page.locator('[data-card="T-15"]').click()
  await view.getByTestId('card-fill').click()
  await view.getByTestId('deck-worksheet').locator('textarea').first().fill('The straw house.')
  await view.getByTestId('sheet-save').focus()
  await page.keyboard.press('Space')
  await expect(view.getByTestId('sheet-saved')).toBeVisible()
  await expect(view.locator('.flipper.back')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // The worksheet is in the book's Inbox, titled by its problem.
  await page.goto('/#/inbox?from=/p/sample/write')
  await page
    .getByRole('navigation', { name: 'Inboxes' })
    .getByRole('button', { name: /Salt and Silence/ })
    .click()
  const saved = page.getByTestId('inbox-row').filter({ hasText: 'By the harvest.' })
  await expect(saved).toHaveCount(1)
  await expect(saved).toContainText('#story-deck')
  await saved.click()
  await expect(page.getByRole('article', { name: 'It drags in the middle' })).toBeVisible()
})

test('on the web the shelf fetches the box only, and never says it is downloading', async ({
  page,
}) => {
  // A browser tab cannot open offline, so the deck is not kept whole: its cards come down as they
  // show (the desktop and phone shells keep every face and the workbook).
  const { seen } = await cloud(page)
  await signIn(page)
  await page.goto('/#/')
  const shelf = page.getByTestId('home-decks')
  await expect(shelf).toContainText('54 cards · 11-minute course')
  await page.waitForTimeout(1500)
  await expect(shelf).not.toContainText('Downloading')
  expect(seen.filter((p) => p.startsWith('/v1/decks/files/'))).toEqual([
    '/v1/decks/files/' + patron.front,
  ])
})

test('no deck, no shelf; the code from the box adds one', async ({ page }) => {
  const { seen } = await cloud(page, { owned: false })
  await signIn(page)
  await page.goto('/#/')
  await expect(page.getByTestId('new')).toBeVisible()
  await expect(page.getByTestId('home-decks')).toHaveCount(0)
  // Nothing of a deck is asked for while the writer holds none.
  expect(seen.filter((p) => p.startsWith('/v1/decks/files/'))).toEqual([])

  await page.goto('/#/decks/add?code=WRONG-CODE-1')
  const form = page.getByTestId('deck-redeem')
  await form.getByRole('button', { name: 'Add the deck' }).click()
  await expect(form).toContainText('That code does not match a deck')
  await form.getByRole('textbox').fill('ABCD-EFGH-JKLM')
  await form.getByRole('button', { name: 'Add the deck' }).click()
  await expect(page.getByTestId('deck-view')).toBeVisible()
  // Just added: its box comes forward face down, its numeral on the back, and turns over.
  await expect(page.getByTestId('deck-opening-back')).toHaveText('I')
  await page.goto('/#/')
  await expect(page.getByTestId('home-decks')).toContainText('The Test Deck')
})

test('the spine is played on a 3D table: the hand, its search, named tables and undo', async ({
  page,
}) => {
  // Without a GPU the table takes a while to draw.
  test.slow()
  // The test browser draws without a graphics card, which gets the flat spine; the table is
  // asked for here.
  await page.addInitScript(() => {
    localStorage.setItem('shiro.decks.table3d', 'on')
    // Opened before: the box's opening is played in the first test.
    localStorage.setItem('shiro.decks.opened.u1', JSON.stringify(['story']))
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await cloud(page)
  await signIn(page)
  await page.goto('/#/decks/story?view=play')
  const table = page.getByTestId('deck-table')
  await expect(table).toBeVisible()
  const count = page.getByTestId('table-count')
  await expect(count).toHaveText('3 cards in hand')

  // The search narrows the hand; Enter lays the best match at the end of the line.
  await page.getByTestId('table-find').fill('grand')
  await expect(count).toHaveText('1 of 3')
  await page.getByTestId('table-find').press('Enter')
  await page.getByTestId('table-find').fill('')
  await expect(count).toHaveText('2 cards in hand')
  await page.reload()
  await expect(page.getByTestId('table-count')).toHaveText('2 cards in hand')

  // Undo takes the move back.
  await page.getByTestId('table-find').fill('want')
  await page.getByTestId('table-find').press('Enter')
  await page.getByTestId('table-find').fill('')
  await expect(count).toHaveText('One card in hand')
  await page.locator('.table-canvas').focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(count).toHaveText('2 cards in hand')

  // A second table starts again from the anchors; the first is kept.
  await page.getByTestId('table-menu').click()
  await page.getByRole('menuitem', { name: 'New table' }).click()
  await page.getByRole('textbox', { name: 'Table name' }).fill('Second draft')
  await page.getByRole('textbox', { name: 'Table name' }).press('Enter')
  await expect(page.getByTestId('table-menu')).toHaveText('Second draft')
  await expect(count).toHaveText('3 cards in hand')
  await page.getByTestId('table-menu').click()
  await page.getByRole('menuitemradio', { name: /First table/ }).click()
  await expect(count).toHaveText('2 cards in hand')
})

test('the course that comes with a deck: on Home, read like contents, played in the theatre', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { state } = await cloud(page)
  await signIn(page)
  await page.goto('/#/')
  const row = page.getByTestId('home-courses')
  await expect(row).toContainText('The Test Deck: the course')
  await expect(row).toContainText('11 min · 2 lessons')
  await row.locator('[data-course="story"]').click()

  const view = page.getByTestId('course-view')
  await expect(view).toContainText('Contents')
  await expect(view.getByTestId('course-held')).toHaveText('Yours with its deck')
  await expect(view.getByTestId('course-lessons')).toContainText('Meet A. Patron')
  await expect(view.getByTestId('course-lessons')).toContainText('The grand entrance')
  await view.getByTestId('course-continue').click()

  // The theatre: the lesson is not filmed yet, so it says so; the lessons run down the side.
  const player = page.getByTestId('course-player')
  await expect(player).toContainText('1. Meet A. Patron')
  await expect(player).toContainText('This lesson is being filmed')
  await player.getByRole('button', { name: /2\. The grand entrance/ }).click()
  await expect(page).toHaveURL(/lesson=openings/)
  await page.keyboard.press('Escape')
  await expect(player).toBeHidden()
  await expect(view).toBeVisible()
  expect(state.checkout).toBe(0)
})

test('a course not held shows its trailer, its locked lessons and the ways to make it yours', async ({
  page,
}) => {
  const { state } = await cloud(page, { owned: false })
  await signIn(page)
  await page.goto('/#/')
  // Nothing on Home until a course is the writer's.
  await expect(page.getByTestId('new')).toBeVisible()
  await expect(page.getByTestId('home-courses')).toHaveCount(0)

  await page.goto('/#/courses')
  const list = page.getByTestId('courses-view')
  await expect(list).toContainText('More courses')
  await list.locator('[data-course="story"]').click()
  const locked = page.getByTestId('course-locked')
  await expect(locked).toContainText('Comes with its deck')
  await expect(locked).toContainText('within 14 days')
  await expect(page.getByTestId('course-lessons').locator('button').first()).toBeDisabled()
  await expect(page.getByTestId('course-buy')).toContainText('19')

  await page.getByTestId('course-trailer').click()
  await expect(page.getByTestId('course-player')).toContainText('the trailer')
  await page.keyboard.press('Escape')
  await page.getByTestId('course-buy').click()
  await expect.poll(() => state.checkout).toBe(1)
  // The sheet that waits for Stripe is modal: the course is behind it until it closes. It opens
  // once the checkout has answered: an Escape before that would close nothing.
  await expect(page.getByTestId('checkout-sheet')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('checkout-sheet')).toBeHidden()
  await expect(locked.getByRole('link', { name: 'Add the code from your deck' })).toBeVisible()
})
