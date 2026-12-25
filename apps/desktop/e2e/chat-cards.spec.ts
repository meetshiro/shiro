import { expect, test, type Page } from '@playwright/test'

const MODEL = 'gemma-4-26b-a4b'
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }

async function localModel(page: Page, reply: (schema: string | undefined) => string) {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    if (r.request().url().endsWith('/models'))
      return r.fulfill({ headers: cors, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = r.request().postDataJSON() as {
      response_format?: { json_schema?: { name?: string } }
    }
    return r.fulfill({
      headers: { ...cors, 'content-type': 'text/event-stream' },
      body: `${chunk({ content: reply(body.response_format?.json_schema?.name) })}${chunk({}, 'stop')}data: [DONE]\n\n`,
    })
  })
}

function seed(page: Page, locale = 'en', theme = 'paper') {
  return page.addInitScript(
    ([locale, theme]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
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
    },
    [locale, theme],
  )
}

const panel = (page: Page) => page.getByRole('complementary', { name: 'Shiro' })
const box = (page: Page) => panel(page).getByRole('textbox', { name: /^Ask Shiro/ })

const CONTINUE = JSON.stringify({
  answer: 'Here is the next part of the scene.',
  action: 'continue',
  instruction:
    'Continue the scene from the provided beats, starting after the etching on the wall.',
})

test('the action card opens its action in the editor, and can open it again', async ({ page }) => {
  await seed(page)
  await localModel(page, () => CONTINUE)
  await page.goto('/#/p/sample/write')
  await box(page).fill('Continue the scene')
  await box(page).press('Enter')
  const card = panel(page).getByTestId('action-card')
  // On the slip: the scene, its last words before the caret, and the instruction.
  await expect(card).toContainText('Salt Flats')
  await expect(card).toContainText('wave at weather.')
  await expect(card).toContainText('starting after the etching on the wall')
  // The button keeps its label on one line.
  const open = card.getByRole('button', { name: 'Continue', exact: true })
  expect((await open.boundingBox())!.height).toBeLessThanOrEqual(34)

  await open.click()
  const bar = page.getByRole('dialog', { name: 'Write with Shiro' })
  await expect(bar).toBeVisible()
  await expect(bar.getByRole('textbox', { name: 'What happens next (optional)' })).toHaveValue(
    /starting after the etching/,
  )
  await page.keyboard.press('Escape')
  await expect(bar).toBeHidden()
  // Closing the bar does not use the card up.
  await open.click()
  await expect(bar).toBeVisible()
})

test('from World, the action card opens the scene and its Write bar there', async ({ page }) => {
  await seed(page)
  await localModel(page, () => CONTINUE)
  await page.goto('/#/p/sample/write')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
  await page.goto('/#/p/sample/world')
  await box(page).fill('Continue the scene')
  await box(page).press('Enter')
  await panel(page)
    .getByTestId('action-card')
    .getByRole('button', { name: 'Continue', exact: true })
    .click()
  await expect(page).toHaveURL(/\/write\?scene=/)
  const bar = page.getByRole('dialog', { name: 'Write with Shiro' })
  await expect(bar).toBeVisible()
  await expect(bar.getByRole('textbox', { name: 'What happens next (optional)' })).toHaveValue(
    /starting after the etching/,
  )
})

test('an idea goes to the beats or opens in the Write bar', async ({ page }) => {
  await seed(page)
  await localModel(page, (schema) =>
    schema === 'brainstorm'
      ? JSON.stringify({
          ideas: [
            { title: 'A storm', text: 'The ferry turns back.' },
            { title: 'A letter', text: 'Rousse reads it first.' },
          ],
        })
      : JSON.stringify({ answer: 'Two ideas.', action: 'brainstorm', instruction: '' }),
  )
  await page.goto('/#/p/sample/write')
  await box(page).fill('Ideas for what happens next')
  await box(page).press('Enter')
  const idea = panel(page).getByTestId('idea').filter({ hasText: 'A storm' })
  await idea.hover()
  await idea.getByRole('button', { name: 'Use as beats' }).click()
  await expect(idea).toContainText('Added to the beats of Salt Flats')
  await idea.getByRole('button', { name: 'Write this' }).click()
  const bar = page.getByRole('dialog', { name: 'Write with Shiro' })
  await expect(bar.getByRole('textbox', { name: 'What happens next (optional)' })).toHaveValue(
    'A storm: The ferry turns back.',
  )
})

