import { expect, test } from '@playwright/test'

test('the select opens by keyboard, picks, and leaves You open when closed with Escape', async ({
  page,
}) => {
  await page.goto('/#/settings/backups')
  const select = page.getByRole('combobox', { name: 'Back up every' })
  await expect(select).toBeVisible()
  await select.focus()

  await page.keyboard.press('Enter')
  const list = page.getByRole('listbox')
  await expect(list).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  await expect(select).toBeVisible()
  await expect(select).toBeFocused()

  const before = await select.getAttribute('data-value')
  await page.keyboard.press('Enter')
  await expect(list.locator('[data-highlighted]')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(list.locator('[data-highlighted]')).not.toHaveAttribute('data-option', before ?? '')
  await page.keyboard.press('Enter')
  await expect(list).toBeHidden()
  await expect(select).not.toHaveAttribute('data-value', before ?? '')
})

test('the interface is set in Figtree, and settings rows carry a dotted leader', async ({
  page,
}) => {
  await page.goto('/#/settings/privacy')
  const label = page.locator('.settings-page .row b').first()
  await expect(label).toHaveCSS('font-family', /Figtree/)
  await expect(label).toHaveCSS('font-size', '14px')
  const loaded = await page.evaluate(async () => {
    await document.fonts.load('16px Figtree')
    return document.fonts.check('16px Figtree')
  })
  expect(loaded).toBe(true)
  const leader = await label.evaluate((b) => getComputedStyle(b, '::after').borderBottomStyle)
  expect(leader).toBe('dotted')
})
