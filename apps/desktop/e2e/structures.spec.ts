import { expect, test, type Page, type Route } from '@playwright/test'
import { boardView } from './board'
import { openPart } from './drawer'
import { expectValue } from './select'

const chatBox = (page: Page) =>
  page.getByRole('complementary', { name: 'Shiro' }).getByRole('textbox', { name: /^Ask Shiro/ })

// Structures (docs/structures): a book structure set in Settings, a beat tagged in the scene's Notes and
// shown on the card, the Structure board (the bundled plugin's Board mode) where a beat moves by
// drag and drop with Undo, and a check of the draft against a structure, which saves nothing until
// the writer tags the scenes. A model server on this computer stands in for the check.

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

function seed(page: Page, ai: object | null) {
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

async function chooseStructure(page: Page, name: RegExp) {
  await page.goto('/#/p/sample/publish?section=structure')
  await page.getByTestId('structure-choose').click()
  await page.getByRole('option', { name }).click()
  await page.getByTestId('structure-use').click()
  await expect(page.getByTestId('structure-settings')).toContainText('15-beat sheet')
}

const divider = (page: Page, beat: string) => page.locator(`[data-divider="${beat}"]`)

test('a structure in Settings, a beat on a card, and the Structure board', async ({ page }) => {
  await seed(page, null)
  await page.goto('/#/p/sample/board')
  // The mode is there before the book has a structure, and says how to get one.
  await boardView(page, 'Structure')
  await expect(page.getByTestId('plugin-panel')).toContainText('This book has no structure')
  // Shiro's scene filters do not apply to a plugin's board.
  await expect(page.locator('[data-filter="menu"]')).toHaveCount(0)

  await chooseStructure(page, /15-beat sheet/)
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await page.getByRole('button', { name: 'Edit details' }).first().click()
  // The scene's step of the book's structure is the top of its plan, in Notes.
  await openPart(page, 'notes')
  await page.getByTestId('structure-step-add').click()
  await page
    .getByTestId('structure-step-menu')
    .getByRole('menuitem', { name: /^Catalyst/ })
    .click()
  await expect(page.getByTestId('structure-step-pill')).toContainText('Catalyst')
  await expect(page.getByRole('grid')).toContainText('Catalyst')
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(page.getByTestId('beat-chip').filter({ hasText: 'Catalyst' })).toHaveCount(1)

  await boardView(page, 'Structure')
  const board = page.getByTestId('plugin-board')
  await expect(board.getByRole('heading', { name: /Thesis/ })).toBeVisible()
  await expect(divider(page, 'Catalyst')).not.toHaveClass(/empty/)
  await expect(divider(page, 'Opening image')).toHaveClass(/empty/)

  // Dragging the empty Opening image onto the second scene tags it there, with Undo.
  const second = page.locator('[data-card]').nth(1)
  const id = await second.getAttribute('data-card')
  await divider(page, 'Opening image').dragTo(second)
  await expect(page.getByRole('status').filter({ hasText: 'changed 1 scene' })).toBeVisible()
  await expect(divider(page, 'Opening image')).not.toHaveClass(/empty/)
  await page.goto(`/#/p/sample/write?scene=${id}`)
  await page.goto('/#/p/sample/board')
  await expect(divider(page, 'Opening image')).not.toHaveClass(/empty/)
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(divider(page, 'Opening image')).toHaveClass(/empty/)
})

test('checking the draft against a structure saves nothing until the scenes are tagged', async ({
  page,
}) => {
  await seed(page, {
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
  })
  const calls: Body[] = []
  await mockModel(
    page,
    () =>
      JSON.stringify({
        beats: [
          { beat: 'Opening image', scene: 1, note: 'Mara alone on the salt flats.' },
          { beat: 'Catalyst', scene: 2, note: 'The ferry leaves without her.' },
          { beat: 'Finale', scene: null, note: 'Not written yet.' },
        ],
        summary: 'The set-up is in place; the second half is still to come.',
      }),
    calls,
  )
  await chooseStructure(page, /15-beat sheet/)
  await page.goto('/#/p/sample/write')
  // From the chat's / menu, on the whole book.
  await chatBox(page).fill('/')
  await page.getByRole('option', { name: /Check against a structure/ }).click()
  await chatBox(page).pressSequentially('book')
  await chatBox(page).press('Enter')
  const dialog = page.getByTestId('action-run')
  await expectValue(dialog.getByTestId('form-structure'), 'save-the-cat')
  await dialog.getByRole('button', { name: 'Run' }).click()

  // The check opens on the Board, in Structure mode, read-only.
  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByTestId('board-more')).toHaveText(/Structure/)
  const board = page.getByTestId('plugin-board')
  await expect(board).toContainText('Checking against 15-beat sheet, this book’s structure.')
  await expect(board).toContainText('2 of 15 beats found.')
  await expect(divider(page, 'Finale')).toContainText('Not written yet.')
  await expect(divider(page, 'Catalyst')).not.toHaveAttribute('draggable', 'true')
  const sent = JSON.stringify(calls.at(-1)!.messages)
  expect(sent).toContain('Catalyst (10%)')
  expect(sent).toContain('1. Salt Flats')

  // Nothing was saved: the cards carry no beat until the writer asks.
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(page.getByTestId('beat-chip')).toHaveCount(0)
  await boardView(page, 'Structure')
  await board.getByRole('button', { name: 'Tag these scenes' }).click()
  await expect(board).not.toContainText('Checking against')
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(page.getByTestId('beat-chip')).toHaveCount(2)
})

