import { expect, test, type Page } from '@playwright/test'
import { wholeProject } from './whole-project'
import { pickOption } from './select'
import { openPart } from './drawer'
import { selectLine, writeComment } from './clearText'

// Review (spec 6.23 and section 7): comments anchored to text in Write, Publish › Readers with
// reviewers' comments coming back to the passage, and one-click Send to Kindle through Cloud.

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
    window.open = () => null
  })
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const panel = (page: Page) => page.getByTestId('scene-page').or(page.getByTestId('project-drawer'))

/** Where comments show in Write: beside the text, or in a card under the passage. */
const beside = (page: Page) =>
  page.getByTestId('comment-margin').or(page.getByTestId('comment-pop'))

test('Comment opens a new comment beside the text, with the caret in it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(panel(page)).toHaveCount(0)
  await text(page).click()
  await page.keyboard.type('The lamp was lit.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()

  const box = beside(page)
    .getByRole('form', { name: 'New comment' })
    .getByRole('textbox', { name: 'Your comment' })
  await expect(box).toBeFocused()
  // It starts by asking Shiro: one Backspace makes it a plain note.
  await expect(box).toHaveText('@Shiro')
  await page.keyboard.press('Backspace')
  await expect(box).toHaveText('')
  await page.keyboard.type('Too quiet here')
  await expect(box).toHaveText('Too quiet here')
  // The panel stays as it was: the comment is written where the passage is.
  await expect(panel(page)).toHaveCount(0)
  // Escape gives up the comment and goes back to the text.
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(text(page)).toBeFocused()
})

