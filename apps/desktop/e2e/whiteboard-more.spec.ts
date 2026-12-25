import { expect, test, type Page, type Route } from '@playwright/test'
import { newWhiteboard, toLens } from './whiteboard'
import { pickOption } from './select'

// Whiteboards, beyond the basics: where scene cards sit in the book, notes made into scenes,
// committing along the arrows, several cards at once, the clipboard, moving the focus by
// direction, the binder, Shiro's ideas (a model server on this computer standing in), two-finger
// zoom, and a board of 500 cards.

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

async function openCanvas(page: Page, layOut = true) {
  const canvas = await newWhiteboard(page)
  if (layOut) {
    await canvas.getByRole('button', { name: 'Lay out every scene' }).click()
    await expect(canvas.getByRole('button', { name: /^Salt Flats, scene/ })).toBeVisible()
  }
  return canvas
}
const card = (canvas: ReturnType<Page['getByRole']>, title: string) =>
  canvas.getByRole('button', { name: new RegExp(`^${title}, scene`) })

/** Pastes text on the whiteboard, as Ctrl or Cmd and V would. */
async function paste(page: Page, text: string) {
  await page.getByTestId('board-canvas').evaluate((el, text) => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, text)
}

test.beforeEach(async ({ page }) => {
  await seed(page)
})

test('scene cards say where they sit in the book, and scenes not on the whiteboard are offered', async ({
  page,
}) => {
  const canvas = await openCanvas(page)
  await expect(
    canvas.getByRole('button', { name: 'Salt Flats, scene 1 of chapter 1.', exact: false }),
  ).toBeVisible()
  await expect(card(canvas, 'Rousse').getByText('Ch 2 · 1')).toBeVisible()
  await expect(card(canvas, 'The Letter').getByText('Ch 2 · 3')).toBeVisible()

  await card(canvas, 'The Letter').focus()
  await page.keyboard.press('Delete')
  await expect(page.getByText('1 scene is not on the whiteboard.')).toBeVisible()
  await page.getByRole('button', { name: 'Add it' }).click()
  await expect(card(canvas, 'The Letter')).toBeVisible()
  await expect(page.getByText('is not on the whiteboard')).toHaveCount(0)
})

