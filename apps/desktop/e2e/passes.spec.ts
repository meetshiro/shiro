import { expect, test, type Page } from '@playwright/test'
import { wholeProject } from './whole-project'
import { openPart } from './drawer'
import { selectLine, writeComment } from './clearText'

// Revision passes: start a pass from Write, see what is typed in it take the pass's colour, keep
// deleted text and put it back, tick the scene's checklist, follow it on the Board, and turn a
// comment into a task on the Worklist.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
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
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })

test('a Line pass colours what is typed, keeps deletions, and shows on the Board', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()

  // Revise without a pass opens the list; open the Line pass row and start it.
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('posture-revise').click()
  const list = page.getByTestId('pass-list')
  await expect(list.getByTestId('pass-how')).toContainText('How a pass works')
  await list.getByTestId('template-line').click()
  await expect(list).toContainText('Vary sentence openings')
  await list.getByTestId('start-pass-go').click()
  await expect(list).toBeHidden()
  await expect(page.getByTestId('pass-pill')).toContainText('Line pass · 0 of 5 checks')

  // What is typed now takes the pass's colour; the Markdown never holds it.
  await text(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Slowly, the lamps went out.')
  await saved(page)
  const coloured = text(page).locator('.rv[data-rv="ochre"]')
  await expect(coloured).toContainText('Slowly, the lamps went out.')

  // Deleting old text keeps it struck through; a click puts it back.
  const before = await text(page).innerText()
  await page.keyboard.press('Control+End')
  for (let i = 0; i < ' Slowly, the lamps went out.'.length + 5; i++)
    await page.keyboard.press('Backspace')
  await saved(page)
  const struck = text(page).locator('del.rv-del')
  await expect(struck).toHaveCount(1)
  const gone = (await struck.innerText()).trim()
  expect(gone.length).toBeGreaterThan(0)
  await struck.click()
  await saved(page)
  await expect(text(page).locator('del.rv-del')).toHaveCount(0)
  expect(await text(page).innerText()).toContain(gone)
  expect(before).toContain(gone)

  // Hiding the colours never forgets them. They are chosen beside the checklist.
  const colours = page.getByTestId('revision-colours')
  await colours.locator('summary').click()
  await colours.getByRole('radio', { name: 'Hidden' }).check()
  await expect(text(page).locator('.rv')).toHaveCount(0)
  await colours.getByRole('radio', { name: 'Every pass' }).check()

  // The scene's checklist on the scene page: ticking moves the pill; Done moves on to the next scene.
  const pass = page.getByTestId('scene-pass')
  // Ticked once it is kept in the project, a moment after the click.
  const openings = pass.getByRole('checkbox', { name: 'Tick “Vary sentence openings”' })
  await openings.click()
  await expect(openings).toBeChecked()
  await expect(page.getByTestId('pass-pill')).toContainText('1 of 5 checks')
  const sceneTitle = page.locator('.scene-title')
  const firstTitle = await sceneTitle.inputValue()
  await pass.getByTestId('step-done').click()
  await expect(sceneTitle).not.toHaveValue(firstTitle)
  await expect(page.getByTestId('pass-pill')).toContainText('0 of 5 checks')

  // Read takes no typing. During a pass, it is the pass's own Read.
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('pass-way-read').click()
  await expect(text(page)).toHaveAttribute('contenteditable', 'false')
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('posture-draft').click()
  await expect(text(page)).toHaveAttribute('contenteditable', 'true')

  // The Board: the pass under way on the cards, and in one line that opens it in the panel.
  await page.goto('/#/p/sample/board')
  const now = page.getByTestId('board-now')
  await expect(now).toContainText('Line pass')
  await expect(now).toContainText(/1 of \d+ scenes done/)
  await expect(page.getByTestId('pass-pips').first()).toHaveAttribute(
    'aria-label',
    /Line pass: Done/,
  )
  await now.getByTestId('board-now-open').click()
  await expect(page.getByTestId('scene-page')).toContainText('Line pass')
  // Its button goes on in Write with the next scene still to do.
  await now.getByTestId('board-now-next').click()
  await expect(page).toHaveURL(/\/write\?scene=/)
})

