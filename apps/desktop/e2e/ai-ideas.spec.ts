import { expect, test, type Page, type Route } from '@playwright/test'

// The buttons where Shiro proposes and the writer picks (docs/ai, "Proposals"): titles and
// subtitles, chapter names, the synopsis and query letter, relationships, a portrait and a cover.
// Each runs on the model the writer chose, here a model server on this computer standing in, and
// nothing changes until the writer uses a choice.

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
/** Answers each call with the first reply whose key the request mentions. */
async function mockModel(page: Page, replies: Record<string, object>) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = JSON.stringify(req.postDataJSON())
    const key = Object.keys(replies).find((k) => body.includes(k))
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(key ? JSON.stringify(replies[key]) : ''),
    })
  })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((model) => {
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

test('Suggest titles puts a title and its subtitle on the title page', async ({ page }) => {
  await mockModel(page, {
    'naming a novelist': {
      titles: [
        { title: 'The Last Ferry', subtitle: 'A Port Laurent mystery' },
        { title: 'Grey Water', subtitle: '' },
      ],
    },
  })
  await page.goto('/#/p/sample/publish?section=details')
  await page.getByTestId('suggest-titles').click()
  const choices = page.getByTestId('title-ideas').getByTestId('ai-choice')
  await expect(choices).toHaveCount(2)
  await expect(choices.first()).toContainText('A Port Laurent mystery')
  await choices.first().click()
  await expect(page.getByTestId('publish-title-value')).toContainText('The Last Ferry')
  await expect(page.getByTestId('publish-subtitle-value')).toContainText('A Port Laurent mystery')
  await expect(choices.first()).toHaveAttribute('aria-pressed', 'true')
})

test('Suggest names renames a chapter from its scenes', async ({ page }) => {
  await mockModel(page, { 'naming the chapters': { names: ['The Crossing', 'Grey Water'] } })
  await page.addInitScript(() =>
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({
        locale: 'en',
        theme: 'paper',
        editor: { view: 'scene', viewChosen: true, outline: 'tree' },
      }),
    ),
  )
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await page
    .getByTestId('outline-tree')
    .getByRole('link', { name: 'Chapter 2', exact: true })
    .click()
  const chapter = page.getByTestId('chapter-page')
  await chapter.getByTestId('suggest-chapter-names').click()
  await chapter.getByTestId('ai-choice').filter({ hasText: 'The Crossing' }).click()
  await expect(chapter.getByTestId('chapter-name')).toHaveValue('The Crossing')
})

test('Suggest a synopsis drafts a synopsis and a query letter, kept only when used', async ({
  page,
}) => {
  const synopsis = Array.from(
    { length: 12 },
    () => 'Mara Vey searches the harbour for the ferry that vanished in the storm.',
  ).join(' ')
  await mockModel(page, {
    'submit a finished book': { synopsis, letter: 'Dear [Agent name],\n\nMara Vey has one night.' },
  })
  await page.goto('/#/p/sample/publish?section=details')
  const box = page.getByTestId('publish-submission')
  await box.getByTestId('suggest-synopsis').click()
  await expect(box.getByTestId('synopsis-draft')).toContainText('Mara Vey searches')
  await expect(box.getByTestId('letter-draft')).toContainText('Dear [Agent name]')
  await expect(box.getByTestId('publish-synopsis-value')).not.toContainText('Mara Vey searches')
  await box.getByTestId('use-synopsis').click()
  await expect(box.getByTestId('publish-synopsis-value')).toContainText('Mara Vey searches')
})

test('Find relationships adds a link the book shows', async ({ page }) => {
  await mockModel(page, {
    'who is related to whom': {
      relationships: [
        {
          from: 'Mara',
          to: 'Rousse',
          label: 'apprentice of',
          type: 'other',
          quote: 'Learned the channel from Rousse before she could read.',
        },
      ],
    },
  })
  await page.goto('/#/p/sample/world?view=map')
  await page.getByTestId('find-relationships').click()
  const idea = page.getByTestId('relation-ideas').getByTestId('ai-choice')
  await expect(idea).toContainText('Mara Vey, apprentice of Rousse')
  await idea.click()
  await expect(idea).toHaveCount(0)
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  await expect(page.getByText('apprentice of').first()).toBeVisible()
})

test('a character without a picture offers Make a portrait', async ({ page }) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW003')
  await page.getByTestId('make-picture').click()
  await expect(page.getByRole('dialog')).toContainText('Make a picture of Rousse')
})

