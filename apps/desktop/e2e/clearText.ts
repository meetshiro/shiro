import type { Locator } from '@playwright/test'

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
