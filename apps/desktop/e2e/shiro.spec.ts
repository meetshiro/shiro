import { expect, test, type Locator, type Page, type Route } from '@playwright/test'
import { openPart } from './drawer'

// Shiro against a model server on this computer (an Ollama stand-in): the panel, Manual
// proposals in the text, Auto with Undo, rewind, locks, and nothing leaving the device.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

type Body = {
  messages: { role: string; content: unknown }[]
  response_format?: { json_schema?: { name?: string } }
}

function sse(text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model: MODEL,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  const parts = text.match(/[\s\S]{1,24}/g) ?? ['']
  return `${parts.map((p) => chunk({ content: p })).join('')}${chunk({}, 'stop')}data: [DONE]\n\n`
}

/** Routes the Ollama port to `reply`, which gets the request body and returns the model's text. */
async function mockModel(page: Page, reply: (b: Body) => string, calls: Body[] = []) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    // The panel's suggested questions and the conversation's title are their own small calls.
    if (
      /might ask their writing assistant next|You name conversations|pick up their book/.test(
        JSON.stringify(body),
      )
    )
      return r.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: sse(''),
      })
    calls.push(body)
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(reply(body)),
    })
  })
}

function seed(page: Page, ai: object | null) {
  return page.addInitScript((ai) => {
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
      if (ai) localStorage.setItem('shiro.ai', JSON.stringify(ai))
      sessionStorage.setItem('seeded', '1')
    }
  }, ai)
}
const withModel = (mode = 'manual') =>
  ({
    setups: [
      {
        id: 'balanced',
        kind: 'balanced',
        chains: {},
        leads: {
          write: { route: 'local', provider: 'ollama', modelId: MODEL },
          ask: { route: 'local', provider: 'ollama', modelId: MODEL },
        },
      },
    ],
    mode,
  }) as const

const panel = (page: Page) => page.getByRole('complementary', { name: 'Shiro' })
const box = (page: Page) => panel(page).getByRole('textbox', { name: /^Ask Shiro/ })
const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const lastText = (b: Body) => {
  const m = b.messages[b.messages.length - 1]!.content
  return typeof m === 'string' ? m : JSON.stringify(m)
}

test('without a model, what the writer wrote and attached stays in the box', async ({ page }) => {
  await seed(page, null)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/p/sample/write')
  await panel(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'ferry-notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('notes'),
    })
  await expect(panel(page)).toContainText('ferry-notes.txt')
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Choose a model to talk to Shiro.')
  await expect(box(page)).toHaveValue('Who is Rousse?')
  await expect(panel(page)).toContainText('ferry-notes.txt')
})

test('without a model, Shiro says where to choose one', async ({ page }) => {
  await seed(page, null)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/p/sample/write')
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Choose a model to talk to Shiro.')
  await panel(page).getByRole('button', { name: 'Open Models' }).click()
  await expect(page).toHaveURL(/settings\/tasks/)
  await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible()
  // Providers, first in the list, leads to what is missing.
  await page.getByRole('link', { name: 'Providers', exact: true }).click()
  await page.getByTestId('provider-tab-keys').click()
  await expect(page).toHaveURL(/settings\/keys/)
})

test('a local model answers, and nothing leaves the computer', async ({ page }) => {
  await seed(page, null)
  const outside: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:')
      outside.push(r.url())
  })
  const calls: Body[] = []
  await mockModel(
    page,
    () =>
      JSON.stringify({
        answer: 'Rousse runs the ferry. He waved Mara off from the wheelhouse.',
        action: 'none',
        instruction: '',
      }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  // Pick the model found on this computer from the composer's model menu.
  await panel(page).getByTestId('model').click()
  await page.getByRole('menuitem', { name: /Gemma 4 26B/ }).click()
  await expect(panel(page).getByTestId('model')).toHaveText(/Gemma 4 26B/)
  // The menu stays open on a pick; Esc closes it.
  await expect(page.getByRole('menuitem', { name: /Gemma 4 26B/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel(page).getByTestId('sees')).toHaveText('Salt Flats')
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Rousse runs the ferry.')
  await expect(panel(page).locator('.bubble')).toHaveText('Who is Rousse?')
  await expect(panel(page).locator('.divider')).toContainText('Salt Flats')
  // The scene went with the message; the reply was forced into the chat schema.
  expect(lastText(calls[0]!)).toContain('The flats ran white')
  expect(calls[0]!.response_format?.json_schema?.name).toBeTruthy()
  // The conversation is kept and listed.
  await panel(page).getByRole('button', { name: 'Who is Rousse?' }).click()
  await expect(page.getByRole('menuitem', { name: /Who is Rousse\?/ })).toBeVisible()
  await page.keyboard.press('Escape')
  expect(outside).toEqual([])
})

test('a sent message shows at once, with the ensō above the box until the reply comes', async ({
  page,
}) => {
  await seed(page, withModel())
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    await held
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(
        JSON.stringify({ answer: 'Rousse runs the ferry.', action: 'none', instruction: '' }),
      ),
    })
  })
  await page.goto('/#/p/sample/write')
  await expect(panel(page)).toContainText('Ask Shiro about what you see')
  // The season's picture fills the empty chat above its words, and adds no scrolling.
  const season = panel(page).getByTestId('shiro-season')
  await expect(season).toBeVisible()
  await expect(season.locator('.heron')).toBeVisible()
  expect(
    await panel(page)
      .locator('.conversation')
      .evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth),
  ).toBe(true)
  // Its snow rests while the writer is elsewhere and falls while they are in the panel.
  const fall = season.locator('.season-fall')
  await page.mouse.move(200, 400)
  await expect(fall).toHaveCSS('animation-play-state', 'paused')
  await panel(page).hover()
  await expect(fall).toHaveCSS('animation-play-state', 'running')
  // No ensō in the header at rest.
  await expect(panel(page).locator('.head .art')).toHaveCount(0)
  await expect(panel(page).getByTestId('shiro-busy')).toHaveCount(0)
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page).locator('.bubble')).toHaveText('Who is Rousse?')
  await expect(panel(page)).not.toContainText('Ask Shiro about what you see')
  await expect(season).toHaveCount(0)
  await expect(panel(page).getByTestId('shiro-busy')).toBeVisible()
  // The ensō is the only visible sign; the words are left for screen readers.
  await expect(panel(page).locator('.sr-only[role="status"]')).toHaveText('Shiro is thinking')
  release()
  await expect(panel(page)).toContainText('Rousse runs the ferry.')
  await expect(panel(page).getByTestId('shiro-busy')).toHaveCount(0)
  await expect(panel(page).locator('.bubble')).toHaveCount(1)
})

