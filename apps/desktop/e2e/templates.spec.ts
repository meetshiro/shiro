import type { Page } from '@playwright/test'
import { reach, lastLook, settled } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'
import { wholeProject } from './whole-project'
import { boardView } from './board'
import { pickOption } from './select'
import { openPart, scenePlan } from './drawer'
import { newInWorld } from './worldNew'

// Templates (docs/templates): a book started from its genre template, a letter scene
// whose prompts never count, templates for entries and notes, and a project's set-up saved as a
// template that starts a second book.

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

async function newProject(page: Page, title: string, template: string) {
  await page.goto('/#/')
  await page.getByTestId('new').click()
  await page.getByRole('menuitem', { name: 'New project' }).click()
  // The title page, then the shelf, where a template of the writer's opens the template sheet,
  // which keeps the title.
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill(title)
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Your templates/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator(`[data-cover="${template}"]`).click()
  const dialog = page.getByTestId('new-project')
  await expect(dialog.getByTestId('template-sheet')).toBeVisible()
  return dialog
}

test('a thriller from the shelf starts from its genre template, its questions on its setup', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Low Water')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="thriller"]').click()
  // The genre template says what it sets up; its questions are on its setup screen, the sentence
  // asks none of them.
  await expect(titlePage.getByTestId('create-template')).toContainText('15-beat sheet')
  await expect(titlePage.getByTestId('create-ask-pov')).toHaveCount(0)
  // The length is a word of the sentence.
  await pickOption(titlePage.getByTestId('create-length'), { index: 2 })
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/genre-template.png` })
  await titlePage.getByTestId('create-go').click()
  const setup = titlePage.getByTestId('setup-screen')
  await setup.getByTestId('setup-step-shape').click()
  const pov = await reach(titlePage, setup.getByTestId('setup-pov-two'))
  await pov.click()
  // Picked, with a line to refine it: it waits, and Enter on the picked answer goes on.
  await expect(pov).toBeVisible()
  await settled(titlePage)
  await pov.press('Enter')
  await expect(pov).toBeHidden()
  // Come back to it: the picked answer has the focus, and Enter goes on from it again.
  await page.keyboard.press('Escape')
  await expect(pov).toBeFocused()
  await settled(titlePage)
  await page.keyboard.press('Enter')
  await expect(pov).toBeHidden()
  await lastLook(titlePage)
  await titlePage.getByRole('button', { name: 'Start writing' }).click()

  // A template's book opens on its Board, its outline laid out to look over.
  await expect(page).toHaveURL(/\/board/)
  await boardView(page, 'Structure')
  await expect(page.locator('[data-divider="Catalyst"]')).not.toHaveClass(/empty/)
  // The cast is in the World, ready to fill.
  await page.goto(page.url().replace(/\/board.*$/, '/world'))
  await expect(page.getByText('Antagonist').first()).toBeVisible()
})

test('a letter from the Letter template: its prompts are the plan’s tips, never text, never counted', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  await page.getByRole('menuitem', { name: 'Letter' }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Letter')
  const tips = (await scenePlan(page)).getByTestId('tip-row')
  await expect(tips).toHaveCount(4)
  await expect(tips.first()).toContainText('Who is writing, and to whom?')
  await expect(text(page).locator('p.shiro-prompt')).toHaveCount(0)
  // An empty letter has no words: its tips never count.
  await expect(page.getByRole('link', { name: /^Letter, Chapter 1, 0 words/ })).toBeVisible()

  // Sticky notes, each its own: a click edits one in place, Enter keeps it.
  const plan = await scenePlan(page)
  await tips.first().getByTestId('tip-open').click()
  await expect(tips.first().getByTestId('tip-edit')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Who is writing to Nolwenn?')
  await page.keyboard.press('Enter')
  await expect(tips.first()).toContainText('Who is writing to Nolwenn?')
  // + adds one of the writer's own; × takes one away, with Undo.
  await plan.getByTestId('tip-add').click()
  await page.keyboard.type('Trap: a letter that explains too much.')
  await page.keyboard.press('Enter')
  await expect(tips).toHaveCount(5)
  await expect(tips.last()).toHaveClass(/warm/)
  await tips.last().hover()
  await tips.last().getByTestId('tip-remove').click()
  await expect(tips).toHaveCount(4)
  // Folded, the title counts them; still no words.
  await plan.getByTestId('tips-card').getByTestId('part-fold').click()
  await expect(plan.getByTestId('tips-count')).toHaveText('4 tips')
  await plan.getByTestId('tips-card').getByTestId('part-fold').click()
  await text(page).click()
  await page.keyboard.type('Dear Nolwenn,')
  await expect(page.getByRole('link', { name: /^Letter, Chapter 1, 2 words/ })).toBeVisible({
    timeout: 10000,
  })

  // The slash menu adds a template's prompts to the plan's tips, never to the text.
  await page.keyboard.press('Enter')
  await page.keyboard.type('/template: interv')
  await page.getByRole('option', { name: /Template: Interview/ }).click()
  await expect(tips).toHaveCount(8)
  await expect(text(page).locator('p.shiro-prompt')).toHaveCount(0)

  // Save as template: the tips and the paragraphs become prompts, saved to this project.
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('save-as-template').click()
  const save = page.getByTestId('save-template')
  await save.getByRole('textbox', { name: 'Name' }).fill('Anne’s letter')
  await expect(save.getByTestId('save-template-sum')).toContainText('9 prompts.')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Anne’s letter” saved to this project’s templates.')).toBeVisible()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  await expect(page.getByRole('menuitem', { name: 'Anne’s letter' })).toBeVisible()
})

test('an entry from the Rival template, and a note from Research log', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Character')
  // The new character's title page: From a template, then the template sheet's list and questions.
  const start = page.getByTestId('entry-start')
  await start.getByRole('radio', { name: /From a template/ }).click()
  await start.getByTestId('entry-start-go').click()
  await start.getByRole('button', { name: 'Rival', exact: true }).click()
  await expect(start.getByTestId('entry-start-template')).toContainText(
    'Why are they sure they deserve to win?',
  )
  await start.getByRole('button', { name: 'Use Rival' }).click()
  await expect(start).toBeHidden()
  const believes = page.locator('[data-field="believes"]')
  await expect(believes).toContainText('Believes')
  await expect(believes.getByRole('textbox')).toHaveAttribute(
    'placeholder',
    'Why are they sure they deserve to win?',
  )

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await wholeProject(page)
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'notes')
  await page.getByTestId('notes-new').click()
  await page.getByTestId('new-note-from-template').click()
  await page.getByRole('menuitem', { name: 'Research log' }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Research log')
  await expect(text(page).locator('p.shiro-prompt').first()).toHaveAttribute(
    'data-prompt',
    'What are you trying to find out?',
  )
})

test('a project’s set-up saved as a template starts a second book, without its text', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByTitle('Switch project').click()
  await page.getByTestId('save-project-template-open').click()
  const save = page.getByTestId('save-project-template')
  await expect(save).toContainText(
    'Text, what notes say, comments, what entries hold and scene values are never included.',
  )
  // The same preview as the template sheet: the book a template from this one starts.
  await expect(save.getByTestId('template-outline')).toBeVisible()
  await save.getByRole('textbox', { name: 'Name' }).fill('Tide book')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Tide book” saved to My library.')).toBeVisible()

  // Back from the sheet keeps what the title page had.
  let dialog = await newProject(page, 'High Water', 'tide-book')
  await dialog.getByRole('button', { name: 'Back' }).click()
  const titlePage = page.getByTestId('new-project-page')
  await expect(titlePage.getByLabel('Title')).toHaveValue('High Water')
  // Back on the first step, From a template still chosen; the writer's own template is on the
  // shelf, in Your templates, in place of the dashed one.
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Your templates/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  const yours = titlePage.locator('[data-shelf="mine"]')
  await expect(yours.locator('[data-cover="yours"]')).toHaveCount(0)
  await yours.locator('[data-cover="tide-book"]').click()
  dialog = page.getByTestId('new-project')
  const sheet = dialog.getByTestId('template-sheet')
  await expect(sheet).toContainText('Mine')
  await expect(sheet.locator('[data-template="tide-book"]')).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/board/)
  await page
    .getByRole('navigation', { name: 'Lens' })
    .getByRole('button', { name: 'Write' })
    .click()
  await expect(page.getByRole('link', { name: /^Salt Flats, Chapter 1/ })).toBeVisible()
  // The same scenes, empty: titles came over, never the text.
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Salt Flats')
  await expect(text(page)).not.toContainText('The flats ran white')

  await page.goto('/#/settings/plugins')
  const mine = page.locator('[data-plugin="my.templates.tide-book"]')
  await expect(mine).toContainText('Made by you')
  await expect(mine).toContainText('templates')
})

test('a series’ next book starts set up like this one, with who comes back', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('button', { name: 'Add a book' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('The Second Tide')
  await page.getByRole('dialog').getByRole('textbox').press('Enter')
  const dialog = page.getByTestId('new-project')
  const sheet = dialog.getByTestId('template-sheet')
  await expect(sheet).toContainText('This series')
  await expect(sheet.locator('[data-template="next-book"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet.getByTestId('template-preview')).toContainText('Where we left them')
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByRole('button', { name: 'Add a book' })).toBeVisible()
})

test('an empty book is offered a structure, and a template adds a cast without touching the text', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Dead Calm')
  await titlePage.getByLabel('Title').press('Enter')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  await page.getByRole('link', { name: 'Title page' }).click()
  const chips = page.getByTestId('structure-chips')
  await expect(chips).toContainText('Want a structure?')
  await chips.locator('[data-structure="three-act"]').click()
  await expect(chips).toBeHidden()

  await page.goto(page.url().replace(/\/write.*$/, '/publish?section=structure'))
  await expect(page.getByTestId('structure-settings')).toContainText('Three act')
  await page.getByTestId('add-from-template-open').click()
  const dialog = page.getByTestId('add-from-template')
  await dialog.locator('[data-template="mystery"]').click()
  const adds = dialog.getByTestId('add-from-template-adds')
  await expect(adds.locator('[data-adds="cast"]')).toContainText('Detective')
  // The book has a structure: the template leaves it.
  await expect(adds.locator('[data-adds="structures"]')).toContainText('Goal, conflict, outcome')
  await expect(adds.locator('[data-adds="structures"]')).not.toContainText('Twenty-seven')
  await dialog.getByTestId('add-from-template-apply').click()
  await expect(page.getByText('“Mystery” template added.')).toBeVisible()
  // Added once: a second time, nothing is left to add.
  await page.getByTestId('add-from-template-open').click()
  await dialog.locator('[data-template="mystery"]').click()
  await expect(dialog).toContainText('This book already has everything in this template.')
  await page.keyboard.press('Escape')
  await page.goto(page.url().replace(/\/publish.*$/, '/world'))
  await expect(page.getByText('Detective').first()).toBeVisible()
})

test('a template added to a book is one change in its history, and Undo takes all of it back', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Slack Tide')
  await titlePage.getByLabel('Title').press('Enter')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  // Text first: the book is not empty, so the template adds to it.
  await text(page).click()
  await page.keyboard.type('The tide went out and did not come back.')
  await page.goto(page.url().replace(/\/write.*$/, '/publish?section=structure'))
  await page.getByTestId('add-from-template-open').click()
  const dialog = page.getByTestId('add-from-template')
  await dialog.locator('[data-template="mystery"]').click()
  await dialog.getByTestId('add-from-template-apply').click()
  await expect(page.getByText('“Mystery” template added.')).toBeVisible()

  await page.goto(page.url().replace(/\/publish.*$/, '/write'))
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+Alt+z`)
  const sheet = page.getByTestId('versions-panel')
  await expect(sheet).toBeVisible()
  const added = sheet.getByTestId('history-entry').filter({ hasText: 'From the template Mystery' })
  await expect(added).toHaveCount(1)
  await added.getByRole('button', { name: /^Undo:/ }).click()
  await expect(sheet.getByRole('status')).toHaveText('Undone.')
  await expect(text(page)).toContainText('did not come back')

  // All of it: the cast, and the template can be added again.
  await page.goto(page.url().replace(/\/write.*$/, '/world'))
  await expect(page.getByText('Detective')).toHaveCount(0)
  await page.goto(page.url().replace(/\/world.*$/, '/publish?section=structure'))
  await page.getByTestId('add-from-template-open').click()
  await dialog.locator('[data-template="mystery"]').click()
  await expect(dialog).not.toContainText('This book already has everything in this template.')
  await expect(dialog.getByTestId('add-from-template-adds')).toContainText('Detective')
})

