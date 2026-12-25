import { expect, test } from '@playwright/test'

// Which way the writer is working shows as one pill in the line under the text, in the way's
// colour, with × back to writing; switching says once what the way does, and the sheet takes a
// faint wash of the colour.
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

test('Suggest and Read show as a coloured pill with a way back to writing', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toBeFocused()
  const pill = page.getByTestId('mode-pill')
  await expect(pill).toHaveAttribute('data-way', 'draft')
  await expect(page.getByTestId('mode-back')).toHaveCount(0)

  // The key turns Suggest on: the pill says so in moss, the status line explains it once.
  await page.keyboard.press('ControlOrMeta+Shift+E')
  await expect(pill).toHaveAttribute('data-way', 'suggest')
  await expect(pill).toHaveAttribute('data-rv', 'moss')
  await expect(pill).toContainText('Suggesting')
  await expect(page.getByTestId('notice')).toContainText('waits to be accepted')
  await expect(page.locator('.write')).toHaveAttribute('data-rv', 'moss')

  // The toast's button goes back to writing.
  await page.getByTestId('notice-action').click()
  await expect(pill).toHaveAttribute('data-way', 'draft')
  await expect(page.locator('.write')).not.toHaveAttribute('data-rv', /.+/)

  // Stepping through: Write, Suggest, then Read (Revise needs a pass), and × back.
  await text.click()
  await page.keyboard.press('ControlOrMeta+Shift+M')
  await expect(pill).toHaveAttribute('data-way', 'suggest')
  await page.keyboard.press('ControlOrMeta+Shift+M')
  await expect(pill).toHaveAttribute('data-way', 'read')
  await expect(pill).toContainText('Reading')
  await page.getByTestId('mode-back').click()
  await expect(pill).toHaveAttribute('data-way', 'draft')
})
