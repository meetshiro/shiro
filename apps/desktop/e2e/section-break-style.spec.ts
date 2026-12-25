import { expect, test, type Page } from '@playwright/test'

// A section break's own toolbar: the book's break style, as Export › Design sets it, chosen from
// the text, and the text drawing every break the way the book prints it.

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
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Shiro' })
const editor = (page: Page) => page.locator('.scene-editor').first()

/** Puts a section break after the scene's first paragraph and selects it. */
async function addBreak(page: Page) {
  await page.evaluate(() => {
    type Ed = {
      state: { doc: { firstChild: { nodeSize: number } } }
      chain(): {
        focus(): {
          insertContentAt(at: number, c: object): { setNodeSelection(at: number): { run(): void } }
        }
      }
    }
    const ed = (document.querySelector('.ProseMirror') as unknown as { editor: Ed }).editor
    const at = ed.state.doc.firstChild.nodeSize
    ed.chain().focus().insertContentAt(at, { type: 'horizontalRule' }).setNodeSelection(at).run()
  })
}

test('a section break offers the book’s break styles, not formatting', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await addBreak(page)

  // The bar holds the break's style and Delete; bold and italic do not apply to a break.
  const style = bar(page).getByTestId('break-style')
  await expect(style).toBeVisible()
  await expect(bar(page).getByRole('button', { name: 'Bold' })).toHaveCount(0)

  // Pointing at a style shows it on the page; choosing it keeps it.
  await style.click()
  const fleuron = bar(page).getByRole('radio', { name: 'Fleuron' })
  await fleuron.hover()
  await expect(editor(page)).toHaveClass(/break-ornament/)
  await fleuron.click()
  await expect(bar(page).getByRole('dialog')).toHaveCount(0)
  await expect(style).toHaveAccessibleName('Section break style: Fleuron')
  await expect(editor(page)).toHaveClass(/break-ornament/)

  // Export › Design shows the same choice.
  await page.goto('/#/p/sample/publish?section=export')
  await page.getByRole('tab', { name: 'Design' }).click()
  await expect(
    page.locator('[data-testid="style-ornaments"] [data-ornament="fleuron"]'),
  ).toHaveAttribute('aria-checked', 'true')
})

test('the break styles work from the keyboard', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await addBreak(page)
  await expect(bar(page).getByTestId('break-style')).toBeVisible()

  // Enter opens the styles on the one the book has; arrows move, Enter chooses.
  await page.keyboard.press('Enter')
  const grid = bar(page).getByRole('radiogroup', { name: 'Section break style' })
  await expect(grid.getByRole('radio', { checked: true })).toBeFocused()
  await page.keyboard.press('Home')
  await expect(grid.getByRole('radio', { name: 'Fleuron' })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(bar(page).getByTestId('break-style')).toHaveAccessibleName(
    'Section break style: Diamonds',
  )
  // Back in the text, the break still selected; Escape from the styles changes nothing.
  await expect(text(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(grid.getByRole('radio', { checked: true })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(text(page)).toBeFocused()
  await expect(bar(page).getByTestId('break-style')).toHaveAccessibleName(
    'Section break style: Diamonds',
  )
})