test('back in a project, the chat starts a new one, and Resume brings the latest back', async ({
  page,
}) => {
  await seed(page, withModel())
  await mockModel(page, () => JSON.stringify({ answer: 'Noted.', action: 'none', instruction: '' }))
  await page.goto('/#/p/sample/write')
  await box(page).fill('Who runs the ferry?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Noted.')

  // Another project has none of its own: no Resume there.
  await page.goto('/#/p/low-water/write')
  await expect(panel(page)).not.toContainText('Who runs the ferry?')
  await expect(panel(page).getByTestId('shiro-resume')).toHaveCount(0)
  // Back in the first, a new chat, with the last one a click away.
  await page.goto('/#/p/sample/write')
  await expect(panel(page)).not.toContainText('Noted.')
  await expect(panel(page)).toContainText('Ask Shiro about what you see')
  await panel(page).getByTestId('shiro-resume').click()
  await expect(panel(page)).toContainText('Who runs the ferry?')
  await expect(panel(page)).toContainText('Noted.')

  // New conversation still starts an empty one; Resume names the chat it would bring back.
  await panel(page).getByRole('button', { name: 'New conversation' }).click()
  await expect(panel(page).locator('.bubble')).toHaveCount(0)
  await expect(panel(page).getByTestId('shiro-resume')).toContainText('Who runs the ferry?')
})

