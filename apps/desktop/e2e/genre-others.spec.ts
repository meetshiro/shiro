import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// The genre templates that bring subtemplates and no setup (docs/templates/README.md,
// “Genre templates”): a prose one (Literary fiction), a script (TV hour, its prompts Fountain
// synopses) and a non-fiction one with a chapter template (How-to book), each started from the New
// project page, its own templates first in New scene from a template.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          shiroOpen: false,
          editor: { view: 'scene', viewChosen: true, outline: 'tree' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const outline = (page: Page) => page.getByRole('navigation', { name: 'Outline' })
const book = (page: Page) => page.locator('[data-group="book"]')

/** A book from a genre template on a shelf of the New project page (its cover is its genre), then
 * Write at a scene. */
async function start(page: Page, shelf: RegExp, cover: string, chapter: RegExp) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Salt Marsh')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: shelf }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator(`[data-cover="${cover}"]`).click()
  // No setup: the sentence, then the book.
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/board/)
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  await outline(page).hover()
  await outline(page).getByRole('link', { name: chapter }).first().click()
  // Its title, named as the book names its scenes: "Section title" in a non-fiction book.
  await expect(page.getByRole('textbox', { name: /^(Scene|Section) title$/ })).toBeVisible()
}

async function fromTemplate(page: Page) {
  await page.getByRole('button', { name: /^(Scene|Section) options$/ }).click()
  await page.getByTestId('from-template').click()
}

test('a literary novel offers a scene from memory, a reflection and a letter first', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await start(page, /^Fiction/, 'literary', /, Chapter \d+, /)
  await fromTemplate(page)
  for (const name of ['A scene from memory', 'Reflection', 'Letter'])
    await expect(book(page).filter({ hasText: name }).first()).toBeVisible()
  // Another genre's own is not offered.
  await expect(book(page).filter({ hasText: 'The real event' })).toHaveCount(0)
})

test('a TV hour offers its cold open, act out and tag, their prompts faint in the script', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await start(page, /^Screen and stage/, 'tv-hour', /, Chapter \d+, /)
  await fromTemplate(page)
  for (const name of ['Cold open', 'Act out', 'Tag'])
    await expect(book(page).filter({ hasText: name }).first()).toBeVisible()
  await book(page).filter({ hasText: 'Cold open' }).first().click()
  // The prompts are Fountain synopses: shown in the script, faint, never printed.
  const synopses = page.locator('.sc-synopsis')
  await expect(synopses).toHaveCount(4)
  await expect(synopses.first()).toContainText('Where does it open: inside or out')
})

test('a how-to book offers its sections first, and a chapter with exercise', async ({ page }) => {
  test.setTimeout(60_000)
  await start(page, /^Non-fiction/, 'how-to', /, Getting started, /)
  await fromTemplate(page)
  for (const name of ['How-to section', 'Case study', 'Exercise', 'Key points'])
    await expect(book(page).filter({ hasText: name }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  // New chapter from a template: the chapter with exercise, the book's default.
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-chapter-template').click()
  const chapter = page.locator('[data-group="book"][data-template="chapter-with-exercise"]')
  await expect(chapter).toContainText('Chapter with exercise')
  await chapter.click()
  await expect(page.getByRole('textbox', { name: 'Section title' })).toHaveValue('Why it matters')
  const tree = page.getByTestId('outline-tree')
  for (const name of ['How to do it', 'A case', 'Exercise', 'Key points'])
    await expect(tree.locator('a[data-scene]').filter({ hasText: name }).first()).toBeVisible()
})
