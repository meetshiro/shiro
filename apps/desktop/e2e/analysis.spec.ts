import { expect, test, type Page, type Route } from '@playwright/test'
import { pickOption } from './select'
import { openScene, TestSync, type Writer } from './sync'

// Story analysis, phase 2 (docs/analysis section 26): Shiro reads each scene once it settles,
// through the analyzers in Publish › AI for this project, and mirrors what it reads into the scene's front
// matter with its quote. A model server on this computer stands in for the local model.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const HARBOUR = 'Manuscript/03 Chapter 3/01 The Harbour.md'
const QUOTE = 'Mara reached the harbour as the storm broke.'

type Body = {
  messages: { role: string; content: unknown }[]
  response_format?: { json_schema?: { name?: string; schema?: { properties?: object } } }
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

const textOf = (b: Body) =>
  b.messages
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)))
    .join('\n')

/**
 * The model reads a scene: one part of the answer per analyzer in the call. The synopsis follows
 * the length the prompt asks for; every value quotes the scene's first sentence.
 */
function reading(b: Body, quote: string, say?: () => string): string {
  const parts = Object.keys(b.response_format?.json_schema?.schema?.properties ?? {})
  const prompt = textOf(b)
  const beats = /in a list of beats/i.test(prompt)
  const synopsis = say
    ? say()
    : beats
      ? '- Mara reaches the harbour in the storm\n- The ferry is gone\n- Joss is waiting'
      : 'Mara reaches the harbour and finds the ferry gone.'
  // One analyzer alone answers with its own parts, not one part per analyzer.
  const props = (b.response_format?.json_schema?.schema?.properties ?? {}) as Record<
    string,
    { type?: string }
  >
  if (props.synopsis?.type === 'array')
    return JSON.stringify({ synopsis: [{ value: synopsis, quote }] })
  const out: Record<string, object> = {}
  for (const p of parts)
    out[p] =
      p === 'synopsis'
        ? { synopsis: [{ value: synopsis, quote }] }
        : { pov: [], cast: [], mentioned: [], location: [], story_time: [] }
  return JSON.stringify(out)
}

async function mockModel(page: Page, calls: Body[], quote = QUOTE, say?: () => string) {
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
    const named = body.response_format?.json_schema?.name
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(named === 'scene_reading' ? reading(body, quote, say) : '{}'),
    })
  })
}

const LOCAL_AI = {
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
  mode: 'manual',
}

function seed(page: Page) {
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
      localStorage.setItem('shiro.ai', JSON.stringify(ai))
      sessionStorage.setItem('seeded', '1')
    }
  }, LOCAL_AI)
}

const readings = (calls: Body[], text: string) =>
  calls.filter(
    (c) => c.response_format?.json_schema?.name === 'scene_reading' && textOf(c).includes(text),
  )

/** Moves within the app, as a link would, so the in-memory project stays as it is. */
const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h
  }, hash)

/**
 * Another app changes the scene: `synopsis` replaces its synopsis line (an empty string removes
 * it), `added` is a paragraph put at the end.
 */