test('Make a cover reads the book for ideas', async ({ page }) => {
  const idea = 'A lighthouse above a grey sea in a storm, a small boat below, cold teal light.'
  await mockModel(page, { 'cover designer': { covers: [idea, `${idea} At dawn.`] } })
  await page.goto('/#/p/sample/publish?section=cover')
  await page.getByTestId('make-cover').click()
  const dialog = page.getByTestId('cover-create')
  await expect(dialog.getByTestId('cover-prompt')).toHaveValue(idea)
  await dialog.getByRole('radio', { name: 'Idea 2' }).click()
  await expect(dialog.getByTestId('cover-prompt')).toHaveValue(`${idea} At dawn.`)
  // No image model on this computer: the way to add one, in place of Make the art.
  await expect(dialog.getByTestId('cover-no-model')).toBeVisible()
})

test('with AI off none of these buttons is drawn', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('shiro.ai', JSON.stringify({ off: true })))
  await page.goto('/#/p/sample/publish?section=details')
  await expect(page.getByTestId('publish-title-value')).toBeVisible()
  await expect(page.getByTestId('suggest-titles')).toHaveCount(0)
  await expect(page.getByTestId('publish-submission')).toHaveCount(0)
  await page.goto('/#/p/sample/publish?section=cover')
  await expect(page.getByTestId('make-cover')).toHaveCount(0)
  await page.goto('/#/p/sample/world?entry=SAMPLEW003')
  await expect(page.getByTestId('media-slot')).toBeVisible()
  await expect(page.getByTestId('make-picture')).toHaveCount(0)
})

test('a new book starts with Shiro: the outline’s card, dashed chapters, then Keep all', async ({
  page,
}) => {
  await mockModel(page, {
    'first outline': {
      chapters: [
        {
          title: 'The Ferry',
          scenes: [
            { title: 'Missed crossing', synopsis: 'Mara misses the last ferry.' },
            { title: 'The inn', synopsis: 'Joss gives her a room and a letter.' },
          ],
        },
        { title: 'The Storm', scenes: [{ title: 'Night watch', synopsis: 'The light goes out.' }] },
      ],
    },
    'chapter that comes next': {
      chapters: [
        { title: 'Low Tide', scenes: [{ title: 'The causeway', synopsis: 'She walks.' }] },
      ],
    },
  })
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Dead Calm')
  await titlePage.getByLabel('Title').press('Enter')
  // Blank book asks what it is: Fiction, with its extensions, is chosen.
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  await page
    .getByRole('navigation', { name: 'Lens' })
    .getByRole('button', { name: 'Board' })
    .click()
  // The untouched book asks once how to begin; with Shiro opens the outline's card in the chat.
  await page.getByTestId('board-start-shiro').click()
  await expect(page.getByTestId('board-start')).toHaveCount(0)
  const card = page.getByTestId('start-card')
  await card.getByTestId('start-input-about').fill('A keeper misses the last ferry before a storm.')
  // Length in words, three around the book's length: 50,000 is the short one.
  await card.getByTestId('start-option-length-50000').click()
  await card.getByTestId('start-send').click()
  await expect(card).toHaveCount(0)
  // The outline waits on the Board as dashed chapters; nothing is in the book yet.
  await expect(page.getByTestId('draft-column')).toHaveCount(2)
  await expect(page.getByTestId('draft-column').last()).toContainText('Night watch')
  await expect(page.locator('.slot[data-scene]')).toHaveCount(1)
  // One scene of a suggested chapter (docs/review): ✓ at its card's bottom right makes the
  // chapter around it; the new book's empty chapter and scene take it. The scene before it waits,
  // still dashed, at the top of the now real chapter.
  const inn = page.getByTestId('draft-scene').filter({ hasText: 'The inn' })
  await inn.hover()
  await inn.getByTestId('keep-mark').click()
  await expect(page.locator('.slot[data-scene]')).toHaveCount(1)
  await expect(page.locator('.slot[data-scene]').first()).toContainText('The inn')
  await expect(page.getByTestId('draft-column')).toHaveCount(1)
  const waitingFirst = page.locator('[data-column]').first().getByTestId('suggested-scene')
  await expect(waitingFirst).toContainText('Missed crossing')
  // The review pill counts what still waits, and its arrows light each in turn.
  const pill = page.getByTestId('review-pill')
  await expect(pill).toContainText('2 waiting')
  await pill.getByTestId('review-next').click()
  await expect(pill.getByTestId('review-position')).toHaveText('1/2')
  await expect(waitingFirst).toHaveClass(/lit/)
  // Kept from its own ✓, it lands above the scene it came before.
  await waitingFirst.getByTestId('keep-mark').click()
  await expect(page.locator('.slot[data-scene]')).toHaveCount(2)
  await expect(page.locator('.slot[data-scene]').first()).toContainText('Missed crossing')
  // Undo takes it back to the trash and the card waits again.
  await page
    .getByRole('status')
    .filter({ hasText: 'Kept “Missed crossing”' })
    .getByTestId('notice-action')
    .click()
  await expect(page.locator('.slot[data-scene]')).toHaveCount(1)
  await expect(waitingFirst).toContainText('Missed crossing')
  // Keep all, from the pill: everything waiting goes in.
  await pill.getByTestId('review-keep-all').click()
  await expect(page.getByTestId('draft-column')).toHaveCount(0)
  await expect(page.getByTestId('review-pill')).toHaveCount(0)
  await expect(page.locator('.slot[data-scene]')).toHaveCount(3)
  await expect(page.locator('.slot[data-scene]').first()).toContainText('Missed crossing')
  // Beside + Chapter, the next chapter comes as one more dashed column, kept from its head.
  await page.getByTestId('next-chapter-nudge').click()
  await expect(page.getByTestId('draft-column')).toHaveCount(1)
  await expect(page.getByTestId('draft-column')).toContainText('The causeway')
  await page.getByTestId('draft-keep').click()
  await expect(page.locator('.slot[data-scene]')).toHaveCount(4)
})