test('the Board shows the book by act, and each card against its share of its act', async ({
  page,
}) => {
  await seed(page, null)
  await page.goto('/#/p/sample/board')
  // The sample has a target: the book's words against it in the panel, and no aim made up for
  // its scenes yet.
  const drawer = page.getByTestId('scene-page')
  await page.getByTestId('scene-page-toggle').click()
  await expect(drawer.getByTestId('book-words')).toContainText('85,000')
  await expect(page.getByTestId('book-part')).toHaveCount(0)
  await expect(page.getByTestId('card-aim')).toHaveCount(0)

  await chooseStructure(page, /15-beat sheet/)
  await page.goto('/#/p/sample/board')
  // The Board remembers its panel was open.
  await expect(drawer.getByTestId('book-page')).toBeVisible()
  // The 15-beat sheet has three acts; every scene sits in the first until beats are tagged.
  await expect(page.getByTestId('book-part')).toHaveCount(3)
  await expect(page.getByTestId('book-part').nth(1)).toContainText('not started')
  const aims = page.getByTestId('card-aim')
  await expect(aims.first()).toHaveAttribute(
    'title',
    /^Its share of .+: [\d,]+ words over \d+ scenes?\./,
  )
  // The acts fit the panel: their row is no wider than the panel, once the panel has slid in
  // (measured while it moves, the two boxes are caught at different points of the slide).
  await expect
    .poll(async () => {
      const parts = await drawer.getByTestId('book-parts').boundingBox()
      const box = await drawer.boundingBox()
      return box!.x + box!.width - (parts!.x + parts!.width)
    })
    .toBeGreaterThanOrEqual(0)
  await page.getByTestId('scene-page-toggle').click()

  // A sprint on a scene opens Write on it, with the words it still needs as the target.
  const card = page.locator('[data-scene]').first()
  const id = await card.getAttribute('data-scene')
  await card.getByRole('button', { name: /^Options for / }).click()
  await page.getByTestId('card-sprint').click()
  await expect(page).toHaveURL(new RegExp(`/write\\?scene=${id}`))
  const pill = page.getByRole('button', { name: /^\d+:\d\d left, / })
  await expect(pill).toHaveAttribute('aria-label', /0 of [\d,]+ words/)
})