const outside = (page: Page, change: { synopsis?: string; added?: string }) =>
  page.evaluate(
    ([path, change]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside('sample', path, (old) => {
        let text = old
        if (change.synopsis !== undefined)
          text = text.replace(
            /^synopsis: .*\n/m,
            change.synopsis ? `synopsis: ${change.synopsis}\n` : '',
          )
        if (change.added) text = text.replace(/\n$/, `\n\n${change.added}\n`)
        return text
      }),
    [HARBOUR, change] as const,
  )

test('a scene changed in another app is read again in the synopsis length the writer chose', async ({
  page,
}) => {
  test.setTimeout(150_000)
  await seed(page)
  const calls: Body[] = []
  await mockModel(page, calls)
  // The old Settings › Analysis link lands on Publish › AI for this project.
  await page.goto('/#/p/sample/write/settings/analysis')
  await expect(page).toHaveURL(/publish\?section=ai/)
  const synopsis = page.locator('[data-analyzer="synopsis"]')
  await expect(synopsis).toContainText('When a scene settles')

  // Leave the scene closed: the Board shows it.
  await go(page, '#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  const row = page.getByRole('row').filter({ hasText: 'The Harbour' })

  // Another app empties the synopsis and adds a line; once the scene settles, Shiro fills the
  // synopsis, in two sentences.
  await outside(page, { synopsis: '', added: 'The gulls had gone inland.' })
  await expect.poll(() => readings(calls, QUOTE).length, { timeout: 30_000 }).toBe(1)
  expect(textOf(readings(calls, QUOTE)[0]!)).toMatch(/in two sentences/i)
  await expect(row).toContainText('Mara reaches the harbour and finds the ferry gone.')

  // The writer asks for a list of beats. Shiro asks before reading the book again: not now.
  await go(page, '#/p/sample/publish?section=ai')
  await synopsis.getByRole('button', { name: 'Settings' }).click()
  await pickOption(synopsis.getByRole('combobox', { name: 'Length' }), 'a list of beats')
  const reread = page.getByTestId('analysis-reread')
  await expect(reread).toContainText('Your Description analyzer changed. Read the scene again?')
  await expect(reread).toContainText('Free with your local model.')
  await reread.getByRole('button', { name: 'Not now' }).click()
  await expect(reread).toBeHidden()
  await go(page, '#/p/sample/board')

  // Another app adds a paragraph. Within a minute, without the scene being opened, its synopsis
  // is rewritten as beats, and it keeps its quote.
  const added = 'Somewhere a bell rang twice, and then the harbour was quiet.'
  const before = calls.length
  await outside(page, { added })
  await expect.poll(() => readings(calls.slice(before), added).length, { timeout: 60_000 }).toBe(1)
  expect(textOf(readings(calls.slice(before), added)[0]!)).toMatch(/in a list of beats/i)
  expect(readings(calls, QUOTE)).toHaveLength(2)
  await expect(row).toContainText('The ferry is gone')

  await row.getByRole('button', { name: 'Edit details' }).click()
  const details = page.getByTestId('scene-details')
  // Shiro's list of beats reads as a list.
  await expect(
    details.getByTestId('synopsis-view').locator('li', { hasText: 'The ferry is gone' }),
  ).toBeVisible()
  // Shiro's synopsis carries its dot, whose card shows where it was read.
  await details.locator('.syn-line').getByTestId('sync-dot').click()
  const card = page.getByTestId('sync-card')
  await expect(card.getByTestId('sync-quote')).toContainText(QUOTE)
  // Undo brings the one before back, as the writer's: the dot goes hollow and Shiro leaves it be.
  await card.getByTestId('sync-undo').click()
  await expect(details.getByTestId('synopsis-view')).toContainText(
    'Mara reaches the harbour and finds the ferry gone.',
  )
})

test('a synced field shows its dot; Read again updates it in place, and Undo takes it back', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await seed(page)
  const calls: Body[] = []
  let say = 'Mara reaches the harbour and finds the ferry gone.'
  await mockModel(page, calls, QUOTE, () => say)
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  const row = page.getByRole('row').filter({ hasText: 'The Harbour' })
  await outside(page, { synopsis: '', added: 'The gulls had gone inland.' })
  await expect.poll(() => readings(calls, QUOTE).length, { timeout: 30_000 }).toBe(1)
  await expect(row).toContainText(say)

  await row.getByRole('button', { name: 'Edit details' }).click()
  const details = page.getByTestId('scene-details')
  const syn = details.locator('.syn-line')
  await expect(syn.getByTestId('sync-dot')).toHaveAttribute('data-state-sync', 'synced')

  // Read again, from the dot's card: the new synopsis lands, and the line says so.
  say = 'The gulls have gone inland; Mara waits for a ferry that will not come.'
  await syn.getByTestId('sync-dot').click()
  await page.getByTestId('sync-card').getByTestId('sync-refresh').click()
  await expect.poll(() => readings(calls, QUOTE).length, { timeout: 30_000 }).toBe(2)
  await expect(details.getByTestId('synopsis-view')).toContainText(say)
  await expect(details.getByTestId('sync-line')).toContainText('Updated')

  // Undo, from the card still pinned open, goes back to the synopsis before, which is then the
  // writer's.
  const card = page.getByTestId('sync-card')
  await card.getByTestId('sync-undo').click()
  await expect(details.getByTestId('synopsis-view')).toContainText(
    'Mara reaches the harbour and finds the ferry gone.',
  )
  await expect(syn.getByTestId('sync-dot')).toHaveAttribute('data-state-sync', 'own')
})

test('the footer sign names the scene Shiro reads; Stop drops the read unwritten', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await seed(page)
  const calls: Body[] = []
  // Shiro's read of the scene waits until the test lets it answer.
  let release: () => void = () => {}
  const held = new Promise<void>((r) => (release = r))
  await mockModel(page, calls, QUOTE, () => 'Mara reaches the harbour and finds the ferry gone.')
  await page.route('http://127.0.0.1:11434/v1/chat/completions', async (r: Route) => {
    if (r.request().method() === 'OPTIONS') return r.fallback()
    const named = (r.request().postDataJSON() as Body).response_format?.json_schema?.name
    if (named !== 'scene_reading') return r.fallback()
    calls.push(r.request().postDataJSON() as Body)
    await held
    await r.abort().catch(() => {})
  })
  await page.goto('/#/p/sample/write')
  const sign = page.getByTestId('reading-sign')
  await expect(page.getByTestId('word-count')).toBeVisible({ timeout: 20_000 })
  await expect(sign).toBeHidden()

  // Another app changes The Harbour, which is not the scene open: the footer names it.
  await outside(page, { synopsis: '', added: 'The gulls had gone inland.' })
  await expect(sign).toContainText('Reading The Harbour', { timeout: 30_000 })
  await sign.click()
  const card = page.getByTestId('reading-card')
  await expect(card).toContainText('Shiro is reading')
  await expect(card).toContainText('The Harbour')

  // Stop: the sign goes, a notice says so, and nothing from the read is written.
  await card.getByTestId('reading-stop').click()
  await expect(sign).toBeHidden()
  await expect(page.getByTestId('notice')).toContainText('Reading stopped')
  release()
  await go(page, '#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  const row = page.getByRole('row').filter({ hasText: 'The Harbour' })
  await expect(row).toBeVisible()
  await expect(row).not.toContainText('finds the ferry gone')
  expect(readings(calls, QUOTE)).toHaveLength(1)
})

test('Stop syncing asks where; in every scene, Fields turns it back on', async ({ page }) => {
  test.setTimeout(120_000)
  await seed(page)
  const calls: Body[] = []
  await mockModel(page, calls, QUOTE)
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  const row = page.getByRole('row').filter({ hasText: 'The Harbour' })
  await outside(page, { synopsis: '', added: 'The gulls had gone inland.' })
  await expect.poll(() => readings(calls, QUOTE).length, { timeout: 30_000 }).toBe(1)

  await row.getByRole('button', { name: 'Edit details' }).click()
  const details = page.getByTestId('scene-details')
  const dot = details.locator('.syn-line').getByTestId('sync-dot')
  await expect(dot).toHaveAttribute('data-state-sync', 'synced')
  // A field Shiro could fill shows its hollow dot without being pointed at.
  const own = details.locator('.row').filter({ hasText: 'Story time' }).getByTestId('sync-dot')
  await expect(own).toHaveAttribute('data-state-sync', 'own')
  await expect(own).toBeVisible()
  expect(await own.evaluate((e) => Number(getComputedStyle(e).opacity))).toBeGreaterThan(0)

  // Stop syncing asks: only this scene, or every scene. Cancel changes nothing.
  await dot.click()
  await page.getByTestId('sync-card').getByTestId('sync-stop').click()
  const ask = page.getByTestId('stop-sync')
  await expect(ask).toContainText('Stop syncing Description?')
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(dot).toHaveAttribute('data-state-sync', 'synced')

  await dot.click()
  await page.getByTestId('sync-card').getByTestId('sync-stop').click()
  await page.getByTestId('stop-everywhere').click()
  await expect(dot).toHaveAttribute('data-state-sync', 'own')
  await expect(details.getByTestId('synopsis-view')).toContainText('finds the ferry gone')

  // Fields shows which fields Shiro keeps in sync, beside Built-in; Story time still is.
  await page.getByTestId('page-more').click()
  await page.getByTestId('edit-fields').click()
  const fields = page.getByTestId('edit-fields')
  const time = page.getByTestId('sync-book-story_time')
  await expect(time).toHaveAttribute('aria-pressed', 'true')
  await time.click()
  await expect(time).toHaveAttribute('aria-pressed', 'false')
  await time.click()
  await expect(time).toHaveAttribute('aria-pressed', 'true')
  await expect(fields).toBeVisible()
})

test('an edited analyzer says so, and Reset brings Shiro’s prompt back', async ({ page }) => {
  await seed(page)
  await mockModel(page, [])
  await page.goto('/#/p/sample/publish?section=ai')
  const synopsis = page.locator('[data-analyzer="synopsis"]')
  await expect(synopsis).toContainText('Shiro')
  await expect(synopsis.getByRole('button', { name: 'Reset' })).toHaveCount(0)

  await synopsis.getByRole('button', { name: 'Edit' }).click()
  const prompt = page.getByTestId('action-prompt')
  await expect(prompt).toHaveValue(/synopsis/i)
  const shiros = await prompt.inputValue()
  await prompt.fill('Write the synopsis as a haiku.\n\n{{scene}}')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(prompt).toBeHidden()

  await expect(synopsis).toContainText('Edited')
  await synopsis.getByRole('button', { name: 'Reset' }).click()
  await expect(synopsis.getByRole('button', { name: 'Reset' })).toHaveCount(0)
  await expect(synopsis).not.toContainText('Edited')

  await synopsis.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByTestId('action-prompt')).toHaveValue(shiros)
})

