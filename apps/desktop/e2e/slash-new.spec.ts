import { expect, test, type Page } from '@playwright/test'

// The slash menu's New chapter and New scene take the writer to what they made: the caret in the
// new scene, on screen, in the whole book as in one scene.

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const sections = (page: Page) => page.locator('.scene-editor section.scene-section')

/** The scene the caret is in, by the section around it. */
const caretScene = (page: Page) =>
  page.evaluate(() => {
    const sel = document.getSelection()
    const node = sel?.anchorNode
    const el = node instanceof Element ? node : node?.parentElement
    return el?.closest<HTMLElement>('section.scene-section')?.dataset.scene ?? null
  })

/** The caret's line is in the window. */
const caretInView = (page: Page) =>
  page.evaluate(() => {
    const sel = document.getSelection()
    if (!sel?.rangeCount) return false
    const r = sel.getRangeAt(0).getBoundingClientRect()
    const box = r.height
      ? r
      : (sel.anchorNode as Element | null)?.parentElement?.getBoundingClientRect()
    return !!box && box.top >= 0 && box.bottom <= window.innerHeight
  })

function asView(page: Page, view: 'book' | 'scene') {
  return page.addInitScript((v) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ editor: { view: v, viewChosen: true, outline: 'tree' } }),
    )
    sessionStorage.setItem('seeded', '1')
  }, view)
}

async function slash(page: Page, word: string) {
  await page.keyboard.press('Enter')
  await page.keyboard.type(`/${word}`)
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Enter')
}

test('whole book: /chapter puts the caret in the new chapter’s first scene', async ({ page }) => {
  await asView(page, 'book')
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.locator('.scene-editor [data-testid="chapter-heading"]')).toHaveCount(4)
  const before = await sections(page).evaluateAll((s) =>
    s.map((x) => (x as HTMLElement).dataset.scene),
  )
  await page
    .locator(
      'section.scene-section[data-scene="SAMPLE0102"] .ProseMirror p, section.scene-section[data-scene="SAMPLE0102"] p',
    )
    .last()
    .click()
  await page.keyboard.press('End')
  await slash(page, 'chapter')

  await expect(page.locator('.scene-editor [data-testid="chapter-heading"]')).toHaveCount(5)
  const after = await sections(page).evaluateAll((s) =>
    s.map((x) => (x as HTMLElement).dataset.scene),
  )
  const made = after.find((id) => !before.includes(id))!
  expect(made).toBeTruthy()
  // Right after the chapter the caret was in.
  expect(after.indexOf(made)).toBe(after.indexOf('SAMPLE0102') + 1)
  await expect.poll(() => caretScene(page)).toBe(made)
  await expect.poll(() => caretInView(page)).toBe(true)
  // And it stays there.
  await page.waitForTimeout(600)
  expect(await caretScene(page)).toBe(made)
  expect(await caretInView(page)).toBe(true)
})

test('whole book: /new scene puts the caret in the new scene', async ({ page }) => {
  await asView(page, 'book')
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(page.locator('.scene-editor [data-testid="chapter-heading"]')).toHaveCount(4)
  const before = await sections(page).evaluateAll((s) =>
    s.map((x) => (x as HTMLElement).dataset.scene),
  )
  await page.locator('section.scene-section[data-scene="SAMPLE0201"] p').last().click()
  await page.keyboard.press('End')
  await slash(page, 'new scene')

  await expect(sections(page)).toHaveCount(before.length + 1)
  const after = await sections(page).evaluateAll((s) =>
    s.map((x) => (x as HTMLElement).dataset.scene),
  )
  const made = after.find((id) => !before.includes(id))!
  expect(after.indexOf(made)).toBe(after.indexOf('SAMPLE0201') + 1)
  // A numbered scene takes the caret in its text.
  await expect.poll(() => caretScene(page)).toBe(made)
  await expect.poll(() => caretInView(page)).toBe(true)
  await page.waitForTimeout(600)
  expect(await caretScene(page)).toBe(made)
})

test('one scene: /chapter opens the new chapter’s first scene', async ({ page }) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('ferry')
  await text.click()
  await page.keyboard.press(`${mod}+End`)
  await slash(page, 'chapter')
  await expect(page).not.toHaveURL(/scene=SAMPLE0102/)
  await expect(text).not.toContainText('ferry')
  await expect(text).toBeFocused()
  await expect(
    page.getByRole('navigation', { name: 'Outline' }).getByText('Chapter 2').first(),
  ).toBeVisible()
})
