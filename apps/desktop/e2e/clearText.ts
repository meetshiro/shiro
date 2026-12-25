import { expect, type Locator } from '@playwright/test'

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

/** Writes a new comment in place of the @Shiro it starts with, once the field has put it there. */
export async function writeComment(draft: Locator, words: string) {
  const box = draft.getByRole('textbox', { name: 'Your comment' })
  await expect(box).toBeFocused()
  await expect(box).toHaveText('@Shiro')
  await clearText(box)
  await draft.page().keyboard.type(words)
  await expect(box).toHaveText(words)
}
