import { expect, test, type Page, type Route } from '@playwright/test'
import { fieldsFilter, showField } from './board'
import { pickOption } from './select'
import { clearText } from './clearText'

// The Board's Display menu, story fields, gaps and suggested scenes (docs/board): card faces, the
// compact zoom, tiles and Colour by, kept per project on this device; what a card leaves to its
// chapter's heading; tension and value shift on cards, and tension on compact rows; the gaps the
// Board notices; a scene split where its text breaks; and the scenes Shiro suggests, with a model
// server on this computer standing in.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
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
async function mockModel(page: Page, reply: string) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(reply),
    })
  })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((model) => {
    // Cleared once per test, so a reload keeps what the Board saved; the settings on every load.
    if (!localStorage.getItem('e2e.seeded')) {
      localStorage.clear()
      localStorage.setItem('e2e.seeded', '1')
    }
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
  }, MODEL)
})

const card = (page: Page, id: string) => page.locator(`[data-scene="${id}"]`)
async function display(page: Page) {
  const button = page.getByTestId('cards-menu')
  if ((await button.getAttribute('data-state')) === 'open') await page.keyboard.press('Escape')
  await button.click()
  await expect(page.getByRole('menu')).toBeVisible()
}

test('the Display menu sets the card face, the colour and the zoom, kept for the project', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(page.getByTestId('cards-menu')).toHaveText('Display')
  // The foot is one line: every scene's status as a chip, then its words.
  await expect(card(page, 'SAMPLE0101').getByTestId('card-status')).toHaveText('First draft')
  await expect(card(page, 'SAMPLE0101').getByTestId('card-meta')).toHaveText(
    /^First draft\s*[\d,]+ words$/,
  )
  await expect(card(page, 'SAMPLE0303').getByTestId('card-meta')).toHaveText(/To do\s*Not started/)

  // Continuity: when each scene happens, and how long after the one before.
  await display(page)
  await page.getByRole('menuitemradio', { name: 'Continuity' }).click()
  await page.keyboard.press('Escape')
  await expect(card(page, 'SAMPLE0102').getByTestId('card-step')).toHaveText('3 hours later')
  await expect(card(page, 'SAMPLE0203').getByTestId('card-step')).toHaveText('Same moment')
  await expect(page.locator('.card .synopsis')).toHaveCount(0)

  // Colour by point of view, with a legend that names each colour.
  await display(page)
  await page.getByTestId('color-by').click()
  await page.getByRole('menuitemradio', { name: 'POV' }).click()
  await page.keyboard.press('Escape')
  const legend = page.getByTestId('board-legend')
  await expect(legend).toContainText('Mara')
  await expect(legend).toContainText('Rousse')
  await expect(card(page, 'SAMPLE0201').locator('.card')).toHaveAttribute('data-tone', 'Rousse')

  // Compact: each scene in two lines, its number, title and words over one line of what happens.
  await display(page)
  await page.getByRole('menuitemradio', { name: 'Compact' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('board-brief')).toHaveCount(9)
  await expect(page.locator('.card')).toHaveCount(0)
  await expect(card(page, 'SAMPLE0102').getByTestId('board-brief')).toHaveText(
    /2\s*The Ferry\s*\d+ w\s*Rousse waves her off from the wheelhouse\./,
  )
  await expect(card(page, 'SAMPLE0201').getByTestId('board-brief')).toHaveAttribute(
    'data-tone',
    'Rousse',
  )

  // Tiles: the whole book at a glance, which a reload keeps.
  await display(page)
  await page.getByRole('menuitemradio', { name: 'Tiles' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('board-tile')).toHaveCount(9)
  await expect(page.locator('.card')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('board-tile')).toHaveCount(9)
  await expect(page.getByTestId('board-legend')).toContainText('Mara')
  // Tiles move by keyboard like cards: focus one, the arrows go to the next.
  await card(page, 'SAMPLE0101').focus()
  await page.keyboard.press('ArrowDown')
  await expect(card(page, 'SAMPLE0102')).toBeFocused()
})

test('a card says what tells it apart, and its chapter’s heading says the rest once', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  const first = page.locator('[data-column]').first()
  const details = page.getByTestId('scene-details')

  // The heading: the chapter's words at its right, and a ring before its name for how far its
  // scenes are, the split by status on hover. No status in words under it.
  await expect(first.getByTestId('column-words')).toHaveText(/^[\d,]+ words$/)
  await expect(first.getByTestId('column-meta')).toHaveCount(0)
  await expect(first.getByTestId('column-steps')).toHaveAttribute(
    'aria-label',
    'Scenes by status in Chapter 1: First draft 2',
  )
  await expect(page.locator('[data-column]').nth(2).getByTestId('column-steps')).toHaveAttribute(
    'aria-label',
    'Scenes by status in Chapter 3: To do 1, First draft 2',
  )
  // A chapter Shiro named by its number is not numbered twice; scenes are numbered through the book.
  await expect(first.getByTestId('column-number')).toHaveCount(0)
  await expect(card(page, 'SAMPLE0101').getByTestId('card-number')).toHaveText('1')
  await expect(card(page, 'SAMPLE0201').getByTestId('card-number')).toHaveText('3')

  // The title is in the interface font too: no serif on a card.
  await expect(card(page, 'SAMPLE0101').locator('.title')).not.toHaveCSS('font-family', /Garamond/)
  // The description is upright in the interface font, as the drawer sets it, and kept to three
  // lines until the panel shows the card.
  const synopsis = card(page, 'SAMPLE0101').locator('.synopsis')
  await expect(synopsis).toHaveCSS('font-style', 'normal')
  await expect(synopsis).toHaveCSS('font-size', '14px')
  await expect(synopsis).not.toHaveCSS('font-family', /Garamond/)
  await expect(synopsis).toHaveCSS('-webkit-line-clamp', '3')
  await card(page, 'SAMPLE0101').click()
  await expect(details).toBeVisible()
  await expect(synopsis).toHaveCSS('-webkit-line-clamp', 'none')

  // A label tints its card; one every scene of the chapter carries is also named over its heading.
  await expect(page.getByTestId('column-label')).toHaveCount(0)
  await expect(first.locator('.card.labelled')).toHaveCount(2)
  await card(page, 'SAMPLE0102').click()
  await details.getByRole('button', { name: 'Label', exact: true }).click()
  await page.getByTestId('label-menu').getByRole('option', { name: 'Main plot' }).click()
  await expect(first.getByTestId('column-label')).toHaveText('Main plot')
  await expect(first.locator('.card.labelled')).toHaveCount(2)
  await expect(first.locator('.card[data-label="Main plot"]')).toHaveCount(2)
  await expect(card(page, 'SAMPLE0201').locator('.card.labelled')).toHaveCount(1)

  // Two scenes in a row in the same place: a rail joins them, and only the first says where.
  await expect(page.locator('.slot.run')).toHaveCount(0)
  await details.getByRole('button', { name: 'Remove The ferry' }).click()
  await showField(details, 'location')
  const place = details.getByRole('combobox', { name: 'Place' })
  await place.fill('Île Basse')
  await place.press('Enter')
  await expect(card(page, 'SAMPLE0101')).toHaveClass(/run-start/)
  await expect(card(page, 'SAMPLE0102')).toHaveClass(/run-end/)
  // The card the panel shows still says its place; at rest it leaves it to the card above.
  await expect(card(page, 'SAMPLE0102').getByTestId('card-place')).not.toHaveClass(/sr-only/)
  await card(page, 'SAMPLE0201').click()
  await expect(card(page, 'SAMPLE0102').getByTestId('card-place')).toHaveClass(/sr-only/)
  await expect(card(page, 'SAMPLE0101').getByTestId('card-place')).not.toHaveClass(/sr-only/)
})

