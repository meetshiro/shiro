// With the AI off and no network (no-ai.ts), no screen offers what cannot run: no chat, no Ask
// Shiro, no Shiro commands, no With AI door, no kept-in-sync switch and no AI-only settings rows.
import { expect, test } from './no-ai'
import { selectLine } from './clearText'
import { LINE_END, TEXT_END, TEXT_START } from './keys'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('Write has no chat, no Ask Shiro and no Shiro commands', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const editor = page.locator('.ProseMirror').first()
  await expect(editor).toContainText('The ferry')
  // The chat stays closed even though it opens by default, and its seal is not drawn.
  await expect(page.getByPlaceholder(/Ask Shiro/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Hide Shiro|Ask Shiro/ })).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Shift+j')
  await expect(page.getByPlaceholder(/Ask Shiro/)).toHaveCount(0)

  // The selection toolbar has no Ask Shiro.
  await editor.click()
  await page.keyboard.press(TEXT_START)
  await selectLine(page, `Shift+${LINE_END}`)
  await expect(page.getByRole('button', { name: 'Comment' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ask Shiro' })).toHaveCount(0)

  // The slash menu has no Write with Shiro group.
  await page.keyboard.press(TEXT_END)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await expect(page.getByRole('option', { name: /Section break/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /^Continue/ })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // ⌘K neither shows nor hides a chat, nor offers to ask it.
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('shiro')
  await expect(page.getByRole('option', { name: /Show or hide Shiro/ })).toHaveCount(0)
  // (A help page about Ask Shiro may still be found: it is a page on the website.)
  await expect(page.getByRole('option', { name: /Ask Shiro:/ })).toHaveCount(0)
})

test('Settings and Publish show no AI-only rows or switches', async ({ page }) => {
  await page.goto('/#/settings/editor')
  await expect(page.getByText('Typing', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Offer Continue at the end of a scene')).toHaveCount(0)
  await expect(page.getByText('Read Shiro’s replies aloud')).toHaveCount(0)

  await page.goto('/#/p/sample/publish?section=labels')
  await expect(
    page.getByRole('button', { name: /Kept in sync by Shiro|Not kept in sync/ }),
  ).toHaveCount(0)
})

test('a new book offers no With AI door', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await expect(titlePage.locator('[data-door="blank"]')).toBeVisible()
  await expect(titlePage.locator('[data-door="ai"]')).toHaveCount(0)
})
