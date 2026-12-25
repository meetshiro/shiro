import { expect, test, type Page } from '@playwright/test'

// A character with a picture shows it as a small round avatar before its name in World's outline.
// The other characters of that folder show the first letter of their name in the same circle, so
// every name starts at the same place. Other kinds keep their plain rows.

const SHOTS = process.env.SHIRO_SHOTS

function seed(page: Page, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', theme: 'paper' | 'ink') {
  return page.addInitScript(
    ([locale, theme]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale,
            theme,
            shiroOpen: false,
            editor: { view: 'scene', viewChosen: true },
          }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    },
    [locale, theme] as const,
  )
}

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const) {
  test(`characters with a picture show it as an avatar in the outline (${locale})`, async ({
    page,
  }) => {
    await seed(page, locale, theme)
    await page.goto('/#/p/sample/world')
    const outline = page.getByTestId('world-outline')
    await expect(outline).toBeVisible()

    const mara = outline.locator('a[data-entry]', { hasText: 'Mara Vey' })
    await expect(mara.getByTestId('outline-avatar').locator('img')).toHaveAttribute('src', /.+/)

    const joss = outline.locator('a[data-entry]', { hasText: 'Joss Tamberlane' })
    await expect(joss.getByTestId('outline-avatar')).toHaveAttribute('data-initial', 'J')
    await expect(joss).toHaveText('Joss Tamberlane')

    // Names line up whether or not their character has a picture.
    const textLeft = (a: typeof mara) =>
      a.evaluate((el) => {
        const r = document.createRange()
        r.selectNodeContents(el.lastChild!)
        return r.getBoundingClientRect().left
      })
    expect(Math.round(await textLeft(mara))).toBe(Math.round(await textLeft(joss)))

    if (SHOTS) {
      await page.mouse.move(900, 600)
      await outline.screenshot({ path: `${SHOTS}/${locale}-${theme}-outline.png` })
    }
  })
}