test('Discuss in chat starts a conversation holding what Shiro proposed', async ({ page }) => {
  await mockModel(page, { 'naming the chapters': { names: ['The Crossing', 'Grey Water'] } })
  await page.addInitScript(() =>
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({
        locale: 'en',
        theme: 'paper',
        editor: { view: 'scene', viewChosen: true, outline: 'tree' },
      }),
    ),
  )
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await page
    .getByTestId('outline-tree')
    .getByRole('link', { name: 'Chapter 2', exact: true })
    .click()
  const chapter = page.getByTestId('chapter-page')
  await chapter.getByTestId('suggest-chapter-names').click()
  await expect(chapter.getByTestId('ai-choice')).toHaveCount(2)
  await chapter.getByTestId('ai-choices-discuss').click()
  await expect(page.getByTestId('shiro-panel')).toContainText('Suggest names for Chapter 2.')
  await expect(page.getByTestId('shiro-panel')).toContainText('The Crossing')
})

test('Suggest categories keeps up to three paths to look up in KDP', async ({ page }) => {
  await mockModel(page, {
    'self-publishing consultant': {
      categories: [
        { path: 'Literature & Fiction › Literary Fiction', why: 'A quiet, character-led book.' },
        { path: 'Mystery, Thriller & Suspense › Mystery › Amateur Sleuths', why: 'Mara digs.' },
        { path: 'Literature & Fiction › Sea Stories', why: 'The ferry and the storm.' },
        { path: 'Literature & Fiction › Family Saga', why: 'A mother who left.' },
      ],
    },
  })
  await page.goto('/#/p/sample/publish?section=kdp')
  const box = page.getByTestId('kdp-categories')
  await box.getByTestId('suggest-categories').click()
  const choices = box.getByTestId('ai-choice')
  await expect(choices).toHaveCount(4)
  for (let i = 0; i < 3; i++) await choices.first().click()
  await expect(box.getByTestId('kdp-category')).toHaveCount(3)
  await expect(choices).toHaveCount(0)
  await expect(box).toContainText('Three kept')
})
