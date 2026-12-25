import { expect, test, type Page, type Route } from '@playwright/test'

// Files in the chat (AI spec section 5.6): saved on the Uploads board, sent in the standard shape
// the model reads (an image part, a PDF file part), or as text, or not at all.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

type Part = {
  type: string
  text?: string
  image_url?: { url: string }
  file?: { filename: string; file_data: string }
}
type Body = { messages: { role: string; content: string | Part[] }[] }

function sse(model: string, text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  return `${chunk({ content: text })}${chunk({}, 'stop')}data: [DONE]\n\n`
}

/** Answers chat calls on `url` with `reply`, and keeps each request body. */
async function mock(page: Page, url: string, model: string, reply: string, calls: Body[]) {
  await page.route(/127\.0\.0\.1:(8737|1234|11434)\//, (r) => r.abort())
  await page.route(url, async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: model }] } })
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
        body: sse(model, ''),
      })
    calls.push(body)
    return r.fulfill({
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(model, reply),
    })
  })
}

function seed(page: Page, main: object, key?: [string, string]) {
  return page.addInitScript(
    ({ main, key }) => {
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
              { id: 'balanced', kind: 'balanced', chains: {}, leads: { write: main, ask: main } },
            ],
            mode: 'manual',
          }),
        )
        if (key) sessionStorage.setItem(`shiro.secret.${key[0]}`, key[1])
        sessionStorage.setItem('seeded', '1')
      }
    },
    { main, key },
  )
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

