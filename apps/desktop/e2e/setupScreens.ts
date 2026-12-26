import { expect, type Locator } from '@playwright/test'

/**
 * The setup screen asks one thing at a time (SetupScreen.vue): from the screen in sight, on
 * through the screens (Skip where nothing is answered, Next where something is) until `target` is
 * in sight. `root` holds the screen and its foot: the new book's page, or With AI's sheet.
 */
export async function reach(root: Locator, target: Locator, max = 40) {
  const skip = root.locator('[data-testid="setup-skip"], [data-testid="setting-up-skip"]')
  const next = root.locator('[data-testid="create-go"], [data-testid="setting-up-next"]')
  for (let i = 0; i < max; i++) {
    // A pick that goes on at once does so 220 ms after it: let it land first.
    await root.page().waitForTimeout(260)
    if (await target.first().isVisible()) return target
    const at = await root.locator('[data-screen]').first().getAttribute('data-screen')
    if (await skip.isVisible()) await skip.click()
    else await next.click()
    await expect(root.locator('[data-screen]').first()).not.toHaveAttribute('data-screen', at ?? '')
  }
  await expect(target.first()).toBeVisible()
  return target
}

/** A step's first screen (its segment), then on to `testid` within it. */
export async function ask(root: Locator, step: string, testid: string) {
  await root.getByTestId(`setup-step-${step}`).click()
  return reach(root, root.getByTestId(testid))
}

/** A screen just in leaves Enter alone for a moment (SETTLE in SetupScreen.vue). */
export const settled = (root: Locator) => root.page().waitForTimeout(350)

/** Skip the rest: the answers given kept, on to the last look. */
export async function lastLook(root: Locator) {
  const rest = root.getByTestId('setup-skip-rest')
  // On the last screen there is no rest to skip: Next is the last look.
  if (await rest.isVisible()) await rest.click()
  else await root.getByTestId('create-go').click()
  await expect(root).toHaveAttribute('data-step', 'review')
}
