import { expect, test, type Page } from '@playwright/test'

// Nothing in a phone's header is cut, in the three longest languages and on the two narrow iPhones,
// no screen pans sideways, and no label is squeezed to a word a line beside its control.
const SCREENS: [string, string][] = [
  ['home', '/#/'],
  ['board', '/#/p/sample/board'],
  ['world', '/#/p/sample/world'],
  ['entry', '/#/p/sample/world?entry=SAMPLEW001'],
  ['write', '/#/p/sample/write?scene=SAMPLE0101'],
  ['whole book', '/#/p/sample/write?scope=book'],
  ['the book page', '/#/p/sample/write?book=1'],
  ['publish', '/#/p/sample/publish'],
  ['settings', '/#/settings'],
  ['appearance', '/#/settings/appearance'],
  ['progress', '/#/settings/progress'],
  ['privacy', '/#/settings/privacy'],
  ['rhythm', '/#/settings/rhythm'],
  ['models', '/#/settings/tasks'],
  ['checks', '/#/p/sample/world?view=continuity'],
  ['relationship map', '/#/p/sample/world?view=map'],
  ['style sheet', '/#/p/sample/world?view=style'],
  ['book reading', '/#/p/sample/publish?section=ai'],
  ['grammar', '/#/p/sample/publish?section=grammar'],
  ['translations', '/#/p/sample/publish?section=translate'],
]

/** What sticks out of the screen, or of the header, on the page as it stands. */
const cut = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = []
    const wide = window.innerWidth
    if (document.documentElement.scrollWidth > wide) out.push('the page pans')
    for (const el of document.querySelectorAll<HTMLElement>(
      '.sheet-header button, .sheet-header a, .phone-book button, .phone-book h1',
    )) {
      const r = el.getBoundingClientRect()
      if (!r.width || getComputedStyle(el).visibility === 'hidden') continue
      if (r.left < -1 || r.right > wide + 1)
        out.push(`${el.textContent?.trim() || el.getAttribute('aria-label')}: ${r.left}–${r.right}`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('b, small, h2, p')) {
      const r = el.getBoundingClientRect()
      const words = el.textContent?.trim().split(/\s+/).length ?? 0
      if (words > 3 && r.width && r.width < 74 && r.height > 75)
        out.push(`squeezed: ${el.textContent?.trim().slice(0, 40)}`)
    }
    // World keeps its outline in a sheet, whatever page opens first.
    if (document.querySelector('.world .outline-col')) out.push('the outline takes half the screen')
    return out
  })

for (const width of [375, 393])
  for (const locale of ['en', 'fr', 'de'])
    test(`every screen fits ${width} points in ${locale}`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width, height: 720 },
        hasTouch: true,
        isMobile: true,
      })
      const page = await context.newPage()
      await page.addInitScript((l) => {
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: l,
            theme: 'paper',
            editor: { view: 'scene', viewChosen: true },
          }),
        )
      }, locale)
      const bad: Record<string, string[]> = {}
      for (const [name, url] of SCREENS) {
        await page.goto(url)
        await page.waitForTimeout(600)
        const found = await cut(page)
        if (found.length) bad[name] = found
      }
      expect(bad).toEqual({})
      await context.close()
    })
