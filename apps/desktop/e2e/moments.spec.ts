import { expect, test, type Page } from '@playwright/test'
import { LINE_START } from './keys'

// Moments (packages/core/src/moments.ts): named breaks inside a scene that only the writer sees.
// They come from the slash menu, show in the text as a quiet line, and are listed under the open
// scene in the outline, to jump to and to move with their text.

const SHOTS = process.env.MOMENT_SHOTS

function seed(
  page: Page,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  theme: 'paper' | 'ink',
  outline: 'tree' | 'lines',
) {
  return page.addInitScript(
    ({ locale, theme, outline }) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale,
            theme,
            editor: { view: 'scene', viewChosen: true, outline },
          }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    },
    { locale, theme, outline },
  )
}

const text = (page: Page) => page.getByRole('textbox', { name: /^(Text of|Texte de)/ }).first()

/** Puts the caret at the start of the paragraph that begins with `start`, and adds a moment there. */
async function momentAt(page: Page, start: string, name: string) {
  // At the paragraph's first line: Home goes to the start of the line the caret is on.
  await text(page)
    .getByText(start)
    .click({ position: { x: 4, y: 8 } })
  await page.keyboard.press(LINE_START)
  await page.keyboard.type('/moment')
  await page.keyboard.press('Enter')
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
}

test('a moment is added from the slash menu, listed in the outline and moved there', async ({
  page,
}) => {
  await seed(page, 'en', 'paper', 'tree')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeVisible()

  await momentAt(page, 'Rousse raised one hand', 'Rousse waves')
  await momentAt(page, 'The flats ran white', 'The flats')

  const lines = text(page).locator('.shiro-moment')
  await expect(lines).toHaveText(['The flats', 'Rousse waves'])
  // It says, on hover, that only the writer sees it.
  await expect(lines.first()).toHaveAttribute('title', /Only you see moments/)

  const tree = page.getByTestId('outline-tree')
  const marks = tree.getByTestId('outline-mark')
  await expect(marks).toHaveText(['The flats', 'Rousse waves'])
  await expect(marks.first()).toHaveAttribute('aria-label', 'The flats, a moment only you see')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-tree.png` })

  // Alt+Down moves the moment a step, with the text under it.
  await marks.first().focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(marks).toHaveText(['Rousse waves', 'The flats'])
  await expect(lines).toHaveText(['Rousse waves', 'The flats'])
  await expect(text(page).locator('.shiro-moment + p').first()).toHaveText(/^Rousse raised/)
  await expect(page.getByRole('status').filter({ hasText: 'Moved The flats, 2 of 2' })).toHaveCount(
    1,
  )

  // A click on one goes to it.
  await marks.nth(1).click()
  await expect(lines.nth(1)).toBeInViewport()

  // An unnamed moment says what it is.
  // From the outline, the caret goes to the end of "Rousse waves"; Enter takes it to the text below.
  await marks.nth(0).click()
  await expect(lines.nth(0)).toBeInViewport()
  await page.keyboard.press('Enter')
  await page.keyboard.type('/moment')
  await page.keyboard.press('Enter')
  await expect(text(page).locator('.shiro-moment.moment-empty')).toHaveCount(1)
  await expect(marks.nth(1)).toHaveText('Unnamed moment')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-empty.png` })

  // In the whole book, the scene the caret is in lists its moments in the same way.
  await expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book')
  await expect(text(page).locator('.shiro-moment')).toHaveCount(3)
  await tree.getByRole('link', { name: /^The Ferry,/ }).click()
  await momentAt(page, 'The ferry smelled of tar', 'On board')
  await expect(marks).toHaveText(['On board'])
  await expect(text(page).locator('.shiro-moment')).toHaveCount(4)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-book.png` })
})

test('in lines, the open scene shows its moments in French', async ({ page }) => {
  await seed(page, 'fr', 'ink', 'lines')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeVisible()
  await momentAt(page, 'Rousse raised one hand', 'Rousse salue')
  const outline = page.getByRole('navigation', { name: 'Plan' })
  await expect(outline.getByTestId('outline-mark')).toHaveText(['Rousse salue'])
  await expect(text(page).locator('.shiro-moment')).toHaveAttribute(
    'title',
    /Vous seul voyez les moments/,
  )
  await outline.hover()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-lines.png` })
})

test('the outline lights the moment the writer is at, by the caret and as they scroll', async ({
  page,
}) => {
  await seed(page, 'en', 'paper', 'lines')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeVisible()
  await momentAt(page, 'Rousse raised one hand', 'Rousse waves')
  await momentAt(page, 'The flats ran white', 'The flats')

  const outline = page.getByRole('navigation', { name: 'Outline' })
  const marks = outline.getByTestId('outline-mark')
  const lit = (i: number) => expect(marks.nth(i)).toHaveAttribute('aria-current', 'location')
  const unlit = (i: number) => expect(marks.nth(i)).not.toHaveAttribute('aria-current', /./)
  await expect(marks).toHaveText(['The flats', 'Rousse waves'])
  // The caret is just under "The flats": that one is lit.
  await lit(0)
  await unlit(1)

  // A long passage under "The flats", to scroll through.
  await text(page)
    .getByText('The flats ran white')
    .click({ position: { x: 4, y: 8 } })
  await page.keyboard.press(LINE_START)
  for (let i = 0; i < 30; i++) await page.keyboard.type(`The tide came in, line ${i + 1}.\n`)
  await lit(0)

  // The caret in the passage after "Rousse waves" lights that one.
  await text(page).getByText('Rousse raised one hand').click()
  await lit(1)
  await unlit(0)

  // Scrolled to the top, the caret out of sight: the moment across the reading line is lit.
  const sheet = page.locator('.ms').first()
  await sheet.evaluate((el) => el.scrollTo({ top: 0 }))
  await lit(0)
  await unlit(1)
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/en-paper-lit-top.png` })
    await outline.hover()
    await page.screenshot({ path: `${SHOTS}/en-paper-lit-open.png` })
    await page.mouse.move(700, 450)
  }

  // With the caret at the top, scrolled down to the end: the last one is lit, though it is short.
  await text(page).getByText('The tide came in, line 1.', { exact: true }).click()
  await lit(0)
  await sheet.evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
  await lit(1)
  await unlit(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-lit-end.png` })
})

test('in the whole book opened at once, the outline lights the moment the caret is at', async ({
  page,
}) => {
  await seed(page, 'en', 'paper', 'lines')
  // Straight into the whole book, not from a scene alone first.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book')
  await expect(text(page)).toContainText('The flats ran white')
  await momentAt(page, 'Rousse raised one hand', 'Rousse waves')
  await momentAt(page, 'The flats ran white', 'The flats')
  const marks = page.getByRole('navigation', { name: 'Outline' }).getByTestId('outline-mark')
  await expect(marks).toHaveText(['The flats', 'Rousse waves'])
  await expect(marks.nth(0)).toHaveAttribute('aria-current', 'location')
  await text(page).getByText('Rousse raised one hand').click()
  await expect(marks.nth(1)).toHaveAttribute('aria-current', 'location')
  await expect(marks.nth(0)).not.toHaveAttribute('aria-current', /./)
})
