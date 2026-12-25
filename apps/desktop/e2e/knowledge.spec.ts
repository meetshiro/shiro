import { expect, test, type Page, type Route } from '@playwright/test'
import { newInWorld } from './worldNew'

// Story analysis, phase 4 (docs/analysis section 26): Knowledge reads who learns what in each
// scene and finds a character naming a secret before learning it; Mark as… takes the finding off;
// a first-person narrator's learning goes to the point of view; and a Wounds tracker made from its
// template flags a fight with a broken arm. A model server on this computer stands in for the
// local model.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const FERRY = 'Manuscript/01 Chapter 1/02 The Ferry.md'
const LETTER = 'Manuscript/02 Chapter 2/03 The Letter.md'
const FLATS = 'Manuscript/01 Chapter 1/01 Salt Flats.md'
const HARBOUR = 'Manuscript/03 Chapter 3/01 The Harbour.md'
const USED = 'Mara told Rousse that Oren had forged the letter.'
const LEARNED = 'I read it twice before I saw that Oren had forged my mother’s hand.'
const HURT = 'She had broken her arm on the rocks that winter.'

type Schema = { type?: string; properties?: Record<string, Schema>; items?: Schema }
type Body = {
  messages: { role: string; content: unknown }[]
  response_format?: { json_schema?: { name?: string; schema?: Schema } }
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

/** What the model reads in a scene, by part: Knowledge's lists and the Wounds tracker's. */
function items(key: string, prompt: string): object[] {
  if (key === 'uses' && prompt.includes(USED))
    return [{ subject: 'Mara Vey', value: 'The forged letter', quote: USED }]
  if (key === 'knows' && prompt.includes(LEARNED))
    // Mara tells The Letter in the first person: the model names her "I".
    return [
      { subject: 'I', value: 'The forged letter', stance: 'knows', how: 'read', quote: LEARNED },
    ]
  if (key === 'wounds' && prompt.includes(HURT))
    return [{ subject: 'Mara Vey', value: 'broken arm', quote: HURT }]
  return []
}

/** Fills the answer's schema: each part's list, inside each analyzer's object when merged. */
function fill(s: Schema, prompt: string): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(s.properties ?? {}))
    out[k] = v.type === 'object' ? fill(v, prompt) : v.type === 'array' ? items(k, prompt) : ''
  return out
}

async function mockModel(page: Page, calls: Body[]) {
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
    const schema = body.response_format?.json_schema?.schema
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(schema ? JSON.stringify(fill(schema, textOf(body))) : 'Nothing.'),
    })
  })
}

function seed(page: Page) {
  return page.addInitScript(() => {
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
  })
}

/** Moves within the app, as a link would, so the in-memory projects stay as they are. */
const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h
  }, hash)

/** Other apps change files of the project, one after the other. */
const outside = (page: Page, files: [path: string, change: string | null, whole?: string][]) =>
  page.evaluate(async (files) => {
    const fn = (
      window as unknown as {
        __shiroOutside: (
          id: string,
          p: string,
          t: string | ((old: string) => string),
        ) => Promise<void>
      }
    ).__shiroOutside
    for (const [path, add, whole] of files)
      await fn('sample', path, whole ?? ((old: string) => old.replace(/\n*$/, `\n\n${add}\n`)))
  }, files)

