import { expect, type Page, type Route } from '@playwright/test'
import { deflateSync } from 'node:zlib'

// What the With AI specs share (with-ai.spec.ts and those beside it): a model server on this
// computer standing in for Shiro, answering each call by the name of its schema; the device
// seeded with With AI open; the way from New project to the steps; a picture for the covers.

export const MODEL = 'gemma-4-26b-a4b'
export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

export const REPLIES: Record<string, unknown> = {
  reading: {
    fiction: true,
    genre: 'horror',
    template: 'horror',
    structure: '',
    words: 0,
    found: ['Maëlle and Yann', 'Quiet and eerie'],
    missing: ['What the island does'],
    answers: [],
    plan: [],
  },
  steps: {
    steps: [
      {
        title: 'The cast',
        description: 'Everyone your notes name.',
        tip: '',
        questions: [
          {
            type: 'people',
            question: 'Who is in it?',
            why: '',
            into: 'cast',
            answer: '',
            suggestion: '',
            choices: [],
            picked: [],
            rows: [],
            unit: '',
            people: [
              {
                name: 'Maëlle',
                role: 'lead',
                line: 'A retired mapmaker',
                added: false,
                why: '',
                slot: 'lead',
              },
              { name: 'Yann', role: 'mentioned', line: '', added: false, why: '', slot: '' },
            ],
          },
        ],
      },
      {
        title: 'The story',
        description: '',
        tip: '',
        questions: [
          {
            type: 'text',
            question: 'The book in one sentence',
            why: '',
            into: 'logline',
            answer: 'A mapmaker tests her husband’s impossible map.',
            suggestion: '',
            choices: [],
            picked: [],
            rows: [],
            unit: '',
            people: [],
          },
          {
            type: 'list',
            question: 'How it goes',
            why: '',
            into: 'synopsis',
            answer: '',
            suggestion: '',
            choices: [],
            picked: [],
            rows: ['Beginning: Maëlle finds the island in Yann’s maps.', 'End: She stays.'],
            unit: '',
            people: [],
          },
        ],
      },
    ],
    styles: [
      {
        name: 'Salt and hush',
        line: 'Close, quiet, short',
        rules: 'Close third on Maëlle. Short sentences. The sea in every scene.',
        sample: 'The map was wrong, and Maëlle had never once been wrong.',
      },
      {
        name: 'Gothic tide',
        line: 'Long sentences, dread',
        rules: 'Long sentences. Dread before every reveal.',
        sample: 'The fog came in off the sound the way grief comes, all at once and then for good.',
      },
    ],
    samples: [{ id: 'own', sample: 'Maëlle found the island on a map her husband drew.' }],
    style: 'written-1',
    prose: false,
  },
  outline: {
    chapters: [
      {
        title: 'The inventory',
        part: '',
        scenes: [
          {
            title: 'Yann’s desk',
            synopsis: 'She finds it.',
            beat: '',
            card: '',
            // What the book uses, as a scene made by hand has it (docs/start-with-ai).
            label: 'Dread',
            pov: 'Maëlle',
            cast: [],
            place: 'The quay',
            plotline: '',
            props: { dread: 6 },
          },
        ],
      },
      {
        title: 'Low water',
        part: '',
        scenes: [{ title: 'Fog', synopsis: 'She sees it.', beat: '', card: '' }],
      },
    ],
  },
  // Make the book's Notebook entries beside the cast.
  entries: { entries: [{ kind: 'place', name: 'The quay', line: 'Where the ferry used to run.' }] },
  fields: { beats: ['She opens the drawer.', 'The map is not hers.'] },
  // The first draft engine: a brief before each scene, the story ledger after it.
  scene_brief: {
    going_in: 'Maëlle grieves, the drawer untouched since the funeral.',
    goal: 'To know what Yann hid.',
    turn: 'The map shows an island that is not there.',
    last_image: 'The lamp on the empty sea.',
    threads: [],
    avoid: '',
  },
  story_ledger: {
    happened: 'Maëlle forces the drawer and finds the map.',
    people: [{ name: 'Maëlle', where: 'the attic', state: 'shaken', knows: 'the island is drawn' }],
    opened: ['Who drew the island?'],
    closed: [],
    facts: ['The drawer lock is broken.'],
    phrases: [],
    delivered: ['p1'],
  },
  // The next level: setups and payoffs tied to beats, the characters' voices, the taste check.
  payoffs: {
    payoffs: [
      {
        what: 'A brass compass that points away from north.',
        pays: 'The compass leads her to the island.',
        setup_scene: 1,
        setup_beat: 1,
        payoff_scene: 3,
        payoff_beat: 1,
      },
    ],
  },
  voices: { voices: [] },
  taste: { rules: ['Keep more dialogue than description.'] },
}

/** Structured replies as JSON; prose (a scene's text, no schema) as it is. */
const reply = (r: unknown) => (typeof r === 'string' ? r : JSON.stringify(r ?? {}))
export const PROSE =
  'The drawer stuck, then gave. Inside, under the tide tables, a map she had never seen.'

type Body = { response_format?: { json_schema?: { name?: string } } }

