import { expect, test, type Page } from '@playwright/test'
import { boardView } from './board'
import { pickOption } from './select'

// Scripts (docs/script): a scene set to Screenplay is Fountain, laid out as it is typed. The file
// keeps every line as written; names in capitals are cues, INT. and EXT. start scenes, `^` puts two
// speeches side by side, and the footer counts in pages.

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
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

/** Gives the first scene of the sample book its own format, from the Board's list. */
async function makeScript(page: Page, format: 'screenplay' | 'stage-play' = 'screenplay') {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await page.getByRole('button', { name: 'Edit details' }).first().click()
  const details = page.getByTestId('scene-details')
  await details.locator('[data-group="writing"]').hover()
  await details.getByTestId('add-format').click()
  const row = details.getByTestId('scene-format')
  await pickOption(row.getByRole('combobox'), format)
  await expect(row).toContainText('Written in Fountain')
  await page.keyboard.press('Escape')
}

const lines = (page: Page) => page.locator('.manuscript [data-sc]')

test('a screenplay scene is laid out as it is typed and kept as Fountain', async ({ page }) => {
  await makeScript(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.locator('.manuscript')
  await expect(text).toHaveClass(/script-scene/)
  // Its prose, now read as Fountain: two action paragraphs.
  await expect(lines(page).first()).toHaveAttribute('data-sc', 'action')

  await text.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  for (const l of [
    'EXT. SALT FLATS - DAWN',
    '',
    'Wind. Salt in everything.',
    '',
    'MARA',
    '(to herself)',
    "Don't look back.",
    '',
    'ROUSSE ^',
    'Mind the channel.',
    '',
    '# Act one',
  ]) {
    await page.keyboard.type(l)
    await page.keyboard.press('Enter')
  }
  await expect(lines(page)).toHaveCount(13)
  const roles = await lines(page).evaluateAll((ps) => ps.map((p) => p.getAttribute('data-sc')))
  expect(roles).toEqual([
    'heading',
    'blank',
    'action',
    'blank',
    'character',
    'parenthetical',
    'dialogue',
    'blank',
    'character',
    'dialogue',
    'blank',
    'section',
    'blank',
  ])
  // "# " stayed text: no Markdown heading in a script.
  await expect(text.locator('h1, h2, h3')).toHaveCount(0)
  // Dual dialogue: Rousse's speech beside Mara's.
  await expect(text).toHaveClass(/script-dual/)
  const mara = await page.locator('.sc-character').nth(0).boundingBox()
  const rousse = await page.locator('.sc-character').nth(1).boundingBox()
  expect(Math.abs(mara!.y - rousse!.y)).toBeLessThan(2)
  expect(rousse!.x).toBeGreaterThan(mara!.x)
  // The footer counts pages.
  await expect(page.getByTestId('word-count-cycle')).toHaveText(/^\d\/8 page$/)

  // What is saved is the text as typed: away to the Board and back, it reads the same.
  await page.waitForTimeout(1200)
  await page.goto('/#/p/sample/board')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(lines(page).nth(4)).toHaveText('MARA')
  await expect(lines(page).nth(8)).toHaveText('ROUSSE ^')
  await expect(lines(page).nth(11)).toHaveText('# Act one')
})

test('Tab and Enter move between elements, as in Final Draft', async ({ page }) => {
  await makeScript(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.locator('.manuscript')
  await text.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  // A heading, Enter to action, Enter and Tab to a cue, Enter to its speech, Tab for a
  // parenthetical, Shift-Tab back to dialogue.
  await page.keyboard.type('EXT. SALT FLATS - DAWN')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Wind.')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.type('mara')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.type('to herself')
  await page.keyboard.press('Enter')
  await page.keyboard.type("Don't look back.")
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  const roles = await lines(page).evaluateAll((ps) => ps.map((p) => p.getAttribute('data-sc')))
  expect(roles).toEqual([
    'heading',
    'blank',
    'action',
    'blank',
    'character',
    'parenthetical',
    'dialogue',
  ])
  await expect(lines(page).nth(4)).toHaveText('MARA')
  await expect(lines(page).nth(5)).toHaveText('(to herself)')
  await expect(lines(page).nth(6)).toHaveText("Don't look back.")
  // Tab stayed in the text.
  await expect(text).toBeFocused()
})

test('a script scene sits in the whole book among prose scenes', async ({ page }) => {
  await makeScript(page)
  await page.goto('/#/p/sample/write?scope=book')
  const section = page.locator('.scene-section').first()
  await expect(section).toHaveClass(/script-scene/)
  await expect(section.locator('.scene-format')).toHaveText('Screenplay')
  await expect(page.locator('.scene-section').nth(1)).not.toHaveClass(/script-scene/)
})

test('the Board measures a script scene in eighths and reports its cast and places', async ({
  page,
}) => {
  await makeScript(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.locator('.manuscript')
  await expect(text).toHaveClass(/script-scene/)
  await text.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  for (const l of [
    'EXT. SALT FLATS - DAWN',
    '',
    'MARA',
    "Don't look back.",
    '',
    'ROUSSE',
    'Mind it.',
  ]) {
    await page.keyboard.type(l)
    await page.keyboard.press('Enter')
  }
  await page.waitForTimeout(1200)
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(page.locator('[data-scene="SAMPLE0101"]').first()).toContainText(/\d\/8 pg/)
  // Script is a view of Charts in a book with script scenes.
  await boardView(page, 'Charts')
  await pickOption(page.getByRole('combobox', { name: 'View' }), { label: 'Script' })
  const cast = page.getByTestId('script-cast')
  await expect(cast.locator('tbody tr')).toHaveCount(2)
  await expect(cast).toContainText('MARA')
  await expect(page.getByTestId('script-places')).toContainText('SALT FLATS')
  await expect(page.getByTestId('script-times')).toContainText('DAWN')
})

test('a chapter is adapted from its menu: how close, then Ask Shiro', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const tree = page.getByRole('navigation', { name: 'Outline' })
  await tree.hover()
  await tree.getByRole('link', { name: 'Chapter 3', exact: true }).click({ button: 'right' })
  await page.getByTestId('menu-adapt').click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('Adapt “Chapter 3” to a screenplay')
  await expect(dialog).toContainText('step outline')
  await dialog.getByTestId('adapt-format-stage-play').click()
  await expect(dialog).toContainText('Adapt “Chapter 3” to a stage play')
  await dialog.getByTestId('adapt-closeness-faithful').click()
  await expect(dialog).toContainText('Every line of dialogue word for word')
  await dialog.getByTestId('confirm').click()
  await expect(dialog).toHaveCount(0)
  // With no model set, Ask Shiro keeps the ask in its box for when one is.
  const shiro = page.getByRole('complementary', { name: 'Shiro' })
  await expect(shiro).toContainText('Choose a model')
  await expect(shiro.getByRole('textbox')).toHaveValue(
    /Adapt the chapter “Chapter 3” to a stage play, faithful to the prose/,
  )
})