test('a romance is set up on its own screen, then set up again from Settings › Book', async ({
  page,
}) => {
  // The whole setup, the Board, Set up again and Save project as template: a long walk.
  test.setTimeout(60_000)
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Sugar Rush')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  // The sentence asks nothing: the template's questions are on its setup screen.
  await expect(titlePage.getByTestId('create-go')).toHaveText('Set up the book')
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage).toHaveAttribute('data-step', 'setup')
  const setup = titlePage.getByTestId('setup-screen')
  const premise = setup.getByTestId('setup-premise')
  await premise.fill('A wedding baker fakes a romance with her rival.')
  // A text of several lines: Enter breaks the line, Cmd+Enter (Ctrl+Enter) goes on, as the hint says.
  // (The hint before it fades out in its place.)
  await expect(titlePage.getByText(/^or press (⌘|Ctrl) Enter$/)).toBeVisible()
  await premise.press('Enter')
  await expect(premise).toHaveValue(/rival\.\n$/)
  await premise.press('Backspace')
  await settled(titlePage)
  await premise.press('ControlOrMeta+Enter')
  await expect(setup.getByTestId('setup-step-leads')).toHaveAttribute('aria-current', 'step')
  await (await reach(titlePage, setup.getByTestId('setup-lead-1'))).fill('Nell')
  await (await reach(titlePage, setup.getByTestId('setup-lead-2'))).fill('Theo')
  // The leads side by side: why the pair sparks, and a wound to borrow with its lie.
  await (await reach(titlePage, setup.getByTestId('setup-lead-1-type-sunshine'))).click()
  await (await reach(titlePage, setup.getByTestId('setup-lead-2-type-grumpy'))).click()
  await expect(setup.getByTestId('setup-spark')).toContainText('walls')
  await (await reach(titlePage, setup.getByTestId('setup-lead-1-idea-1'))).click()
  await expect(setup.getByTestId('setup-lead-1-lie')).toHaveValue(/Big gestures are lies/)
  // Empty, Tab takes the example as the answer; with words in it, Tab moves on.
  await (await reach(titlePage, setup.getByTestId('setup-lead-2-wound'))).focus()
  await expect(setup.locator('[data-lead="lead-2"] .hint').first()).toContainText('Tab')
  await page.keyboard.press('Tab')
  await expect(setup.getByTestId('setup-lead-2-wound')).toHaveValue(
    'The one who stayed home when everyone left.',
  )
  await page.keyboard.press('Tab')
  await expect(setup.getByTestId('setup-lead-2-wound')).not.toBeFocused()
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/romance-leads.png` })
  // What keeps them together: first the card, then the line, its example the card's own.
  await setup.getByTestId('setup-step-together').click()
  // Why the question matters, under it, and the step's tip under the answers.
  await expect(setup.locator('[data-question="together"] .why')).toContainText('walk away')
  await expect(setup.getByTestId('setup-tip')).toContainText('winning and loving')
  await expect(setup.getByTestId('setup-outside')).toHaveCount(0)
  await (await reach(titlePage, setup.getByTestId('setup-together-project'))).click()
  const outside = setup.getByTestId('setup-outside')
  await expect(outside).toBeFocused()
  await expect(outside).toHaveAttribute('placeholder', /lighthouse/)
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/romance-together.png` })
  await setup.getByTestId('setup-step-tropes').click()
  await (await reach(titlePage, setup.getByTestId('setup-trope-fake-dating'))).click()
  await expect(setup.locator('.picked')).toContainText('Fake dating')
  await expect(setup.getByTestId('setup-pairs')).toContainText('Grumpy and sunshine')
  // Two tropes that fight say why.
  await (await reach(titlePage, setup.getByTestId('setup-trope-slow-burn'))).click()
  await (await reach(titlePage, setup.getByTestId('setup-trope-only-one-bed'))).click()
  await expect(setup.getByTestId('setup-clashes')).toContainText('Only one bed lands early')
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/romance-setup.png` })
  const bed = await reach(titlePage, setup.getByTestId('setup-trope-only-one-bed'))
  await bed.click()
  // A chip of many takes Space as a tick and Enter as the way on.
  await bed.focus()
  await page.keyboard.press('Space')
  await expect(bed).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Space')
  await expect(bed).toHaveAttribute('aria-pressed', 'false')
  const at = await setup.locator('[data-screen]').first().getAttribute('data-screen')
  await page.keyboard.press('Enter')
  await expect(setup.locator('[data-screen]').first()).not.toHaveAttribute('data-screen', at ?? '')
  // Come back to it: the question has the focus, not a chip, and Enter goes on from there too.
  await page.keyboard.press('Escape')
  await expect(setup.locator('[data-screen]').first()).toHaveAttribute('data-screen', at ?? '')
  await expect(bed).toHaveAttribute('aria-pressed', 'false')
  await expect(setup.locator('[aria-pressed]:focus')).toHaveCount(0)
  await settled(titlePage)
  await page.keyboard.press('Enter')
  await expect(setup.locator('[data-screen]').first()).not.toHaveAttribute('data-screen', at ?? '')
  // The heat curve: the first kiss moves with the arrow keys.
  await setup.getByTestId('setup-step-heat').click()
  await (await reach(titlePage, setup.getByTestId('setup-heat-open'))).click()
  const kiss = setup.getByTestId('setup-drag-first-kiss')
  await reach(titlePage, kiss)
  const was = Number(await kiss.getAttribute('aria-valuenow'))
  await kiss.focus()
  await kiss.press('Shift+ArrowLeft')
  await expect(kiss).toHaveAttribute('aria-valuenow', String(was - 5))
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/romance-curve.png` })
  await lastLook(titlePage)
  // The last look: the title page, with the book the setup made on its cover.
  await expect(titlePage).toHaveAttribute('data-step', 'review')
  await expect(titlePage.getByTestId('review-line')).toContainText('Nell & Theo')
  await expect(titlePage.getByTestId('create-review')).toContainText('Fake dating')
  // Each answer says what it put in the book.
  await expect(titlePage.locator('[data-adds="fake-dating"]')).toContainText('3 cards')
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/romance-review.png` })
  await expect(titlePage.getByTestId('create-go')).toHaveText('Start writing')
  await titlePage.getByTestId('create-go').click()
  // The book opens on its Board, its beats on the cards.
  await expect(page).toHaveURL(/\/board/)
  await expect(page.getByText('Meet cute').first()).toBeVisible()
  // A beat told over several scenes is named on its first card, and fainter after ↳ on the next.
  await expect(page.getByTestId('beat-continues').first()).toBeVisible()
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/romance-board.png` })
  // A scene's aim is its share of its act, and says so: "~" and where it comes from. Unwritten,
  // the card says the aim alone, with no bar.
  const share = page.locator('[data-testid="card-aim"][data-share]').first()
  await expect(share).toHaveText(/^~[\d,]+ words$/)
  await expect(share).toHaveAttribute(
    'title',
    /^Its share of Setup: [\d,]+ words over \d+ scenes\./,
  )

  // Settings › Book › Setup opens the same screen on the book's answers.
  await page.goto(page.url().replace(/\/board.*$/, '/publish?section=book'))
  await page.getByTestId('book-setup-open').click()
  const again = page.getByTestId('setup-again')
  await again.getByTestId('setup-step-leads').click()
  await expect(again.getByTestId('setup-lead-1')).toHaveValue('Nell')
  await again.getByTestId('setup-step-tropes').click()
  await (await reach(titlePage, again.getByTestId('setup-trope-grumpy-sunshine'))).click()
  await expect(again.getByTestId('setup-again-adds')).toContainText('Soft only for them')
  if (process.env.SHIRO_SHOTS)
    await page.screenshot({ path: `${process.env.SHIRO_SHOTS}/romance-again.png` })
  await (await reach(titlePage, again.getByTestId('setup-again-apply'))).click()
  await expect(again).toBeHidden()

  // Saved as a template, the book can keep Romance's setup, never its answers.
  await page.goto(page.url().replace(/\/publish.*$/, '/board'))
  await page.getByTitle('Switch project').click()
  await page.getByTestId('save-project-template-open').click()
  const save = page.getByTestId('save-project-template')
  await expect(save.locator('[data-keep="setup"]')).toBeChecked()
  await expect(save).toContainText('Keep the setup: the questions and outline of Romance')
})

