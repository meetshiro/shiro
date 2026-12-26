import { expect, test } from '@playwright/test'
import { LINE_END, LINE_START } from './keys'

const long =
  'Body Scan, Open Awareness, and Walking Meditation Through the Three Doors of the House'

// A scene title longer than its line fades at its edge rather than cropping a letter in half, in
// one scene as in the whole book.
const views = [
  { view: 'scene', field: '.scene-title', locale: 'en', theme: 'paper' },
  { view: 'book', field: '.scene-heading', locale: 'fr', theme: 'ink' },
] as const

for (const { view, field, locale, theme } of views)
  test(`${view}: a long title fades at its end, and at both ends while edited`, async ({
    page,
  }) => {
    await page.addInitScript(
      (s) => {
        if (sessionStorage.getItem('seeded')) return
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: s.locale,
            theme: s.theme,
            editor: { view: s.view, viewChosen: true },
          }),
        )
        sessionStorage.setItem('seeded', '1')
      },
      { view, locale, theme },
    )
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const title = page.locator(field).first()
    await expect(title).toBeVisible()
    await expect(title).toHaveClass(/title-fade/)
    await expect(title).not.toHaveAttribute('data-fade-end')
    await title.fill(long)
    await title.press('Enter')
    // At rest: from its start, faded at its end, its whole name on hover.
    await expect(title).toHaveAttribute('data-fade-end', '')
    await expect(title).not.toHaveAttribute('data-fade-start')
    await expect(title).toHaveAttribute('title', long)
    await expect.poll(() => title.evaluate((el) => (el as HTMLInputElement).scrollLeft)).toBe(0)
    const shot = (name: string) =>
      process.env.SHOTS &&
      page.screenshot({ path: `${process.env.SHOTS}/${locale}-${theme}-${view}-${name}.png` })
    await shot('1-rest')
    // Edited at its end: the start fades, the end doesn't.
    await title.click()
    await title.press(LINE_END)
    await expect(title).toHaveAttribute('data-fade-start', '')
    await expect(title).not.toHaveAttribute('data-fade-end')
    await expect(title).not.toHaveAttribute('title')
    await shot('2-editing-end')
    // Back to its start while edited: the end fades again.
    await title.press(LINE_START)
    await expect(title).toHaveAttribute('data-fade-end', '')
    await expect(title).not.toHaveAttribute('data-fade-start')
    // Away from it, it reads from its start again.
    await title.press(LINE_END)
    await title.evaluate((el) => (el as HTMLInputElement).blur())
    await expect.poll(() => title.evaluate((el) => (el as HTMLInputElement).scrollLeft)).toBe(0)
    await expect(title).toHaveAttribute('data-fade-end', '')
    await expect(title).not.toHaveAttribute('data-fade-start')
    // A short title: no fade at all.
    await title.fill('Arrival')
    await title.press('Enter')
    await expect(title).not.toHaveAttribute('data-fade-end')
    await expect(title).not.toHaveAttribute('data-fade-start')
  })