const INES: Writer = { id: 'u1', name: 'Ines Marlowe', email: 'ines@example.com', role: 'owner' }
const MARC: Writer = { id: 'u2', name: 'Marc Duval', email: 'marc@example.com', role: 'coauthor' }

test('one device of a cloud book reads it; the next takes over without reading a scene again', async ({
  browser,
}) => {
  test.setTimeout(150_000)
  const sync = new TestSync()
  const first = 'The keeper climbed the stairs.'
  const scene = await sync.seed(`${first}\n\nThe lamp was lit.\n`)
  const a = await sync.open(browser, INES, { ai: LOCAL_AI })
  const b = await sync.open(browser, MARC, { ai: LOCAL_AI })
  const callsA: Body[] = []
  const callsB: Body[] = []
  await mockModel(a.page, callsA, first)
  await mockModel(b.page, callsB, first)

  // Ines opens the book first and reads it; Marc's device sees that it reads elsewhere.
  const text = await openScene(a.page, scene.id)
  const claims = () =>
    [...sync.awareness.getStates().values()].filter((s) => typeof s.an === 'number').length
  await expect.poll(claims, { timeout: 20_000 }).toBe(1)
  await b.page.goto('/#/p/p1/publish?section=ai')
  await expect(b.page.getByTestId('analysis-elsewhere')).toBeVisible({ timeout: 20_000 })
  await b.page.goto('/#/p/p1/write')

  // Ines writes; once the scene settles, her device reads it, and only hers.
  await text.getByText('The lamp was lit.').click()
  await a.page.keyboard.press('End')
  await a.page.keyboard.type(' The sea was calm.')
  await expect.poll(() => readings(callsA, first).length, { timeout: 60_000 }).toBe(1)
  await expect(a.page.getByTestId('reading-sign')).toBeHidden({ timeout: 10_000 })
  expect(callsB).toHaveLength(0)

  // Ines closes Shiro: Marc's device takes over, and finds nothing left to read.
  await a.context.close()
  sync.leave(INES)
  await expect.poll(claims, { timeout: 10_000 }).toBe(1)
  // Marc stays in Write while his device takes over: it listens a few seconds, then claims.
  await b.page.waitForTimeout(12_000)
  expect(readings(callsB, first)).toHaveLength(0)
  await b.page.goto('/#/p/p1/publish?section=ai')
  await expect(b.page.getByTestId('analysis-elsewhere')).toBeHidden({ timeout: 20_000 })
  await b.context.close()
})
