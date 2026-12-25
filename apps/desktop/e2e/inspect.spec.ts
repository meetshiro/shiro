import { expect, test, type Page, type Route } from '@playwright/test'

// The context inspector against a model server on this computer (an Ollama stand-in): what a
// ghost text and a chat turn sent, where it went, why each World entry went, and Leave out with
// Send again.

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

async function mockModel(page: Page, reply: () => string, calls: Body[]) {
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
      body: sse(reply()),
    })
  })
}

function seed(page: Page) {
  return page.addInitScript((model) => {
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
                write: { route: 'local', provider: 'ollama', modelId: model },
                ask: { route: 'local', provider: 'ollama', modelId: model },
              },
            },
          ],
          mode: 'manual',
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  }, MODEL)
}

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const sent = (b: Body) => JSON.stringify(b.messages)
/** Write's own requests: background analysis of the scene may call the model too. */
const writes = (calls: Body[]) => calls.filter((b) => sent(b).includes('The text before the caret'))

test('the ghost bar shows what Write sent; an entry left out is gone when sent again', async ({
  page,
}) => {
  await seed(page)
  const calls: Body[] = []
  await mockModel(
    page,
    () =>
      'She folded the letter smaller and kept walking toward the jetty, where the ferry already waited with its engine coughing in the cold.',
    calls,
  )
  await page.goto('/#/p/sample/write')
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('ControlOrMeta+j')
  const writeBar = page.getByRole('dialog', { name: 'Write with Shiro' })
  await writeBar.getByRole('textbox').press('Enter')
  await expect(text(page).locator('.ai-ghost')).toContainText('She folded the letter')

  await page
    .getByRole('toolbar', { name: 'Shiro’s text' })
    .getByRole('button', { name: 'What Shiro sent' })
    .click()
  const sheet = page.getByTestId('inspector')
  await expect(sheet.getByTestId('inspect-where')).toContainText('Ollama, on this computer')
  await expect(sheet.getByTestId('inspect-where')).toContainText('127.0.0.1:11434')
  await expect(sheet).toContainText('Free, on this computer')
  // What came back is readable at once, and each part says its first words.
  await expect(sheet.getByTestId('inspect-reply')).toContainText('She folded the letter')
  const parts = sheet.getByTestId('inspect-parts')
  await expect(parts.locator('[data-part="layer:instructions"]')).toBeVisible()
  await expect(parts.locator('[data-part="layer:project"]')).toContainText('Project:')
  // A part opens on its own page, with the whole of what was sent; back returns to the run.
  await parts.locator('[data-part="conversation"]').click()
  await expect(sheet.getByTestId('inspect-part')).toContainText('The text before the caret')
  await sheet.getByTestId('inspect-back').click()

  // Each World entry says why it went; leave the first one out and send again.
  const world = sheet.getByRole('region', { name: 'World entries sent' })
  const first = world.locator('li').first()
  const name = (await first.locator('.name').innerText()).trim()
  await expect(first.locator('.why')).toHaveText(/Named|In this book’s cast|You pinned it|Set to/)
  expect(sent(writes(calls)[0]!)).toContain(name)
  await first.getByRole('button', { name: `Leave out ${name}` }).click()
  const before = writes(calls).length
  await sheet.getByRole('button', { name: 'Send again' }).click()
  await expect.poll(() => writes(calls).length).toBeGreaterThan(before)
  await expect(world.locator('li.out', { hasText: name })).toBeVisible()
  const worldPart = (b: Body) => sent(b).split('World entries in view:')[1]?.split('End of the')[0]
  // Its entry is gone (other entries may still name it).
  expect(worldPart(writes(calls)[before]!)).not.toContain(`\\n${name} (`)
  expect(worldPart(writes(calls)[0]!)).toContain(`\\n${name} (`)
})

test('a chat reply links to what it sent, with the provider that received it', async ({ page }) => {
  await seed(page)
  const calls: Body[] = []
  await mockModel(
    page,
    () =>
      JSON.stringify({
        answer: 'Rousse runs the ferry.',
        action: 'none',
        instruction: '',
      }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  const box = panel.getByRole('textbox', { name: /^Ask Shiro/ })
  await box.fill('Who is Rousse?')
  await box.press('Enter')
  await expect(panel).toContainText('Rousse runs the ferry.')
  await panel.getByTestId('inspect-turn').click()
  const sheet = page.getByTestId('inspector')
  await expect(sheet.getByTestId('inspect-run')).toContainText('Who is Rousse?')
  // The writer's message and the reply, as they went and came back.
  await expect(sheet.getByTestId('inspect-message')).toContainText('Who is Rousse?')
  await expect(sheet.getByTestId('inspect-reply')).toHaveText('Rousse runs the ferry.')
  await expect(sheet.getByTestId('inspect-where')).toContainText('Ollama, on this computer')
  await expect(sheet.getByTestId('inspect-model')).toContainText('gemma-4-26b-a4b')
  // The reply's page keeps the structured answer as it came.
  await sheet.getByTestId('inspect-reply').click()
  await expect(sheet.getByTestId('inspect-part-name')).toHaveText('Reply')
  await expect(sheet.getByTestId('inspect-part').locator('pre')).toContainText('"answer"')
  // It stays open beside the conversation; Close shuts it.
  await expect(panel).toBeVisible()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(sheet).toHaveCount(0)
})
