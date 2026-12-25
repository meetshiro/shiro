import { expect, test, type Page, type Route } from '@playwright/test'
import { pickOption } from './select'

// "Make a skill from this" (docs/ai/skills.md), against a model server on this computer (an
// Ollama stand-in): from a chapter's menu, Shiro learns its voice and opens the skill editor; from
// the book's menu it learns a structure, which, once kept, can become the book's; and a scene's
// lessons can be added to a skill the writer has, change by change. What the model writes is
// covered by packages/ai/test/learn-skill.test.ts.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

type Body = { messages: { role: string; content: unknown }[] }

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

const VOICE = {
  summary: 'Close third on Mara, plain and physical, in the past tense.',
  diction: ['Plain words for weather, rope and stone.'],
  rhythm: ['Short sentences; a longer one lands at the end of a paragraph.'],
  pov_tense: ['Close third person on Mara, past tense.'],
  dialogue: ['Few tags, and only said.'],
  imagery: ['Detail from the sea and the lamp, rarely a simile.'],
  never: ['Never explain what Mara feels.'],
  banned: [],
  short: 'Close third on Mara, past tense. Short, plain sentences.',
  excerpts: [],
}

const STRUCTURE = {
  scope: 'book',
  name: 'Tide and turn',
  by: '',
  summary: 'Three movements, each ending on a turn of the tide.',
  parts: [
    { name: 'Low water', to: 30 },
    { name: 'Flood', to: 75 },
    { name: 'Ebb', to: 100 },
  ],
  beats: [
    { name: 'The wreck', at: 0, text: 'Open on the loss that starts it all.' },
    { name: 'The bell', at: 30, text: 'A sign that the past is not done.' },
    { name: 'The crossing', at: 60, text: 'The hero goes where she swore she would not.' },
    { name: 'Slack water', at: 90, text: 'Stillness before the last choice.' },
  ],
}

const CHANGES = {
  changes: [
    {
      op: 'add',
      section: 'Dialogue',
      from: '',
      to: 'Harbour slang in the dock scenes.',
      why: 'The ferry scene.',
    },
    {
      op: 'change',
      section: 'Dialogue',
      from: 'Few tags, and only said.',
      to: 'No tags past the first line.',
      why: '',
    },
  ],
}

async function mockModel(page: Page, calls: Body[] = []) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    const s = JSON.stringify(body)
    let reply = ''
    if (/You keep a writer.s skill up to date/.test(s)) reply = JSON.stringify(CHANGES)
    else if (/You find the structure a text follows/.test(s)) reply = JSON.stringify(STRUCTURE)
    else if (/take notes for a writing skill/.test(s))
      reply = JSON.stringify({ notes: ['Short sentences.'] })
    else if (/describes a writer.s voice/.test(s)) reply = JSON.stringify(VOICE)
    calls.push(body)
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(reply),
    })
  })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((model) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ locale: 'en', theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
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
        mode: 'manual',
      }),
    )
    sessionStorage.setItem('seeded', '1')
  }, MODEL)
})

async function fromChapter(page: Page, name: string) {
  const tree = page.getByRole('navigation', { name: 'Outline' })
  await tree.hover()
  await tree.getByRole('link', { name, exact: true }).click({ button: 'right' })
  await page.getByTestId('menu-make-skill').click()
  return page.getByTestId('make-skill')
}

/** Learns Chapter 1's voice and keeps it in the book, as a writer with no account does. */
async function learnChapterVoice(page: Page) {
  const dialog = await fromChapter(page, 'Chapter 1')
  await expect(dialog.getByRole('heading')).toHaveText('Make a skill from “Chapter 1”')
  // A part of the book starts on its voice; the writer can pick anything else.
  await expect(dialog.getByRole('radio', { name: /Its voice/ })).toBeChecked()
  await expect(dialog.getByTestId('make-skill-cost')).toContainText('read at once')
  await dialog.getByTestId('make-skill-run').click()
  const editor = page.getByTestId('skill-editor')
  await expect(editor.getByRole('textbox', { name: 'Title' })).toHaveValue('Chapter 1: voice')
  await editor.getByRole('button', { name: 'Save' }).click()
  await expect(editor).toBeHidden()
}

test('a chapter’s voice, learned from its menu, opens in the skill editor', async ({ page }) => {
  const calls: Body[] = []
  await mockModel(page, calls)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await learnChapterVoice(page)
  expect(JSON.stringify(calls[0]!.messages)).toContain('Measured in code from')

  // "Other" needs the writer's words before Shiro can start.
  const dialog = await fromChapter(page, 'Chapter 2')
  await dialog.getByRole('radio', { name: /Something else/ }).check()
  await expect(dialog.getByTestId('make-skill-run')).toBeDisabled()
  await dialog.getByTestId('make-skill-other-text').fill('the way each chapter ends')
  await expect(dialog.getByTestId('make-skill-run')).toBeEnabled()
})

test('a structure learned from the book can become the book’s', async ({ page }) => {
  await mockModel(page)
  await page.goto('/#/p/sample/board')
  await page.getByTitle('Switch project').click()
  await page.getByTestId('menu-make-skill-book').click()
  const dialog = page.getByTestId('make-skill')
  await dialog.getByRole('radio', { name: /Its structure/ }).check()
  await dialog.getByTestId('make-skill-run').click()
  const editor = page.getByTestId('skill-editor')
  await expect(editor.getByRole('textbox', { name: 'Title' })).toHaveValue('Tide and turn')
  await editor.getByRole('button', { name: 'Save' }).click()
  await expect(editor).toBeHidden()
  const notice = page.getByText('Use “Tide and turn” as this book’s structure?')
  await expect(notice).toBeVisible()
  await page.getByRole('button', { name: 'Use it' }).click()

  await page.goto('/#/settings/structure?from=sample')
  await expect(page.getByTestId('structure-settings')).toContainText('Tide and turn')
})

test('a scene’s lessons are added to a skill, change by change', async ({ page }) => {
  await mockModel(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await learnChapterVoice(page)

  const tree = page.getByRole('navigation', { name: 'Outline' })
  await tree.hover()
  await tree.locator('a[data-scene]').first().click({ button: 'right' })
  await page.getByTestId('menu-make-skill').click()
  const dialog = page.getByTestId('make-skill')
  await pickOption(dialog.getByTestId('make-skill-into'), { label: 'Add to “Chapter 1: voice”' })
  // A structure is its own skill: nothing to add one to.
  await expect(dialog.getByRole('radio', { name: /Its structure/ })).toHaveCount(0)
  await dialog.getByRole('radio', { name: /Its voice/ }).check()
  await dialog.getByTestId('make-skill-run').click()

  const changes = dialog.getByTestId('make-skill-changes')
  await expect(changes.getByRole('listitem')).toHaveCount(2)
  await expect(changes).toContainText('Harbour slang in the dock scenes.')
  // The writer keeps one of the two.
  await changes.getByRole('checkbox').nth(1).uncheck()
  await dialog.getByTestId('make-skill-keep').click()
  await expect(page.getByText('“Chapter 1: voice” updated with 1 change.')).toBeVisible()
})