const ideasReply = (ideas: object[]) => (schema: string | undefined) =>
  schema === 'brainstorm'
    ? JSON.stringify({ ideas })
    : JSON.stringify({ answer: 'Some ideas.', action: 'brainstorm', instruction: '' })

test('on the Board, ideas go on the outline as scene cards, one or all', async ({ page }) => {
  await seed(page)
  await localModel(
    page,
    ideasReply([
      { title: 'The ferry turns back', text: 'A storm closes the strait.', kind: 'scene' },
      { title: 'A letter for Rousse', text: 'She reads it before anyone.', kind: 'scene' },
      { title: 'Dawn on the flats', text: 'The salt holds their tracks.', kind: 'scene' },
    ]),
  )
  await page.goto('/#/p/sample/board')
  await box(page).fill('Brainstorm scenes for the outline')
  await box(page).press('Enter')
  const ideas = panel(page).getByTestId('idea')
  await expect(ideas).toHaveCount(3)
  const first = ideas.filter({ hasText: 'The ferry turns back' })
  await first.hover()
  // Scene ideas offer the outline, not the beats of a scene or the Write bar.
  await expect(first.getByRole('button', { name: 'Use as beats' })).toHaveCount(0)
  await expect(first.getByRole('button', { name: 'Write this' })).toHaveCount(0)
  await first.getByTestId('idea-add-outline').click()
  await expect(first).toContainText(/Added to/)
  // Add all takes the two left, in order.
  const all = panel(page).getByTestId('ideas-add-all')
  await expect(all).toHaveText('Add the 2 scenes')
  await all.click()
  await expect(all).toBeHidden()
  await expect(ideas.filter({ hasText: 'Dawn on the flats' })).toContainText(/Added to/)
  // On the Board, in the order Shiro gave them, each with its synopsis.
  const cards = page.getByRole('button', {
    name: /^(The ferry turns back|A letter for Rousse|Dawn on the flats)\. /,
  })
  await expect(cards).toHaveText([/A storm closes/, /She reads it/, /The salt holds/])
})

test('an idea offers what fits its kind: World, Notes or the beats', async ({ page }) => {
  await seed(page)
  await localModel(
    page,
    ideasReply([
      { title: 'Old Maret', text: 'The ferryman who never sleeps.', kind: 'character' },
      { title: 'Salt as memory', text: 'What the flats keep of people.', kind: 'note' },
      { title: 'The bell rings twice', text: 'Rousse hears it first.', kind: 'beat' },
    ]),
  )
  await page.goto('/#/p/sample/write')
  await box(page).fill('Ideas for this part')
  await box(page).press('Enter')
  const ideas = panel(page).getByTestId('idea')
  const who = ideas.filter({ hasText: 'Old Maret' })
  await who.hover()
  await who.getByRole('button', { name: 'Add to World' }).click()
  await expect(who).toContainText('Added to World')
  const note = ideas.filter({ hasText: 'Salt as memory' })
  await note.hover()
  await note.getByRole('button', { name: 'Save as note' }).click()
  await expect(note).toContainText('Saved to Notes')
  const beat = ideas.filter({ hasText: 'The bell rings twice' })
  await beat.hover()
  await beat.getByRole('button', { name: 'Use as beats' }).click()
  await expect(beat).toContainText('Added to the beats of Salt Flats')
  // No Add all: none of these goes on the outline.
  await expect(panel(page).getByTestId('ideas-add-all')).toHaveCount(0)
})
