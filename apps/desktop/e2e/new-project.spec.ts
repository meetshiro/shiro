import { expect, test } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { pickOption } from './select'

// New project from Home: the blank book grows into a title page with four ways to start. Enter
// asks whether the blank book is fiction or non-fiction and which extensions it starts with, and
// Enter again makes it and opens it on the whole book, its title page first and the caret in its
// first scene. From a template turns the page into a shelf of templates, and a genre there opens
// the book in a sentence. Escape goes back a step, then puts the page back. Write opens every book
// on the whole book until the writer chooses another view, and a book opens again where its caret
// was.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('the blank book opens a title page, the shelf, the sentence, and Enter starts the book', async ({
  page,
}) => {
  await page.goto('/#/')
  const titlePage = page.getByTestId('new-project-page')
  await page.getByTestId('new-project-card').click()
  await expect(titlePage).toBeVisible()
  await expect(titlePage.getByLabel('Title')).toBeFocused()
  await expect(titlePage.getByRole('radio', { name: /Blank book/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  // The keyboard: Down from the title to the chosen door, Left and Right along the doors, Down to
  // the primary button and Up back again.
  const radio = (name: RegExp) => titlePage.getByRole('radio', { name })
  await page.keyboard.press('ArrowDown')
  await expect(radio(/Blank book/)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(radio(/From a template/)).toBeFocused()
  await expect(radio(/From a template/)).toHaveAttribute('aria-checked', 'true')
  // With AI is locked for now: its door shows, closed, and the arrows pass over it.
  await expect(radio(/With AI/)).toBeDisabled()
  await expect(radio(/With AI/)).toContainText('Coming soon.')
  await page.keyboard.press('ArrowRight')
  await expect(radio(/A Carnet/)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(radio(/From a file or folder/)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(radio(/Blank book/)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(radio(/From a file or folder/)).toBeFocused()
  await page.keyboard.press('Home')
  await expect(radio(/Blank book/)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(titlePage.getByTestId('create-go')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(radio(/Blank book/)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(titlePage.getByLabel('Title')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(titlePage).toBeHidden()

  await page.getByTestId('new-project-card').click()
  await expect(titlePage.getByLabel('Title')).toBeFocused()
  await page.keyboard.type('Salt Marsh')
  // From a template: the button says what Enter does, and the shelf has every genre.
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await expect(titlePage.getByTestId('create-go')).toHaveText('Choose a template')
  // Enter does it from the door just chosen too, not only from the title.
  await expect(titlePage.getByRole('radio', { name: /From a template/ })).toBeFocused()
  await page.keyboard.press('Enter')
  const shelf = titlePage.getByTestId('create-shelf')
  // First what the writer is writing, on the same page: the title stays where it was, a card for
  // each group stands where the doors stood. From plugins waits for a plugin's template.
  await expect(titlePage).toHaveAttribute('data-step', 'kinds')
  await expect(titlePage.getByLabel('Title')).toHaveValue('Salt Marsh')
  const kinds = titlePage.getByTestId('create-kinds')
  await expect(kinds.getByRole('radio')).toHaveText([
    /^Fiction/,
    /^Non-fiction/,
    /^Screen and stage/,
    /^Your templates/,
  ])
  await expect(kinds.getByText(/\d+ templates|One template|None saved yet/)).toHaveCount(0)
  await expect(shelf).toHaveCount(0)
  await expect(kinds.getByRole('radio', { name: /^Fiction/ })).toBeFocused()
  await expect(titlePage.getByTestId('create-go')).toHaveText('Open Fiction')
  // Typing anywhere on the page goes on with the name.
  await page.keyboard.type(' Bay')
  await expect(titlePage.getByLabel('Title')).toHaveValue('Salt Marsh Bay')
  await expect(titlePage.getByLabel('Title')).toBeFocused()
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(titlePage.getByLabel('Title')).toHaveValue('Salt Marsh')
  // Down from the title to the cards; the arrows move along them, Escape comes back from the books.
  await page.keyboard.press('ArrowDown')
  await expect(kinds.getByRole('radio', { name: /^Fiction/ })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(titlePage.getByTestId('create-go')).toHaveText('Open Non-fiction')
  await page.keyboard.press('Enter')
  await expect(shelf.locator('[data-shelf="non-fiction"] [data-cover]')).toHaveCount(7)
  await expect(shelf.locator('[data-shelf="fiction"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(titlePage).toHaveAttribute('data-step', 'kinds')
  await expect(kinds.getByRole('radio', { name: /^Non-fiction/ })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  // The group's books on the shelf, alone.
  await expect(shelf.locator('[data-shelf="fiction"] [data-cover]')).toHaveCount(13)
  await expect(shelf.locator('[data-shelf="non-fiction"]')).toHaveCount(0)
  // The first book is looked at and told about under the shelf; the arrows move along it.
  const peek = shelf.getByTestId('create-peek')
  await expect(shelf.locator('[data-cover="romance"]')).toBeFocused()
  await expect(peek).toContainText('Romance')
  await expect(peek).toContainText('Romancing the Beat')
  await page.keyboard.press('ArrowRight')
  await expect(peek).toContainText('Fantasy')
  // The questions the template asks before the book is made, and no kicker repeating the shelf's group.
  await expect(peek.getByTestId('create-peek-asks')).toContainText('Invented languages')
  await expect(peek).not.toContainText('Fiction template')
  // The row over the shelf goes to another group, as Home's does, and the book looked at follows.
  const filters = shelf.getByTestId('create-filters')
  await expect(filters.getByRole('radio', { name: 'All' })).toHaveCount(0)
  await filters.getByRole('radio', { name: 'Screen and stage' }).click()
  await expect(shelf.locator('[data-shelf="fiction"]')).toHaveCount(0)
  await expect(peek).toContainText('Feature film')
  await filters.getByRole('radio', { name: 'Fiction', exact: true }).click()
  await expect(shelf.locator('[data-shelf="fiction"] [data-cover]')).toHaveCount(13)
  await shelf.locator('[data-cover="fantasy"]').focus()
  await expect(titlePage.getByTestId('create-use')).toHaveText('Use Fantasy template')
  await page.keyboard.press('ArrowLeft')
  await expect(titlePage.getByTestId('create-use')).toHaveText('Use Romance template')
  // Enter takes the book looked at.
  await page.keyboard.press('Enter')
  // The book in a sentence, and what it will start with.
  await expect(titlePage).toHaveAttribute('data-step', 'sentence')
  // The cover stays, with what the book starts with on it; the title is beside it, under the heron.
  const cover = titlePage.getByTestId('create-cover')
  await expect(cover).toContainText('Romance')
  await expect(cover.getByTestId('create-template')).toContainText('Romancing the Beat')
  await expect(cover.getByLabel('Title')).toHaveCount(0)
  await expect(titlePage.getByLabel('Title')).toHaveValue('Salt Marsh')
  await expect(titlePage.getByTestId('create-sentence')).toContainText('Romance')
  // Escape goes back to the shelf, and the cover back to the sentence.
  await page.keyboard.press('Escape')
  await expect(titlePage).toHaveAttribute('data-step', 'shelf')
  await shelf.locator('[data-cover="romance"]').click()
  await pickOption(titlePage.getByLabel('Chapters'), 'collection')
  // A word's list closes on Escape and leaves the page where it was.
  await titlePage.getByLabel('Language of the text').click()
  await page.keyboard.press('Escape')
  await expect(titlePage).toHaveAttribute('data-step', 'sentence')
  await titlePage.getByLabel('Title').press('Enter')
  // A template's book opens on its Board; Write has the book's own title page, first in the book
  // and in the outline.
  await expect(page).toHaveURL(/\/board/)
  await page
    .getByRole('navigation', { name: 'Lens' })
    .getByRole('button', { name: 'Write' })
    .click()
  const leaf = page.getByTestId('book-title-page')
  await expect(leaf.getByRole('heading', { name: 'Salt Marsh' })).toBeVisible()
  // The title page names the book and its author, not its genre.
  await expect(leaf).not.toContainText('Romance')
  // Ask Shiro stays closed until the first words.
  const text = page.getByRole('textbox', { name: /^Text of/ }).first()
  await expect(page.getByText('New conversation')).toBeHidden()
  await text.click()
  await page.keyboard.type('The tide went out.')
  await expect(text).toContainText('The tide went out.')
  // In the book, not only on screen: a caret left beside the text kept nothing.
  await expect(page.getByTestId('word-count')).toContainText('4 words')
  await expect(page.getByText('New conversation')).toBeVisible({ timeout: 8000 })
})

test('a book opens on its title page, then again where the caret was', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await expect(page).toHaveURL(/scope=book/)
  const leaf = page.getByTestId('book-title-page')
  await expect(leaf).toBeInViewport()
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('Port Laurent')
  // Somewhere further in, then away and back: the caret comes back to it.
  await text.getByText(/Port Laurent/).click()
  // The end of the line: End on a Mac scrolls the sheet to the end of the book instead.
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End')
  await page.keyboard.type(' Kept.')
  await expect(leaf).not.toBeInViewport()
  await page.goto('/#/')
  await page.goto('/#/p/sample/write')
  await expect(text).toContainText('Kept.')
  await expect(text).toBeFocused()
  await expect(text.getByText('Kept.')).toBeInViewport()
  await expect(leaf).not.toBeInViewport()
  // The title page row goes back to the top of the book.
  await page.getByTestId('outline-title-page').click()
  await expect(leaf).toBeInViewport()
  await expect(page.getByTestId('outline-title-page')).toHaveAttribute('aria-current', 'page')
})

test('one scene at a time, once chosen in Settings, and the title page row opens the whole book', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page).toHaveURL(/scope=book/)
  await page.goto('/#/settings/editor?from=sample')
  const setting = page.getByTestId('write-view-setting')
  await expect(setting.getByRole('radio', { name: 'Whole book' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await setting.getByRole('radio', { name: 'One scene' }).click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toBeVisible()
  await expect(page).not.toHaveURL(/scope=book/)
  await page.getByTestId('outline-title-page').click()
  await expect(page).toHaveURL(/scope=book/)
  await expect(page.getByTestId('book-title-page')).toBeInViewport()
})

test('Blank book asks fiction or non-fiction and its extensions, and the book starts with them', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Tide Tables')
  // Blank book's button says there is a step after it.
  await expect(titlePage.getByTestId('create-go')).toHaveText('Next')
  await titlePage.getByLabel('Title').press('Enter')
  // The same page, the title where it was: what it is, and its extensions under it.
  await expect(titlePage).toHaveAttribute('data-step', 'blank')
  await expect(titlePage.getByLabel('Title')).toHaveValue('Tide Tables')
  const kinds = titlePage.getByTestId('create-blank-kinds')
  await expect(kinds.getByRole('radio')).toHaveText([/^Fiction/, /^Non-fiction/])
  await expect(kinds.getByRole('radio', { name: /^Fiction/ })).toBeFocused()
  await expect(kinds.getByRole('radio', { name: /^Fiction/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  const ext = (id: string) => titlePage.getByTestId(`create-extension-${id}`)
  for (const id of ['people', 'places', 'timeline'])
    await expect(ext(id)).toHaveAttribute('aria-checked', 'true')
  await expect(ext('sources')).toHaveAttribute('aria-checked', 'false')
  // Non-fiction puts its own defaults on; the arrows choose, as on the doors.
  await page.keyboard.press('ArrowRight')
  await expect(kinds.getByRole('radio', { name: /^Non-fiction/ })).toBeFocused()
  await expect(kinds.getByRole('radio', { name: /^Non-fiction/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(ext('people')).toHaveAttribute('aria-checked', 'false')
  for (const id of ['sources', 'ideas'])
    await expect(ext(id)).toHaveAttribute('aria-checked', 'true')
  // What an extension brings shows under them.
  await ext('people').hover()
  await expect(titlePage.locator('.exts-about')).toContainText('Characters or real people')
  await ext('people').click()
  await ext('ideas').click()
  await expect(ext('people')).toHaveAttribute('aria-checked', 'true')
  await expect(ext('ideas')).toHaveAttribute('aria-checked', 'false')
  // Escape and Back go to the doors, Blank book still chosen; coming back keeps what was chosen.
  await page.keyboard.press('Escape')
  await expect(titlePage).toHaveAttribute('data-step', 'doors')
  await expect(titlePage.getByRole('radio', { name: /Blank book/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(titlePage).toHaveAttribute('data-step', 'blank')
  await titlePage.getByRole('button', { name: 'Back' }).click()
  await expect(titlePage).toHaveAttribute('data-step', 'doors')
  await titlePage.getByTestId('create-go').click()
  await expect(kinds.getByRole('radio', { name: /^Non-fiction/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(ext('people')).toHaveAttribute('aria-checked', 'true')
  await expect(ext('ideas')).toHaveAttribute('aria-checked', 'false')
  await expect(titlePage.getByTestId('create-go')).toHaveText('Start writing')
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/p\/[^/]+\/write/)
  // A non-fiction book with sources and people, and no ideas: what was left on.
  const id = /#\/p\/([^/]+)\//.exec(page.url())![1]
  await page.goto(`/#/p/${id}/publish?section=notebook`)
  const on = (x: string) => page.getByTestId(`extension-${x}`)
  for (const x of ['people', 'sources']) await expect(on(x)).toHaveAttribute('aria-checked', 'true')
  for (const x of ['places', 'timeline', 'ideas'])
    await expect(on(x)).toHaveAttribute('aria-checked', 'false')
})

test('a book with no title is Untitled', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByRole('button', { name: 'Next' }).click()
  // The language was chosen on the first page: the kind of book page does not ask it again.
  await expect(titlePage.getByRole('button', { name: 'Start writing' })).toBeVisible()
  await expect(titlePage.getByTestId('create-details')).toHaveCount(0)
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  await page.goto('/#/')
  await expect(page.getByText('Untitled', { exact: true }).first()).toBeVisible()
})

test('Customize everything opens the template sheet on the genre template, with its Notebook', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Hollow Hill')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByLabel('Title').press('Enter')
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  // A genre template that asks its question in the sentence, with no setup screen of its own.
  await titlePage.locator('[data-cover="historical"]').click()
  await pickOption(titlePage.getByTestId('create-ask-timeline'), 'dual')
  await titlePage.getByTestId('create-customize').click()
  const dialog = page.getByTestId('new-project')
  await expect(dialog.locator('[data-template="historical-fiction"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(
    dialog.getByTestId('template-question-timeline').locator('[data-choice="dual"]'),
  ).toHaveAttribute('aria-checked', 'true')
  const notebook = dialog.getByTestId('template-notebook')
  await expect(notebook.locator('[data-extension="sources"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await notebook.locator('[data-extension="languages"]').click()
  await expect(notebook.locator('[data-extension="languages"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  // Back keeps the sentence as it was.
  await dialog.getByRole('button', { name: 'Back' }).click()
  await expect(titlePage).toHaveAttribute('data-step', 'sentence')
  await expect(titlePage.getByLabel('Title')).toHaveValue('Hollow Hill')
  await titlePage.getByTestId('create-customize').click()
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/board/)
})

test('From a file or folder opens the import dialog', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByRole('radio', { name: /From a file or folder/ }).click()
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage).toBeHidden()
  await expect(page.getByTestId('import-dialog')).toBeVisible()
})

test('a Scrivener draft: a comment stays off its card, and character sheets are entries only', async ({
  page,
}) => {
  const rtf = (body: string) => `{\\rtf1\\ansi\\pard\\f0\\fs26 ${body}}`
  const text = (id: string, title: string) =>
    `<BinderItem UUID="${id}" Type="Text"><Title>${title}</Title></BinderItem>`
  const folder = (id: string, title: string, type: string, children: string) =>
    `<BinderItem UUID="${id}" Type="${type}"><Title>${title}</Title><Children>${children}</Children></BinderItem>`
  const d = 'Winter Harbour.scriv/Files/Data'
  // Night has no synopsis and a linked comment on "lamps", in the sentence that names Mara.
  const zip = zipSync({
    'Winter Harbour.scriv/Winter Harbour.scrivx': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><ScrivenerProject><Binder>${[
        folder('D', 'Draft', 'DraftFolder', folder('C', 'The Storm', 'Folder', text('S', 'Night'))),
        folder('CH', 'Characters', 'Folder', text('M', 'Mara') + text('RO', 'Rousse')),
        folder('PL', 'Places', 'Folder', text('H', 'The harbour town')),
        folder('ID', 'Ideas', 'Folder', text('I1', 'A second storm') + text('I2', 'The letter')),
      ].join('')}</Binder></ScrivenerProject>`,
    ),
    [`${d}/S/content.rtf`]: strToU8(
      rtf(
        'The {\\field{\\*\\fldinst{HYPERLINK "scrivcmt://K1"}}{\\fldrslt lamps}} went out at ten and Mara lay awake. Then the sea began to climb.',
      ),
    ),
    [`${d}/S/content.comments`]: strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Comments Version="1.0"><Comment ID="K1" Footnote="No"><![CDATA[${rtf('Which lamps? The street or the lighthouse?')}]]></Comment></Comments>`,
    ),
    [`${d}/M/content.rtf`]: strToU8(rtf('Thirty-four. Left the city with one suitcase.')),
    [`${d}/RO/content.rtf`]: strToU8(rtf('Runs the ferry office.')),
    [`${d}/H/content.rtf`]: strToU8(rtf('Seven boats, one bar, a ticket hut.')),
    [`${d}/I1/content.rtf`]: strToU8(rtf('What if it comes back?')),
    [`${d}/I2/content.rtf`]: strToU8(rtf('She never opens it.')),
  })

  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByRole('radio', { name: /From a file or folder/ }).click()
  await titlePage.getByTestId('create-go').click()
  const dialog = page.getByTestId('import-dialog')
  await dialog.getByTestId('import-file-input').setInputFiles({
    name: 'Winter Harbour.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zip),
  })
  await expect(dialog.getByTestId('import-title')).toHaveValue('Winter Harbour')
  // Three sheets become World entries: they are not counted among the notes unless they stay.
  const scan = dialog.getByTestId('import-scan')
  await expect(scan).toBeChecked()
  await expect(dialog).toContainText('2 notes and 0 research files go to Notes.')
  await scan.uncheck()
  await expect(dialog).toContainText('5 notes and 0 research files go to Notes.')
  await scan.check()
  await dialog.getByTestId('import-run').click()
  await expect(dialog.getByTestId('import-done')).toHaveText('Winter Harbour is ready.')
  await dialog.getByTestId('import-open').click()
  await expect(page).toHaveURL(/#\/p\//)

  // With no synopsis, the card shows the opening line as it reads: the comment is not in it.
  const lens = page.getByRole('navigation', { name: 'Lens' })
  await lens.getByRole('button', { name: 'Board' }).click()
  await expect(page.getByTestId('card-opening')).toContainText(
    'The lamps went out at ten and Mara lay awake.',
  )
  await expect(page.getByTestId('card-opening')).not.toContainText('{')

  // World lists each sheet once, under its kind, and Notes keeps only what is no entry.
  await lens.getByRole('button', { name: 'World' }).click()
  const outline = page.getByRole('navigation', { name: 'Entries' })
  await expect(outline.getByRole('link', { name: 'A second storm', exact: true })).toBeVisible()
  for (const name of ['Mara', 'Rousse', 'The harbour town'])
    await expect(outline.getByRole('link', { name, exact: true })).toHaveCount(1)

  // The entry's panel quotes the sentence that names Mara, without the comment either.
  await outline.getByRole('link', { name: 'Mara', exact: true }).click()
  await page.getByRole('article', { name: 'Mara', exact: true }).getByTestId('appears').click()
  const scene = page.getByTestId('entry-panel').getByTestId('entry-scene').first()
  await expect(scene).toContainText('The lamps went out at ten and Mara lay awake.')
})

test('Customize everything suggests the genre’s plugins from the gallery, after one click', async ({
  page,
}) => {
  const asked: string[] = []
  const MYSTERY = {
    id: 'L9',
    type: 'plugin',
    pluginId: 'com.meetshiro.mystery',
    categories: [],
    permissions: [],
    runsCode: true,
    reviewed: true,
    ai: false,
    repository: null,
    semver: '1.0.0',
    name: 'mystery',
    title: 'Mystery',
    titleFr: 'Polar',
    description: 'Follow the clues of a mystery.',
    descriptionFr: null,
    kind: 'plugin',
    languages: ['en', 'fr'],
    status: 'official',
    tier: 'official',
    author: { name: 'Shiro' },
    inspiredBy: null,
    installs: 12,
    version: 1,
    hash: 'h',
    note: null,
    mine: false,
    pendingVersion: null,
    createdAt: '2026-10-30T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  }
  await page.route('https://api.meetshiro.com/**', (route) => {
    const { pathname: path } = new URL(route.request().url())
    asked.push(path)
    if (path === '/v1/public/gallery') return route.fulfill({ json: [MYSTERY] })
    return route.fulfill({ status: 404, json: { code: 'not_found' } })
  })
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="mystery"]').click()
  await titlePage.getByTestId('create-customize').click()
  const section = page.getByTestId('new-project').getByTestId('template-plugins')
  // Signed out, nothing leaves the computer until the writer looks.
  await expect(section).toContainText('Nothing leaves this computer until you look.')
  expect(asked).toEqual([])
  await section.getByTestId('template-plugins-see').click()
  const listing = section.locator('[data-listing="com.meetshiro.mystery"]')
  await expect(listing).toContainText('Mystery')
  await expect(listing).toContainText('Official · Runs code')
  // Adding one takes an account.
  await expect(listing.getByRole('button', { name: 'Add' })).toBeDisabled()
  await expect(section).toContainText('Sign in to Shiro to add plugins from the gallery.')
})

test('a script template starts the book as a screenplay', async ({ page }) => {
  await page.goto('/#/')
  const titlePage = page.getByTestId('new-project-page')
  await page.getByTestId('new-project-card').click()
  await expect(titlePage.getByLabel('Title')).toBeFocused()
  await page.keyboard.type('The Ferry')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await page.keyboard.press('Enter')
  const shelf = titlePage.getByTestId('create-shelf')
  await titlePage.getByRole('radio', { name: /^Screen and stage/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await expect(shelf.locator('[data-shelf="scripts"] [data-cover]')).toHaveCount(5)
  await shelf.locator('[data-cover="feature-film"]').click()
  await expect(titlePage.getByTestId('create-format')).toContainText('screenplay')
  await expect(titlePage.getByTestId('create-sentence')).toContainText('Feature film')
  await titlePage.getByLabel('Title').press('Enter')
  await expect(page).toHaveURL(/\/board/, { timeout: 15000 })
  await page
    .getByRole('navigation', { name: 'Lens' })
    .getByRole('button', { name: 'Write' })
    .click()
  // Its scenes are Fountain: the first line typed is a scene heading.
  const text = page.getByRole('textbox', { name: /^Text of/ }).first()
  await text.click()
  await page.keyboard.type('EXT. FERRY LANDING - DAWN')
  await expect(page.locator('[data-sc="heading"]').first()).toContainText('EXT. FERRY LANDING')
})

// Home's New menu: what can be made (a project, a series, from a template), then past a rule what
// is brought in (a book to import, with what it takes).
test('New makes a project, a series or starts from a template, then imports', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new').click()
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem')).toHaveText([
    /New project/,
    /New series/,
    /From a template/,
    /Import a book/,
  ])
  await expect(menu.getByRole('separator')).toHaveCount(1)
  await expect(page.getByTestId('import')).toHaveAccessibleName('Import a book')
  await expect(page.getByTestId('import')).toHaveAccessibleDescription(
    'Word, Scrivener, Novelcrafter, Markdown',
  )

  // From a template: the title page opens on what the writer is writing.
  await page.getByTestId('new-from-template').click()
  const titlePage = page.getByTestId('new-project-page')
  await expect(titlePage.getByTestId('create-kinds')).toBeVisible()
  await expect(titlePage.getByRole('radio', { name: /^Fiction/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(titlePage.locator('[data-cover="romance"]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(titlePage.getByTestId('create-kinds')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(titlePage.getByTestId('create-doors')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(titlePage).toBeHidden()

  // New series: the series' name over the book's, and the book is its book 1.
  await page.getByTestId('new').click()
  await page.getByTestId('new-series').click()
  await expect(titlePage.getByText('New series', { exact: true })).toBeVisible()
  await expect(titlePage.getByLabel('Series name')).toBeFocused()
  await expect(titlePage.getByRole('radio', { name: /From a file or folder/ })).toHaveCount(0)
  await page.keyboard.type('The Salt Roads')
  await titlePage.getByLabel('Title of book 1').fill('Brine')
  await titlePage.getByLabel('Title of book 1').press('Enter')
  // The series' name stays over the title while the blank book asks what it is.
  await expect(titlePage.getByLabel('Series name')).toHaveValue('The Salt Roads')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  await page.goto('/#/')
  await expect(page.getByTestId('series-The Salt Roads')).toBeVisible()
})

// Where the book lives is in sight on the title page's first step, so the writer knows before it is
// made: on this computer or in the cloud. Signed out, the cloud is there but cannot be chosen, and
// the page says why; signed in, either can be. (The web and phone apps, cloud only, show this
// computer faded.) The place chosen is named; the others show as icons, named for a screen reader
// and in a tooltip that says what each does.
test('the title page shows where the book will live, and why the cloud waits for a sign-in', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  const places = titlePage.getByRole('radiogroup', { name: 'Where it lives' })
  const local = places.getByRole('radio', { name: 'On this computer' })
  const cloud = places.getByRole('radio', { name: 'Cloud', exact: true })
  await expect(local).toHaveAttribute('aria-checked', 'true')
  await expect(cloud).toBeDisabled()
  await expect(titlePage.getByTestId('create-storage-why')).toHaveText(
    'Sign in to keep a book in the cloud.',
  )
  await expect(places).toHaveAccessibleDescription('Sign in to keep a book in the cloud.')
  // The language and the AI setup, which can change later, share one chip beside it.
  const chip = titlePage.getByTestId('create-details')
  await expect(chip).toContainText('American English')
  await chip.click()
  const details = page.getByTestId('create-details-menu')
  await expect(details.getByLabel('Language of the text')).toBeVisible()
  await chip.click()
  await expect(details).toBeHidden()
  // It is chosen on the first step only: the steps after it keep that choice, out of the way.
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await page.keyboard.press('Enter')
  await expect(titlePage).toHaveAttribute('data-step', 'kinds')
  await expect(titlePage.getByTestId('create-storage')).toHaveCount(0)
  await expect(titlePage.getByTestId('create-storage-why')).toHaveCount(0)
  await titlePage.getByTestId('create-back').click()
  await expect(titlePage).toHaveAttribute('data-step', 'doors')
  await expect(places).toBeVisible()
})

test('signed in, the title page offers the cloud beside this computer', async ({ page }) => {
  const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  }
  const account = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: 'en',
    plan: 'cloud',
    storage: { used: 120e6, limit: 50e9 },
    createdAt: '2026-10-28T00:00:00Z',
  }
  await page.addInitScript(() => localStorage.setItem('shiro.withAi', 'open'))
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (['/v1/devices', '/v1/invites', '/v1/projects', '/v1/projects/deleted'].includes(path))
      return json([])
    return json({ code: 'missing', message: path }, 404)
  })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })

  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  const places = titlePage.getByRole('radiogroup', { name: 'Where it lives' })
  const local = places.getByRole('radio', { name: 'On this computer' })
  const cloud = places.getByRole('radio', { name: 'Cloud', exact: true })
  await expect(local).toHaveAttribute('aria-checked', 'true')
  await expect(cloud).toBeEnabled()
  await expect(titlePage.getByTestId('create-storage-why')).toHaveCount(0)
  // The line under the choice says what the chosen place means, and changes with it.
  const line = titlePage.getByTestId('create-place-hint')
  await expect(line).toHaveText('Stays on this computer, in plain files.')
  await expect(places).toHaveAccessibleDescription('Stays on this computer, in plain files.')
  // Each place says what it does on hover.
  await cloud.hover()
  await expect(page.getByTestId('tooltip')).toContainText(
    'Kept in Shiro Cloud, on every device you sign in to.',
  )
  await cloud.click()
  await expect(cloud).toHaveAttribute('aria-checked', 'true')
  await expect(local).toHaveAttribute('aria-checked', 'false')
  await expect(line).toHaveText('Syncs to every device you sign in to.')
  // The encrypted cloud has its own line, with what changes.
  const sealed = places.getByRole('radio', { name: 'Cloud, encrypted' })
  await sealed.click()
  await expect(sealed).toHaveAttribute('aria-checked', 'true')
  await expect(titlePage.getByTestId('create-sealed-hint')).toContainText(
    'Only your devices can read it.',
  )
  // With AI has Shiro read the book, so it cannot be encrypted: choosing it moves the book back
  // to the cloud and says why; the encrypted cloud stays in sight, faded.
  const aiWhy = 'With AI, Shiro reads the book to set it up, so it can’t be encrypted.'
  await titlePage.getByRole('radio', { name: /With AI/ }).click()
  await expect(cloud).toHaveAttribute('aria-checked', 'true')
  await expect(sealed).toHaveAttribute('aria-disabled', 'true')
  await expect(titlePage.getByTestId('create-storage-why')).toHaveText(aiWhy)
  await sealed.hover()
  await expect(sealed).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByTestId('tooltip')).toContainText(aiWhy)
  // Another door gives it back.
  await titlePage.getByRole('radio', { name: /Blank book/ }).click()
  await expect(sealed).not.toHaveAttribute('aria-disabled', 'true')
  await expect(line).toHaveText('Syncs to every device you sign in to.')
  await cloud.click()
  // The arrows move along the places, as in any radio group.
  await page.keyboard.press('ArrowLeft')
  await expect(local).toBeFocused()
  await expect(local).toHaveAttribute('aria-checked', 'true')
})

// The web and phone apps keep books in the cloud only, but this computer stays in sight, faded,
// so the writer knows the desktop app can keep one there. Its tooltip says why, also on a tap.
test('on the web, this computer is in sight, faded, and says why', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as { __shiroCloudOnly?: boolean }).__shiroCloudOnly = true
  })
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  const places = titlePage.getByRole('radiogroup', { name: 'Where it lives' })
  const local = places.getByRole('radio', { name: 'On this computer' })
  await expect(local).toBeVisible()
  await expect(local).toBeDisabled()
  await expect(local).toHaveAttribute('aria-checked', 'false')
  const why =
    'In this app, books live in the cloud. The desktop app can keep them on your computer.'
  // Its why is in the tooltip, not on the line under the choice.
  await expect(titlePage.getByTestId('create-storage-why')).not.toContainText(why)
  await local.hover()
  await expect(page.getByTestId('tooltip')).toContainText(why)
  await page.mouse.move(0, 0)
  await expect(page.getByTestId('tooltip')).toHaveCount(0)
  // A tap still lands (a locked place is aria-disabled, so it can say why).
  await local.click({ force: true })
  await expect(page.getByTestId('tooltip')).toContainText(why)
  await expect(local).toHaveAttribute('aria-checked', 'false')
})

// The language and the AI setup on the chip (picks 2026-11-25): a spelling shows its flag, a setup
// its icon; an icon changed in Settings › Models follows the setup onto the chip.
test('the chip shows the flag and the setup icon, and a changed icon follows the setup', async ({
  page,
}) => {
  await page.goto('/#/settings/tasks')
  await page.getByTestId('setup-tab-balanced').click()
  await page.getByTestId('setup-more').click()
  await page.getByTestId('setup-change-icon').click()
  const dialog = page.getByTestId('setup-icon-dialog')
  await expect(dialog.getByRole('radio', { name: 'Scales' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await dialog.getByRole('radio', { name: 'Moon' }).click()
  await page.getByTestId('setup-icon-save').click()
  await expect(dialog).toBeHidden()

  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const chip = page.getByTestId('new-project-page').getByTestId('create-details')
  await expect(chip).toHaveAccessibleName('American English. AI setup: Balanced')
  await expect(chip.locator('[data-flag="US"]')).toBeVisible()
  await chip.click()
  const details = page.getByTestId('create-details-menu')
  const setups = details.getByRole('radiogroup', { name: 'AI setup for this book' })
  await expect(setups.getByRole('radio', { name: /Balanced/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  // Each setup names the model it writes, answers and works in the background with.
  const models = setups.getByTestId('create-ai-models-balanced')
  await expect(models).toContainText('Write')
  await expect(models).toContainText('Ask')
  await expect(models).toContainText('Background')
  await setups.getByRole('radio', { name: /Best/ }).click()
  await expect(chip).toHaveAccessibleName('American English. AI setup: Best')
  await pickOption(details.getByLabel('Language of the text'), { label: 'British English' })
  await expect(chip.locator('[data-flag="GB"]')).toBeVisible()
  await expect(chip).toHaveAccessibleName('British English. AI setup: Best')
})
