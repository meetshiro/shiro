import { expect, test, type Page } from '@playwright/test'

// Typing in a whole novel stays quick: a key costs about what it costs in one scene, however
// long the book. The sample grows to a 120,000-word book whose every paragraph names a World
// entry, the processor is slowed four times (about an older phone), and the time from a key to
// the next frame is held to a budget. A plugin that reads the whole book on each key (as the
// World name underlines once did: 380 ms a key here) fails it the day it lands.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ }).first()

/** The median key-to-frame time allowed at a quarter of the processor's speed, in ms. */
const BUDGET = 200
const SLOWDOWN = 4
const CHAPTERS = 12
const SCENES = 5
const WORDS = 2040

/** Twelve chapters of five scenes of about 2,000 words, written as another app would. */
async function growBook(page: Page) {
  await page.evaluate(
    async ({ chapters, scenes, words }) => {
      const outside = (
        window as unknown as {
          __shiroOutside: (id: string, path: string, text: string) => Promise<void>
        }
      ).__shiroOutside
      const para = (i: number) =>
        `Mara walked down to the ferry on morning ${i} and the rain came off the harbour in grey sheets, as it always did in spring. ` +
        `She waited by the rail while Joss counted the crates twice, and nobody on the quay said a word about the lamp. ` +
        `When the tide turned, Mara lifted her bag and went aboard without looking back at the island.`
      const each = para(0).split(/\s+/).length
      const pad = (n: number) => String(n).padStart(2, '0')
      let n = 0
      for (let c = 1; c <= chapters; c++)
        for (let s = 1; s <= scenes; s++) {
          const body = Array.from({ length: Math.ceil(words / each) }, () => para(n++))
          await outside(
            'sample',
            `Manuscript/${pad(c + 20)} Long ${c}/${pad(s)} Scene ${c}-${s}.md`,
            `---\nid: LONG${pad(c)}${pad(s)}\ntype: scene\nstatus: First draft\n---\n\n${body.join('\n\n')}\n`,
          )
        }
    },
    { chapters: CHAPTERS, scenes: SCENES, words: WORDS },
  )
}

test('a key in a 120,000-word whole book stays within its budget on a slow processor', async ({
  page,
}) => {
  test.slow()
  await page.goto('/#/')
  await expect(page.getByText('Salt and Silence').first()).toBeVisible()
  await growBook(page)
  await page.goto('/#/p/sample/write?scene=LONG0603&scope=book')
  const target = text(page).getByText('morning 1300 ')
  await expect(target).toBeVisible({ timeout: 30_000 })
  const book = await text(page).evaluate((el) => (el.textContent ?? '').split(/\s+/).length)
  expect(book).toBeGreaterThan(120_000)

  await target.click()
  await page.keyboard.press('End')
  // From a key going down to the frame after it is painted.
  await page.evaluate(() => {
    const times: number[] = []
    ;(window as unknown as { __keys: number[] }).__keys = times
    addEventListener(
      'keydown',
      () => {
        const t = performance.now()
        requestAnimationFrame(() => {
          const painted = new MessageChannel()
          painted.port1.onmessage = () => times.push(performance.now() - t)
          painted.port2.postMessage(0)
        })
      },
      true,
    )
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN })
  // A few keys first: the first ones pay for what the editor sets up once.
  for (const key of 'warm ') await page.keyboard.type(key, { delay: 250 })
  await page.evaluate(() => ((window as unknown as { __keys: number[] }).__keys.length = 0))
  for (const key of 'the lamp swung once and went out')
    await page.keyboard.type(key, { delay: 250 })
  await page.waitForTimeout(500)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })

  const times = await page.evaluate(() => (window as unknown as { __keys: number[] }).__keys)
  expect(times.length).toBeGreaterThanOrEqual(30)
  const median = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)]!
  console.log(`whole book typing at ${SLOWDOWN}x slowdown: median ${median.toFixed(0)} ms`)
  expect(median).toBeLessThan(BUDGET)
  await expect(text(page)).toContainText('the lamp swung once and went out')
})
