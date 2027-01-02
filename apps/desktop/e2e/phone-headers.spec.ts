import { expect, test, type Page } from '@playwright/test'

// Nothing in a phone's header is cut, in the three longest languages and on the two narrow iPhones,
// and no screen pans sideways.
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