test('a note becomes a scene in its place, keeping its arrow', async ({ page }) => {
  const canvas = await openCanvas(page)
  await page.getByRole('button', { name: 'Note', exact: true }).click()
  await page.getByRole('textbox', { name: 'Note text' }).pressSequentially('## The Wreck at dawn')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Mara finds the boat.')
  await page.keyboard.press('Escape')
  const note = canvas.getByRole('button', { name: /^Note: ## The Wreck at dawn/ })
  await expect(note).toBeFocused()
  // The note shows as Markdown: a heading, not hashes.
  await expect(note.getByRole('heading', { name: 'The Wreck at dawn' })).toBeVisible()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Draw an arrow from here' }).click()
  await card(canvas, 'Low Tide').focus()
  await page.keyboard.press('Enter')

  await note.focus()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Make this a scene' }).click()
  const dialog = page.getByRole('dialog', { name: 'Make this a scene' })
  await expect(dialog.getByLabel('Scene title')).toHaveValue('The Wreck at dawn')
  await expect(dialog.getByLabel('Description')).toHaveText('Mara finds the boat.')
  await pickOption(dialog.getByLabel('Chapter'), { label: 'Chapter 4' })
  await dialog.getByRole('button', { name: 'Make the scene' }).click()
  await expect(page.getByText('The Wreck at dawn is now a scene in Chapter 4.')).toBeAttached()
  const scene = canvas.getByRole('button', { name: /^The Wreck at dawn, scene 2 of chapter 4\./ })
  await expect(scene).toBeVisible()
  await expect(scene.getByText('Ch 4 · 2')).toBeVisible()
  await expect(
    canvas.getByRole('button', { name: 'Arrow from The Wreck at dawn to Low Tide' }),
  ).toBeAttached()

  await toLens(page, 'Board')
  await expect(
    page
      .getByRole('listitem', { name: 'Chapter 4' })
      .getByRole('button', { name: /^The Wreck at dawn/ }),
  ).toBeVisible()
})

test('commit along the arrows, from cards added from the binder', async ({ page }) => {
  const canvas = await openCanvas(page, false)
  await page.getByRole('button', { name: 'Binder', exact: true }).click()
  const binder = page.getByRole('complementary', { name: 'Binder' })
  await binder.getByRole('button', { name: 'Add Salt Flats to the whiteboard' }).click()
  // The Ferry is dragged from the binder onto the whiteboard.
  await binder
    .getByRole('button', { name: 'Add The Ferry to the whiteboard' })
    .dragTo(page.getByTestId('board-canvas'), { targetPosition: { x: 120, y: 120 } })
  const ferry = card(canvas, 'The Ferry')
  await expect(ferry).toBeVisible()
  await ferry.focus()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Draw an arrow from here' }).click()
  await card(canvas, 'Salt Flats').focus()
  await page.keyboard.press('Enter')

  await page.getByRole('button', { name: 'Commit to manuscript' }).click()
  const dialog = page.getByRole('dialog', { name: 'Commit to manuscript' })
  await expect(dialog.getByRole('radio', { name: 'Along the arrows' })).toBeChecked()
  await expect(dialog.getByText('2 scenes move.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Commit', exact: true }).click()
  await expect(card(canvas, 'The Ferry').getByText('Ch 1 · 1')).toBeVisible()
  await expect(card(canvas, 'Salt Flats').getByText('Ch 1 · 2')).toBeVisible()
})

test('several cards: align them, then merge two scenes from the bar', async ({ page }) => {
  const canvas = await openCanvas(page)
  await card(canvas, 'The Ferry').click()
  await card(canvas, 'Rousse').click({ modifiers: ['Shift'] })
  const bar = page.getByRole('toolbar', { name: '2 cards picked' })
  await bar.getByRole('button', { name: 'Align' }).click()
  await page.getByRole('menuitem', { name: 'Top edges' }).click()
  await expect
    .poll(async () => (await card(canvas, 'The Ferry').boundingBox())!.y)
    .toBeCloseTo((await card(canvas, 'Rousse').boundingBox())!.y, 0)

  // Escape lets go of the cards picked so far.
  await page.keyboard.press('Escape')
  await card(canvas, 'Rousse').click()
  await card(canvas, 'Night Crossing').click({ modifiers: ['Shift'] })
  await page
    .getByRole('toolbar', { name: '2 cards picked' })
    .getByRole('button', { name: 'Merge' })
    .click()
  await expect(
    page.getByText('Rousse now holds the text of 2 scenes.', { exact: false }),
  ).toBeAttached()
  await expect(card(canvas, 'Night Crossing')).toHaveCount(0)
  await expect(card(canvas, 'The Letter').getByText('Ch 2 · 2')).toBeVisible()
})

test('copy, paste and duplicate; Markdown shows as text, never as HTML', async ({ page }) => {
  const canvas = await openCanvas(page, false)
  await page.getByRole('button', { name: 'Note', exact: true }).click()
  // Typed as Markdown, the note is formatted as it is written; HTML stays text.
  await page.getByRole('textbox', { name: 'Note text' }).pressSequentially('**Storm** coming')
  await page.keyboard.press('Enter')
  await page.keyboard.type('<b>raw</b>')
  await page.keyboard.press('Escape')
  const note = canvas.getByRole('button', { name: /^Note: \*\*Storm\*\*/ })
  await expect(note.locator('strong')).toHaveText('Storm')
  await expect(note.getByText('<b>raw</b>')).toBeVisible()
  await expect(note.locator('b')).toHaveCount(0)
  await expect(note).toBeFocused()

  await page.keyboard.press('ControlOrMeta+d')
  await expect(canvas.getByRole('button', { name: /^Note: \*\*Storm\*\*/ })).toHaveCount(2)
  await expect(page.getByText('1 card pasted.')).toBeAttached()

  await paste(page, 'Ask Joss about the letter')
  await expect(
    canvas.getByRole('button', { name: 'Note: Ask Joss about the letter' }),
  ).toBeVisible()
  await paste(page, 'https://example.org/map')
  await expect(canvas.getByRole('button', { name: 'Link https://example.org/map' })).toBeVisible()
  // A JSON Canvas from Obsidian, with a colour of its own and a link to a heading in a note.
  await paste(
    page,
    JSON.stringify({
      nodes: [
        {
          id: 'a',
          type: 'text',
          text: 'From Obsidian',
          color: '#aa3355',
          x: 0,
          y: 0,
          width: 200,
          height: 80,
        },
        { id: 'b', type: 'file', file: 'Notes/Ideas.md', x: 300, y: 0, width: 200, height: 80 },
      ],
      edges: [{ id: 'e', fromNode: 'a', toNode: 'b' }],
    }),
  )
  const obsidian = canvas.getByRole('button', { name: 'Note: From Obsidian' })
  await expect(obsidian).toHaveAttribute('style', /--c: ?#aa3355/)
  await expect(canvas.getByRole('button', { name: 'Ideas, note' })).toContainText(
    'Joss reads the letter aloud.',
  )
  await expect(
    canvas.getByRole('button', { name: 'Arrow from From Obsidian to Ideas' }),
  ).toBeAttached()
})

test('Alt and the arrow keys go to the nearest card that way', async ({ page }) => {
  const canvas = await openCanvas(page)
  await card(canvas, 'Salt Flats').focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(card(canvas, 'Rousse')).toBeFocused()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(card(canvas, 'Night Crossing')).toBeFocused()
  await page.keyboard.press('Alt+ArrowLeft')
  await expect(card(canvas, 'The Ferry')).toBeFocused()
})

test('the view is kept between visits, and two fingers zoom', async ({ page }) => {
  await openCanvas(page)
  const pct = page.locator('.pct')
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  await zoomIn.click()
  await zoomIn.click()
  const kept = await pct.textContent()
  await page.waitForTimeout(400)
  await toLens(page, 'Board')
  await toLens(page, 'World')
  await expect(pct).toHaveText(kept!)

  // Two fingers moving apart zoom in.
  await page.getByTestId('board-canvas').evaluate((el) => {
    const r = el.getBoundingClientRect()
    const y = r.top + r.height - 40
    const at = (id: number, x: number, type: string, target: EventTarget) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
          bubbles: true,
          isPrimary: id === 1,
        }),
      )
    at(1, r.left + 200, 'pointerdown', el)
    at(2, r.left + 260, 'pointerdown', el)
    at(1, r.left + 120, 'pointermove', window)
    at(2, r.left + 340, 'pointermove', window)
    at(1, r.left + 120, 'pointerup', window)
    at(2, r.left + 340, 'pointerup', window)
  })
  const after = Number((await pct.textContent())!.replace(/\D/g, ''))
  expect(after).toBeGreaterThan(Number(kept!.replace(/\D/g, '')))
})

