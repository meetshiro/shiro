import { expect, test, type Page, type Route } from '@playwright/test'
import { optionValues, pickOption } from './select'

const chatBox = (page: Page) =>
  page.getByRole('complementary', { name: 'Shiro' }).getByRole('textbox', { name: /^Ask Shiro/ })

// Voice (AI spec section 5.6), against a model server on this computer (an Ollama stand-in):
// the writer learns Mara's voice from her scenes, saves it to the project, and Voice drift scores
// one of her scenes against it (scores themselves are covered by packages/ai/test/voice.test.ts).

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

const VOICE = {
  summary: 'Close third on Mara, plain and physical, in the past tense.',
  diction: ['Plain words for weather, rope and stone.'],
  rhythm: ['Short sentences; a longer one lands at the end of a paragraph.'],
  pov_tense: ['Close third person on Mara, past tense.'],
  dialogue: ['Few tags, and only said.'],
  imagery: ['Detail from the sea and the lamp, rarely a simile.'],
  never: ['Never explain what Mara feels.'],
  banned: ['tapestry'],
  short: 'Close third on Mara, past tense. Short, plain sentences. Few tags. Show, never explain.',
  excerpts: [],
}

test('a writer learns a POV voice and checks a scene for drift', async ({ page }) => {
  const calls: Body[] = []
  await mockModel(
    page,
    (b) => {
      const s = JSON.stringify(b)
      if (s.includes('The voice, from the skill')) return JSON.stringify({ comments: [] })
      return JSON.stringify(VOICE)
    },
    calls,
  )
  await page.goto('/#/settings/skills?from=sample')
  await page.getByTestId('skill-learn').click()
  const dialog = page.getByTestId('learn-voice')
  const who = dialog.getByRole('combobox', { name: 'Whose voice' })
  const mara = (await optionValues(who)).find((value) => value.includes('Mara'))
  await pickOption(who, mara!)
  await expect(dialog).toContainText('Used only in scenes told from')
  await expect(dialog.getByTestId('learn-words')).not.toHaveText('0 words')
  await dialog.getByTestId('learn-voice-run').click()

  const editor = page.getByTestId('skill-editor')
  await expect(editor.getByRole('textbox', { name: 'Title' })).toHaveValue(`${mara}’s voice`)
  await editor.getByTestId('skill-tab-settings').click()
  await expect(editor.getByRole('textbox', { name: 'Point of view' })).toHaveValue(mara!)
  await expect(editor.getByRole('textbox', { name: 'Words this voice never uses' })).toHaveValue(
    'tapestry',
  )
  await expect(editor.getByTestId('voice-measured')).toContainText('Measured from')
  // Skills are always the writer's: a learned voice goes to Mine, never to the project.
  await expect(editor.getByRole('radio', { name: 'This project' })).toHaveCount(0)
  await editor.getByRole('button', { name: 'Save' }).click()
  await expect(editor).toBeHidden()
  await expect(page.getByTestId('skill-mine')).toContainText(`${mara}’s voice`)
  await expect(page.getByTestId('skill-mine')).toContainText(`POV: ${mara}`)
  const learnt = JSON.stringify(calls[0]!.messages)
  expect(learnt).toContain('point of view')
  expect(learnt).toContain('Measured in code from')

  // A scene told by Mara, scored against her voice.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await chatBox(page).fill('/')
  await page.getByRole('option', { name: /Voice drift/ }).click()
  await chatBox(page).press('Enter')
  const thread = page.getByTestId('comments').getByRole('article', { name: 'Comment by Shiro' })
  // The sample's scenes are short: the note says so, and the model still reads the scene.
  await expect(thread.first()).toContainText(`too short to score against “${mara}’s voice”`)
  expect(JSON.stringify(calls.at(-1)!.messages)).toContain('Close third person on Mara')
})