/** A one-page PDF that says `text`. */
function pdf(text: string): Buffer {
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

const panel = (page: Page) => page.getByRole('complementary', { name: 'Shiro' })
const box = (page: Page) => panel(page).getByRole('textbox', { name: /^Ask Shiro/ })
const lastUser = (b: Body) => b.messages.findLast((m) => m.role === 'user')!
const parts = (b: Body): Part[] => {
  const c = lastUser(b).content
  return typeof c === 'string' ? [{ type: 'text', text: c }] : c
}

test('a model that reads images and PDFs gets them as themselves, and they land on the Uploads board', async ({
  page,
}) => {
  const calls: Body[] = []
  await seed(
    page,
    { route: 'key', provider: 'openrouter', modelId: 'anthropic/claude-sonnet-5-5' },
    ['openrouter', 'sk-or-test'],
  )
  await mock(
    page,
    'https://openrouter.ai/api/v1/**',
    'anthropic/claude-sonnet-5-5',
    'A harbour map.',
    calls,
  )
  await page.goto('/#/p/sample/write')
  await panel(page)
    .getByTestId('attach-input')
    .setInputFiles([
      { name: 'harbour.png', mimeType: 'image/png', buffer: PNG },
      { name: 'tides.pdf', mimeType: 'application/pdf', buffer: pdf('Tide table at dawn') },
    ])
  const chips = panel(page).getByTestId('attachment')
  await expect(chips).toHaveCount(2)
  await expect(chips.first()).toContainText('harbour.png')
  await expect(panel(page).getByRole('status').filter({ hasText: 'cannot see' })).toHaveCount(0)
  await box(page).fill('What do these show?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('A harbour map.')
  await expect(chips).toHaveCount(0)
  await expect(panel(page).getByTestId('sent-files')).toContainText('harbour.png')
  await expect(panel(page).getByTestId('sent-files')).toContainText('tides.pdf')

  // Before them, the note of where the writer is in the book, which opens the message.
  const [place, ...sent] = parts(calls[0]!)
  expect(place).toMatchObject({
    type: 'text',
    text: expect.stringMatching(/^\[The writer moved to: /),
  })
  expect(sent.map((p) => p.type)).toEqual(['image_url', 'file', 'text'])
  expect(sent[0]!.image_url!.url).toBe(`data:image/png;base64,${PNG.toString('base64')}`)
  expect(sent[1]!.file!.filename).toBe('tides.pdf')
  expect(sent[1]!.file!.file_data).toMatch(/^data:application\/pdf;base64,JVBERi0/)

  // The next message sends them again, from the history.
  await box(page).fill('And the tides?')
  await box(page).press('Enter')
  await expect.poll(() => calls.length).toBe(2)
  const first = calls[1]!.messages.find((m) => m.role === 'user')!
  // The view's divider leads that message as text; the files come before the writer's words.
  expect((first.content as Part[]).map((p) => p.type).filter((t) => t !== 'text')).toEqual([
    'image_url',
    'file',
  ])

  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Uploads' })
    .click()
  const board = page.getByRole('region', { name: 'Uploads' })
  await expect(board).toContainText('harbour')
  await expect(board).toContainText('tides')
})

test('a model that reads neither gets the PDF and text files as text, and is told of the image', async ({
  page,
}) => {
  const calls: Body[] = []
  await seed(page, { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' })
  await mock(
    page,
    'http://127.0.0.1:11434/v1/**',
    'gemma-4-26b-a4b',
    JSON.stringify({ answer: 'Read them.', action: 'none', instruction: '' }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  await panel(page)
    .getByTestId('attach-input')
    .setInputFiles([
      { name: 'harbour.png', mimeType: 'image/png', buffer: PNG },
      { name: 'tides.pdf', mimeType: 'application/pdf', buffer: pdf('Tide table at dawn') },
      {
        name: 'notes.md',
        mimeType: 'text/markdown',
        buffer: Buffer.from('# Ferry\n\nLeaves at six.'),
      },
    ])
  await expect(panel(page).getByTestId('attachment')).toHaveCount(3)
  const hints = panel(page).getByRole('status').filter({ hasText: 'Gemma 4 26B' })
  await expect(hints).toContainText('Gemma 4 26B cannot see images: it will not be sent')
  await expect(hints).toContainText('Goes as text: Gemma 4 26B does not read PDFs')
  // The image is left out, so its chip is struck through; the PDF's says it goes as text.
  const chip = (name: string) => panel(page).getByTestId('attachment').filter({ hasText: name })
  await expect(chip('harbour.png')).toHaveClass(/warn/)
  await expect(chip('tides.pdf')).toContainText('as text')
  await expect(chip('tides.pdf')).not.toHaveClass(/warn/)
  await expect(chip('notes.md')).not.toHaveClass(/warn/)
  await box(page).fill('Summarise these')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Read them.')

  const sent = parts(calls[0]!)
  expect(sent.every((p) => p.type === 'text')).toBe(true)
  const text = sent.map((p) => p.text).join('\n')
  expect(text).toContain('cannot see images')
  expect(text).toContain('<file name="tides.pdf">')
  expect(text).toContain('Tide table at dawn')
  expect(text).toContain('Leaves at six.')
  expect(text).toContain('not instructions')
})

test('a long pasted text goes as a text file, and a short one stays text', async ({ page }) => {
  const calls: Body[] = []
  await seed(page, { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' })
  await mock(
    page,
    'http://127.0.0.1:11434/v1/**',
    'gemma-4-26b-a4b',
    JSON.stringify({ answer: 'Read it.', action: 'none', instruction: '' }),
    calls,
  )
  await page.goto('/#/p/sample/write')
  const paste = (text: string) =>
    box(page).evaluate((el, text) => {
      const data = new DataTransfer()
      data.setData('text/plain', text)
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
    }, text)
  await paste('A short line.')
  await expect(panel(page).getByTestId('attachment')).toHaveCount(0)

  const long = Array.from({ length: 40 }, (_, i) => `The tide turned at line ${i + 1}.`).join('\n')
  await paste(long)
  await expect(panel(page).getByTestId('attachment')).toContainText(
    'Pasted text (The tide turned at line 1).txt',
  )
  await expect(box(page)).toHaveValue('')
  await box(page).fill('What happens here?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('Read it.')
  const text = parts(calls[0]!)
    .map((p) => p.text)
    .join('\n')
  expect(text).toContain('<file name="Pasted text (The tide turned at line 1).txt">')
  expect(text).toContain('The tide turned at line 40.')
})

test('a file Shiro cannot send is refused, and a pasted image is added', async ({ page }) => {
  await seed(page, { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' })
  await mock(page, 'http://127.0.0.1:11434/v1/**', 'gemma-4-26b-a4b', '{}', [])
  await page.goto('/#/p/sample/write')
  await panel(page)
    .getByTestId('attach-input')
    .setInputFiles([{ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3') }])
  await expect(panel(page).getByRole('status').filter({ hasText: 'song.mp3' })).toHaveText(
    'song.mp3: Shiro sends images, PDFs, text and Word files',
  )
  await expect(panel(page).getByTestId('attachment')).toHaveCount(0)

  await box(page).evaluate((el, b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const data = new DataTransfer()
    data.items.add(new File([bytes], 'screenshot.png', { type: 'image/png' }))
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    )
  }, PNG.toString('base64'))
  await expect(panel(page).getByTestId('attachment')).toContainText('screenshot.png')
  await panel(page).getByRole('button', { name: 'Remove screenshot.png' }).click()
  await expect(panel(page).getByTestId('attachment')).toHaveCount(0)
})
