import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { openScene, PROJECT, TestSync, type Writer } from './sync'

// Offline on a phone (the picks of 2026-12-29): a cloud book not on this device fades on Home
// and says it needs a connection; the sync dot says what waits and since when; Settings › Offline
// lists the books on this device and the ones to download.

const QUENTIN: Writer = { id: 'u1', name: 'Quentin', email: 'q@example.com', role: 'owner' }
const FAR = { id: 'p2', title: 'Far Shore' }
const SHOTS = process.env.SHOTS
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return
  // The sheets and You slide in.
  await page.waitForTimeout(700)
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

test('offline on a phone: Home, the sync dot and Settings › Offline', async ({ browser }) => {
  test.setTimeout(60_000)
  const sync = new TestSync()
  const scene = await sync.seed('The ferry left at six.\n')
  const { context, page } = await sync.open(browser, QUENTIN, { ai: { off: true } })
  await page.addInitScript(() => {
    const w = window as unknown as { __shiroOpensOffline: boolean; __shiroNoProjects: boolean }
    w.__shiroOpensOffline = true
    w.__shiroNoProjects = true
  })
  // A second book, written elsewhere and never opened on this device.
  await page.route(/api\.meetshiro\.com\/v1\/projects(\?.*)?$/, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({
          headers: CORS,
          json: [PROJECT, FAR].map((p, i) => ({
            ...p,
            type: 'novel',
            language: 'en',
            words: 10 + i * 4000,
            size: 1000,
            updatedAt: '2026-12-28T09:00:00Z',
            role: 'owner',
          })),
        }),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  // Home and Settings › Offline once while online: the preview serves the app's files, which a
  // phone app carries inside it.
  await page.goto('/#/')
  await page.reload()
  await expect(page.locator(`[data-project="${FAR.id}"]`)).toBeVisible()
  await page.goto('/#/settings/offline')
  await expect(page.getByTestId('offline-books')).toBeVisible()
  await page.goto('/#/')
  await expect(page.locator(`[data-project="${FAR.id}"]`)).toBeVisible()
  const text = await openScene(page, scene.id)

  // Offline, the writer goes on: the dot turns to a cloud, and the sheet says what waits.
  await context.setOffline(true)
  await text.focus()
  await page.keyboard.press('End')
  await page.keyboard.type(' The gulls followed it out.')
  const dot = page.getByTestId('sync-dot')
  await expect(dot).toHaveAttribute('data-state', 'offline', { timeout: 10000 })
  await shot(page, '1-writing-offline')
  await dot.click()
  await expect(page.getByTestId('sync-waiting')).toContainText('1 scene', { timeout: 10000 })
  await shot(page, '2-sync-sheet')
  await page.keyboard.press('Escape')

  // Home: the book not on this device fades, and a tap says why it does not open.
  await page.goto('/#/')
  // One word in the header (pick 1B); a tap gives the reason and the count (2A).
  await expect(page.getByTestId('offline-chip')).toHaveText('Offline')
  await expect(page.getByTestId('far-meta')).toHaveCount(1)
  await shot(page, '3-home-offline')
  await page.getByTestId('offline-chip').click()
  await expect(page.getByTestId('offline-card')).toContainText('1 book on this device')
  await expect(page.getByTestId('offline-card')).toContainText('No connection')
  await shot(page, '3b-home-offline-card')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('offline-card')).toBeHidden()
  await page.locator(`[data-project="${FAR.id}"]`).click()
  await expect(page.getByTestId('far-note')).toBeVisible()
  await shot(page, '4-home-far-tap')

  // Back online: sent, and the dot fills.
  await context.setOffline(false)
  await openScene(page, scene.id)
  await expect(page.getByTestId('sync-dot')).toHaveAttribute('data-state', 'sent', {
    timeout: 15000,
  })
  await page.getByTestId('sync-dot').click()
  await expect(page.getByTestId('sync-last-sent')).not.toHaveText('Not yet', { timeout: 15000 })
  await shot(page, '5-sync-sent')
  await page.keyboard.press('Escape')

  // Settings › Offline.
  await page.goto('/#/settings/offline')
  await expect(page.getByTestId('offline-books')).toContainText('Far Shore')
  await shot(page, '6-settings-offline')
  await context.close()
})

test('pull down from the top of Home to refresh it', async ({ browser }) => {
  test.setTimeout(60_000)
  const sync = new TestSync()
  await sync.seed('The ferry left at six.\n')
  const { context, page } = await sync.open(browser, QUENTIN, { ai: { off: true } })
  let lists = 0
  await page.route(/api\.meetshiro\.com\/v1\/projects(\?.*)?$/, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    lists++
    return route.fallback()
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/')
  await expect(page.locator(`[data-project="${PROJECT.id}"]`)).toBeVisible()
  const before = lists
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const at = (y: number) => [{ x: 195, y }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(200) })
  for (let y = 210; y <= 400; y += 20)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y) })
  await expect(page.getByTestId('home-pull')).toBeVisible()
  await shot(page, '7-home-pull')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.getByTestId('home-pull')).toHaveClass(/spinning/)
  await shot(page, '8-home-refreshing')
  await expect(page.getByTestId('home-pull')).toBeHidden()
  expect(lists).toBeGreaterThan(before)
  await context.close()
})
