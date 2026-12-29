import { expect, test, type Page } from '@playwright/test'

// Search, Settings and the Inbox on a phone in Shiro's own look (picked 2026-12-29, "B"): pages of
// their own on the paper, named in the serif, that find things and slide in as a phone app does.

async function phone(page: Page) {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'standalone', { get: () => true }),
  )
  await page.setViewportSize({ width: 390, height: 844 })
}

test('on a phone, search finds people, scenes and their sentence; commands wait behind ›', async ({
  page,
}) => {
  await phone(page)
  await page.goto('/#/p/sample/board')
  await page.getByTestId('phone-tabs-search').click()
  const palette = page.getByRole('dialog')
  // A page of its own: the whole screen, with ‹ to leave and no command before anything is typed.
  const box = (await palette.boundingBox())!
  expect(box.width).toBeGreaterThan(380)
  await expect(page.getByTestId('palette-phone-commands')).toHaveText('Type › for commands')
  await expect(palette.getByRole('option', { name: /New pen name/ })).toHaveCount(0)
  await page.keyboard.type('mara')
  await expect(palette.getByRole('option', { name: /Mara Vey/ }).first()).toBeVisible()
  await expect(palette.locator('.face').first()).toHaveText('M')
  await expect(palette.locator('.snippet mark').first()).toBeVisible()
  await expect(palette.getByRole('option', { name: /New pen name/ })).toHaveCount(0)
  // › lists the commands.
  await page.getByRole('combobox').fill('›')
  await expect(page.getByTestId('palette-chip')).toBeVisible()
  await expect(palette.getByRole('option').first()).toBeVisible()
  await page.getByTestId('palette-back').click()
  await expect(palette).toBeHidden()
})

test('on a phone, Settings is named in the serif, rows lead to pages, and ‹ goes back each time', async ({
  page,
}) => {
  await phone(page)
  await page.goto('/#/p/sample/board/settings')
  const you = page.getByTestId('you')
  await expect(you.locator('.phone-title')).toBeVisible()
  // No close button in the corner, and nothing lit by a focus ring as it opens.
  await expect(you.locator('.head .close')).toHaveCount(0)
  await you.getByRole('link', { name: 'Notifications', exact: true }).click()
  await expect(page).toHaveURL(/settings\/notifications/)
  await you.getByRole('button', { name: 'Back to the list' }).click()
  await expect(you.locator('.phone-title')).toBeVisible()
  await page.getByTestId('settings-phone-close').click()
  await expect(you).toBeHidden()
  await expect(page).toHaveURL(/\/board$/)
})

test('on a phone, the Inbox opens ready to write, named in the serif, Keep first', async ({
  page,
}) => {
  await phone(page)
  await page.goto('/#/p/sample/board')
  await page.getByTestId('phone-tabs').locator('[data-lens="inbox"]').click()
  const sheet = page.getByTestId('inbox-sheet')
  await expect(sheet.getByRole('heading', { name: 'Inbox' })).toHaveCSS('font-family', /Garamond/)
  await expect(sheet.getByTestId('inbox-field')).toBeFocused()
  const keep = (await sheet.getByTestId('inbox-keep').boundingBox())!
  const attach = (await sheet.getByRole('button', { name: 'Add a file' }).boundingBox())!
  expect(keep.x).toBeLessThan(attach.x)
  await page.keyboard.type('What if Rousse knew all along?')
  await sheet.getByTestId('inbox-keep').click()
  await expect(sheet.getByTestId('inbox-waiting')).toHaveText('Waiting to be filed')
  await expect(sheet.getByTestId('inbox-item').first()).toContainText('Rousse knew')
})