test('the resumed conversation opens scrolled to its latest message', async ({ page }) => {
  await seed(page, withModel())
  const long = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of a long answer.`).join('\n\n')
  await mockModel(page, () => JSON.stringify({ answer: long, action: 'none', instruction: '' }))
  await page.goto('/#/p/sample/write')
  await box(page).fill('Tell me everything about the ferry.')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Line 40 of a long answer.')

  const atBottom = () =>
    panel(page)
      .locator('.conversation')
      .evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 2)
  // Resumed, from another project, the chat lands on the latest message.
  await page.goto('/#/p/low-water/write')
  await expect(panel(page)).not.toContainText('Line 40')
  await page.goto('/#/p/sample/write')
  await panel(page).getByTestId('shiro-resume').click()
  await expect(panel(page)).toContainText('Line 40 of a long answer.')
  await expect.poll(atBottom).toBe(true)
})

test('closed, the chat is a seal that opens the panel', async ({ page }) => {
  await seed(page, withModel())
  await page.goto('/#/p/sample/write')
  await panel(page)
    .getByRole('button', { name: /^Hide Shiro/ })
    .click()
  await expect(panel(page)).toHaveCount(0)

  const seal = page.getByTestId('shiro-toggle')
  await expect(seal).toHaveAccessibleName('Ask Shiro')
  await seal.click()
  // No line in between: the panel opens with the cursor in its message box.
  await expect(panel(page)).toBeVisible()
  await expect(seal).toHaveCount(0)
  await expect(box(page)).toBeFocused()
})

test('the closed seal sits in the window corner, over an open drawer', async ({ page }) => {
  await seed(page, withModel())
  await page.goto('/#/p/sample/write')
  await panel(page)
    .getByRole('button', { name: /^Hide Shiro/ })
    .click()
  const seal = page.getByTestId('shiro-toggle')
  const toggle = page.getByTestId('scene-page-toggle')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const sheet = (await page.locator('section.sheet').boundingBox())!
  const box = (await seal.boundingBox())!
  // Bottom right of the whole sheet, drawer included: 20px from both edges.
  expect(Math.round(sheet.x + sheet.width - (box.x + box.width))).toBe(20)
  expect(Math.round(sheet.y + sheet.height - (box.y + box.height))).toBe(20)
  // And it still opens the panel from there.
  await seal.click()
  await expect(panel(page)).toBeVisible()
})

test('the line that says what Shiro sees hides the view, and then none of it is sent', async ({
  page,
}) => {
  const calls: Body[] = []
  await seed(page, withModel())
  await mockModel(
    page,
    () => JSON.stringify({ answer: 'Noted.', action: 'none', instruction: '' }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  const line = panel(page).getByTestId('sees-toggle')
  await expect(line).toContainText('Sees Salt Flats')
  // One click hides the view from Shiro: no menu in between.
  await line.click()
  await expect(panel(page).getByTestId('sees')).toHaveText('nothing')
  await expect(line).toHaveAttribute('aria-pressed', 'true')
  await expect(line).toHaveAttribute('title', /Hidden from Shiro: only what you add with @ is sent/)
  await box(page).fill('What do you think?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Noted.')
  expect(lastText(calls[0]!)).not.toContain('The flats ran white')

  await line.click()
  await expect(panel(page).getByTestId('sees')).toHaveText('Salt Flats')
})

test('Ask Shiro on a selection quotes it above the box, and the quote goes with the message', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(
    page,
    () => JSON.stringify({ answer: 'It lands.', action: 'none', instruction: '' }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  const para = text(page).locator('p', { hasText: 'Rousse raised one hand' })
  await para.click({ clickCount: 3 })
  const bar = page.getByRole('toolbar', { name: 'Shiro' })
  await bar.getByRole('button', { name: 'Ask Shiro' }).click()

  // The selection sits above the box as a quote, from its scene; the caret waits in the box.
  const quotes = panel(page).getByTestId('composer-quotes')
  await expect(quotes).toContainText('Rousse raised one hand')
  await expect(quotes).toContainText('From Salt Flats')
  await expect(box(page)).toBeFocused()

  // Taken off, it goes nowhere; asked again, it comes back.
  await quotes.getByRole('button', { name: 'Remove this quote' }).click()
  await expect(quotes).toBeHidden()
  await text(page).locator('p', { hasText: 'The flats ran white' }).click()
  // The bar floats over the text, where the selection is: a click goes to it where it stands,
  // without scrolling the page to it first (which, with the panel open, moves the text under it).
  // The click on the other paragraph can settle (caret, drawer follow) after the triple click and
  // take the selection away, so select again until the bar is there to take the click.
  await expect(async () => {
    await para.click({ clickCount: 3 })
    await bar
      .getByRole('button', { name: 'Ask Shiro' })
      .dispatchEvent('click', {}, { timeout: 2_000 })
    await expect(quotes).toContainText('Rousse raised one hand', { timeout: 2_000 })
  }).toPass({ timeout: 20_000 })

  // Escape in the box takes the quote off too, and leaves the panel open.
  await box(page).press('Escape')
  await expect(quotes).toBeHidden()
  await expect(box(page)).toBeVisible()
  await text(page).locator('p', { hasText: 'The flats ran white' }).click()
  await expect(async () => {
    await para.click({ clickCount: 3 })
    await bar
      .getByRole('button', { name: 'Ask Shiro' })
      .dispatchEvent('click', {}, { timeout: 2_000 })
    await expect(quotes).toContainText('Rousse raised one hand', { timeout: 2_000 })
  }).toPass({ timeout: 20_000 })

  await box(page).fill('Is this too quiet?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('It lands.')
  await expect(quotes).toBeHidden()
  await expect(panel(page).getByTestId('sent-quotes')).toContainText('Rousse raised one hand')
  // The model gets the passage as a quote ahead of the question, once.
  const sent = lastText(calls[0]!)
  expect(sent).toContain('The writer quotes this passage from')
  expect(sent.indexOf('Rousse raised one hand')).toBeLessThan(sent.indexOf('Is this too quiet?'))
  expect(sent).not.toContain('Selected text:')
})

test('Rewrite reads in place, the original a key away, and Keep lands it as the writer’s edit', async ({
  page,
}) => {
  await seed(page, withModel())
  await mockModel(page, () => 'Rousse lifted a hand from the wheel, as if waving at weather.')
  await page.goto('/#/p/sample/write')
  const para = text(page).locator('p', { hasText: 'Rousse raised one hand' })
  await para.click({ clickCount: 3 })
  const bar = page.getByRole('toolbar', { name: 'Shiro' })
  await expect(bar).toBeVisible()
  // Rewrite is on the selection bar, beside Ask Shiro.
  await bar.getByTestId('selection-rewrite').click()

  // The box asks for the writer's words first; the quick rewrites are chips under them.
  const box = page.getByRole('dialog', { name: 'Rewrite with Shiro' })
  await expect(box.getByRole('textbox', { name: 'Tell Shiro how to rewrite it…' })).toBeFocused()
  await expect(box.getByTestId('rewrite-chip')).toHaveText([
    'Tighten',
    'More vivid',
    'Shorten',
    'Darker',
  ])
  await box.getByRole('button', { name: 'Tighten' }).click()

  // In the text: the new words in the passage's place; the passage itself out of sight.
  await expect(text(page).locator('.ai-new.ai-in-place')).toContainText('Rousse lifted a hand')
  await expect(text(page).locator('.ai-old.ai-in-place').last()).toBeHidden()
  await expect(panel(page).locator('.changes')).toHaveCount(0)
  // Holding ⌥ shows the original instead.
  await page.keyboard.down('Alt')
  await expect(text(page).locator('.ai-old.ai-in-place').last()).toBeVisible()
  await expect(text(page).locator('.ai-new.ai-in-place')).toBeHidden()
  await page.keyboard.up('Alt')
  await expect(text(page).locator('.ai-new.ai-in-place')).toBeVisible()

  await page
    .getByRole('dialog', { name: 'Shiro’s rewrite' })
    .getByRole('button', { name: 'Keep', exact: true })
    .click()
  await expect(text(page)).toContainText('Rousse lifted a hand from the wheel')
  await expect(text(page)).not.toContainText('Rousse raised one hand')
  await expect(text(page).locator('.ai-mark.ai-kept').last()).toContainText('lifted a hand')
  // Kept, with Undo: the passage comes back.
  const kept = page.getByTestId('notice').filter({ hasText: 'Kept' })
  await kept.getByRole('button', { name: 'Undo' }).click()
  await expect(text(page)).toContainText('Rousse raised one hand')
})

test('Write continues at the caret as ghost text that only adds, and Enter keeps it', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(
    page,
    () =>
      'She folded the letter smaller and kept walking toward the jetty, where the ferry already waited with its engine coughing in the cold, and the gulls lifted off the rail one by one as she came near.',
    calls,
  )
  await page.goto('/#/p/sample/write')
  const before = await text(page).innerText()
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('ControlOrMeta+j')
  const writeBar = page.getByRole('dialog', { name: 'Write with Shiro' })
  await expect(writeBar.getByRole('button', { name: 'Continue' })).toBeVisible()
  await writeBar.getByRole('textbox').fill('she leaves the letter behind')
  await writeBar.getByRole('textbox').press('Enter')

  // Ghost text: shown at the caret, not part of the text yet.
  await expect(text(page).locator('.ai-ghost')).toContainText('She folded the letter smaller')
  expect(lastText(calls[0]!)).toContain('she leaves the letter behind')
  const ghostBar = page.getByRole('toolbar', { name: 'Shiro’s text' })
  await expect(ghostBar.getByRole('button', { name: /Keep/ }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(text(page).locator('.ai-ghost')).toHaveCount(0)
  await expect(text(page)).toContainText('She folded the letter smaller')
  // Everything that was there is still there.
  for (const line of before.split('\n').filter((l) => l.trim()))
    await expect(text(page)).toContainText(line.trim())
  await expect(panel(page).locator('.changes')).toHaveCount(0)
})

test('a locked scene cannot be changed by the writer or by Shiro', async ({ page }) => {
  await seed(page, withModel())
  await mockModel(page, () => 'Never used.')
  await page.goto('/#/p/sample/write')
  await page.getByRole('textbox', { name: 'Scene title' }).hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'Lock', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Locked.' })).toBeVisible()
  await expect(text(page)).toHaveAttribute('contenteditable', 'false')
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(text(page)).toHaveAttribute('contenteditable', 'true')
})

test('Shiro suggests follow-ups and names the conversation; the writer renames it', async ({
  page,
}) => {
  await seed(page, withModel())
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = JSON.stringify(req.postDataJSON())
    const text = body.includes('might ask their writing assistant next')
      ? JSON.stringify({ starters: ['Why does Rousse wave like that', 'What is in the letter'] })
      : body.includes('You name conversations')
        ? 'The letter in her pocket'
        : JSON.stringify({ answer: 'Noted.', action: 'none', instruction: '' })
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(text),
    })
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  // Before the chat starts there are no follow-ups: the new chat's opening suggests, and it is off
  // by default on a local model.
  await expect(panel(page).getByTestId('shiro-suggestions')).toHaveCount(0)
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Noted.')
  // After the first message, the titles model names the conversation.
  const title = page.getByTestId('conversation-title')
  await expect(title).toHaveText('The letter in her pocket')
  // Once Shiro has answered, the suggestions model writes follow-ups; a click sends one.
  const starter = panel(page).getByRole('button', { name: 'What is in the letter' })
  await expect(starter).toBeVisible()
  await starter.click()
  await expect(panel(page).locator('.bubble')).toHaveCount(2)

  // A double-click renames it; Escape puts the name back, Enter keeps the new one.
  await title.dblclick()
  const input = page.getByTestId('conversation-title-input')
  await expect(input).toBeFocused()
  await input.fill('Not this')
  await input.press('Escape')
  await expect(title).toHaveText('The letter in her pocket')
  await title.dblclick()
  await page.getByTestId('conversation-title-input').fill('Rousse and Marta')
  await page.getByTestId('conversation-title-input').press('Enter')
  await expect(title).toHaveText('Rousse and Marta')

  // The list renames too, and the name stays with the conversation.
  await title.click()
  await page.getByRole('button', { name: 'Rename Rousse and Marta' }).click()
  await page.getByTestId('conversation-title-input').fill('The letter')
  await page.getByTestId('conversation-title-input').press('Enter')
  await expect(title).toHaveText('The letter')
  await panel(page).getByRole('button', { name: 'New conversation' }).click()
  await expect(title).toHaveText('New conversation')
  await title.click()
  await expect(page.getByRole('menuitem', { name: /^The letter/ })).toBeVisible()
})

test('the new chat opens on what Shiro suggests for the book; a suggestion only sends it', async ({
  page,
}) => {
  // On a local model the opening is off unless the writer turns it on.
  await seed(page, { ...withModel(), opening: true })
  const calls: Body[] = []
  const openings: string[] = []
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    const asked = JSON.stringify(body)
    let text = ''
    if (/pick up their book/.test(asked)) {
      openings.push(asked)
      text = JSON.stringify({
        phase: 'drafting',
        headline: 'The ferry is still waiting.',
        suggestions: [
          { text: 'Is the middle too long', why: 'Three chapters drafted', about: 'book' },
          { text: 'Who should Rousse meet next', why: 'Book two', about: 'book' },
          { text: 'Read the comments from Léa', why: 'Not in the summary', about: 'comments' },
        ],
      })
    } else if (!/might ask their writing assistant next|You name conversations/.test(asked)) {
      calls.push(body)
      text = JSON.stringify({ answer: 'Noted.', action: 'none', instruction: '' })
    }
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(text),
    })
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(panel(page).getByTestId('shiro-headline')).toHaveText('The ferry is still waiting.')
  const opening = panel(page).getByTestId('shiro-opening')
  // Only what the summary names is offered: the comments it never saw are dropped.
  await expect(opening.getByRole('button')).toHaveCount(2)
  // The opening read the outline, never the text.
  expect(openings).toHaveLength(1)
  expect(openings[0]).not.toContain('The ferry smelled of tar')
  await opening.getByRole('button', { name: /Is the middle too long/ }).click()
  await expect(panel(page).locator('.bubble')).toHaveText('Is the middle too long')
  await expect(panel(page)).toContainText('Noted.')
  expect(lastText(calls[0]!)).toContain('Is the middle too long')
  await expect(panel(page).getByTestId('shiro-headline')).toHaveCount(0)
})

test('the writer hides the suggestions, a notice says where, and Settings brings them back', async ({
  page,
}) => {
  await seed(page, withModel())
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const asked = JSON.stringify(req.postDataJSON())
    // Follow-ups come once Shiro has answered; before that the new chat's opening suggests.
    const text = /might ask their writing assistant next/.test(asked)
      ? JSON.stringify({ starters: ['Why does Rousse wave like that', 'What is in the letter'] })
      : /You name conversations/.test(asked)
        ? ''
        : JSON.stringify({ answer: 'Rousse runs the ferry.', action: 'none', instruction: '' })
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(text),
    })
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Rousse runs the ferry.')
  const suggestions = panel(page).getByTestId('shiro-suggestions')
  await expect(suggestions.getByRole('button', { name: 'What is in the letter' })).toBeVisible()
  await suggestions.hover()
  await panel(page).getByRole('button', { name: 'Hide suggestions' }).click()
  await expect(suggestions).toHaveCount(0)
  const notice = page.getByTestId('notice')
  await expect(notice).toContainText('Suggestions')
  await expect(notice).toContainText('Settings › Models brings them back')
  await expect(notice.getByRole('button', { name: 'Undo' })).toHaveCount(0)

  // Settings › Models › Suggestions is switched off, and so is the new chat's opening, which Hide
  // turned off too. Suggestions turns back on.
  await page.goto('/#/settings/tasks')
  const row = page.locator('[data-action="shiro/suggestions"]').getByRole('switch')
  await expect(row).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('[data-action="shiro/opening"]').getByRole('switch')).toHaveAttribute(
    'aria-checked',
    'false',
  )
  await row.click()
  await expect(row).toHaveAttribute('aria-checked', 'true')
  // Back in the same project, the chat goes on, with its follow-ups.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(suggestions).toBeVisible()
})

test('what Shiro sees: never hides a scene, always sends it with every message', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(
    page,
    () => JSON.stringify({ answer: 'Noted.', action: 'none', instruction: '' }),
    calls,
  )
  // Never: Write says so, with a way back.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('textbox', { name: 'Scene title' }).hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('shiro-sees').click()
  await page.getByRole('menuitemradio', { name: 'Never' }).click()
  const note = page.getByTestId('hidden-note')
  await expect(note).toContainText('Hidden from Shiro.')
  await note.getByRole('button', { name: 'Let Shiro read' }).click()
  await expect(note).toHaveCount(0)

  // Always, from the Board: the card shows it, and the scene goes with every message.
  await page.goto('/#/p/sample/board')
  await page.getByRole('button', { name: 'Options for The Ferry' }).click()
  await page.getByTestId('shiro-sees').click()
  await page.getByRole('menuitemradio', { name: 'Always' }).click()
  await expect(page.locator('[data-sees="always"]').first()).toBeVisible()
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await box(page).fill('What happened on the ferry?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Noted.')
  expect(lastText(calls[0]!)).toContain('always see these')
  expect(lastText(calls[0]!)).toContain('The ferry smelled of tar')
})

test('slash commands and @ mentions in the message box', async ({ page }) => {
  await seed(page, withModel())
  await mockModel(page, (b) =>
    b.response_format?.json_schema?.name === 'brainstorm'
      ? JSON.stringify({
          ideas: [
            { title: 'A storm', text: 'The ferry turns back.' },
            { title: 'A letter', text: 'Rousse reads it first.' },
          ],
        })
      : JSON.stringify({ answer: 'Two ideas.', action: 'brainstorm', instruction: '' }),
  )
  await page.goto('/#/p/sample/write')
  // `/` lists commands only: skills have `#`, and what Shiro reads has `@`.
  await box(page).fill('/')
  await expect(panel(page).getByRole('listbox', { name: 'Commands' })).toBeVisible()
  await expect(panel(page).getByRole('option', { name: /15-beat sheet/ })).toHaveCount(0)
  // The arrows keep the highlighted skill in view: up from the first goes to the last.
  await box(page).fill('#')
  const list = panel(page).getByRole('listbox', { name: 'Skills' })
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await box(page).press('ArrowUp')
  await expect(list.locator('[aria-selected="true"]')).toBeInViewport()
  await expect(list.getByRole('option').last()).toHaveAttribute('aria-selected', 'true')
  await box(page).press('ArrowDown')
  await expect(list.getByRole('option').first()).toBeInViewport()

  await box(page).fill('/bra')
  await expect(panel(page).getByRole('option', { name: /\/brainstorm/ })).toBeVisible()
  await box(page).press('Tab')
  await expect(box(page)).toHaveValue('/brainstorm ')
  // A mention stays in the text, drawn as a tag, and pins what it names.
  await box(page).pressSequentially('@Rou')
  await expect(
    panel(page)
      .getByRole('option', { name: /Rousse/ })
      .first(),
  ).toBeVisible()
  await box(page).press('Enter')
  await expect(box(page)).toHaveValue('/brainstorm @Rousse ')
  await expect(panel(page).getByTestId('mention-tag')).toHaveText('@Rousse')
  await expect(panel(page).getByRole('button', { name: /^Remove Rousse/ })).toHaveCount(0)
  await expect(panel(page).getByTestId('sees')).toHaveText('Salt Flats + 1 more')
  // Backspace after the tag takes it whole, and its pin with it.
  await box(page).press('Backspace')
  await box(page).press('Backspace')
  await expect(box(page)).toHaveValue('/brainstorm ')
  await expect(panel(page).getByTestId('sees')).toHaveText('Salt Flats')
  await box(page).pressSequentially('@Rou')
  await box(page).press('Enter')
  await expect(panel(page).getByTestId('mention-tag')).toHaveText('@Rousse')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('A storm')
  await expect(panel(page)).toContainText('Rousse reads it first.')
})

