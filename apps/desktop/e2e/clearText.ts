import { expect, type Locator, type Page } from '@playwright/test'

/**
 * Empties a field that is an editor, as a writer does. `fill('')` selects and deletes at once, and
 * the editor reads a selection a frame after it is made: the words sometimes stayed.
 */
export async function clearText(field: Locator) {
  await field.click()
  await field.press('ControlOrMeta+a')
  await field.page().waitForTimeout(200)
  await field.press('Backspace')
}

/**
 * Selects from the caret to the start of its line, or to its end. Pressed within a frame of the
 * last letter, faster than any writer, the browser sometimes loses the selection.
 */
export async function selectLine(page: Page, keys: 'Shift+Home' | 'Shift+End' = 'Shift+Home') {
  await page.waitForTimeout(200)
  await page.keyboard.press(keys)
}

/** Writes a new comment in place of the @Shiro it starts with, once the field has put it there. */
export async function writeComment(draft: Locator, words: string) {
  const box = draft.getByRole('textbox', { name: 'Your comment' })
  await expect(box).toBeFocused()
  await expect(box).toHaveText('@Shiro')
  await clearText(box)
  await draft.page().keyboard.type(words)
  await expect(box).toHaveText(words)
}