export function sse(text: string): string {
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

/** A reply, or a reply made from the request's body. */
const answer = (r: unknown, body: string) =>
  typeof r === 'function' ? (r as (b: string) => unknown)(body) : r

export async function mockModel(
  page: Page,
  asked: string[] = [],
  /** Replies of its own by schema name, and a promise Reading waits on before it answers. */
  o: {
    replies?: Record<string, unknown>
    readingAfter?: Promise<void>
    bodies?: string[]
    /** Unnamed calls answer in prose while this holds. */
    prose?: () => boolean
    /** Every call's body, prose ones too. */
    calls?: string[]
    /** A prose call waits on this before it answers. */
    holdProse?: () => Promise<void>
    /** The outline call waits on this before it answers; `false` makes it fail. */
    holdOutline?: () => Promise<boolean | void>
    /** A With AI comment's answer waits on this. */
    holdComment?: () => Promise<void>
    /** Calls by schema name that fail while this says so. */
    fails?: (name: string) => boolean
  } = {},
) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const name = (req.postDataJSON() as Body).response_format?.json_schema?.name ?? ''
    asked.push(name)
    o.calls?.push(req.postData() ?? '')
    // A comment on the outline in With AI: Shiro answers it in a line.
    if ((req.postData() ?? '').includes('setting this book up with you in With AI')) {
      await o.holdComment?.()
      return r.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: sse(
          JSON.stringify({ answer: 'The opening moves well; I left the outline as it is.' }),
        ),
      })
    }
    // A scene written (the first draft): prose, once the test says the draft has started.
    if (!name && o.prose?.()) {
      await o.holdProse?.()
      return r.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: sse(PROSE),
      })
    }
    o.bodies?.push(req.postData() ?? '')
    if (o.fails?.(name))
      return r.fulfill({ status: 503, headers: CORS, body: 'Service Unavailable' })
    if (name === 'reading' && o.readingAfter) await o.readingAfter
    // A call the writer stopped is answered after it was cancelled: nothing to answer then.
    if (name === 'outline' && (await o.holdOutline?.()) === false)
      return r.fulfill({ status: 500, headers: CORS, body: 'The model fell over.' }).catch(() => {})
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(reply(answer(o.replies?.[name] ?? REPLIES[name], req.postData() ?? ''))),
    })
  })
}

/** `guided`: tours on, the first run answered and Home's tour seen, so a lens's tour comes on its first visit. */
export function seed(page: Page, guided = false) {
  return page.addInitScript((guided) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      // With AI is locked in the app for now; this opens its door on this device.
      localStorage.setItem('shiro.withAi', 'open')
      if (guided) {
        // The in-memory build runs tours only when asked (onboarding store, `demo`).
        localStorage.setItem('shiro.firstRun', 'show')
        localStorage.setItem(
          'shiro.onboarding',
          JSON.stringify({
            answers: { locale: 'en', ai: true, level: 'some', at: '2026-11-01T00:00:00.000Z' },
            toured: ['home'],
          }),
        )
      }
      localStorage.setItem(
        'shiro.ai',
        JSON.stringify({
          setups: [
            {
              id: 'balanced',
              kind: 'balanced',
              chains: {},
              leads: {
                write: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
                ask: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
              },
            },
          ],
          mode: 'manual',
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  }, guided)
}

export async function spark(page: Page, title: string, keys = false) {
  await page.goto('/#/')
  const titlePage = page.getByTestId('new-project-page')
  await page.getByTestId('new-project-card').click()
  await expect(titlePage.getByLabel('Title')).toBeFocused()
  await page.keyboard.type(title)
  await titlePage.getByRole('radio', { name: /With AI/ }).click()
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage.getByTestId('start-spark')).toBeVisible()
  // The book is named, so the caret waits in what to tell Shiro about it.
  await expect(titlePage.getByTestId('start-spark-text')).toBeFocused()
  // The language is on the book's face; the chip beside where the book lives is the AI setup alone,
  // to check or change without going back to the doors.
  await expect(titlePage.getByTestId('create-details')).toHaveText(/Balanced/)
  await expect(titlePage.getByTestId('create-details')).not.toContainText('English')
  await titlePage
    .getByTestId('start-spark-text')
    .fill(
      'Maëlle, a retired mapmaker in Brittany, finds her late husband Yann’s maps of an island that doesn’t exist. Quiet, a bit eerie.',
    )
  await expect(titlePage.getByTestId('create-go')).toHaveText('Start')
  if (keys) {
    // Enter is a new paragraph in the notes; Cmd+Enter (Ctrl+Enter) reads them, as the hint says.
    await expect(titlePage.locator('.actions .or')).toHaveText(/^or press (⌘|Ctrl) Enter$/)
    await titlePage.getByTestId('start-spark-text').press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Told in winter.')
    await expect(titlePage.getByTestId('start-spark')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+Enter')
  } else {
    await titlePage.getByTestId('create-go').click()
    // Pressed, it locks at once: it says what it is doing, takes no second press, and neither
    // the words nor Cmd+Enter can send them again.
    const go = titlePage.getByTestId('create-go')
    await expect(go).toHaveText('Starting…')
    await expect(go).toBeDisabled()
    await expect(go).toHaveAttribute('aria-busy', 'true')
    await expect(titlePage.locator('.actions .or')).toHaveCount(0)
  }
  const sheet = page.getByTestId('setting-up-sheet')
  await expect(sheet).toBeVisible({ timeout: 20_000 })
  return sheet
}

/** A plain picture of `w` × `h` in one colour, as a PNG: a cover from the fake Replicate. */
export function picture(rgb: [number, number, number], w = 40, h = 60): Buffer {
  const crc = (b: Buffer) => {
    let c = ~0
    for (const x of b) {
      c ^= x
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
    return ~c >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc(body))
    return Buffer.concat([len, body, sum])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0)
  head.writeUInt32BE(h, 4)
  head.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill(rgb).flat())])
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