test('a comment becomes a task on the Worklist', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('Joss waited on the quay.')
  await expect(text(page)).toContainText('Joss waited on the quay.')
  await selectLine(page)
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  const draft = page.getByRole('form', { name: 'New comment' })
  await writeComment(draft, 'Seed Joss earlier.')
  await draft.getByRole('button', { name: 'Add' }).click()

  // The thread opens from its highlighted words, beside the text.
  await text(page).locator('.comment-mark').first().click()
  const card = page.getByTestId('comment-pop').getByRole('article', { name: 'Comment by Me' })
  await card.getByTestId('comment-more').click()
  await page.getByTestId('make-task').click()
  await card.getByLabel('Due').fill('2026-11-08')
  await card.getByTestId('save-task').click()
  await expect(card.getByTestId('comment-task')).toContainText('Task')

  await wholeProject(page)
  // Writing the comment left the panel closed: it opens on the project's Worklist.
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'pass')
  await page.getByTestId('worklist-tab').click()
  const passPanel = page.getByTestId('pass-panel')
  await expect(passPanel).toContainText('Seed Joss earlier.')
  // Done tasks leave the open list at once, so the box is clicked, not checked.
  await passPanel.getByRole('checkbox', { name: 'Mark “Seed Joss earlier.” done' }).click()
  await expect(passPanel).not.toContainText('Seed Joss earlier.')
  await passPanel.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(passPanel).toContainText('Seed Joss earlier.')
})

test('the Board colours, filters and lists scenes by their step in the pass', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('posture-revise').click()
  const list = page.getByTestId('pass-list')
  await list.getByTestId('template-line').click()
  await list.getByTestId('start-pass-go').click()
  await expect(list).toBeHidden()
  await page.getByTestId('scene-pass').getByTestId('step-done').click()
  await expect(page.getByTestId('pass-pill')).toContainText('0 of 5 checks')

  await page.goto('/#/p/sample/board')
  const scene = (id: string) => page.locator(`[data-scene="${id}"]`)
  // Colour by the step in the pass under way, with a legend of the steps.
  await page.getByTestId('cards-menu').click()
  await page.getByTestId('color-by').click()
  await page.getByRole('menuitemradio', { name: 'Step in Line pass' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('board-legend')).toContainText('Not started')
  await expect(scene('SAMPLE0101').locator('.card')).toHaveAttribute('data-tone', 'Done')
  await expect(scene('SAMPLE0102').locator('.card')).toHaveAttribute('data-tone', 'Not started')

  // The Filter menu keeps the scenes at the steps chosen.
  await page.locator('[data-filter="menu"]').click()
  await page.locator('[data-filter="step"]').click()
  await page
    .locator('[data-filter-values="step"]')
    .getByRole('menuitemcheckbox', { name: 'Done' })
    .click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('.card')).toHaveCount(1)
  await expect(scene('SAMPLE0101')).toBeVisible()

  // List has a column per pass.
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.locator('th[data-pass="line"]')).toHaveText('Line pass')
  await expect(page.locator('tr[data-scene="SAMPLE0101"] [data-pass-cell="line"]')).toHaveText(
    'Done',
  )
  // No Passes board under More: the steps are on Cards, in the filter and in List.
  await page.getByTestId('board-more').click()
  await expect(page.getByRole('menuitemradio', { name: 'Passes' })).toHaveCount(0)
})