test('a new comment starts as the last was left: without @Shiro once taken out, with it once put back', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('The lamp was lit.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  const draft = beside(page).getByRole('form', { name: 'New comment' })
  const box = draft.getByRole('textbox', { name: 'Your comment' })
  await expect(box).toHaveText('@Shiro')
  // Drawn as the comment it becomes: the writer's name over the words.
  await expect(draft).toContainText('Me')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('Note to self')
  await page.keyboard.press('Enter')
  await expect(text(page).locator('.comment-mark')).toHaveText('The lamp was lit.')

  await text(page).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('The tide was out.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  await expect(box).toBeFocused()
  await expect(box).toHaveText('')

  // The drawer's button counts the open comments in the comment bubble the margin shows.
  await page.keyboard.type('Second')
  await page.keyboard.press('Enter')
  const count = page.getByTestId('scene-page-toggle').getByTestId('comments-count')
  await expect(count).toHaveText('2')
  await expect(count.locator('svg')).toHaveCount(1)
  const at = (await page.getByTestId('scene-page-toggle').boundingBox())!
  await page.screenshot({
    path: 'test-results/comments/en-paper-4-count.png',
    clip: { x: at.x - 60, y: at.y - 16, width: at.width + 80, height: at.height + 32 },
  })
})

test('Comment on words at the foot of the window brings the new comment into sight', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  for (let i = 1; i <= 14; i++) {
    await page.keyboard.type(`Line ${i}, long enough to wrap once over the width of the page here.`)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.type('The wind was from the south-west tonight.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()

  // The box opens under the passage, below the edge, unless it is scrolled to.
  const draft = beside(page).getByRole('form', { name: 'New comment' })
  await expect(draft.getByRole('textbox', { name: 'Your comment' })).toBeFocused()
  await expect(draft.getByRole('button', { name: 'Add' })).toBeInViewport({ ratio: 1 })
})

test('in the whole book, Comment works in the first scene too', async ({ page }) => {
  // The view learnt the caret's scene only when it left the first one: Comment did nothing there.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book')
  const first = page.locator('.scene-text').first().locator('p').first()
  await first.click({ clickCount: 3 })
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  const draft = beside(page).getByRole('form', { name: 'New comment' })
  await expect(draft.getByRole('textbox', { name: 'Your comment' })).toBeFocused()
})

test('a comment on selected words is highlighted until it is resolved', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('The lamp was lit.')
  await expect(text(page)).toContainText('The lamp was lit.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()

  const draft = beside(page).getByRole('form', { name: 'New comment' })
  await writeComment(draft, 'Too quiet here')
  await draft.getByRole('button', { name: 'Add' }).click()
  await expect(text(page).locator('.comment-mark')).toHaveText('The lamp was lit.')

  // The panel lists it too, and the part's switcher says how many are open.
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'comments')
  const card = panel(page).getByRole('article', { name: 'Comment by Me' })
  await expect(card).toContainText('Too quiet here')
  await expect(card).toContainText('The lamp was lit.')
  await page.getByTestId('tool-name').click()
  await expect(page.locator('[data-switch="comments"]')).toContainText('1 open')
  await page.keyboard.press('Escape')

  await card.getByRole('button', { name: 'Resolve' }).click()
  await expect(text(page).locator('.comment-mark')).toHaveCount(0)
  await expect(panel(page).getByText('No open comments.')).toBeVisible()
  await panel(page).getByRole('button', { name: 'Resolved', exact: true }).click()
  await expect(panel(page).getByRole('article', { name: 'Comment by Me' })).toBeVisible()
})

test('with room beside the text, each thread sits level with its passage', async ({ page }) => {
  // Shiro's chat closed: the sheet has its margin.
  await page.addInitScript(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem('shiro.ui', JSON.stringify({ ...ui, shiroOpen: false }))
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('The lamp had been lit since four.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('From down below she heard a sound.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('She leaned out.')
  for (const [line, note] of [
    [0, 'Since when?'],
    [1, 'Too slow here.'],
  ] as const) {
    await text(page).locator('p').nth(line).click()
    await page.keyboard.press('End')
    await selectLine(page)
    await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
    const box = page.getByTestId('comment-margin').getByRole('textbox', { name: 'Your comment' })
    await expect(box).toBeFocused()
    await page.keyboard.type(note)
    await page.keyboard.press('Enter')
    // The caret goes back to the text once the note is in: a click before that is lost.
    await expect(box).toHaveCount(0)
    await expect(text(page)).toBeFocused()
  }
  await expect(panel(page)).toHaveCount(0)

  // The one just written is open; the other is a short note level with its line.
  const margin = page.getByTestId('comment-margin')
  const open = margin.getByRole('article', { name: 'Comment by Me' })
  await expect(open).toContainText('Too slow here.')
  const note = margin.getByTestId('margin-note')
  await expect(note).toHaveCount(1)
  await expect(note).toContainText('Since when?')
  const line = await text(page).locator('.comment-mark').first().boundingBox()
  const at = await note.boundingBox()
  expect(Math.abs(at!.y - line!.y)).toBeLessThan(6)

  // Opening it closes the other; Escape closes it and goes back to the text.
  await note.click()
  await expect(open).toContainText('Since when?')
  await expect(margin.getByTestId('margin-note')).toContainText('Too slow here.')
  await open.getByRole('button', { name: 'Reply' }).click()
  await expect(open.getByRole('textbox', { name: 'Reply' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(open.getByRole('textbox', { name: 'Reply' })).toHaveCount(0)
  await expect(open.getByRole('button', { name: 'Reply' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(margin.getByRole('article')).toHaveCount(0)
  await expect(margin.getByTestId('margin-note')).toHaveCount(2)
  await expect(text(page)).toBeFocused()
})

test('without room beside the text, a count marks the line and the thread opens under it', async ({
  page,
}) => {
  // Shiro's chat open beside the sheet: no room for notes.
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('The lamp was lit.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  const box = page.getByTestId('comment-pop').getByRole('textbox', { name: 'Your comment' })
  await expect(box).toBeFocused()
  // A note, not a question for Shiro.
  await page.keyboard.press('Backspace')
  await page.keyboard.type('Too quiet here')
  await page.keyboard.press('Enter')
  // Written: the card goes, the text has the caret, and the line has its count.
  await expect(page.getByTestId('comment-pop')).toHaveCount(0)
  await expect(text(page)).toBeFocused()
  const pin = page.getByRole('button', { name: '1 comment on this line' })
  await pin.click()
  const pop = page.getByTestId('comment-pop')
  await expect(pop.getByRole('article', { name: 'Comment by Me' })).toContainText('Too quiet here')
  // Clicking the highlighted words opens it as well; the close button puts it away.
  await pop.getByRole('button', { name: 'Close the comment' }).click()
  await expect(pop).toHaveCount(0)
  await text(page).locator('.comment-mark').first().click()
  await expect(page.getByTestId('comment-pop')).toBeVisible()
  await expect(panel(page)).toHaveCount(0)
})

test('a comment and a reply keep their bold and their lists, shown formatted in the thread', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('The lamp was lit.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()

  const box = page.getByTestId('comment-pop').getByRole('textbox', { name: 'Your comment' })
  await expect(box).toBeFocused()
  // A note, not a question for Shiro.
  await page.keyboard.press('Backspace')
  await page.keyboard.type('Too ')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.type('quiet')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.type(' here')
  // Enter adds it.
  await page.keyboard.press('Enter')

  await page.getByRole('button', { name: '1 comment on this line' }).click()
  const card = page.getByTestId('comment-pop').getByRole('article', { name: 'Comment by Me' })
  await expect(card.locator('strong')).toHaveText('quiet')
  await expect(card).toContainText('Too quiet here')
  await expect(card).not.toContainText('**')

  // In a reply, Shift+Enter starts the list's next item; Enter sends it.
  await card.getByRole('button', { name: 'Reply' }).click()
  const reply = card.getByRole('textbox', { name: 'Reply' })
  await reply.click()
  await reply.pressSequentially('- the lamp')
  await reply.press('Shift+Enter')
  await reply.pressSequentially('the ferry')
  await reply.press('Enter')
  await expect(card.locator('.reply li')).toHaveText(['the lamp', 'the ferry'])
})

const account = (kindle: string | null = null) => ({
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 120e6, limit: 50e9 },
  kindle,
  createdAt: '2026-10-28T00:00:00Z',
})

type Seen = { method: string; path: string; url: string; body: unknown; raw: Buffer | null }

/** Shiro Cloud's API for review links and Send to Kindle, answered in the test. */
async function cloud(page: Page) {
  const seen: Seen[] = []
  let polls = 0
  let kindle: string | null = null
  const links: Record<string, unknown>[] = []
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const url = new URL(r.url())
    const path = url.pathname
    const raw = r.postDataBuffer()
    let body: unknown
    try {
      body = r.postDataJSON()
    } catch {
      body = null
    }
    seen.push({ method: r.method(), path, url: r.url(), body, raw })
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(
        ++polls < 2
          ? { state: 'waiting' }
          : { state: 'done', token: 'tok', account: account(kindle) },
      )
    if (path === '/v1/me' && r.method() === 'PATCH') {
      const k = (body as { kindle: string }).kindle
      if (!/@kindle\.com$/.test(k)) return json({ code: 'kindle', message: 'Bad address' }, 400)
      kindle = k
      return json(account(kindle))
    }
    if (path === '/v1/me') return json(account(kindle))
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
      const b = body as { chapters: { id: string; title: string }[]; access: string }
      const link = {
        id: 'l1',
        project: 'sample',
        title: 'The Salt Flats',
        access: b.access,
        url: 'https://api.meetshiro.com/r/l1',
        chapters: b.chapters.map((c) => ({ id: c.id, title: c.title })),
        protected: true,
        expiresAt: null,
        createdAt: '2026-10-29T09:00:00Z',
        revokedAt: null,
        comments: 1,
        penName: null,
        kind: 'review',
        gets: 'whole',
        released: b.chapters.length,
        schedule: [],
        questions: [],
        open: true,
        updatedAt: null,
        readers: 0,
      }
      links.push(link)
      return json(link, 201)
    }
    if (path === '/v1/reviews') return json(links)
    if (path === '/v1/reviews/l1/comments')
      return json([
        {
          id: 'rc1',
          link: 'l1',
          scene: 'SAMPLE0101',
          paragraph: 1,
          quote: 'the way you’d wave at weather',
          text: 'I laughed out loud',
          reaction: 'funny',
          name: 'Ana',
          at: '2026-10-29T09:30:00Z',
        },
      ])
    if (path === '/v1/kindle') return json({ to: kindle })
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

test('a review link shares chosen chapters, and reviewers’ comments land on the passage', async ({
  page,
}) => {
  const seen = await cloud(page)
  await signIn(page)
  await page.goto('/#/p/sample/publish?section=feedback')
  const section = page.getByRole('region', { name: 'Feedback', exact: true })
  await expect(section.getByRole('checkbox', { name: 'Chapter 1' })).toBeChecked()
  await section.getByRole('checkbox', { name: 'Chapter 2' }).check()
  await section.getByRole('textbox', { name: 'Password (optional)' }).fill('harbour')
  await pickOption(section.getByRole('combobox', { name: 'Link ends' }), '7')
  await section.getByRole('button', { name: 'Create link' }).click()
  await expect(section.getByRole('status')).toContainText('https://api.meetshiro.com/r/l1')

  const sent = seen.find((s) => s.path === '/v1/reviews' && s.method === 'POST')!.body as {
    project: string
    password: string
    expiresAt: string
    chapters: { title: string; scenes: { id: string; blocks: { t: string }[] }[] }[]
  }
  expect(sent).toMatchObject({ project: 'sample', password: 'harbour', access: 'comment' })
  expect(sent.chapters.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2'])
  expect(sent.chapters[0]!.scenes[0]).toMatchObject({ id: 'SAMPLE0101' })
  expect(sent.chapters[0]!.scenes[0]!.blocks.length).toBeGreaterThan(1)
  expect(Date.parse(sent.expiresAt)).toBeGreaterThan(Date.now() + 6 * 86_400_000)
  await expect(section.getByTestId('review-link')).toContainText('1 comment')

  // The reviewer's comment is collected and shown on its passage.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await wholeProject(page)
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'comments')
  await panel(page).getByRole('button', { name: 'Check for reviewers’ comments' }).click()
  await expect(panel(page).getByRole('status')).toHaveText('1 new comment from reviewers.')
  const card = panel(page).getByRole('article', { name: 'Comment by Ana' })
  await expect(card).toContainText('I laughed out loud')
  await expect(card).toContainText('Funny')
  await expect(card).toContainText('reviewer')
  await expect(text(page).locator('.comment-mark')).toHaveText("the way you'd wave at weather")
})

test('Send to Kindle emails the Kindle ebook to the writer’s address', async ({ page }) => {
  const seen = await cloud(page)
  await signIn(page)
  await page.goto('/#/p/sample/publish?section=kdp')
  const kindle = page.getByTestId('kindle')
  await expect(kindle).toContainText('Once, add kindle@mails.meetshiro.com to the approved senders')
  const address = kindle.getByRole('textbox', { name: 'Send to Kindle address' })
  await address.fill('ines@gmail.com')
  await kindle.getByRole('button', { name: 'Save' }).click()
  await expect(kindle.getByRole('alert')).toContainText('ends in @kindle.com')
  await address.fill('ines_42@kindle.com')
  await kindle.getByRole('button', { name: 'Save' }).click()
  await expect(kindle).toContainText('Emails the Kindle ebook to ines_42@kindle.com.')
  await kindle.getByRole('button', { name: 'Send to Kindle' }).click()
  await expect(kindle.getByRole('status')).toContainText('Sent to ines_42@kindle.com.', {
    timeout: 20000,
  })
  const post = seen.find((s) => s.path === '/v1/kindle')!
  expect(new URL(post.url).searchParams.get('name')).toMatch(/\.epub$/)
  expect(post.raw!.subarray(0, 2).toString()).toBe('PK')
})
