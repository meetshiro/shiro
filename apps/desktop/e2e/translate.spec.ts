import { expect, test, type Page, type Route } from '@playwright/test'

// Publish › Translations: French inside the book, with a model server on this computer standing
// in. Titles go first, then each scene paragraph by paragraph; Write shows it side by side, and a
// change in the original marks its paragraph until the writer keeps or updates it.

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
  return `${chunk({ content: text })}${chunk({}, 'stop')}data: [DONE]\n\n`
}

async function mockModel(page: Page) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    const all = JSON.stringify(body.messages)
    const last = body.messages.at(-1)!
    const said =
      typeof last.content === 'string'
        ? last.content
        : (last.content as { text?: string }[]).map((c) => c.text ?? '').join('')
    const asked = said.slice(said.lastIndexOf('Translate:') + 'Translate:'.length)
    // Every paragraph comes back under its marker, "translated".
    const reply = all.includes('titles and synopses')
      ? JSON.stringify({ titles: { project: 'Sel et silence' }, synopses: {} })
      : asked.replace(
          /^(\[\[\d+\]\])\n(.+)$/gm,
          (_m, k: string, p: string) => `${k}\nFR "${p.slice(0, 40)}"`,
        )
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(reply),
    })
  })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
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
              write: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
              ask: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
            },
          },
        ],
        mode: 'manual',
      }),
    )
    sessionStorage.setItem('seeded', '1')
  })
})

test('French lives inside the book and follows the original paragraph by paragraph', async ({
  page,
}) => {
  await mockModel(page)
  await page.goto('/#/p/sample/publish?section=translate')
  const section = page.getByTestId('translate')
  await section.getByTestId('add-language').click()
  await page.getByRole('option', { name: 'French' }).click()
  const fr = section.getByTestId('language-fr')
  await expect(fr).toContainText('Not started')
  await expect(fr).toContainText(
    /[\d,]+ words to translate in \d+ scenes, with .+\. Free on this computer\./,
  )
  await section.getByTestId('translate-fr').click()
  await expect(fr).toContainText(/(\d+) of \1 paragraphs up to date/, { timeout: 20000 })

  await fr.getByRole('button', { name: 'Open side by side' }).click()
  const view = page.getByTestId('translation-view')
  await expect(view).toBeVisible()
  const tr = view.locator('.cell.tr textarea').first()
  await expect(tr).toHaveValue(/^FR «\s.+\s»$/)
  await expect(page.getByTestId('language-pill')).toContainText('French')

  // The writer changes the original's first paragraph: its translation is marked.
  const src = view.locator('.cell.src textarea').first()
  await src.click()
  await src.press('End')
  await src.pressSequentially(' Then silence.')
  await expect(view.getByTestId('mark-changed')).toBeVisible({ timeout: 5000 })
  await view.getByRole('button', { name: 'Keep mine' }).click()
  await expect(view.getByTestId('mark-changed')).toHaveCount(0)

  // Back to the original: the change is in the scene.
  await page.getByRole('radio', { name: 'Original' }).click()
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toContainText('Then silence.')
})