const frontMatter = (page: Page, path: string, line: string) =>
  page.evaluate(
    ([path, line]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside('sample', path, (old) =>
        old.replace(/^type: scene\n/m, `type: scene\n${line}\n`),
      ),
    [path, line] as const,
  )

/** Selects words of the scene's text as the writer would, through the editor. */
async function select(page: Page, words: string) {
  await page.evaluate((words) => {
    type Ed = {
      state: {
        doc: { descendants(f: (n: { isText: boolean; text?: string }, pos: number) => void): void }
      }
      chain(): {
        focus(): { setTextSelection(r: { from: number; to: number }): { run(): void } }
      }
    }
    const ed = (document.querySelector('.ProseMirror') as unknown as { editor: Ed }).editor
    let from = -1
    ed.state.doc.descendants((n, pos) => {
      if (from < 0 && n.isText && n.text!.includes(words)) from = pos + n.text!.indexOf(words)
    })
    ed.chain()
      .focus()
      .setTextSelection({ from, to: from + words.length })
      .run()
  }, words)
}

const knowledgeReads = (calls: Body[], words: string) =>
  calls.filter((c) => textOf(c).includes('Read who learns what') && textOf(c).includes(words))

/**
 * Makes a secret in the series' World, under Secrets. Secrets have a template (Clue), so a new one
 * opens on its title page: Blank is chosen, and Enter makes it.
 */
async function makeSecret(page: Page, name: string) {
  await go(page, '#/p/sample/world')
  await newInWorld(page, 'Secret')
  const title = page.getByRole('textbox', { name: 'Name', exact: true })
  await title.fill(name)
  await title.press('Enter')
  await expect(page.getByRole('link', { name }).first()).toBeVisible()
}

test('Knowledge on a 60-scene book finds Mara naming the forger before learning it; a mistaken mark takes it off', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await seed(page)
  const calls: Body[] = []
  await mockModel(page, calls)
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  await makeSecret(page, 'The forged letter')
  await go(page, '#/p/sample/board')

  // The sample's nine scenes, and 51 more in a fifth chapter: a 60-scene book.
  const more: [string, null, string][] = Array.from({ length: 51 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0')
    return [
      `Manuscript/05 Chapter 5/${n} Tide ${n}.md`,
      null,
      `---\nid: SAMPLE05${n}\ntype: scene\npov: "[[Mara]]"\n---\n\nThe tide came in over the flats, and went out again, and Mara counted the days.\n`,
    ]
  })
  await outside(page, more)
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Tide 51' })).toBeVisible()

  // Mara names the forger on the ferry, and learns it only in The Letter, which she tells in the
  // first person.
  await outside(page, [
    [FERRY, USED],
    [
      LETTER,
      null,
      `---\nid: SAMPLE0203\ntype: scene\npov: "[[Mara]]"\n---\n\nThe handwriting was my mother’s. ${LEARNED}\n`,
    ],
  ])
  await expect
    .poll(() => knowledgeReads(calls, USED).length, { timeout: 120_000 })
    .toBeGreaterThan(0)
  await expect
    .poll(() => knowledgeReads(calls, LEARNED).length, { timeout: 120_000 })
    .toBeGreaterThan(0)
  // Knowledge reads within scene-info's call, with the secrets in the prompt.
  expect(textOf(knowledgeReads(calls, USED)[0]!)).toContain('- The forged letter')

  await go(page, '#/p/sample/world?view=continuity')
  const finding = page
    .getByTestId('continuity-finding')
    .filter({ hasText: 'Mara Vey uses The forged letter before learning it.' })
  await expect(finding).toHaveCount(1)

  // The first-person narrator's learning is Mara's.
  await go(page, '#/p/sample/world')
  await page.getByRole('link', { name: 'Mara Vey' }).first().click()
  const knows = page.getByTestId('entry-knowledge').getByTestId('knows')
  await expect(knows.filter({ hasText: 'The forged letter' })).toContainText('The Letter')

  // Who knows what, on the Secrets folder's page in World: secrets are World entries, so the
  // matrix of characters and the reader by secret is World's, not a chart of the Board.
  await go(page, '#/p/sample/world?folder=secret')
  const matrix = page.getByTestId('who-knows-what')
  await expect(matrix.getByRole('columnheader', { name: 'The forged letter' })).toBeVisible()
  await expect(matrix.getByRole('row', { name: /^Mara Vey/ })).toContainText('The Letter')

  // The writer marks the passage as a mistaken belief: she guessed, and guessed right.
  await go(page, '#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText(USED)
  await select(page, USED)
  await page.getByRole('toolbar').getByTestId('selection-more').click()
  await page.getByRole('toolbar').getByRole('menuitem', { name: 'Mark as…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Mark as' })
  await dialog.locator('[data-mark-kind="mistaken"]').click()
  await dialog.getByRole('button', { name: 'Mark', exact: true }).click()
  await expect(dialog).toBeHidden()
  // The passage is underlined in the mark's colour, across the names inside it.
  await expect
    .poll(() => page.locator('.story-mark.line-wavy').allTextContents())
    .toEqual(['Mara', ' told ', 'Rousse', ' that Oren had forged the letter.'])

  await go(page, '#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  await expect(finding).toHaveCount(0)
})

test('a Wounds tracker made from its template flags a fight with a broken arm', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await seed(page)
  const calls: Body[] = []
  await mockModel(page, calls)
  await page.goto('/#/p/sample/world?view=trackers')
  await expect(page.getByRole('heading', { name: 'Trackers', level: 1 })).toBeVisible()
  await page.getByTestId('tracker-new').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByTestId('tracker-source')).toHaveValue(/kind: tracker/)
  await page.getByTestId('tracker-save').click()
  const wounds = page.locator('[data-tracker="wounds"]')
  await expect(wounds).toContainText('Wounds and illness')
  await expect(wounds).toContainText('One check.')

  // Mara breaks her arm on the flats, and fights at the harbour.
  await frontMatter(page, FLATS, 'cast: ["[[Mara]]"]')
  await outside(page, [[FLATS, HURT]])
  await frontMatter(page, HARBOUR, 'keywords: [Fight]')

  await wounds.getByTestId('tracker-run').click()
  await expect
    .poll(
      () =>
        calls.filter((c) => textOf(c).includes('List each wound') && textOf(c).includes(HURT))
          .length,
      { timeout: 90_000 },
    )
    .toBeGreaterThan(0)

  await go(page, '#/p/sample/world?view=continuity')
  await expect(
    page
      .getByTestId('continuity-finding')
      .filter({ hasText: 'Mara Vey fights with a broken arm that has not healed.' }),
  ).toHaveCount(1)
})