test('keys and model per task in Settings', async ({ page }) => {
  await seed(page, null)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.route('https://openrouter.ai/api/v1/key', (r) =>
    r.fulfill({
      headers: CORS,
      status: r.request().headers().authorization === 'Bearer sk-or-test' ? 200 : 401,
      json: { data: {} },
    }),
  )
  await page.route('https://openrouter.ai/api/v1/models', (r) =>
    r.fulfill({
      headers: CORS,
      json: { data: [{ id: 'anthropic/claude-sonnet-5-5', name: 'Claude Sonnet 5.5' }] },
    }),
  )
  await page.goto('/#/settings/keys')
  await expect(page.getByText('Keys stay in this tab')).toBeVisible()
  const row = page.locator('[data-provider="openrouter"]')
  await row.getByRole('button', { name: 'Add key' }).click()
  await row.getByLabel('OpenRouter API key').fill('sk-or-test')
  await row.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('key-menu-openrouter')).toHaveAttribute('aria-label', /^Connected/)
  await expect(row.getByRole('switch', { name: 'Claude Sonnet 5.5' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  // The key is not in local storage.
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('sk-or-test')

  await page.goto('/#/settings/tasks')
  // The chain is built from the key: Write and Ask lead with it.
  await expect(page.getByTestId('category-model-write')).toContainText('Claude Sonnet 5.5')
  await expect(page.getByTestId('category-model-ask')).toContainText('Claude Sonnet 5.5')
  await expect(page.getByTestId('action-model-translate')).toBeVisible()
  await expect(page.getByTestId('action-model-chat')).toBeVisible()
})

test('the skills menu shows skills by name, grouped by kind', async ({ page }) => {
  await seed(page, null)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/p/sample/write')
  await panel(page).getByRole('button', { name: 'Skills' }).click()
  const menu = page.getByRole('menu')
  await expect(menu.getByText('Craft', { exact: true })).toBeVisible()
  await expect(menu.getByText('save-the-cat', { exact: true })).toHaveCount(0)
  // Shiro's structures are craft skills too (docs/structures).
  await menu.getByRole('menuitemcheckbox', { name: /^15-beat sheet/ }).click()
  await page.keyboard.press('Escape')
  // A skill on shows as a dot with its initials in the toolbar.
  const dots = panel(page).getByTestId('skill-dots')
  await expect(dots).toHaveAttribute('aria-label', 'Skills: 15-beat sheet')
  await expect(dots).toContainText('1B')
})

test('# turns a skill on from the message box, and leaves other hashes as text', async ({
  page,
}) => {
  await seed(page, null)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await page.goto('/#/p/sample/write')
  const dots = panel(page).getByTestId('skill-dots')
  await expect(dots).toHaveAttribute('aria-label', 'Skills')

  await box(page).fill('Check the beats #save')
  const list = panel(page).getByRole('listbox', { name: 'Skills' })
  await expect(list.getByRole('option', { name: /15-beat sheet/ })).toBeVisible()
  await box(page).press('Enter')
  await expect(box(page)).toHaveValue('Check the beats ')
  await expect(dots).toHaveAttribute('aria-label', 'Skills: 15-beat sheet')
  // A skill already on says so, and picking it again turns it off.
  await box(page).pressSequentially('#save')
  await expect(list.getByRole('option', { name: /15-beat sheet/ })).toContainText('On')
  await box(page).press('Tab')
  await expect(dots).toHaveAttribute('aria-label', 'Skills')

  // No skill by that name: the menu says so, and Escape leaves the word as text.
  await box(page).fill('Try a #zzzz')
  await expect(panel(page).getByText('No skill called “zzzz” in this project.')).toBeVisible()
  await box(page).press('Escape')
  await expect(panel(page).getByText('No skill called “zzzz” in this project.')).toBeHidden()
  await expect(box(page)).toHaveValue('Try a #zzzz')
  // A number after # is never a skill.
  await box(page).fill('Move it to chapter #4')
  await expect(panel(page).getByRole('listbox')).toHaveCount(0)
})

test('Next scenes drafts empty scenes in the background; each draft waits as ghost text', async ({
  page,
}) => {
  await seed(page, withModel())
  await mockModel(
    page,
    () =>
      'The tide went out further than Mara had ever seen it, and the wreck rose from the sand like the ribs of something that had been waiting for her.',
  )
  await page.goto('/#/p/sample/write')
  await page.getByRole('link', { name: /What Joss Kept/ }).click()
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+j')
  const writeBar = page.getByRole('dialog', { name: 'Write with Shiro' })
  // Options are set from the keyboard: Next scenes is the last length.
  await writeBar.getByRole('spinbutton', { name: 'How much to write' }).press('End')

  // The bar turns into the list of scenes to draft.
  const pick = writeBar.getByRole('list', { name: 'Write the next scenes' })
  await expect(pick.getByRole('checkbox', { name: /Low Tide/ })).toBeChecked()
  await expect(pick.getByRole('checkbox', { name: /The Wreck/ })).toBeChecked()
  await writeBar.getByRole('button', { name: /Write 2 scenes/ }).click()
  await expect(page.getByRole('status').filter({ hasText: '2 of 2 drafts written' })).toBeVisible()

  // Nothing went into the text: the draft waits in its scene.
  await page.getByRole('link', { name: /Low Tide/ }).click()
  await expect(text(page).locator('.ai-ghost')).toContainText('The tide went out further')
  // Away from the draft, Enter is the text's own: the strip keeps it.
  await page
    .getByRole('toolbar', { name: 'Shiro’s text' })
    .getByRole('button', { name: /^Keep/ })
    .first()
    .click()
  await expect(text(page).locator('.ai-ghost')).toHaveCount(0)
  await expect(text(page)).toContainText('The tide went out further')
})

test('Review leaves Shiro’s comments on the text, and Shiro answers a reply in the thread', async ({
  page,
}) => {
  await seed(page, withModel())
  await mockModel(page, (b) =>
    b.response_format?.json_schema?.name === 'comments'
      ? JSON.stringify({
          comments: [
            {
              quote: 'the way you’d wave at weather',
              note: 'A lovely image; it could close the scene.',
              kind: 'emotion',
            },
          ],
        })
      : JSON.stringify({
          answer: 'Because it shows his calm before the crossing.',
          action: 'none',
          instruction: '',
        }),
  )
  await page.goto('/#/p/sample/write')
  // The analyses are in the chat's / menu: picking one and sending runs it on the scene.
  await box(page).fill('/')
  await panel(page)
    .getByRole('option', { name: /^\/review/ })
    .click()
  await expect(box(page)).toHaveValue('/review ')
  await box(page).press('Enter')

  const thread = page.getByTestId('comments').getByRole('article', { name: 'Comment by Shiro' })
  await expect(thread).toContainText('A lovely image; it could close the scene.')
  await expect(thread).toContainText('wave at weather')
  // No change set in the chat, and the manuscript is untouched.
  await expect(text(page)).toContainText('wave at weather.')

  await thread.getByRole('button', { name: 'Reply to Shiro' }).click()
  await thread.getByRole('textbox', { name: 'Reply' }).fill('Why close on it?')
  await thread.getByRole('button', { name: 'Send' }).click()
  await expect(thread).toContainText('Because it shows his calm before the crossing.')
  // Shiro's answer is in: the reply box is open with the caret in it, to answer at once.
  await expect(thread.getByRole('textbox', { name: 'Reply' })).toBeFocused()
  // The thread is not a chat.
  await openPart(page, 'comments')
  await expect(panel(page).getByRole('button', { name: /Why close on it/ })).toHaveCount(0)
})

test('an action duplicated in Settings becomes the writer’s own, in the Rewrite menu', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(page, () => 'Rousse lifted a hand, salt-dry.', calls)
  await page.goto('/#/settings/actions?from=sample')
  // Built-in actions lead the list; the action files follow once it unfolds.
  await page.getByTestId('show-all-write').click()
  const row = page.locator('[data-action="com.meetshiro.core/tighter"]')
  await row.getByRole('button', { name: 'More for Tighten' }).click()
  await page.getByRole('menuitem', { name: 'Make a copy' }).click()
  const editor = page.getByRole('dialog', { name: 'Action' })
  await editor.getByRole('textbox', { name: 'Title', exact: true }).fill('Tighten like salt')
  await editor.getByRole('textbox', { name: 'Prompt' }).fill('Cut it to the bone: {{selection}}')
  await editor.getByRole('button', { name: 'Preview prompt' }).click()
  await expect(editor.locator('.preview')).toContainText('Cut it to the bone')
  await editor.getByRole('button', { name: 'Save' }).click()
  // The copy is the writer's own: the page shows it under Mine, with where it lives.
  await expect(page.getByRole('tab', { name: /Mine/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-action="project/tighter-copy"]')).toContainText('This project')
  await expect(page.locator('[data-action="project/tighter-copy"]')).toContainText(
    'Tighten like salt',
  )

  await page.goto('/#/p/sample/write')
  await text(page).locator('p', { hasText: 'Rousse raised one hand' }).click({ clickCount: 3 })
  await page.getByRole('toolbar', { name: 'Shiro' }).getByTestId('selection-rewrite').click()
  // The writer's own actions wait under More, in Yours.
  const writeBar = page.getByRole('dialog', { name: 'Rewrite with Shiro' })
  await writeBar.getByTestId('rewrite-more').click()
  await writeBar
    .getByRole('group', { name: 'Yours' })
    .getByRole('button', { name: 'Tighten like salt' })
    .click()
  await expect(text(page).locator('.ai-new')).toContainText('salt-dry')
  expect(lastText(calls[0]!)).toContain('Cut it to the bone: Rousse raised one hand')
})

test('Rest of scene writes beat by beat; Keep up to here takes the beats before the pointer', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  const para = (beat: string) =>
    `${beat}. ${Array.from({ length: 24 }, () => 'The wet sand held the lamp light and gave it back.').join(' ')}`
  await mockModel(
    page,
    (b) => {
      const m = /Write only this beat now: ([^.]+)\./.exec(lastText(b))
      return para(m ? m[1]! : 'Something')
    },
    calls,
  )
  await page.goto('/#/p/sample/write')
  await page.getByRole('link', { name: /Low Tide/ }).click()
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+j')
  const writeBar = page.getByRole('dialog', { name: 'Write with Shiro' })
  const length = writeBar.getByRole('spinbutton', { name: 'How much to write' })
  await length.press('End')
  await length.press('ArrowUp')
  await expect(length).toHaveAttribute('aria-valuetext', 'Rest of scene')
  await writeBar.getByRole('button', { name: /Write/ }).click()

  const ghost = text(page).locator('.ai-ghost')
  await expect(ghost.locator('.ai-ghost-beat')).toHaveCount(3)
  await expect(ghost.locator('.ai-ghost-divider')).toHaveCount(2)
  await expect(ghost).toContainText('The tide turns behind them.')
  expect(calls.filter((c) => lastText(c).includes('Write only this beat now'))).toHaveLength(3)

  await ghost.locator('.ai-ghost-beat').nth(1).hover()
  const ghostBar = page.getByRole('toolbar', { name: 'Shiro’s text' })
  await ghostBar.getByRole('button', { name: 'Keep up to beat 2' }).click()
  await expect(text(page)).toContainText('The flats under the lamp.')
  await expect(ghost.locator('.ai-ghost-beat')).toHaveCount(1)
  await expect(ghost).toContainText('The tide turns behind them.')
  await page.keyboard.press('Enter')
  await expect(text(page).locator('.ai-ghost')).toHaveCount(0)
  await expect(text(page)).toContainText('The tide turns behind them.')
})

test('the slash menu leads to Write, and its options, from the keyboard alone', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(page, () => 'The ferry horn sounded twice across the flats.', calls)
  await page.goto('/#/p/sample/write')
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')

  // The word after the slash is typed in the text and filters the menu.
  await page.keyboard.type('/cont')
  const menu = page.getByRole('listbox', { name: 'Commands' })
  await expect(menu.getByRole('option', { selected: true })).toContainText('Continue')
  await expect(text(page)).toContainText('/cont')
  await page.keyboard.press('Enter')

  // Enter leads to the options; the slash and its word leave the text.
  const writeBar = page.getByRole('dialog', { name: 'Write with Shiro' })
  const guide = writeBar.getByRole('textbox', { name: 'What happens next (optional)' })
  await expect(guide).toBeFocused()
  await expect(text(page)).not.toContainText('/cont')

  // Backspace in the empty guide goes back to the actions; typing filters them.
  await page.keyboard.press('Backspace')
  const search = writeBar.getByRole('combobox', { name: 'Search actions' })
  await expect(search).toBeFocused()
  await page.keyboard.type('cont')
  await page.keyboard.press('Enter')
  await expect(guide).toBeFocused()

  // Tab reaches each option, the arrows change it, Enter writes.
  await page.keyboard.type('the ferry leaves')
  await page.keyboard.press('Shift+Tab')
  const length = writeBar.getByRole('spinbutton', { name: 'How much to write' })
  await expect(length).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(length).toHaveAttribute('aria-valuetext', 'A sentence')
  await page.keyboard.press('Enter')
  await expect(text(page).locator('.ai-ghost')).toContainText('The ferry horn sounded twice')
  expect(lastText(calls[0]!)).toContain('the ferry leaves')
})

test('the rewrite box takes @ mentions of World entries; versions come from Again and Change it', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  const replies = ['Rousse lifted a hand.', 'Rousse waved, once.', 'Rousse waved.']
  let n = 0
  await mockModel(page, () => replies[n++] ?? 'Rousse waved.', calls)
  await page.goto('/#/p/sample/write')
  const para = text(page).locator('p', { hasText: 'Rousse raised one hand' })
  await para.click({ clickCount: 3 })
  await page.keyboard.press('ControlOrMeta+j')
  const writeBar = page.getByRole('dialog', { name: 'Rewrite with Shiro' })
  const guide = writeBar.getByRole('textbox', { name: 'Tell Shiro how to rewrite it…' })
  await guide.pressSequentially('more like @Rou')
  await writeBar.getByRole('option', { name: /Rousse/ }).click()
  await expect(guide).toHaveValue('more like Rousse ')
  await guide.press('Enter')
  await expect(text(page).locator('.ai-new')).toContainText('Rousse lifted a hand.')
  expect(lastText(calls[0]!)).toContain('more like Rousse')

  // Again: a second version, the first kept a dot away.
  const card = page.getByRole('dialog', { name: 'Shiro’s rewrite' })
  await card.getByRole('button', { name: 'Another version' }).click()
  await expect(text(page).locator('.ai-new')).toContainText('Rousse waved, once.')
  expect(lastText(calls[1]!)).toContain('more like Rousse')
  await expect(card.getByTestId('rewrite-version')).toHaveCount(2)

  // Change it: the writer's note rewrites the version shown.
  await card.getByTestId('rewrite-change').fill('shorter')
  await card.getByTestId('rewrite-change').press('Enter')
  await expect(text(page).locator('.ai-new')).toContainText('Rousse waved.')
  expect(lastText(calls[2]!)).toContain('shorter')
  expect(lastText(calls[2]!)).toContain('Rousse waved, once.')
  await expect(card.getByTestId('rewrite-version')).toHaveCount(3)
  await card.getByRole('button', { name: 'Version 1' }).click()
  await expect(text(page).locator('.ai-new')).toContainText('Rousse lifted a hand.')
})

