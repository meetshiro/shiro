import { expect, test } from '@playwright/test'
import { keyboard, PHONE, seedTouch, writeAtEnd } from './touch'

// A phone opens a book where the writer stopped: on the last sentence, or on the paragraph they had
// scrolled to, which is kept with the book.
test.use(PHONE)

test('a book opens on the last sentence, then where the writer left it', async ({ page }) => {
  await seedTouch(page)
  await writeAtEnd(page)
  const scroll = () => page.locator('.ms').evaluate((el) => el.scrollTop)
  for (let i = 1; i <= 30; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.insertText(`Paragraph ${i} of the long scene.`)
  }
  await keyboard(page, 0)
  await page.waitForTimeout(1500)

  // The sample lives in the page's memory: another book, then this one again, keeps it.
  const away = async () => {
    await page.evaluate(() => (location.hash = '#/p/sample2/write'))
    await page.waitForTimeout(900)
    await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0101'))
  }
  await away()
  await expect(page.getByText('Paragraph 30 of the long scene.')).toBeInViewport()
  expect(await scroll()).toBeGreaterThan(100)

  await page.locator('.ms').evaluate((el) => (el.scrollTop = 300))
  await page.waitForTimeout(800)
  await away()
  await expect.poll(scroll).toBeGreaterThan(200)
  expect(await scroll()).toBeLessThan(400)
})
