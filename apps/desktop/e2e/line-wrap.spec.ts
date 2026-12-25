import { expect, test } from '@playwright/test'

// Where a line of the manuscript wraps, its space stays at the end of that line. The editor's own
// default gave each space its width, so one that did not fit opened the next line (" beside him.").
test('no wrapped line of the manuscript starts with a space', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ locale: 'en', theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
    )
    sessionStorage.setItem('seeded', '1')
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.click()
  await page.keyboard.press('ControlOrMeta+a')
  // Words of every length from one letter up, so that along the paragraph a space falls on each
  // place a line can end, the very edge among them.
  const words = Array.from({ length: 240 }, (_, i) => 'i'.repeat((i % 7) + 1)).join(' ')
  await page.keyboard.insertText(words)
  await expect(text).toContainText('iiiiiii i ii')

  const starts = await text.evaluate((el) => {
    const first: string[] = []
    const walker = document.createTreeWalker(el.querySelector('p')!, NodeFilter.SHOW_TEXT)
    let top: number | null = null
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null)
      for (let i = 0; i < n.data.length; i++) {
        const range = document.createRange()
        range.setStart(n, i)
        range.setEnd(n, i + 1)
        const box = range.getClientRects()[0]
        if (!box) continue
        if (top === null || Math.abs(box.top - top) > 5) first.push(n.data[i]!)
        top = box.top
      }
    return first
  })
  expect(starts.length).toBeGreaterThan(8)
  expect(starts.filter((c) => c === ' ')).toEqual([])
})