test('tension and value shift show on cards and compact rows, and point out a flat stretch', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await display(page)
  await page.getByTestId('add-story-fields').click()
  await expect(page.getByTestId('add-story-fields')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Three quiet scenes in a row in chapter 2, the first falling.
  const details = page.getByTestId('scene-details')
  for (const id of ['SAMPLE0201', 'SAMPLE0202', 'SAMPLE0203']) {
    await card(page, id).click()
    await expect(details).toBeVisible()
    await showField(details, 'field:tension')
    await pickOption(details.getByRole('combobox', { name: 'Tension' }), '2')
    await expect(card(page, id).getByTestId('card-tension')).toHaveAttribute('aria-valuenow', '2')
  }
  await card(page, 'SAMPLE0201').click()
  await showField(details, 'field:shift')
  await details.getByTestId('shift-value').fill('Hope')
  await details.getByTestId('shift-value').press('Tab')
  await pickOption(details.getByTestId('shift-turn'), '+-')
  const shift = card(page, 'SAMPLE0201').getByTestId('card-shift')
  await expect(shift).toHaveText(/Hope\s*\+\s*→\s*−/)
  await expect(shift).toHaveAttribute('aria-label', 'Hope falls')

  // The gap the Board notices.
  await page.getByTestId('gaps-toggle').click()
  const gap = page.locator('[data-gap="flat"]')
  await expect(gap).toHaveText('3 quiet scenes in a row from “Rousse”')
  await gap.click()
  await expect(page.locator('.slot.lit')).toHaveCount(3)

  // The Fields filter keeps the scenes that fall.
  const filter = await fieldsFilter(page)
  await filter.locator('[data-field-filter="shift"] [data-turn="down"] input').check()
  await page.keyboard.press('Escape')
  await expect(page.locator('.slot[data-scene]')).toHaveCount(1)

  // Compact rows carry the same meter, smaller.
  await display(page)
  await page.getByRole('menuitemradio', { name: 'Compact' }).click()
  await page.keyboard.press('Escape')
  await expect(card(page, 'SAMPLE0201').getByTestId('brief-tension')).toHaveAttribute(
    'aria-valuenow',
    '2',
  )
})

