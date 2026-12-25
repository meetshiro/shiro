import { expect, test } from '@playwright/test'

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

test('opening a project backs it up, and a copy restores as a new project', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()

  await page.goto('/#/settings/backups?from=sample')
  await expect(page.getByRole('switch', { name: 'Automatic backups' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  const row = page.getByTestId('backup-project').filter({ hasText: 'Salt and Silence' })
  await expect(row.getByTestId('backup-last')).toHaveText('Last backup just now')
  await expect(row.getByRole('button', { name: '1 copy' })).toBeVisible()

  // Nothing changed: Back up now keeps the one copy.
  await row.getByTestId('backup-now').click()
  await expect(row.getByRole('button', { name: '1 copy' })).toBeVisible()

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.click()
  await page.keyboard.type('A line worth keeping. ')
  await page.waitForTimeout(1500)
  await page.goto('/#/settings/backups?from=sample')
  await row.getByTestId('backup-now').click()
  await row.getByRole('button', { name: '2 copies' }).click()
  await expect(row.getByTestId('backup-copy')).toHaveCount(2)

  // The older copy, from before the line was typed.
  await row.getByTestId('backup-copy').last().getByRole('button', { name: 'Restore' }).click()
  await expect(page).toHaveURL(/#\/p\/(?!sample)[^/]+\/write/)
  await page.goto('/#/')
  // On Home, among the projects; its deadline, kept from the original, lists it under Today too.
  await expect(page.getByText(/Salt and Silence \(restored /).first()).toBeVisible()
})

test('Storage shows the open project’s last backup', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=storage')
  const backup = page.getByTestId('storage-backup')
  await expect(backup).toContainText('Last backup just now')
  await backup.getByRole('button', { name: 'Backup settings' }).click()
  await expect(page).toHaveURL(/\/publish\/settings\/backups/)
})

test('with backups off, nothing is copied', async ({ page }) => {
  await page.goto('/#/settings/backups')
  await page.getByRole('switch', { name: 'Automatic backups' }).click()
  await expect(page.getByRole('switch', { name: 'Automatic backups' })).toHaveAttribute(
    'aria-checked',
    'false',
  )
  await page.goto('/#/p/low-water/write')
  await page.goto('/#/settings/backups?from=low-water')
  const row = page.getByTestId('backup-project').filter({ hasText: 'Low Water' })
  await expect(row).toContainText('Not backed up yet')
})
