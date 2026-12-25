import { expect, test, type Page, type Route } from '@playwright/test'
import { pickOption } from './select'

// World rules (docs/analysis 13.6): a lore entry switched on is checked against the scenes that
// name it. A model server on this computer stands in for the local model.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const FERRY = 'Manuscript/01 Chapter 1/02 The Ferry.md'
const FLATS = 'Manuscript/01 Chapter 1/01 Salt Flats.md'
const LORE = 'World/Lore/Salt magic.md'
const BROKEN = 'Mara worked salt magic at noon and paid nothing for it.'
const UNNAMED = 'The lamp burned on at noon, and no one said why.'
const MESSAGE = 'Mara works it at noon, and it works only after dark.'
const lore = (extra = '') =>
  `---\nid: SAMPLEWRULE\ntype: lore\nrule: Salt magic works only after dark.\n${extra}---\n\nThe old craft.\n`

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
  return `${chunk({ content: text })}${chunk({}, 'stop')}data: [DONE]\n\n`
}

const textOf = (b: Body) =>
  b.messages
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)))
    .join('\n')

/** Answers a chapter review with the finding when it reads the passage; anything else, nothing. */
async function mockModel(page: Page, reviews: Body[]) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    const review = body.response_format?.json_schema?.name === 'chapter_review'
    if (review) reviews.push(body)
    const findings =
      review && textOf(body).includes(BROKEN) ? [{ message: MESSAGE, quote: BROKEN }] : []
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(JSON.stringify({ findings })),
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

const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h
  }, hash)

/** Other apps change files of the series, where the sample's World and trackers are. */
const outside = (page: Page, files: [path: string, text: string][]) =>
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
    for (const [path, text] of files) await fn('tide-keepers', path, text)
  }, files)

const addTo = (page: Page, path: string, words: string) =>
  page.evaluate(
    async ([path, words]) => {
      await (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside('sample', path, (old) => old.replace(/\n*$/, `\n\n${words}\n`))
    },
    [path, words] as const,
  )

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

async function openRule(page: Page) {
  await go(page, '#/p/sample/world')
  await page.getByRole('link', { name: 'Salt magic' }).first().click()
  return page.getByRole('switch', { name: 'Check the book against this rule' })
}

test('a rule switched on finds the passage that breaks it; a dream mark and the switch take it off', async ({
  page,
}) => {
  await seed(page)
  const reviews: Body[] = []
  await mockModel(page, reviews)
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  await addTo(page, FERRY, BROKEN)
  await addTo(page, FLATS, UNNAMED)
  await outside(page, [[LORE, lore()]])

  // Nothing to check yet: no button.
  const run = page.getByRole('button', { name: 'Check the world’s rules' })
  await go(page, '#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  await expect(run).toHaveCount(0)

  const on = await openRule(page)
  await expect(on).toHaveAttribute('aria-checked', 'false')
  await on.click()
  await expect(on).toHaveAttribute('aria-checked', 'true')
  await go(page, '#/p/sample/world?view=continuity')
  await run.click()

  const group = page.getByRole('region', { name: 'World rules' })
  const finding = group.getByTestId('continuity-finding')
  await expect(finding).toContainText(MESSAGE)
  // It names the rule and opens it.
  await expect(finding.getByRole('button', { name: 'Salt magic' })).toBeVisible()
  await expect(finding).toContainText('The Ferry')

  // Only the scene that names the rule went to the model, with the rule.
  expect(reviews).toHaveLength(1)
  expect(textOf(reviews[0]!)).toContain('Salt magic works only after dark.')
  expect(textOf(reviews[0]!)).not.toContain(UNNAMED)

  // A dream may break the rule.
  await go(page, '#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText(BROKEN)
  await select(page, BROKEN)
  await page.getByRole('toolbar').getByTestId('selection-more').click()
  await page.getByRole('toolbar').getByRole('menuitem', { name: 'Mark as…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Mark as' })
  await dialog.locator('[data-mark-kind="dream"]').click()
  await dialog.getByRole('button', { name: 'Mark', exact: true }).click()
  await expect(dialog).toBeHidden()
  await go(page, '#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  await expect(group).toHaveCount(0)
})

test('switching a rule off takes its findings away', async ({ page }) => {
  await seed(page)
  await mockModel(page, [])
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  await addTo(page, FERRY, BROKEN)
  await outside(page, [[LORE, lore('check: true\n')]])
  await go(page, '#/p/sample/world?view=continuity')
  await page.getByRole('button', { name: 'Check the world’s rules' }).click()
  const group = page.getByRole('region', { name: 'World rules' })
  await expect(group.getByTestId('continuity-finding')).toContainText(MESSAGE)

  const on = await openRule(page)
  await expect(on).toHaveAttribute('aria-checked', 'true')
  await on.click()
  await expect(on).toHaveAttribute('aria-checked', 'false')
  await go(page, '#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  await expect(group).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Check the world’s rules' })).toHaveCount(0)
})

test('a rule links to the tracker that counts it, and says when Shiro cannot read it', async ({
  page,
}) => {
  await seed(page)
  await mockModel(page, [])
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  await outside(page, [
    [
      '.shiro/actions/mana.md',
      '---\nid: mana\nkind: tracker\ntitle: Mana\nfacts:\n  - id: mana\n    name: Mana\n    value: { type: number }\n---\n',
    ],
    [LORE, lore('check: true\n')],
  ])
  await openRule(page)
  const section = page.getByTestId('rule-check')
  await pickOption(section.getByRole('combobox', { name: 'Counted by' }), 'Mana')
  await section.getByRole('button', { name: 'Open Mana in Trackers' }).click()
  await expect(page.getByRole('heading', { name: 'Trackers', level: 1 })).toBeVisible()

  // The link is kept, and is not one of the rule's own fields.
  await openRule(page)
  await expect(section.getByRole('button', { name: 'Open Mana in Trackers' })).toBeVisible()
  await expect(page.locator('[data-field="tracker"]')).toHaveCount(0)
  await expect(page.locator('[data-field="check"]')).toHaveCount(0)

  // A rule hidden from Shiro cannot be checked, and the page says so.
  await outside(page, [[LORE, lore('check: true\ninclude: never\n')]])
  await expect(section).toContainText('Hidden from Shiro, so this rule is not checked.')
})
