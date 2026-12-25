import { expect, test, type Page } from '@playwright/test'

// The slash menu on a phone, with its keyboard up: a tray docked on the keyboard in the keyboard
// bar's place, one line a row (the lit row explained), no legend of keys, families as a page of
// their own, the last commands first, a / key in the keyboard bar and the typed word in the head.

const SHOTS = process.env.SHIRO_SHOTS
const W = 390
const H = 844
const KB = 336

test.use({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true })

async function seed(page: Page, locale: 'en' | 'fr', theme: 'paper' | 'ink') {
  await page.addInitScript(
    ([locale, theme]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem('shiro.ui', JSON.stringify({ locale, theme }))
        sessionStorage.setItem('seeded', '1')
      }
      // A keyboard that covers the bottom of the screen, as a phone's does, without resizing it.
      const target = new EventTarget()
      const w = window as unknown as { kb: number; setKb: (h: number) => void }
      w.kb = 0
      Object.defineProperty(window, 'visualViewport', {
        get: () => ({
          get height() {
            return innerHeight - w.kb
          },
          width: innerWidth,
          offsetTop: 0,
          offsetLeft: 0,
          scale: 1,
          addEventListener: target.addEventListener.bind(target),
          removeEventListener: target.removeEventListener.bind(target),
        }),
      })
      w.setKb = (h) => {
        w.kb = h
        target.dispatchEvent(new Event('resize'))
      }
    },
    [locale, theme] as const,
  )
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
}

const text = (page: Page) => page.locator('.scene-editor .ProseMirror').first()
const tray = (page: Page) => page.getByTestId('slash-menu')

/** The caret at the end of the scene, on a new empty line, the keyboard up. */
async function writeAtEnd(page: Page) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeVisible()
  await text(page).click()
  await page.evaluate((h) => (window as unknown as { setKb: (h: number) => void }).setKb(h), KB)
  await expect(page.getByTestId('keyboard-bar')).toBeVisible()
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.press('Enter')
}

test('the / key opens a tray on the keyboard; typing filters it and Return inserts the lit row', async ({
  page,
}) => {
  await seed(page, 'en', 'paper')
  await writeAtEnd(page)

  await page.getByTestId('keyboard-bar-slash').click()
  await expect(tray(page)).toBeVisible()
  // The tray takes the keyboard bar's place, the screen's width, sitting on the keyboard.
  await expect(page.getByTestId('keyboard-bar')).toHaveCount(0)
  const box = (await tray(page).boundingBox())!
  expect(box.x).toBe(0)
  expect(box.width).toBe(W)
  expect(Math.round(box.y + box.height)).toBe(H - KB)
  // No arrow keys to press on a phone: no legend of them.
  await expect(tray(page).locator('.key-legend')).toHaveCount(0)
  // The line with the slash stays in sight, above the tray.
  await expect
    .poll(() => page.evaluate(() => getSelection()!.getRangeAt(0).getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(box.y)
  // One line a row: only the lit row says what it does.
  await expect(tray(page).locator('#slash-menu .description')).toHaveCount(1)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-tray.png` })

  // A family opens as a page of its own, with a way back.
  await tray(page)
    .getByRole('option', { name: /Story screen/ })
    .click()
  const sub = tray(page).locator('#slash-submenu')
  await expect(sub).toBeVisible()
  const subBox = (await sub.boundingBox())!
  expect(Math.round(subBox.width)).toBeGreaterThanOrEqual(W - 2)
  await expect(sub.locator('.back')).toContainText('Story screen')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-family.png` })
  await sub.locator('.back').click()
  await expect(sub).toHaveCount(0)

  // The typed word shows in the head; the best match is lit and explained.
  await page.keyboard.type('sec')
  await expect(tray(page).locator('.typed code')).toHaveText('/sec')
  await expect(tray(page).locator('[aria-selected="true"] .description')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-3-typed.png` })
  await page.keyboard.press('Enter')
  await expect(tray(page)).toHaveCount(0)
  await expect(text(page).locator('hr').last()).toBeAttached()
  await expect(page.getByTestId('keyboard-bar')).toBeVisible()

  // Next time, what was used comes first.
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await expect(tray(page)).toBeVisible()
  await expect(tray(page).locator('.recent .chip').first()).toContainText('Section break')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-4-recent.png` })

  // The cross in the head closes the tray and leaves the word as typed.
  await page.keyboard.type('xyz')
  await tray(page).locator('.typed button').click()
  await expect(tray(page)).toHaveCount(0)
  await expect(text(page)).toContainText('/xyz')
})

test('on a computer the menu stays at the caret, with its keys', async ({ page }) => {
  await seed(page, 'en', 'paper')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).click()
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await expect(tray(page)).toBeVisible()
  await expect(tray(page)).not.toHaveClass(/docked/)
  await expect(tray(page).locator('.key-legend')).toBeVisible()
})

test('the tray in French on ink', async ({ page }) => {
  await seed(page, 'fr', 'ink')
  await writeAtEnd(page)
  await page.getByTestId('keyboard-bar-slash').click()
  await expect(tray(page)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-1-tray.png` })
  await page.keyboard.type('sc')
  await expect(tray(page).locator('.typed code')).toHaveText('/sc')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-2-typed.png` })
})
