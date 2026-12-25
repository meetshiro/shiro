import { expect, test, type Page } from '@playwright/test'

// Crash reports on the desktop app (packages/ui/src/crash/reports.ts): something breaks, a card
// asks whether the report may go, and nothing leaves the computer until the writer says yes.
// Settings › Privacy holds the choice: ask each time, always send, never send.

/** Every request that leaves the app, and the crash reports among them. */
function watch(page: Page) {
  const outside: string[] = []
  const reports: Record<string, unknown>[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (
      !['localhost', '127.0.0.1'].includes(url.hostname) &&
      !['data:', 'blob:'].includes(url.protocol)
    )
      outside.push(r.url())
  })
  void page.route('https://api.meetshiro.com/v1/errors', async (route) => {
    reports.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ status: 204 })
  })
  return { outside, reports }
}

/** Something breaks in the app, outside any code that would catch it. */
const crash = (page: Page, message = 'boom') =>
  page.evaluate((m) => {
    setTimeout(() => {
      throw new Error(m)
    }, 0)
  }, message)

test('asks before a crash report leaves, and sends nothing on no', async ({ page }) => {
  const { outside } = watch(page)
  await page.goto('/#/p/sample/write')
  await expect(page.locator('.ProseMirror')).toBeVisible()
  await crash(page)
  const card = page.getByTestId('crash-card')
  await expect(card).toBeVisible()
  await expect(card).toContainText('never your writing')
  await page.waitForTimeout(300)
  expect(outside).toEqual([])
  await page.getByTestId('crash-dont-send').click()
  await expect(card).toBeHidden()
  // Not asked again in this run.
  await crash(page, 'again')
  await page.waitForTimeout(300)
  await expect(card).toBeHidden()
  expect(outside).toEqual([])
})

test('sends the report on yes, without the session or the book', async ({ page }) => {
  const { reports } = watch(page)
  await page.goto('/#/p/sample/write')
  await expect(page.locator('.ProseMirror')).toBeVisible()
  await crash(page)
  await page.getByTestId('crash-send').click()
  await expect(page.getByTestId('crash-card')).toBeHidden()
  await expect.poll(() => reports.length).toBe(1)
  expect(reports[0]).toMatchObject({
    app: 'desktop',
    kind: 'error',
    message: 'Error: boom',
    where: '/p/:projectId/:lens write',
  })
  expect(JSON.stringify(reports[0])).not.toContain('sample')
})

test('the choice in Settings › Privacy holds: always sends, never asks', async ({ page }) => {
  const { reports } = watch(page)
  await page.goto('/#/settings/privacy')
  const ask = page.getByTestId('crash-choice-ask')
  await expect(ask).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('crash-choice-never').click()
  await crash(page, 'one')
  await page.waitForTimeout(300)
  await expect(page.getByTestId('crash-card')).toBeHidden()
  expect(reports).toEqual([])
  await page.getByTestId('crash-choice-always').click()
  await crash(page, 'two')
  await expect.poll(() => reports.map((r) => r.message)).toEqual(['Error: two'])
  await expect(page.getByTestId('crash-card')).toBeHidden()
  // Kept on this device.
  await page.reload()
  await expect(page.getByTestId('crash-choice-always')).toHaveAttribute('aria-checked', 'true')
})

test('“Don’t ask again” on the card makes the answer the choice', async ({ page }) => {
  const { reports } = watch(page)
  await page.goto('/#/')
  await crash(page, 'one')
  await page.getByTestId('crash-remember').check()
  await page.getByTestId('crash-send').click()
  await expect.poll(() => reports.length).toBe(1)
  await crash(page, 'two')
  await expect.poll(() => reports.length).toBe(2)
  await expect(page.getByTestId('crash-card')).toBeHidden()
})