test('a scene whose text breaks at a heading splits there from its card', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('The ferry smelled of tar')
  await text.click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+End' : 'Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('## Night Two')
  await page.keyboard.press('Enter')
  await page.keyboard.type('She came back to the wheelhouse after dark.')

  await page.goto('/#/p/sample/board')
  const split = card(page, 'SAMPLE0102').getByTestId('card-split')
  await expect(split).toHaveText('Split at “Night Two”')
  await split.click()
  await expect(page.locator('.slot', { hasText: 'Night Two' })).toHaveCount(1)
  await expect(card(page, 'SAMPLE0102').getByTestId('card-split')).toHaveCount(0)
})

test('a card with no description shows its opening line', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'SAMPLE0301').click()
  const details = page.getByTestId('scene-details')
  await details.getByTestId('synopsis-view').click()
  const synopsis = details.getByRole('textbox', { name: 'Description' })
  await clearText(synopsis)
  await details.getByTestId('synopsis-save').click()
  const opening = card(page, 'SAMPLE0301').getByTestId('card-opening')
  await expect(opening).toContainText('Mara reached the harbour as the storm broke.')
  // What stands in for a description is fainter than one, in the same interface font.
  await expect(opening).toHaveCSS('font-style', 'normal')
  await expect(opening).not.toHaveCSS('font-family', /Garamond/)
  await expect(card(page, 'SAMPLE0301').getByTestId('card-summarize')).toBeVisible()
})

test('a description typed with italics shows them on its card', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'SAMPLE0301').click()
  const details = page.getByTestId('scene-details')
  await details.getByTestId('synopsis-view').click()
  const synopsis = details.getByRole('textbox', { name: 'Description' })
  await clearText(synopsis)
  await synopsis.pressSequentially('Mara reaches the ')
  await synopsis.press('ControlOrMeta+i')
  await synopsis.pressSequentially('harbour')
  await synopsis.press('ControlOrMeta+i')
  await synopsis.pressSequentially(' at last.')
  await details.getByTestId('synopsis-save').click()
  // The card shows it formatted, not its Markdown, and so does the panel.
  const em = card(page, 'SAMPLE0301').locator('.synopsis em')
  await expect(em).toHaveText('harbour')
  await expect(em).toHaveCSS('font-style', 'italic')
  await expect(card(page, 'SAMPLE0301').locator('.synopsis')).toHaveText(
    'Mara reaches the harbour at last.',
  )
  await expect(details.getByTestId('synopsis-view').locator('em')).toHaveText('harbour')
})

test('Shiro suggests a missing scene as a dashed card, added only when asked', async ({ page }) => {
  await mockModel(
    page,
    JSON.stringify({
      scenes: [
        {
          after: 2,
          title: 'The Lighthouse',
          synopsis: 'Mara climbs the old light and sees the storm coming.',
          why: 'The crossing needs a warning.',
        },
      ],
    }),
  )
  await page.goto('/#/p/sample/board')
  await page.getByTestId('suggest-scenes').click()
  const ghost = page.getByTestId('suggested-scene')
  await expect(ghost).toContainText('The Lighthouse')
  await expect(ghost).toContainText('The crossing needs a warning.')
  // It waits after the scene it follows, in that scene's chapter.
  await expect(page.locator('[data-column]').first().getByTestId('suggested-scene')).toHaveCount(1)
  // ✓ at the card's bottom right keeps it (docs/review).
  await ghost.hover()
  await ghost.getByTestId('keep-mark').click()
  await expect(ghost).toHaveCount(0)
  const added = page.locator('.slot', { hasText: 'The Lighthouse' })
  await expect(added).toContainText('Mara climbs the old light')
  await expect(page.locator('[data-column]').first().locator('.slot[data-scene]')).toHaveCount(3)
})