test('a scene template reads the point of view and synopsis of the scene it goes into', async ({
  page,
}) => {
  // Chapter 2: Rousse's scene, then two of Mara's. A template that names both variables.
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Through the eyes of {{pov}}. {{synopsis}}')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('save-as-template').click()
  const save = page.getByTestId('save-template')
  await save.getByRole('textbox', { name: 'Name' }).fill('Whose eyes')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Whose eyes” saved to this project’s templates.')).toBeVisible()

  // The slash command: the open scene's own, its text as the plan's tips.
  const tips = (await scenePlan(page)).getByTestId('tip-row')
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/template: whose')
  await page.getByRole('option', { name: /Template: Whose eyes/ }).click()
  await expect(tips.last()).toContainText(
    'Through the eyes of Rousse. The captain’s side of the story.',
  )

  // New scene: the chapter's point of view, Mara's, and no synopsis yet.
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  await page.getByRole('menuitem', { name: 'Whose eyes' }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Whose eyes')
  await expect(tips.first()).toHaveText(/^\s*Through the eyes of Mara\.\s*$/)
})

test('an archetype from World › New brings its base’s fields, its own prompts winning', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Character')
  const start = page.getByTestId('entry-start')
  await start.getByRole('radio', { name: /From a template/ }).click()
  await start.getByTestId('entry-start-go').click()
  // A romance's archetype, in a book of another genre: left to the search
  // (docs/templates/README.md, “Genres”).
  await expect(start.getByRole('button', { name: 'Lead: grumpy', exact: true })).toHaveCount(0)
  await start.getByRole('searchbox', { name: 'Search templates' }).fill('grumpy')
  await start.getByRole('button', { name: 'Lead: grumpy', exact: true }).click()
  await start.getByRole('button', { name: 'Use Lead: grumpy' }).click()
  await expect(start).toBeHidden()
  // Given no name, it is named for what it is, its base's name, not "New character" (3.4).
  await expect(page.getByRole('article', { name: 'Romance lead', exact: true })).toBeVisible()
  // The romance lead's lie, which the archetype does not name, and the archetype's own mask.
  await expect(page.locator('[data-field="lie"]').getByRole('textbox')).toHaveAttribute(
    'placeholder',
    'What false belief do they live by because of it?',
  )
  await expect(page.locator('[data-field="mask"]').getByRole('textbox')).toHaveAttribute(
    'placeholder',
    'How does the grump keep everyone at arm’s length?',
  )
})

