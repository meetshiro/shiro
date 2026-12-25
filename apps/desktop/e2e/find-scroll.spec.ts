import { expect, test, type Locator, type Page } from '@playwright/test'
import { playWebKit } from './webkit'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

const seed = (view: 'scene' | 'book') =>
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((v) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({ locale: 'en', theme: 'paper', editor: { view: v, viewChosen: true } }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    }, view)
  })

/** True when the element sits inside the window, clear of the find bar. */
async function inView(page: Page, el: Locator) {
  const box = await el.boundingBox()
  const vh = page.viewportSize()!.height
  return !!box && box.y >= 0 && box.y + box.height <= vh
}

/** Scrolls the box the text sits in to its top or its end. */
const scrollText = (editor: Locator, to: 'top' | 'end') =>
  editor.evaluate((ed, to) => {
    for (let el = ed.parentElement; el; el = el.parentElement) {
      const y = getComputedStyle(el).overflowY
      if ((y === 'auto' || y === 'scroll') && el.scrollHeight > el.clientHeight) {
        el.scrollTop = to === 'top' ? 0 : el.scrollHeight
        return
      }
    }
  }, to)

/** A long first scene: a hundred lines of filler, then a word found only at its end. */
async function lengthen(page: Page, editor: Locator, word: string) {
  // The end of the first scene's last line (Mod-End would be the end of the whole book).
  await editor.getByText('Rousse raised one hand').click()
  await page.keyboard.press('End')
  const filler = 'The tide went out and came back, and nothing on the flats was the same. '
  for (let i = 0; i < 100; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.insertText(filler.repeat(3))
  }
  await page.keyboard.press('Enter')
  await page.keyboard.insertText(`At last the ${word} came in.`)
}

test.describe('One scene', () => {
  seed('scene')
  test('Enter in the find bar scrolls the text to the match', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 700 })
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const editor = page.getByRole('textbox', { name: /^Text of/ })
    await expect(editor).toBeFocused()
    await lengthen(page, editor, 'Zephyrine')
    await page.keyboard.press(`${mod}+Home`)
    await page.keyboard.press(`${mod}+f`)
    const bar = page.getByTestId('find-bar')
    await bar.getByRole('searchbox', { name: 'Find' }).fill('Zephyrine')
    await expect(page.getByTestId('find-count')).toContainText('1 of 1')
    const current = page.locator('.search-match.current')
    // Typing already brought it into view; scrolled away again, Enter brings it back.
    await expect.poll(() => inView(page, current)).toBe(true)
    await scrollText(editor, 'top')
    await expect.poll(() => inView(page, current)).toBe(false)
    await page.keyboard.press('Enter')
    await expect(current).toHaveCount(1)
    await expect.poll(() => inView(page, current)).toBe(true)
    await expect(bar.getByRole('searchbox', { name: 'Find' })).toBeFocused()
  })
})

for (const engine of ['Chromium', 'WebKit'] as const)
  test.describe(`Whole book (${engine})`, () => {
    seed('book')
    test('Enter in the find bar scrolls to a match in another scene', async ({ page }) => {
      if (engine === 'WebKit') await playWebKit(page)
      await page.setViewportSize({ width: 1200, height: 700 })
      await page.goto('/#/p/sample/write?scene=SAMPLE0101')
      const editor = page.getByRole('textbox', { name: /^Text of/ })
      await expect(editor).toBeFocused()
      await lengthen(page, editor, 'Zephyrine')
      await page.keyboard.press(`${mod}+Home`)
      await page.keyboard.press(`${mod}+f`)
      const bar = page.getByTestId('find-bar')
      const field = bar.getByRole('searchbox', { name: 'Find' })
      // "The handwriting was her mother's." is in Chapter 2, below a hundred lines of filler.
      await field.fill('handwriting')
      await expect(page.getByTestId('find-count')).toContainText('1 of 1')
      const current = page.locator('.search-match.current')
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      )
      await expect
        .poll(async () => (await scrollText(editor, 'top'), inView(page, current)))
        .toBe(false)
      await page.keyboard.press('Enter')
      await expect.poll(() => inView(page, current)).toBe(true)
      await expect(field).toBeFocused()
      // And back up to the first scene's end, from the end of the book.
      await field.fill('Zephyrine')
      await expect.poll(() => inView(page, current)).toBe(true)
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      )
      await expect
        .poll(async () => (await scrollText(editor, 'end'), inView(page, current)))
        .toBe(false)
      await page.keyboard.press('Shift+Enter')
      await expect.poll(() => inView(page, current)).toBe(true)
    })
  })
