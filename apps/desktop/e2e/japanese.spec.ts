import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { TEXT_END, TEXT_START } from './keys'

// A Japanese novelist's way through Shiro: write down the page, and print the book that way.

const NIGHT = '\u3000それから三日のあいだ、雨は降りつづいた。海は灰色で、船は一隻も出ない。'

async function book(page: Page, view: 'scene' | 'book') {
  await page.addInitScript(
    (ui) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify(ui))
      sessionStorage.setItem('seeded', '1')
    },
    { locale: 'ja', theme: 'paper', editor: { view, viewChosen: true, vertical: true } },
  )
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const form = page.getByTestId('new-project-page')
  await form.getByRole('textbox').first().fill('灯台の夜')
  await form.getByTestId('create-go').click()
  await page.waitForTimeout(500)
  await form.getByTestId('create-go').click()
  await page.waitForURL(/board|write/)
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  const text = page.locator('.manuscript').first()
  await expect(text).toBeVisible()
  await text.locator('p').first().click()
  return text
}

const paste = (page: Page, lines: string[]) =>
  page.evaluate((text) => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    document
      .querySelector('.manuscript')!
      .dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
  }, lines.join('\n'))

test('a Japanese book is written down the page, indented, with readings', async ({ page }) => {
  const text = await book(page, 'scene')
  await page.keyboard.type('\u3000灯台の灯りが消えた。')
  await page.keyboard.press('Enter')
  await page.keyboard.type('「誰だ」')
  await page.keyboard.press('Enter')
  await page.keyboard.type('彼は｜祖父《そふ》を見た。')
  await expect(text).toHaveCSS('writing-mode', 'vertical-rl')
  const lines = text.locator('p')
  await expect(lines).toHaveCount(3)
  // A new paragraph takes its indent; speech gives it up.
  await expect(lines.nth(1)).toHaveText('「誰だ」')
  expect(await lines.nth(1).textContent()).toBe('「誰だ」')
  expect(await lines.nth(2).textContent()).toMatch(/^\u3000彼は/)
  // The next paragraph stands to the left of the one before.
  const [a, b] = [await lines.nth(0).boundingBox(), await lines.nth(1).boundingBox()]
  expect(b!.x).toBeLessThan(a!.x)
  await page.keyboard.press('Home')
  await expect(text.locator('ruby, .ruby').first()).toBeVisible()
})

test('the wheel turns a vertical text, and the caret stays in sight', async ({ page }) => {
  const text = await book(page, 'scene')
  await paste(
    page,
    Array.from({ length: 60 }, () => NIGHT),
  )
  await expect(text.locator('p')).toHaveCount(60)
  const inSight = () =>
    page.evaluate(() => {
      const r = getSelection()!.getRangeAt(0).getBoundingClientRect()
      const at = document.querySelector('.manuscript')!.getBoundingClientRect()
      return r.left >= Math.max(0, at.left) - 2 && r.right <= Math.min(innerWidth, at.right) + 2
    })
  await expect.poll(inSight).toBe(true)
  await text.locator('p').first().scrollIntoViewIfNeeded()
  const x = async () => (await text.locator('p').nth(30).boundingBox())!.x
  const before = await x()
  await page.mouse.move(800, 450)
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 300)
  await expect.poll(x).toBeGreaterThan(before + 200)
})

test('the arrows go where they point, and to a menu while one is open', async ({ page }) => {
  await book(page, 'scene')
  await paste(page, [NIGHT, NIGHT, NIGHT])
  await page.keyboard.press(TEXT_START)
  const caret = () =>
    page.evaluate(() => {
      const r = getSelection()!.getRangeAt(0).getBoundingClientRect()
      return { x: r.left, y: r.top }
    })
  const start = await caret()
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await caret()).y).toBeGreaterThan(start.y + 5)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => (await caret()).x).toBeLessThan(start.x - 5)
  await page.keyboard.press(TEXT_END)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  const menu = page.locator('.slash-menu')
  const picked = menu.locator('[role=option][aria-selected=true]')
  const first = await picked.textContent()
  await page.keyboard.press('ArrowDown')
  await expect(picked).not.toHaveText(first!)
  // Beside the line, not over the words that filter it.
  const at = await caret()
  const box = (await menu.boundingBox())!
  expect(box.x > at.x || box.x + box.width < at.x).toBe(true)
})

test('the print edition is a vertical PDF bound on the right', async ({ page }) => {
  await book(page, 'scene')
  await paste(
    page,
    Array.from({ length: 20 }, () => NIGHT),
  )
  await page.waitForTimeout(1200)
  await page.goto(page.url().replace(/\/write.*$/, '/publish?section=export'))
  await page.getByText('KDPペーパーバック').click()
  await page
    .getByRole('radio', { name: 'デザイン' })
    .or(page.getByRole('tab', { name: 'デザイン' }))
    .first()
    .click()
  await expect(page.getByTestId('export-vertical')).toBeChecked()
  const spread = page.locator('.spread')
  await expect(spread).toHaveCSS('flex-direction', 'row-reverse')
  await expect(spread.locator('svg, img, canvas').first()).toBeVisible({ timeout: 30_000 })
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDFを書き出す' }).click()
  const file = await (await saving).path()
  const pdf = readFileSync(file).toString('latin1')
  expect(pdf.startsWith('%PDF')).toBe(true)
  expect(pdf).toContain('ShipporiMincho')
})
