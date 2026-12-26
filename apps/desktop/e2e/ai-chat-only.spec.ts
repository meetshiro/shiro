// AI in the chat only (the first run's "Little bit. Chat only", Settings' Chat only): the Ask
// Shiro chat stays, with Ask Shiro on a selection, and every other AI place is hidden: Shiro's
// commands, rewrites, ⌘K's write, the With AI door and the AI-only settings rows.
import { expect, test } from '@playwright/test'
import { selectLine } from './clearText'
import { LINE_END, TEXT_END, TEXT_START } from './keys'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      localStorage.setItem('shiro.ai', JSON.stringify({ chatOnly: true }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('Write keeps the chat and Ask Shiro, and drops Shiro’s commands', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const editor = page.locator('.ProseMirror').first()
  await expect(editor).toContainText('The ferry')
  await expect(page.getByPlaceholder(/Ask Shiro/).first()).toBeVisible()

  // The selection toolbar asks Shiro, and rewrites nothing.
  await editor.click()
  await page.keyboard.press(TEXT_START)
  await selectLine(page, `Shift+${LINE_END}`)
  await expect(page.getByRole('button', { name: 'Ask Shiro' }).first()).toBeVisible()
  await expect(page.getByTestId('selection-rewrite')).toHaveCount(0)

  // The slash menu has no Write with Shiro group.
  await page.keyboard.press(TEXT_END)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await expect(page.getByRole('option', { name: /Section break/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /^Continue/ })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // ⌘K still shows or hides the chat, and no longer writes.
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('shiro')
  await expect(page.getByRole('option', { name: /Show or hide Shiro/ })).toHaveCount(1)
})

test('Settings hides AI-only rows, and a new book has no With AI door', async ({ page }) => {
  await page.goto('/#/settings/editor')
  await expect(page.getByText('Typing', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Offer Continue at the end of a scene')).toHaveCount(0)

  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await expect(titlePage.locator('[data-door="blank"]')).toBeVisible()
  await expect(titlePage.locator('[data-door="ai"]')).toHaveCount(0)
})