test('an entry’s typed fields: an entry field picks from World, a number refuses letters', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Character')
  const start = page.getByTestId('entry-start')
  await start.getByRole('radio', { name: /From a template/ }).click()
  await start.getByTestId('entry-start-go').click()
  await start.getByRole('searchbox', { name: 'Search templates' }).fill('interview')
  await start.getByRole('button', { name: 'Character interview', exact: true }).click()
  await start.getByRole('button', { name: 'Use Character interview' }).click()
  await expect(start).toBeHidden()
  // Its fields in the template's order, the five parts from "now" on, the kind's own after.
  // Typed ones among the properties, the rest below them.
  const props = page.getByTestId('entry-properties').locator('.row[data-field]')
  // After what every entry has (its status, label and keywords).
  await expect(props.nth(3)).toHaveAttribute('data-field', 'age')
  const order = await page.locator('.row[data-field]').evaluateAll((els) =>
    els
      .filter((e) => !e.closest('[data-testid="entry-properties"]'))
      .map((e) => e.getAttribute('data-field'))
      .filter((k) => k !== 'aliases'),
  )
  expect(order.slice(0, 5)).toEqual(['work', 'home', 'appearance', 'pockets', 'childhood'])
  // "Closest to" takes a character of the book, stored as a link (docs/templates/README.md,
  // “Fields and properties”).
  const closest = page.getByRole('combobox', { name: 'Closest to' })
  await closest.fill('Mar')
  await closest.press('Enter')
  await expect(page.getByTestId('picker-closest').locator('.tag')).toHaveText(['Mara Vey'])
  // Age is a number: letters leave what it had.
  const age = page.locator('[data-field="age"] input')
  await age.fill('41')
  await age.press('Enter')
  await expect(age).toHaveValue('41')
  await age.fill('forty')
  await age.press('Enter')
  await expect(age).toHaveValue('41')
})
