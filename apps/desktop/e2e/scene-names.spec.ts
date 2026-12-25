import { expect, test, type Page } from '@playwright/test'
import { pickOption } from './select'

// Scene names (docs/specs/2026-11-22-scene-names.md): in the whole book, a name Shiro gave shows
// faint in a scene's header, and a section to be named has its header selected; a scene template
// of the writer's says how the scenes it makes are named.

test.beforeEach(async ({ page }) => {
  await page.route('**/api.meetshiro.com/**', (r) => r.abort())
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({
        locale: 'en',
        theme: 'paper',
        editor: { view: 'book', viewChosen: true, outline: 'tree' },
      }),
    )
    sessionStorage.setItem('seeded', '1')
  })
})

const newInTree = async (page: Page) => {
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-scene').click()
}

test('in the whole book, a numbered scene is written first, its number faint', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.scene-heading[data-scene="SAMPLE0101"]')).toHaveValue('Salt Flats')
  await newInTree(page)
  const heading = page.locator('.scene-heading[placeholder="2"]')
  await expect(heading).toHaveValue('')
  await expect(heading).not.toBeFocused()
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeFocused()
})

test('in the whole book, a section to be named has its header selected', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=book')
  await page.getByTestId('book-fiction-false').click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.scene-heading[data-scene="SAMPLE0101"]')).toHaveValue('Salt Flats')
  await newInTree(page)
  const heading = page.locator('.scene-heading[placeholder="Section 2"]')
  await expect(heading).toBeFocused()
  await page.keyboard.type('Sources')
  await page.keyboard.press('Enter')
  await expect(
    page.getByTestId('outline-tree').getByRole('link', { name: /^Sources,/ }),
  ).toBeVisible()
})

test('Edit template sets how a scene template names its scenes', async ({ page }) => {
  // A scene of the book, alone on its page, saved to My library as a template.
  await page.goto('/#/')
  await page.evaluate(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ ...ui, editor: { ...ui.editor, view: 'scene', viewChosen: true } }),
    )
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.reload()
  const title = page.getByRole('textbox', { name: 'Scene title' })
  await expect(title).toHaveValue('Salt Flats')
  await title.hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('save-as-template').click()
  const save = page.getByTestId('save-template')
  await save.getByRole('textbox', { name: 'Name' }).fill('Journal day')
  await save.getByRole('radio', { name: 'My library, for every book' }).check()
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Journal day” saved to My library.')).toBeVisible()

  await page.goto('/#/settings/plugins')
  const row = page.locator('[data-testid="my-template"][data-template="journal-day"]')
  await row.getByRole('button', { name: 'More for Journal day' }).click()
  await page.getByRole('menuitem', { name: 'Edit template' }).click()
  const edit = page.getByTestId('edit-template')
  await expect(edit.getByTestId('template-names')).toContainText('Named after the template')
  await pickOption(edit.getByTestId('template-names'), 'pattern')
  await expect(edit).toContainText('Day {n} counts in each chapter, Day {n:book} through the book.')
  await edit.getByTestId('template-names-pattern').fill('Day {n:book}')
  await edit.getByTestId('edit-template-save').click()
  await expect(edit).toHaveCount(0)

  // Opened again, it says what was saved.
  await row.getByRole('button', { name: 'More for Journal day' }).click()
  await page.getByRole('menuitem', { name: 'Edit template' }).click()
  await expect(edit.getByTestId('template-names')).toContainText('A pattern of your own')
  await expect(edit.getByTestId('template-names-pattern')).toHaveValue('Day {n:book}')
})