test('Cmd+K runs actions: Proofread with nothing selected reads the whole scene', async ({
  page,
}) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(
    page,
    () =>
      JSON.stringify({
        fixes: [
          {
            old: "the way you'd wave at weather",
            new: 'the way you wave at weather',
            why: 'Tense',
          },
        ],
      }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  await page
    .getByRole('navigation', { name: 'Outline' })
    .getByRole('link', { name: /Salt Flats/ })
    .click()
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('proofread')
  await page.getByRole('option', { name: /Rewrite: Proofread/ }).click()
  await expect(text(page).locator('.ai-new')).toContainText('the way you wave at weather')
  // The whole scene went to the model, not a selection.
  expect(lastText(calls[0]!)).toContain('Rousse raised one hand')
})

test('Board: Cmd-click picks several cards, and Analyze runs on each of them', async ({ page }) => {
  await seed(page, withModel())
  const calls: Body[] = []
  // Summarize runs the synopsis analyzer: its answer quotes the scene's first sentence.
  await mockModel(
    page,
    (b) => {
      const text = lastText(b)
      const first = /¶\d+ ([^.\n]*\.)/.exec(text)?.[1] ?? ''
      return JSON.stringify({ synopsis: [{ value: 'A new synopsis from Shiro.', quote: first }] })
    },
    calls,
  )
  await page.goto('/#/p/sample/board')
  const card = (name: RegExp) => page.locator('.slot', { has: page.getByText(name) }).first()
  await card(/^The Harbour$/).click({ modifiers: ['ControlOrMeta'] })
  await card(/^What Joss Kept$/).click({ modifiers: ['ControlOrMeta'] })
  const bar = page.getByTestId('board-chosen')
  await expect(bar).toContainText('2 scenes')
  await bar.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('menuitem', { name: 'Summarize' }).click()
  await expect.poll(() => calls.length).toBe(2)
  // The writer wrote these synopses: Shiro's stay proposals, and the cards keep the writer's.
  await expect(
    page.getByRole('status').filter({ hasText: 'Shiro reads it differently' }),
  ).toBeVisible()
  await expect(card(/^The Harbour$/)).toContainText('The ferry is gone. Joss is waiting.')
  await page.getByRole('radio', { name: 'List' }).click()
  const row = page.getByRole('row').filter({ hasText: 'The Harbour' })
  await row.getByRole('button', { name: 'Edit details' }).click()
  // The synopsis is the writer's: its dot offers Shiro's reading in its card.
  await page.getByTestId('scene-details').locator('.syn-line').getByTestId('sync-dot').click()
  const syncCard = page.getByTestId('sync-card')
  await expect(syncCard.getByTestId('sync-proposal')).toContainText(
    'Shiro reads: A new synopsis from Shiro.',
  )
  await syncCard.getByRole('button', { name: 'Use this' }).click()
  await expect(row).toContainText('A new synopsis from Shiro.')
})

test('“Review this scene” in the chat runs Review and leaves one line that opens the comments', async ({
  page,
}) => {
  await seed(page, withModel())
  await mockModel(page, (b) => {
    const name = b.response_format?.json_schema?.name
    if (name === 'chat')
      return JSON.stringify({ answer: 'Reviewing the scene.', action: 'review', instruction: '' })
    if (name === 'comments')
      return JSON.stringify({
        comments: [
          { quote: 'Rousse raised one hand', note: 'A strong first image.', kind: 'praise' },
        ],
      })
    return ''
  })
  await page.goto('/#/p/sample/write')
  await page
    .getByRole('navigation', { name: 'Outline' })
    .getByRole('link', { name: /Salt Flats/ })
    .click()
  await box(page).fill('Review this scene')
  await box(page).press('Enter')
  const line = panel(page).getByTestId('action-result')
  await expect(line).toHaveText('Left 1 comment on Salt Flats.')
  await line.click()
  await expect(page.getByTestId('scene-page')).toContainText('A strong first image.')
})

test('Mod+Enter keeps Shiro’s variant as an alternative, and the text in the book stays', async ({
  page,
}) => {
  await seed(page, withModel())
  await mockModel(
    page,
    () => 'The ferry had already gone, and only its wake was left on the water.',
  )
  await page.goto('/#/p/sample/write')
  const before = (await text(page).innerText()).trim()
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('ControlOrMeta+j')
  const writeBar = page.getByRole('dialog', { name: 'Write with Shiro' })
  await writeBar.getByRole('textbox').press('Enter')
  await expect(text(page).locator('.ai-ghost')).toContainText('The ferry had already gone')
  const ghostBar = page.getByRole('toolbar', { name: 'Shiro’s text' })
  await expect(ghostBar.getByTestId('ghost-keep')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(text(page).locator('.ai-ghost')).toHaveCount(0)
  expect((await text(page).innerText()).trim()).toBe(before)
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-alternatives').click()
  await expect(page.getByTestId('alternative').filter({ hasText: 'Original' })).toContainText(
    'In the book',
  )
  const card = page.getByTestId('alternative').filter({ hasText: 'Shiro 1' })
  await expect(card).toContainText('From Shiro')
  await card.getByTestId('alternative-open').click()
  await expect(page.getByTestId('alternative-banner')).toContainText('Shiro 1 is not in the book')
  await expect(page.getByRole('textbox', { name: /an alternative of/ })).toContainText(
    'The ferry had already gone',
  )
})

test('while Shiro writes, the dot after its text stops it, and nothing floats over the text', async ({
  page,
}) => {
  await seed(page, withModel())
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  // The model answers its list of models, then takes its time to write.
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
  })
  await page.goto('/#/p/sample/write')
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('ControlOrMeta+j')
  await page.getByRole('dialog', { name: 'Write with Shiro' }).getByRole('textbox').press('Enter')

  const stop = text(page).locator('.ai-ghost-stop')
  await expect(stop).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Shiro’s text' })).toHaveCount(0)
  await stop.hover()
  await expect(page.getByRole('tooltip')).toContainText('Stop')
  await stop.click()
  await expect(text(page).locator('.ai-ghost')).toHaveCount(0)
})

