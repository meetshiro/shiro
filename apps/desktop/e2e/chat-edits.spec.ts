import { expect, test, type Page } from '@playwright/test'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { playWebKit } from './webkit'

// Ask Shiro's edits, shown in the editor as the model writes them: the old words struck and the
// new ones streaming after them behind Shiro's caret (its name and typing dots), never faster than
// the eye, then the new words highlighted until the next keystroke (or ten seconds), with what they
// read before and Undo on hover. No rule in the margin and no strip, one edit or many.
// A real server on the Ollama port streams the tool call slowly, so the page shows it on its way.

const MODEL = 'claude-sonnet-5-5'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const OLD = 'Rousse raised one hand from the wheel when he saw her'
const NEW = 'Rousse lifted two fingers from the wheel without looking up, the way you’d greet rain'
const OLD2 = 'the wind carried salt into everything'
const NEW2 = 'the wind pushed salt into everything she owned'

type Edit = Record<string, string>
type Body = { tools?: unknown[]; messages: { role: string }[] }

let server: Server
/** What the model does next: the edits of its first answer, then a word. */
let script: { edits: Edit[]; delay: number } = { edits: [], delay: 40 }

const chunk = (delta: object, finish: string | null = null) =>
  `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function answer(body: Body, res: ServerResponse) {
  res.writeHead(200, { ...CORS, 'content-type': 'text/event-stream' })
  const last = body.messages.at(-1)
  // The writer's words read in the middle of an answer (a comment's reply sent meanwhile).
  if (body.tools?.length && JSON.stringify(last).includes('while you were working')) {
    res.write(chunk({ content: 'Read it too: the next line can stay.' }))
    res.end(`${chunk({}, 'stop')}data: [DONE]\n\n`)
    return
  }
  if (!body.tools?.length || last?.role === 'tool') {
    res.write(chunk({ content: body.tools?.length ? 'Done.' : '' }))
    res.end(`${chunk({}, 'stop')}data: [DONE]\n\n`)
    return
  }
  for (const [i, e] of script.edits.entries()) {
    const json = JSON.stringify(e)
    res.write(
      chunk({
        tool_calls: [
          {
            index: i,
            id: `call_${i}`,
            type: 'function',
            function: { name: 'edit', arguments: '' },
          },
        ],
      }),
    )
    // A provider that holds each parameter until it is whole sends the call in one piece.
    if (!script.delay) {
      res.write(chunk({ tool_calls: [{ index: i, function: { arguments: json } }] }))
      continue
    }
    for (let at = 0; at < json.length; at += 6) {
      res.write(
        chunk({ tool_calls: [{ index: i, function: { arguments: json.slice(at, at + 6) } }] }),
      )
      await sleep(script.delay)
    }
  }
  res.end(`${chunk({}, 'tool_calls')}data: [DONE]\n\n`)
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end()
    if (req.url?.endsWith('/models')) {
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' })
      return res.end(JSON.stringify({ object: 'list', data: [{ id: MODEL }] }))
    }
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => void answer(JSON.parse(raw) as Body, res))
  })
  await new Promise<void>((r) => server.listen(11434, '127.0.0.1', r))
})
test.afterAll(() => new Promise<void>((r) => server.close(() => r())))

function seed(page: Page, locale = 'en', theme = 'paper', mode = 'auto') {
  return page.addInitScript(
    ([model, locale, theme, mode]) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
      )
      localStorage.setItem(
        'shiro.ai',
        JSON.stringify({
          setups: [
            {
              id: 'balanced',
              kind: 'balanced',
              chains: {},
              leads: {
                write: { route: 'local', provider: 'ollama', modelId: model },
                ask: { route: 'local', provider: 'ollama', modelId: model },
              },
            },
          ],
          mode,
        }),
      )
      sessionStorage.setItem('seeded', '1')
    },
    [MODEL, locale, theme, mode],
  )
}

async function ask(page: Page, text: string) {
  const box = page
    .getByRole('complementary', { name: 'Shiro' })
    .getByRole('textbox', { name: /^(Ask Shiro|Demandez à Shiro)/ })
  await box.fill(text)
  await box.press('Enter')
}

/** The text of every piece of a mark (a name in it is its own span). */
const joined = (page: Page, sel: string) =>
  page.locator(sel).evaluateAll((els) => els.map((e) => e.textContent).join(''))
const text = (page: Page) => page.locator('.scene-editor .ProseMirror').first()

test('the edit streams in place behind Shiro’s caret, lands highlighted, and Undo puts the words back', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page)
  script = {
    edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW }],
    delay: 60,
  }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  await ask(page, 'Make Rousse colder')

  // On its way: the old words struck, the new ones arriving after them, Shiro's caret and name.
  await expect.poll(() => joined(page, '.sw-old')).toBe(OLD)
  const live = page.locator('.sw-live')
  await expect(live).toContainText('Rousse lifted')
  await expect(live.locator('.sw-name')).toHaveText('Shiro')
  await expect(live.locator('.sw-dots .sw-dot')).toHaveCount(3)
  // The text itself has not changed yet.
  expect(
    await text(page).evaluate((el) => {
      const c = el.cloneNode(true) as HTMLElement
      c.querySelectorAll('.sw-live').forEach((x) => x.remove())
      return c.textContent
    }),
  ).not.toContain('Rousse lifted')
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-1-writing.png' })

  // Landed: the new words in the text and highlighted, the old ones fading, no margin rule.
  await expect(text(page)).toContainText(NEW)
  await expect(live).toHaveCount(0)
  await expect.poll(() => joined(page, '.sw-text')).toBe(NEW)
  await expect(page.locator('.sw-changed')).toHaveCount(0)
  // The struck words fade, then leave no gap.
  await expect(page.locator('.sw-gone')).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-2-landed.png' })

  // Hovering the passage: what it read before, and Undo.
  await page.waitForTimeout(2600)
  await page.locator('.sw-text').last().hover()
  const card = page.getByTestId('shiro-change-card')
  await expect(card).toContainText('Shiro changed this')
  await expect(card).toContainText(OLD)
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-3-card.png' })
  await card.getByRole('button', { name: 'Undo' }).click()
  await expect(text(page)).toContainText(OLD)
  await expect(text(page)).not.toContainText('Rousse lifted')
  await expect(page.locator('.sw-text')).toHaveCount(0)
})

test('a quick reply with two edits still shows each one written, then a keystroke ends the highlights', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'fr', 'ink')
  // Faster than the eye: the whole call arrives at once.
  script = {
    edits: [
      { action: 'replace', scene: 'Salt Flats', old: OLD2, new: NEW2 },
      { action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW },
    ],
    delay: 0,
  }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  // Every text the caret's words showed, as they came.
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { seen: string[] }).seen = seen
    new MutationObserver(() => {
      const l = document.querySelector('.sw-live')
      if (l?.textContent) seen.push(l.textContent)
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  await ask(page, 'Deux retouches')
  await expect(text(page)).toContainText(NEW2)
  await expect(text(page)).toContainText(NEW)
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  for (const words of [NEW, NEW2]) {
    const shown = seen.filter((s) => s.includes(words.split(' ').slice(0, 2).join(' ')))
    // Written word by word, not dropped in whole.
    expect(new Set(shown).size).toBeGreaterThan(3)
  }
  await expect.poll(() => joined(page, '.sw-text')).toContain(NEW2)
  await expect.poll(() => joined(page, '.sw-text')).toContain(NEW)
  await expect(page.getByTestId('shiro-changes-strip')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/chat-edits/fr-ink-4-two-edits.png' })
  // The writer types: the highlights step aside.
  await text(page).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' ')
  await expect(page.locator('.sw-text')).toHaveCount(0)
})

test('an edit in another scene opens it, unless the writer is typing: then a pill points to it', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page)
  const added = 'Gulls followed the wake, hoping for nothing.'
  script = {
    edits: [
      { action: 'insert', scene: 'The Ferry', anchor: 'wet rope.', position: 'after', text: added },
    ],
    delay: 60,
  }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  await ask(page, 'Add gulls to the ferry')
  // Not typing: the page goes where Shiro writes.
  await expect(text(page)).toContainText('wet rope')
  await expect(page.locator('.sw-live')).toContainText('Gulls')
  await expect(text(page)).toContainText(added)
  await expect(page.locator('.sw-text').first()).toBeVisible()

  // Typing in the scene: the page stays, and a pill says where Shiro writes.
  script = {
    edits: [
      {
        action: 'insert',
        scene: 'Salt Flats',
        anchor: 'wave at weather.',
        position: 'after',
        text: 'She waved back.',
      },
    ],
    delay: 120,
  }
  await ask(page, 'And a wave in the first scene')
  await text(page).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' x')
  const pill = page.getByTestId('shiro-writes-pointer')
  await expect(pill).toContainText('Shiro is writing in Salt Flats')
  await expect(text(page)).toContainText('wet rope')
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-5-pointer.png' })
})

test('in the whole book, an edit leaves the page where the writer reads, and marks it there', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page)
  await page.addInitScript(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ ...ui, editor: { view: 'book', viewChosen: true } }),
    )
  })
  const old = 'The water was a sound more than a thing'
  const now = 'The water was a noise more than a thing'
  script = {
    edits: [{ action: 'replace', scene: 'Night Crossing', old, new: now }],
    delay: 30,
  }
  // The caret in the last scene; the writer reads an earlier one.
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(page).toHaveURL(/scope=book/)
  const para = page.locator('.scene-editor .ProseMirror p', { hasText: 'There was no moon' })
  await para.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(500)
  const top = async () => Math.round((await para.boundingBox())!.y)
  const before = await top()
  await ask(page, 'Noise, not sound')
  await expect(para).toContainText(now)
  await expect(page.locator('.sw-text').first()).toBeVisible()
  await page.waitForTimeout(800)
  expect(Math.abs((await top()) - before)).toBeLessThan(40)
})

test('in the whole book, paragraphs Shiro adds are in the text when the writer typed elsewhere', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page)
  await page.addInitScript(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ ...ui, editor: { view: 'book', viewChosen: true } }),
    )
  })
  const added =
    ' “Tongue out,” she says.\n\nIt takes me a second.\n\n“Wider. Keep it there.”\n\nShe waits.'
  script = {
    edits: [
      {
        action: 'insert',
        scene: 'Night Crossing',
        anchor: 'The water was a sound more than a thing',
        position: 'after',
        text: added,
      },
    ],
    delay: 0,
  }
  // The writer typed in the first scene: those words are theirs in the authorship record, which
  // the files do not hold. The scene Shiro changes must still take its text.
  await page.goto('/#/p/sample/write')
  await expect(page).toHaveURL(/scope=book/)
  await expect(text(page)).toContainText('wave at weather')
  await page.locator('.scene-editor .ProseMirror p', { hasText: 'wave at weather' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' Typed here.')
  await expect(text(page)).toContainText('Typed here.')
  await ask(page, 'Add a beat')
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toContainText('Done.')
  await expect(text(page)).toContainText('Keep it there.')
  // Still there once the words on their way are gone.
  await page.waitForTimeout(5000)
  await expect(text(page)).toContainText('Keep it there.')
  await expect(text(page)).toContainText('She waits.')
  await expect(text(page)).toContainText('Typed here.')
})

// The Mac app (WebKit) measures text in a scene the page skips, far from the screen, as an empty
// box at the top of the window: the page must still go where Shiro writes.
for (const engine of ['Chromium', 'WebKit'] as const)
  test(`in a long book, the page follows Shiro’s words (${engine})`, async ({ page }) => {
    await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
    await seed(page)
    await page.addInitScript(() => {
      const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ ...ui, editor: { view: 'book', viewChosen: true } }),
      )
    })
    if (engine === 'WebKit') await playWebKit(page)
    await page.setViewportSize({ width: 1440, height: 700 })
    const added = 'Under them lay a letter she had never been meant to read, and she read it.'
    script = {
      edits: [
        {
          action: 'replace',
          scene: 'Night Crossing',
          old: 'There was no moon',
          new: 'There was no star',
        },
        {
          action: 'insert',
          scene: 'What Joss Kept',
          anchor: 'folded small.',
          position: 'after',
          text: added,
        },
      ],
      delay: 90,
    }
    await page.goto('/#/p/sample/write')
    await expect(page).toHaveURL(/scope=book/)
    await expect(text(page)).toContainText('wave at weather')
    // A long first scene: the scenes after it are far from the screen.
    await page.locator('.scene-editor .ProseMirror p', { hasText: 'wave at weather' }).click()
    await page.keyboard.press('End')
    const filler = 'The tide went out and came back, and nothing on the flats was the same. '
    for (let i = 0; i < 100; i++) {
      await page.keyboard.press('Enter')
      await page.keyboard.insertText(filler.repeat(3))
    }
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
    await page.keyboard.press(`${mod}+Home`)
    await page.waitForTimeout(4500)
    const inView = async (sel: string) => {
      const box = await page.locator(sel).first().boundingBox()
      return !!box && box.y >= 0 && box.y + box.height <= 700
    }
    await ask(page, 'Tighten the crossing, and add the letter')
    // The words on their way, on screen while they come.
    await expect.poll(() => inView('.sw-live'), { timeout: 15_000 }).toBe(true)
    await expect(page.getByRole('complementary', { name: 'Shiro' })).toContainText('Done.')
    await expect(text(page)).toContainText(added)
  })

test('an outside agent’s edit plays in the editor under its name before it lands', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page)
  // Connect Cursor with a key, as Settings does.
  await page.goto('/#/settings/agents')
  await page.getByTestId('local-api').click()
  const card = page.getByTestId('agent-connect-card')
  await page.locator('#agent-head-cursor').click()
  await page.getByTestId('agent-make-key').click()
  const address = card.getByTestId('agent-field').filter({ hasText: 'mcp.json' })
  await address.getByRole('button', { name: 'Show the key' }).click()
  const token = /shiro_[a-z0-9]{20,}/.exec((await address.textContent()) ?? '')![0]
  const mcp = (body: object) =>
    page.evaluate(
      ({ token, body }) =>
        (
          window as unknown as {
            __shiroLocalApi: {
              request(t: string, r: unknown): Promise<{ status: number; body: string }>
            }
          }
        ).__shiroLocalApi.request(token, {
          kind: 'mcp',
          method: 'POST',
          path: '/mcp',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'mcp-protocol-version': '2025-06-18',
          },
          body: JSON.stringify(body),
        }),
      { token, body },
    )
  await mcp({ jsonrpc: '2.0', id: 0, method: 'tools/list', params: {} })

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('wave at weather')
  // No approval: it plays in under Cursor's name, then lands.
  const call = mcp({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'edit',
      arguments: { action: 'replace', scene: 'SAMPLE0101', old: OLD, new: NEW },
    },
  })
  await expect(page.locator('.sw-live .sw-name')).toHaveText('Cursor')
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-6-agent.png' })
  expect((await call).status).toBe(200)
  await expect(text(page)).toContainText(NEW)
  // Washed in the agent's colour a few seconds, then hoverable still.
  await expect(page.locator('.sw-text.sw-by').first()).toBeVisible()
  await expect(page.locator('.sw-text.sw-by.sw-read').first()).toBeVisible({ timeout: 5000 })
  await page.waitForTimeout(2600)
  await page.locator('.sw-text').last().hover()
  const mark = page.getByTestId('shiro-change-card')
  await expect(mark).toContainText('Cursor changed this')
  await expect(mark).toContainText(OLD)
  await expect(mark.getByRole('button', { name: 'Show in chat' })).toHaveCount(0)
  // Undo puts back what the agent replaced, like a co-author's change.
  await mark.getByRole('button', { name: 'Undo' }).click()
  await expect(text(page)).toContainText(OLD)
  await expect(text(page)).not.toContainText(NEW)
})

// The card Shiro leaves after an edit (picks 1C 2B 3B 4B 5B): a rule in the margin, the scene's
// name with Show me, the edit as tracked changes, a quiet Undo, and the quick checks
// underlined in the words, counted once each (typography Shiro already fixed left out), with a
// count that opens what each one saw in plain words.
// Its own sentence, so the guards have something to find (same server as above).
const CHECKED =
  'Rousse lifted one hand from the wheel, a sense of dread in "the weight of" his wave, when he saw her'

test('an edit with two AI-sounding phrases shows 2 to check, and the list says what each one is', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page)
  script = { edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: CHECKED }], delay: 1 }
  await page.goto('/#/p/sample/write')
  await ask(page, 'Make Rousse colder')
  const card = page.locator('.changes')
  await expect(card.getByRole('button', { name: 'Undo' })).toBeVisible()
  await expect(card.getByText('Applied')).toHaveCount(0)
  await expect(card.locator('.run-name')).toHaveText('Salt Flats')
  // Tracked changes: the words that went, struck; the words that came, marked as added.
  await expect(card.locator('del').first()).toHaveText('raised')
  await expect(card.locator('ins').first()).toHaveText('lifted')
  await expect(card.locator('ins').nth(1)).toContainText('a sense of')
  // Two phrases, each once: the copy kept on the whole reply is not counted again, and the straight
  // quotes Shiro curled on its own are not a thing to check.
  const toggle = card.getByTestId('change-checks')
  await expect(toggle).toHaveText('2 to check')
  // Underlined in the text from the start, the reason on hover.
  await expect(card.locator('.check-mark')).toHaveText(['a sense of', 'the weight of'])
  await expect(card.locator('.check-mark').first()).toHaveAttribute('data-tip', 'Sounds like AI')
  await card.screenshot({ path: 'test-results/chat-checks/en-paper-1-closed.png' })
  await toggle.click()
  const list = card.getByTestId('change-checks-list')
  await expect(list).toContainText('Your own words are never checked')
  await expect(list.locator('li')).toHaveCount(2)
  await expect(list.locator('li').first()).toContainText('Sounds like AI')
  await expect(list).toContainText('“a sense of”')
  await card.screenshot({ path: 'test-results/chat-checks/en-paper-2-open.png' })
  await card.locator('.check-mark').first().hover()
  await expect(page.getByRole('tooltip')).toHaveText('Sounds like AI')
  const box = (await card.boundingBox())!
  await page.screenshot({
    path: 'test-results/chat-checks/en-paper-3-hover.png',
    clip: { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: box.height + 16 },
  })
  // Show me opens the scene with every word the edit wrote lit, not just the first few.
  await card.getByTestId('change-show').click()
  await expect(page).toHaveURL(/write\?scene=/)
  await expect
    .poll(() => joined(page, '.search-spot'))
    .toMatch(/^lifted one hand from the wheel, a sense of dread in .the weight of. his wave/)
})

test('Show me lights the whole of an edit that runs over two paragraphs', async ({ page }) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page)
  const added =
    'Gulls followed the wake, hoping for nothing.\n\nThe ferry answered them with its horn, twice.'
  script = {
    edits: [
      { action: 'insert', scene: 'The Ferry', anchor: 'wet rope.', position: 'after', text: added },
    ],
    delay: 1,
  }
  await page.goto('/#/p/sample/write')
  await ask(page, 'Add gulls to the ferry')
  const card = page.locator('.changes')
  await expect(card.getByRole('button', { name: 'Undo' })).toBeVisible()
  // The book's words in the card read in Write's font at the chat's size, with no blank line above them.
  const shown = card.locator('.new').first()
  expect(await shown.evaluate((el) => el.textContent)).toMatch(/^Gulls followed/)
  const look = (sel: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => {
        const cs = getComputedStyle(el)
        return { family: cs.fontFamily, size: cs.fontSize }
      })
  const shownLook = await look('.changes .new')
  expect(shownLook.family).toBe((await look('.scene-editor .manuscript')).family)
  expect(shownLook.size).toBe((await look('.chat-text:not(.quiet)')).size)
  await card.screenshot({ path: 'test-results/chat-edits/en-paper-6-card-type.png' })
  await card.getByTestId('change-show').click()
  await expect
    .poll(() => joined(page, '.search-spot'))
    .toBe(
      'Gulls followed the wake, hoping for nothing.The ferry answered them with its horn, twice.',
    )
})

test('in French on ink, the button and the list read in French', async ({ page }) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'fr', 'ink')
  script = { edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: CHECKED }], delay: 1 }
  await page.goto('/#/p/sample/write')
  await ask(page, 'Rends Rousse plus froid')
  const card = page.locator('.changes')
  await expect(card.getByRole('button', { name: 'Annuler' })).toBeVisible()
  await card.screenshot({ path: 'test-results/chat-checks/fr-ink-1-closed.png' })
  await card.getByTestId('change-checks').click()
  await expect(card.getByTestId('change-checks-list')).toContainText('Vos propres mots')
  await card.screenshot({ path: 'test-results/chat-checks/fr-ink-2-open.png' })
})

// Manual: each change Shiro proposes is its own card, with Show me lighting the words it would
// change (what the scene reads now) and Apply writing it in behind Shiro's caret, as in Auto, before
// it lands highlighted. The other change keeps waiting, on its own card.
test('in Manual, two proposals are two cards; Show me lights the words now, Apply writes one in', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'en', 'paper', 'manual')
  script = {
    edits: [
      { action: 'replace', scene: 'Salt Flats', old: OLD2, new: NEW2 },
      { action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW },
    ],
    delay: 1,
  }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  await ask(page, 'Make Rousse colder')

  const card = page.locator('.changes')
  const ops = card.locator('.op')
  await expect(ops).toHaveCount(2)
  await expect(card).toHaveClass(/several/)
  await expect(ops.nth(0).getByRole('button', { name: 'Apply', exact: true })).toBeVisible()
  await expect(ops.nth(1).getByRole('button', { name: 'Apply', exact: true })).toBeVisible()
  // Apply all and Discard all, on the right under the cards, apart from them; no Try again.
  const all = card.getByTestId('change-apply-all')
  await expect(all).toHaveText('Apply all')
  await expect(card.getByTestId('change-reject-all')).toHaveText('Discard all')
  await expect(card.getByText('2 changes to review')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  const [cardBox, allBox] = [(await card.boundingBox())!, (await all.boundingBox())!]
  expect(cardBox.x + cardBox.width - (allBox.x + allBox.width)).toBeLessThan(2)
  // Two cards apart, not one block: a gap between them.
  const [a, b] = [(await ops.nth(0).boundingBox())!, (await ops.nth(1).boundingBox())!]
  expect(b.y).toBeGreaterThan(a.y + a.height + 4)
  await card.screenshot({ path: 'test-results/chat-edits/en-paper-manual-1-cards.png' })

  // Show me: the words the change would replace are lit in the scene, as it reads now.
  await ops.nth(1).getByTestId('change-show').click()
  await expect
    .poll(() => joined(page, '.search-spot'))
    .toBe('raised one hand from the wheel when he saw her')
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-manual-2-show.png' })

  // Apply: written in behind Shiro's caret, the proposal off the page meanwhile, the words Show me
  // lit giving way to the struck ones.
  await expect(page.locator('.sw-live')).toHaveCount(0)
  await ops.nth(1).getByRole('button', { name: 'Apply', exact: true }).click()
  const live = page.locator('.sw-live')
  await expect(live).toBeVisible()
  await expect(live.locator('.sw-name')).toHaveText('Shiro')
  await expect(page.locator('.search-spot')).toHaveCount(0)
  await expect.poll(() => joined(page, '.sw-old')).toContain('raised one hand')
  await expect(live).toContainText('lifted two fingers')
  await expect(ops.nth(0).getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-manual-3-writing.png' })
  // Landed: the new words in the text, highlighted; the card says so, the other still waits.
  await expect(text(page)).toContainText(NEW)
  await expect(live).toHaveCount(0)
  await expect.poll(() => joined(page, '.sw-text')).toBe(NEW)
  await expect(ops.nth(1)).toContainText('Applied')
  await expect(ops.nth(0).getByRole('button', { name: 'Apply', exact: true })).toBeEnabled()
  // One left: its own card's buttons are the only ones.
  await expect(all).toHaveCount(0)
  await expect(card.getByTestId('change-reject-all')).toHaveCount(0)
  await expect(ops.nth(0)).toHaveAttribute('data-op-state', 'waiting')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/chat-edits/en-paper-manual-4-landed.png' })
})

// Comments that ask Shiro (picks 1A 2C 3C 4C 5A 6A): a new comment is drawn as the comment it
// becomes and starts with @Shiro; Shiro's answer streams in under it, with Stop; a change it
// proposes shows as the words it changes, with Apply, then Undo; the thread can go on in the chat.
test('a comment asks Shiro by default, its answer streams under it, and its change shows as words', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'en', 'paper', 'manual')
  script = { edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW }], delay: 60 }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  await text(page).locator('p', { hasText: OLD }).click({ clickCount: 3 })
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()

  const draft = page.getByTestId('comment-draft')
  const box = draft.getByRole('textbox', { name: 'Your comment' })
  await expect(box).toBeFocused()
  await expect(box.locator('.tag-shiro')).toHaveText('@Shiro')
  await expect(draft).toContainText('↵ to send · Esc to cancel')
  // The tag alone asks nothing: the arrow waits for words.
  await expect(draft.getByTestId('comment-send')).toBeDisabled()
  await page.keyboard.type('Could Rousse be colder here?')
  await expect(box).toHaveText('@Shiro Could Rousse be colder here?')
  await page.waitForTimeout(200)
  await draft.screenshot({ path: 'test-results/comments/en-paper-1-new.png' })
  await page.keyboard.press('Enter')

  // Shiro answers in the thread, live, and can be stopped while it does.
  const thread = page.locator('[data-comment-card]').filter({ hasText: 'Could Rousse be colder' })
  const answering = thread.getByTestId('comment-answering')
  await expect(answering).toBeVisible()
  await expect(answering.getByTestId('comment-stop')).toBeVisible()
  await thread.screenshot({ path: 'test-results/comments/en-paper-2-answering.png' })

  // Its change: the words struck and the new ones, then Apply.
  const change = thread.getByTestId('thread-changes')
  await expect(change.locator('del')).not.toHaveCount(0)
  await expect(change.locator('ins').first()).toHaveText('lifted two fingers')
  await expect(answering).toHaveCount(0)
  // One answer from Shiro, its model said quietly beside its name, no list of its steps.
  await expect(thread.locator('.reply.shiro')).toHaveCount(1)
  await expect(thread.getByTestId('reply-model')).toContainText('Claude Sonnet 5.5')
  await expect(thread).not.toContainText('1 change:')
  await page.waitForTimeout(300)
  await thread.screenshot({ path: 'test-results/comments/en-paper-3-change.png' })
  await change.getByRole('button', { name: 'Apply' }).click()
  await expect(text(page)).toContainText(NEW)
  await expect(change).toContainText('Applied')
  await change.getByRole('button', { name: 'Undo' }).click()
  await expect(text(page)).toContainText(OLD)

  // The thread goes on in the chat when the writer wants.
  await thread.getByTestId('comment-to-chat').click()
  await expect(page.getByRole('complementary', { name: 'Shiro' })).toContainText(
    'Could Rousse be colder here?',
  )
})

test('in French on ink, the new comment, Shiro’s answer and its change read the same way', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'fr', 'ink', 'manual')
  script = { edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW }], delay: 60 }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  await text(page).locator('p', { hasText: OLD }).click({ clickCount: 3 })
  await page.getByRole('toolbar').getByRole('button', { name: 'Commenter' }).click()
  const draft = page.getByTestId('comment-draft')
  await expect(draft.locator('.tag-shiro')).toHaveText('@Shiro')
  await expect(draft).toContainText('↵ pour envoyer · Échap pour annuler')
  await page.keyboard.type('Rousse pourrait-il être plus froid ici ?')
  await page.waitForTimeout(200)
  await draft.screenshot({ path: 'test-results/comments/fr-ink-1-new.png' })
  await page.keyboard.press('Enter')
  const thread = page.locator('[data-comment-card]').filter({ hasText: 'plus froid' })
  await expect(thread.getByTestId('comment-answering')).toBeVisible()
  await thread.screenshot({ path: 'test-results/comments/fr-ink-2-answering.png' })
  await expect(thread.getByTestId('thread-changes').locator('ins').first()).toBeVisible()
  await expect(thread.getByTestId('comment-to-chat')).toHaveText(/Continuer dans le chat/)
  await page.waitForTimeout(300)
  await thread.screenshot({ path: 'test-results/comments/fr-ink-3-change.png' })
})

// When Shiro is busy (picks 1A 2A 3A 4A 5A): a reply sent while it answers waits under its answer
// and is read at its next step; a second comment waits its turn, with Answer now; a reply left
// unread says Shiro did not get to it, with Ask again; deleting a comment stops Shiro.
async function askInComment(page: Page, paragraph: string, words: string, button = 'Comment') {
  await text(page).locator('p', { hasText: paragraph }).click({ clickCount: 3 })
  await page.getByRole('toolbar').getByRole('button', { name: button }).click()
  const draft = page.getByTestId('comment-draft')
  await expect(draft.locator('.tag-shiro')).toHaveText('@Shiro')
  // The caret in the draft, never in the scene: the words must not land in the book.
  const box = draft.locator('[contenteditable]').first()
  if (!(await box.evaluate((e) => e.contains(document.activeElement)))) await box.click()
  await expect(box).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.type(words)
  await page.keyboard.press('Enter')
  return page.locator('[data-comment-card]').filter({ hasText: words })
}
async function replyIn(thread: ReturnType<Page['locator']>, words: string) {
  // The thread in front first, then its reply box (open by itself once Shiro has answered).
  await thread.locator('.text').first().click()
  if (await thread.locator('.reply-box').count())
    await thread.locator('.reply-box [contenteditable]').click()
  else await thread.locator('.reply-open').click()
  await expect(thread.locator('.reply-box [contenteditable]')).toBeFocused()
  await thread.page().keyboard.type(words)
  await thread.page().keyboard.press('Enter')
}

test('a reply sent while Shiro answers waits under its answer and is read at its next step', async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'en', 'paper', 'manual')
  script = { edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW }], delay: 140 }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  const thread = await askInComment(page, OLD, 'Could Rousse be colder here?')
  await expect(thread.getByTestId('comment-answering')).toBeVisible()
  await replyIn(thread, 'Check the next line too')
  const waiting = thread.getByTestId('comment-waiting')
  await expect(waiting).toContainText('Check the next line too')
  await expect(waiting.getByTestId('comment-queued')).toHaveText(/Queued while Shiro is busy/)
  await expect(waiting.getByTestId('comment-queued-remove')).toBeVisible()
  // Under Shiro's live answer, not above it.
  const order = await thread
    .locator('[data-testid="comment-answering"], [data-testid="comment-waiting"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
  expect(order).toEqual(['comment-answering', 'comment-waiting'])
  await page.waitForTimeout(250)
  await thread.screenshot({ path: 'test-results/comment-queue/en-paper-1-queued.png' })

  // Read at Shiro's next step: one answer, under the reply, and nothing left waiting.
  await expect(thread.getByTestId('comment-answering')).toHaveCount(0, { timeout: 20_000 })
  await expect(waiting).toHaveCount(0)
  const replies = thread.locator('.reply')
  await expect(replies.last()).toContainText('Read it too')
  await expect(replies.nth(-2)).toContainText('Check the next line too')
  await expect(thread.getByTestId('comment-missed')).toHaveCount(0)
  await page.waitForTimeout(250)
  await thread.screenshot({ path: 'test-results/comment-queue/en-paper-2-read.png' })
})

test('a second comment waits its turn, and Stop leaves a reply Shiro did not get to', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'en', 'paper', 'manual')
  script = { edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW }], delay: 400 }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  const first = await askInComment(page, OLD, 'Could Rousse be colder here?')
  await expect(first.getByTestId('comment-answering')).toBeVisible()
  const second = await askInComment(page, OLD2, 'Is the salt line too much?')
  const line = second.getByTestId('comment-in-line')
  await expect(line).toContainText('Queued while Shiro answers on “Rousse raised one hand')
  await expect(line.getByTestId('comment-answer-now')).toBeVisible()
  await expect(second.getByTestId('comment-answering')).toHaveCount(0)
  await page.waitForTimeout(250)
  await second.screenshot({ path: 'test-results/comment-queue/en-paper-3-in-line.png' })
  // Its turn comes once the first is answered.
  await expect(line).toHaveCount(0, { timeout: 25_000 })
  await expect(second.getByTestId('comment-answering')).toBeVisible()
  await expect(second.getByTestId('comment-answering')).toHaveCount(0, { timeout: 25_000 })
  await expect(second.locator('.reply.shiro')).toHaveCount(1)

  // Stopped before reading it, a reply says Shiro did not get to it, with Ask again.
  await replyIn(second, 'One more thing')
  await expect(second.getByTestId('comment-answering')).toBeVisible()
  await page.waitForTimeout(300)
  await replyIn(second, 'And the ending?')
  await expect(second.getByTestId('comment-waiting')).toHaveCount(1)
  await second.getByTestId('comment-stop').click()
  await expect(second.getByTestId('comment-answering')).toHaveCount(0)
  await expect(second.getByTestId('comment-missed')).toHaveText(/Shiro didn’t get to this/)
  await page.waitForTimeout(250)
  await second.screenshot({ path: 'test-results/comment-queue/en-paper-4-missed.png' })
  await second.getByTestId('comment-ask-again').click()
  await expect(second.getByTestId('comment-missed')).toHaveCount(0)
  await expect(second.getByTestId('comment-waiting')).toHaveCount(0)
  await expect(second.getByTestId('comment-answering')).toHaveCount(0, { timeout: 25_000 })
  await expect(second.locator('.reply').last()).toHaveClass(/shiro/)
})

test('deleting a comment Shiro is answering stops it, and in French the queue reads the same', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await seed(page, 'fr', 'ink', 'manual')
  script = { edits: [{ action: 'replace', scene: 'Salt Flats', old: OLD, new: NEW }], delay: 400 }
  await page.goto('/#/p/sample/write')
  await expect(text(page)).toContainText('wave at weather')
  const first = await askInComment(page, OLD, 'Rousse plus froid ?', 'Commenter')
  await expect(first.getByTestId('comment-answering')).toBeVisible()
  await replyIn(first, 'Et la ligne suivante')
  await expect(first.getByTestId('comment-queued')).toHaveText(/En attente, Shiro est occupé/)
  await page.waitForTimeout(250)
  await first.screenshot({ path: 'test-results/comment-queue/fr-ink-1-queued.png' })
  const b = await askInComment(page, OLD2, 'Le sel, trop ?', 'Commenter')
  await expect(b.getByTestId('comment-in-line')).toContainText('En attente, Shiro répond sur')
  await page.waitForTimeout(250)
  await b.screenshot({ path: 'test-results/comment-queue/fr-ink-2-in-line.png' })
  // Answer now: it runs beside the other.
  await b.getByTestId('comment-answer-now').click()
  await expect(b.getByTestId('comment-in-line')).toHaveCount(0)
  await expect(b.getByTestId('comment-answering')).toBeVisible()

  // Deleted while Shiro answers it: Shiro stops, and says so.
  await b.getByTestId('comment-more').click()
  await page.getByRole('menuitem', { name: 'Supprimer' }).click()
  await expect(
    page.getByText(/Shiro s’est arrêté.\s?: le commentaire a été supprimé\./),
  ).toBeVisible()
  await expect(b).toHaveCount(0)
})
