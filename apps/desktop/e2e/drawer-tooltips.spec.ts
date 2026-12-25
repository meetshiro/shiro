import { expect, test, type Page } from '@playwright/test'

// The scene panel's parts (Here, Notes, Comments…): listed on the scene's page in one order, each
// with what it holds, and switched between from a part's title.

function seed(page: Page, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') {
  return page.addInitScript((l) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ locale: l, theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  }, locale)
}

async function openDrawer(page: Page) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const notes = page.getByTestId('section-notes')
  if (!(await notes.isVisible())) await page.getByTestId('scene-page-toggle').click()
  await expect(notes).toBeVisible()
}

test('the scene page lists every part, and a part switches to another from its title', async ({
  page,
}) => {
  await seed(page, 'en')
  await openDrawer(page)
  await expect(page.getByTestId('section-versions')).toHaveAttribute(
    'title',
    /Earlier text of this scene/,
  )
  await expect(page.getByTestId('section-findings')).toHaveAttribute('title', /Shiro found/)
  await expect(page.getByTestId('section-here')).toHaveCount(0)
  // The synopsis is the scene's subtitle, above its details.
  const lead = page.getByTestId('scene-lead')
  await expect(lead).toBeVisible()

  await page.getByTestId('section-notes').click()
  const switcher = page.getByTestId('tool-name')
  await expect(switcher).toHaveText('Notes')
  await switcher.click()
  await page.locator('[data-switch="stash"]').click()
  await expect(switcher).toHaveText('Stash')
  // Alt+Down steps to the next part.
  await switcher.focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(switcher).toHaveText('Alternatives')
  // Back to the scene, the caret on the part just left.
  await page.getByTestId('part-back').click()
  await expect(page.getByTestId('section-alternatives')).toBeFocused()
})

test('Escape closes an open part, back to the scene, unless the keyboard is in the text', async ({
  page,
}) => {
  await seed(page, 'en')
  await openDrawer(page)
  // From the part itself.
  await page.getByTestId('section-stash').click()
  await page.getByTestId('tool-name').focus()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('part-back')).toHaveCount(0)
  await expect(page.getByTestId('section-stash')).toBeFocused()
  // A menu open in the part closes first; the part stays.
  await page.getByTestId('section-stash').click()
  await page.getByTestId('tool-name').click()
  await expect(page.locator('[data-switch="notes"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-switch="notes"]')).toHaveCount(0)
  await expect(page.getByTestId('part-back')).toBeVisible()
  // Escape in the text is the text's.
  await page.locator('.ProseMirror').first().click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('part-back')).toBeVisible()
})

test('the parts are named in French', async ({ page }) => {
  await seed(page, 'fr')
  await openDrawer(page)
  await expect(page.getByTestId('section-comments')).toContainText('Commentaires')
  await page.getByTestId('section-comments').click()
  await expect(page.getByTestId('part-back')).toHaveAccessibleName(/^Retour à /)
})