test('/compact leaves one faint line that opens on an editable summary', async ({ page }) => {
  await seed(page, withModel())
  const calls: Body[] = []
  await mockModel(
    page,
    (b) =>
      JSON.stringify(b).includes('Summarise this conversation')
        ? '**Summary for Shiro:**\n\nThe writer asked who Rousse is: he runs the ferry.'
        : JSON.stringify({ answer: 'Rousse runs the ferry.', action: 'none', instruction: '' }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Rousse runs the ferry.')
  await box(page).fill('/compact')
  await box(page).press('Enter')
  const line = panel(page).getByRole('button', { name: 'Earlier messages condensed' })
  await expect(line).toBeVisible()
  // Folded, the summary is not shown; the turns above stay readable.
  await expect(panel(page)).not.toContainText('he runs the ferry')
  await expect(panel(page).locator('.bubble')).toHaveText('Who is Rousse?')
  await line.click()
  const summary = panel(page).getByTestId('shiro-summary')
  await expect(summary).toContainText('The writer asked who Rousse is: he runs the ferry.')
  await expect(summary).not.toContainText('Summary for Shiro')
  // The writer corrects it, and Shiro reads the correction on the next turn.
  await summary.getByRole('button', { name: 'Edit' }).click()
  await summary.getByRole('textbox').fill('Rousse runs the ferry and keeps the letter.')
  await summary.getByRole('button', { name: 'Save' }).click()
  await expect(summary).toContainText('keeps the letter.')
  await box(page).fill('And Marta?')
  await box(page).press('Enter')
  await expect.poll(() => calls.length).toBe(3)
  expect(JSON.stringify(calls[2]!.messages)).toContain('keeps the letter.')
  expect(JSON.stringify(calls[2]!.messages)).not.toContain('Who is Rousse?')
})

test('the selection toolbar sits against the selection, above it or below, and follows it as the text scrolls', async ({
  page,
}) => {
  await seed(page, withModel())
  // A short window: the scene is taller than the text on screen, so it scrolls.
  await page.setViewportSize({ width: 1200, height: 480 })
  await page.goto('/#/p/sample/write')
  const bar = page.getByRole('toolbar', { name: 'Shiro' })
  /** Scrolls the text's column by `by` (up instead when it cannot go down): how far it moved. */
  const scroll = (by: number) =>
    text(page).evaluate((el, by) => {
      let n = el.parentElement
      while (n && !/(auto|scroll)/.test(getComputedStyle(n).overflowY)) n = n.parentElement
      if (!n) return 0
      const was = n.scrollTop
      n.scrollTop += by
      if (n.scrollTop === was) n.scrollTop -= by
      return Math.abs(n.scrollTop - was)
    }, by)
  /** Where the bar is against the paragraph: just above or just below it, covering none of it. */
  const side = async (para: Locator) => {
    const p = (await para.boundingBox())!
    const b = (await bar.boundingBox())!
    const above = p.y - (b.y + b.height)
    const below = b.y - (p.y + p.height)
    return above >= -1 && above < 24 ? 'above' : below >= -1 && below < 24 ? 'below' : 'off'
  }
  const para = text(page).locator('p', { hasText: 'Rousse raised one hand' })
  await para.click({ clickCount: 3 })
  await expect(bar).toBeVisible()
  await expect.poll(() => side(para)).not.toBe('off')
  // The text scrolls: the bar moves with the selection and stays against it.
  const was = (await para.boundingBox())!.y
  await expect.poll(() => scroll(60)).toBeGreaterThan(10)
  await expect.poll(async () => Math.abs((await para.boundingBox())!.y - was)).toBeGreaterThan(10)
  await expect.poll(() => side(para)).not.toBe('off')
  // The first line, at the top under the sheet's header: still against it, above or below.
  await scroll(-100_000)
  const first = text(page).locator('p').first()
  await first.click({ clickCount: 3 })
  await expect(bar).toBeVisible()
  await expect.poll(() => side(first)).not.toBe('off')
})

test('Continue is offered after a pause at the end of a scene only when a model is set up', async ({
  page,
}) => {
  // Without a model the offer floated under fresh text all the same, and could only open a bar
  // that said there was none.
  await seed(page, null)
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('Joss waited on the quay.')
  // The pause is a second; well past it, nothing is offered.
  await page.waitForTimeout(2000)
  await expect(page.getByTestId('continue-hint')).toHaveCount(0)
})

test('with a model, the Continue offer comes at the end of the line and stays in the window', async ({
  page,
}) => {
  await seed(page, withModel())
  await mockModel(page, () => 'She did not look back.')
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('Joss waited on the quay.')
  const hint = page.getByTestId('continue-hint')
  await expect(hint).toBeVisible()
  const at = (await hint.boundingBox())!
  const window = page.viewportSize()!
  expect(at.x + at.width).toBeLessThanOrEqual(window.width)
  await hint.click()
  await expect(page.getByRole('dialog', { name: /Write with Shiro/ })).toBeVisible()
})
