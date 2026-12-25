import { expect, test, type Page, type Route } from '@playwright/test'
import { newInWorld } from './worldNew'

// A new entry's title page (docs/world, "A new entry"): New character opens on the same page as
// New project, with Blank, From a template and With AI. With AI, a model server on this computer
// stands in for Shiro.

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
    if (body.response_format?.json_schema?.name === 'entry_start') calls.push(body)
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(reply(body)),
    })
  })
}

function seed(page: Page, ai: object | null = null) {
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

const withModel = {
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

async function newCharacter(page: Page) {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Character')
  const start = page.getByTestId('entry-start')
  await expect(start).toBeVisible()
  return start
}

test('Blank: type a name, press Enter, and the character opens under it', async ({ page }) => {
  await seed(page)
  const start = await newCharacter(page)
  await expect(start.getByRole('heading', { name: 'New character' })).toBeVisible()
  const name = start.getByRole('textbox', { name: 'Name', exact: true })
  await expect(name).toBeFocused()
  await expect(start.getByRole('radio', { name: /^Blank/ })).toHaveAttribute('aria-checked', 'true')
  await expect(start.getByTestId('entry-start-go')).toHaveText('Create')

  // The arrows move between the ways in, as on New project.
  await start.getByRole('radio', { name: /^Blank/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(start.getByRole('radio', { name: /From a template/ })).toBeFocused()
  await expect(start.getByTestId('entry-start-go')).toHaveText('Choose a template')
  await page.keyboard.press('ArrowLeft')

  await name.fill('Odile Marchand')
  await name.press('Enter')
  await expect(start).toBeHidden()
  const page_ = page.getByRole('article', { name: 'Odile Marchand', exact: true })
  await expect(page_).toBeVisible()
  // Blank: no template row on the page it opens.
  await expect(page.getByTestId('entry-templates')).toHaveCount(0)
})

test('With AI: Shiro proposes the template and the fields, and only the ticked ones are kept', async ({
  page,
}) => {
  await seed(page, withModel)
  const calls: Body[] = []
  await mockModel(
    page,
    (b) =>
      b.response_format?.json_schema?.name === 'entry_start'
        ? JSON.stringify({
            name: 'Étienne Ravel',
            template: 'detective',
            fields: [
              { key: 'role', value: 'Police inspector in Rouen.' },
              { key: 'method', value: 'Procedure and patience.' },
              { key: 'blind_spot', value: 'His own family.' },
            ],
          })
        : '',
    calls,
  )
  const start = await newCharacter(page)
  await start.getByRole('radio', { name: /With AI/ }).click()
  await start.getByTestId('entry-start-go').click()
  const describe = start.getByTestId('entry-start-describe')
  await expect(describe).toBeFocused()
  await describe.fill(
    'Lucie’s older brother, Étienne Ravel. Police inspector in Rouen, good at his job, terrible at his family.',
  )
  await start.getByRole('button', { name: 'Fill in the fields' }).click()

  const proposal = start.getByTestId('entry-start-proposal')
  await expect(proposal).toContainText('Detective')
  await expect(proposal).toContainText('Procedure and patience.')
  // The name came from the description, and fills the title while it was empty.
  await expect(start.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
    'Étienne Ravel',
  )
  // What the template asks and the description did not answer stays a question.
  await expect(proposal).toContainText('Why does this case matter to them?')
  expect(JSON.stringify(calls[0])).toContain('Police inspector in Rouen')

  await proposal.getByRole('checkbox', { name: 'Keep Blind spot' }).uncheck()
  await start.getByRole('button', { name: 'Keep these' }).click()

  const entry = page.getByRole('article', { name: 'Étienne Ravel', exact: true })
  await expect(entry).toBeVisible()
  await expect(entry.locator('[data-field="method"] textarea')).toHaveValue(
    'Procedure and patience.',
  )
  await expect(entry.locator('[data-field="blind_spot"] textarea')).toHaveValue('')
  await expect(entry.locator('[data-field="blind_spot"] textarea')).toHaveAttribute(
    'placeholder',
    'What do they refuse to see?',
  )
  // The description is kept as the notes.
  await expect(entry.getByRole('textbox', { name: 'Text' })).toContainText(/terrible at his family/)
})

test('With AI is not offered while AI is off for the book', async ({ page }) => {
  await seed(page, { off: true })
  const start = await newCharacter(page)
  await expect(start.getByRole('radio', { name: /Blank/ })).toBeVisible()
  await expect(start.getByRole('radio', { name: /With AI/ })).toHaveCount(0)
})
