import type { Page } from '@playwright/test'
import { reach, lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'
import { boardView } from './board'
import { expectValue } from './select'
import { newInWorld } from './worldNew'

// Content (docs/templates/README.md, “Built-ins”): Young adult taken from the fiction shelf with
// its setup, a book on the Heroine's Journey with its beats on the Board, and a character made from
// the character interview with one part's questions on its page.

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

/** New project, on the fiction shelf, with the books landed. */
async function fictionShelf(page: Page, title: string) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill(title)
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  return titlePage
}

test('Young adult from the fiction shelf asks about the lead, the adults and the first choice', async ({
  page,
}) => {
  const titlePage = await fictionShelf(page, 'Night Swim')
  // A book of no genre, on the shelf beside the genres, with what it starts the book with.
  await titlePage.locator('[data-cover="young-adult"]').focus()
  await expect(titlePage.getByTestId('create-use')).toHaveText('Use Young adult template')
  await titlePage.locator('[data-cover="young-adult"]').click()
  await expect(titlePage.getByTestId('create-cover')).toContainText('Young adult')
  await expect(titlePage.locator('[data-tile="notes"]')).toContainText('The first choice')
  await titlePage.getByTestId('create-go').click()

  // Its setup, step by step.
  const setup = titlePage.getByTestId('setup-screen')
  await expect(setup.getByTestId('setup-step-adults')).toBeVisible()
  await setup.getByTestId('setup-step-adults').click()
  await expect(setup).toContainText('Who holds the power over them?')
  await (await reach(titlePage, setup.getByTestId('setup-power-school'))).click()
  await setup.getByTestId('setup-step-choice').click()
  await expect(setup).toContainText('The first choice that is theirs alone')
  await setup.getByTestId('setup-step-shape').click()
  await lastLook(titlePage)
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/board/)

  // The adult in charge the answer chose is in the cast, and the book is for young readers.
  await page.goto(page.url().replace(/\/board.*$/, '/world'))
  await expect(page.getByText('A teacher').first()).toBeVisible()
  await page.goto(page.url().replace(/\/world.*$/, '/publish?section=book'))
  await expectValue(page.getByTestId('book-audience'), 'young-adult')
})

test('a book on the Heroine’s Journey shows its beats on the Board', async ({ page }) => {
  const titlePage = await fictionShelf(page, 'The Well')
  await titlePage.locator('[data-cover="novel"]').click()
  await titlePage.getByTestId('create-customize').click()
  const dialog = page.getByTestId('new-project')
  await expect(dialog.getByTestId('template-sheet')).toBeVisible()
  await dialog.getByText('More settings').click()
  await dialog.getByRole('button', { name: 'Change…' }).click()
  const picker = page.getByTestId('structure-picker')
  await picker.getByRole('option', { name: /Heroine.s Journey/ }).click()
  await picker.getByTestId('structure-use').click()
  await expect(dialog.getByTestId('template-book')).toHaveText("Heroine's Journey")
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/board/)

  await boardView(page, 'Structure')
  const board = page.getByTestId('plugin-board')
  await expect(board.getByRole('heading', { name: /The descent/ })).toBeVisible()
  await expect(page.locator('[data-divider="Separation from the feminine"]')).toBeVisible()
  await expect(page.locator('[data-divider="Descent to the goddess"]')).toBeVisible()
  await expect(page.locator('[data-divider="Integration"]')).toBeVisible()
})

test('a character from the character interview shows a part’s questions on its page', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Character')
  const start = page.getByTestId('entry-start')
  await start.getByTestId('entry-start-name').fill('Inès Moreau')
  await start.getByRole('radio', { name: /From a template/ }).click()
  await start.getByTestId('entry-start-go').click()
  const list = start.getByTestId('entry-start-templates')
  const more = list.getByTestId('entry-start-more')
  if (await more.isVisible()) await more.click()
  await list.locator('[data-template="character-interview"]').click()
  await start.getByTestId('entry-start-go').click()
  await expect(start).toBeHidden()

  // The past, one question to a row, each named and asking while it is empty.
  for (const [key, label, prompt] of [
    ['childhood', 'Childhood', 'Who raised them, and what did that teach them to expect?'],
    ['first_memory', 'First memory', 'What is the first thing they remember?'],
    ['wound', 'Wound', 'What happened that they still do not talk about?'],
    ['year_before', 'A year before', 'Where were they a year before page one?'],
  ] as const) {
    const row = page.locator(`[data-field="${key}"]`)
    await expect(row).toContainText(label)
    await expect(row.getByRole('textbox')).toHaveAttribute('placeholder', prompt)
  }
  // Its typed fields are the book's properties: the age a number, the closest a character.
  const props = page.getByTestId('entry-properties')
  await expect(props.locator('[data-field="age"]')).toBeVisible()
  await expect(props.locator('[data-field="closest"]')).toContainText('Closest to')
})