test('Shiro brainstorms around a card; its ideas wait to be kept or discarded', async ({
  page,
}) => {
  const calls: Body[] = []
  await page.addInitScript((ai) => localStorage.setItem('shiro.ai', JSON.stringify(ai)), withModel)
  await mockModel(
    page,
    () =>
      JSON.stringify({
        ideas: ['Joss saw the ferry leave at night.', 'The tide hides the wreck.'],
      }),
    calls,
  )
  const canvas = await openCanvas(page)
  await card(canvas, 'Salt Flats').focus()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Brainstorm around this card' }).click()
  const first = canvas.getByRole('button', {
    name: 'Suggestion from Shiro: Joss saw the ferry leave at night.',
  })
  await expect(first).toBeVisible()
  await expect(
    canvas.getByRole('button', { name: /^Suggestion from Shiro: The tide/ }),
  ).toBeVisible()
  await expect(
    page.getByText('2 ideas from Shiro around Salt Flats.', { exact: false }),
  ).toBeAttached()
  expect(JSON.stringify(calls.at(-1)!.messages)).toContain('Salt Flats')

  await first.getByRole('button', { name: 'Keep this suggestion' }).click()
  await expect(
    canvas.getByRole('button', { name: 'Note: Joss saw the ferry leave at night.' }),
  ).toBeVisible()
  await expect(
    canvas.getByRole('button', {
      name: 'Arrow from Salt Flats to Joss saw the ferry leave at night.',
    }),
  ).toBeAttached()
  await page.getByRole('button', { name: 'Discard all' }).click()
  await expect(canvas.getByRole('button', { name: /^Suggestion from Shiro/ })).toHaveCount(0)
})

test('a board of 500 cards draws only what is near the screen and stays quick', async ({
  page,
}) => {
  const canvas = await openCanvas(page, false)
  const nodes = Array.from({ length: 500 }, (_, i) => ({
    id: `n${i}`,
    type: 'text',
    text: `Card ${i}`,
    x: (i % 25) * 280,
    y: Math.floor(i / 25) * 160,
    width: 240,
    height: 120,
  }))
  const edges = Array.from({ length: 499 }, (_, i) => ({
    id: `e${i}`,
    fromNode: `n${i}`,
    toNode: `n${i + 1}`,
  }))
  await paste(page, JSON.stringify({ nodes, edges }))
  await expect(page.getByText('500 cards pasted.')).toBeAttached()
  // Click the empty whiteboard to let go of the pasted cards.
  await page.getByTestId('board-canvas').click({ position: { x: 5, y: 5 } })
  const drawn = await canvas.locator('[data-node]').count()
  expect(drawn).toBeGreaterThan(0)
  expect(drawn).toBeLessThan(500)

  const one = canvas.locator('[data-node]').first()
  await one.focus()
  const start = Date.now()
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight')
  expect(Date.now() - start).toBeLessThan(3000)
  await page.keyboard.press('ControlOrMeta+a')
  const before = (await one.boundingBox())!.x
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(async () => (await one.boundingBox())!.y).not.toBe(before)
})