test('an editorial letter becomes tasks, each card as tall as its words', async ({ page }) => {
  // A model server on this computer stands in for the local model and finds two tasks.
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  }
  const model = 'gemma-4-26b-a4b'
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  const tasks = JSON.stringify({
    tasks: [
      {
        text: 'Give the ferry scene more room.',
        quote: 'The ferry scene is too short',
        scenes: [2],
      },
      { text: 'Plant Joss earlier.', quote: 'Joss turns up too conveniently', scenes: [] },
    ],
  })
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: cors, json: { object: 'list', data: [{ id: model }] } })
    const letter = /turn an editor's letter into/.test(req.postData() ?? '')
    return r.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/event-stream' },
      body: `${letter ? chunk({ content: tasks }) : ''}${chunk({}, 'stop')}data: [DONE]\n\n`,
    })
  })
  await page.addInitScript((model) => {
    if (localStorage.getItem('shiro.ai')) return
    const lead = { route: 'local', provider: 'ollama', modelId: model }
    localStorage.setItem(
      'shiro.ai',
      JSON.stringify({
        setups: [
          { id: 'balanced', kind: 'balanced', chains: {}, leads: { write: lead, ask: lead } },
        ],
        mode: 'manual',
      }),
    )
  }, model)

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('scene-page-toggle').click()
  await wholeProject(page)
  await openPart(page, 'pass')
  await page.getByTestId('worklist-tab').click()
  await page.getByTestId('letter-import').click()
  const dialog = page.getByTestId('letter-dialog')
  const box = dialog.getByRole('textbox')
  // The box the letter is pasted into is tall; nothing else in the dialog borrows its height.
  expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(160)
  await box.fill('The ferry scene is too short. Joss turns up too conveniently.')
  await dialog.getByRole('button', { name: 'Find the tasks' }).click()

  const cards = dialog.getByRole('listitem')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('Give the ferry scene more room.')
  // One line of text, a quote, the chips and a button: once each card held a 160 px gap, because
  // the task's sentence shared the pasted letter's class.
  for (const card of await cards.all()) {
    expect((await card.locator('p').first().boundingBox())!.height).toBeLessThan(60)
  }
  await dialog.getByTestId('letter-add').click()
  await expect(page.getByTestId('pass-panel')).toContainText('Give the ferry scene more room.')
})

test('a pass that reads first: answer the book, mark what to fix, then revise only that', async ({
  page,
}) => {
  const panel = page.getByTestId('scene-page')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('posture-revise').click()
  const list = page.getByTestId('pass-list')
  // Structure, the first pass, is open: it asks about the book once, each scene for itself, and
  // reads first.
  await expect(list.getByTestId('template-structure')).toHaveAttribute('aria-expanded', 'true')
  await expect(list).toContainText('About the book, once')
  await expect(list).toContainText('The midpoint turns the story')
  await expect(list).toContainText('In every scene')
  await expect(list.getByTestId('pass-summary')).toContainText('then Write switches to Read')
  await list.getByTestId('start-pass-go').click()

  // Step 1: Write is in Read and takes no typing; the pill says so.
  await expect(page.getByTestId('pass-pill')).toContainText('Structure pass · Reading')
  await expect(text(page)).toHaveAttribute('contenteditable', 'false')
  await expect(panel.getByTestId('scene-pass-reading')).toBeVisible()

  // A comment made while reading is a task in the pass.
  await text(page).locator('p').first().click({ clickCount: 3 })
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  const draft = page.getByRole('form', { name: 'New comment' })
  await expect(draft.getByTestId('comment-fix-in-pass')).toContainText('Fix in the Structure pass')
  await writeComment(draft, 'Move this to chapter one.')
  await draft.getByRole('button', { name: 'Add' }).click()

  await wholeProject(page)
  await openPart(page, 'pass')
  const under = page.getByTestId('pass-underway')
  await expect(under.getByTestId('pass-step-read')).toHaveAttribute('aria-current', 'step')
  await expect(under).toContainText('Marked to fix: 1')
  await expect(under).toContainText('Move this to chapter one.')
  // The book's questions are answered once, here.
  await under.getByTestId('book-answer-1-not-yet').click()
  await expect(under.getByTestId('book-answer-1-not-yet')).toHaveAttribute('aria-checked', 'true')

  // Step 2 revises the one scene marked, and can widen to every scene again.
  await under.getByTestId('reading-done').click()
  await expect(under.getByTestId('pass-step-revise')).toHaveAttribute('aria-current', 'step')
  await expect(under).toContainText('0 of 1 scenes done')
  await expect(under.getByTestId('pass-narrowed')).toContainText('Revising the 1 scene you marked')
  await expect(page.getByTestId('pass-pill')).toContainText('Structure pass')

  // The mode menu groups the pass's ways: revise as suggestions is one of them.
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('pass-way-reviseSuggest').click()
  await expect(page.getByTestId('pass-pill')).toContainText('Structure pass · Suggesting')
})
