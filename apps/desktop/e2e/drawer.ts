import type { Page } from '@playwright/test'

/**
 * Opens one part of the scene panel (Notes, Comments, Prose…): back to the scene's page if
 * another part is open, then its row in the list of parts.
 */
export async function openPart(page: Page, id: string) {
  const back = page.getByTestId('part-back')
  // The panel may still be drawing (after a reload): wait for either its page or an open part.
  await back
    .or(page.getByTestId(`section-${id}`))
    .first()
    .waitFor()
  if (await back.isVisible()) await back.click()
  await page.getByTestId(`section-${id}`).click()
}

/** Back to the scene's page from a part. */
export async function closePart(page: Page) {
  const back = page.getByTestId('part-back')
  if (await back.isVisible()) await back.click()
}

/** Opens the scene panel beside the text, unless it is open already. */
export async function openDrawer(page: Page) {
  const toggle = page.getByTestId('scene-page-toggle')
  await toggle.waitFor()
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
}

/**
 * The open scene's plan (aim, beats, tips), which lives in the panel's Notes only, never above
 * the text: opens the panel on Notes, on what belongs to this scene.
 */
export async function scenePlan(page: Page) {
  await openDrawer(page)
  const back = page.getByTestId('part-back')
  await back.or(page.getByTestId('section-notes')).first().waitFor()
  if (await back.isVisible()) await back.click()
  // A tip in the window's corner can sit over the row: the click goes to the row itself.
  await page.getByTestId('section-notes').dispatchEvent('click')
  const notes = page.getByTestId('notes-panel')
  const mine = notes.getByTestId('notes-view-scene')
  if ((await mine.count()) && (await mine.getAttribute('aria-checked')) !== 'true')
    await mine.click()
  return notes
}
