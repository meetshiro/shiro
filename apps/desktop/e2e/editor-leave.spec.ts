import { expect, test } from '@playwright/test'

test('leaving Write just after the text loses focus raises no error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text
    .locator('p')
    .first()
    .click({ position: { x: 4, y: 4 } })
  await expect(text).toBeFocused()

  // The editor checks its focus 150 ms after a blur: leave inside that gap, then outlast it.
  await text.evaluate((el) => {
    ;(el as HTMLElement).blur()
    location.hash = '#/p/sample/board'
  })
  await expect(text).toBeHidden()
  await page.evaluate(() => new Promise((done) => setTimeout(done, 300)))

  expect(errors).toEqual([])
})
