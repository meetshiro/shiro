import { expect, test } from '@playwright/test'

// The desktop app makes no call to a Shiro host or any third party on its own: fonts and
// scripts are bundled, and nothing phones home. This fails on any request leaving localhost,
// the skills library and the gallery page included.
test('browsing the app makes no request outside the app itself', async ({ page }) => {
  // With the writer's reminders on and a weekly rhythm: they stay on the device too.
  await page.addInitScript(() => {
    localStorage.setItem(
      'shiro.rhythm',
      JSON.stringify({ rhythm: { mode: 'weekly', perWeek: 3, forgive: true } }),
    )
    localStorage.setItem(
      'shiro.reminders',
      JSON.stringify({ prefs: { writingTime: true, days: [1, 3, 5], hour: '00:00' } }),
    )
  })
  const outside: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    // data: and blob: URLs are read from the page's own memory (the plugin sandbox's script).
    if (
      !['localhost', '127.0.0.1'].includes(url.hostname) &&
      !['data:', 'blob:'].includes(url.protocol)
    )
      outside.push(r.url())
  })
  for (const path of [
    '/#/',
    '/#/p/sample/write',
    '/#/p/sample/board',
    '/#/p/sample/world',
    '/#/p/sample/publish',
    '/#/settings/appearance',
    '/#/settings/rhythm',
    '/#/settings/notifications',
    '/#/settings/progress',
    // Skills work without an account; the gallery asks to sign in instead of calling Shiro.
    '/#/settings/skills',
    '/#/settings/skills?view=gallery',
    // Decks are read only for a signed-in writer: signed out, these pages ask nothing of Cloud.
    '/#/decks/add',
    '/#/decks/story',
  ]) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
  }
  expect(outside).toEqual([])
})

// Extras (decision D11): signed out, it lists what is on this device. Not a request leaves the app,
// on Home or in a local project, until the writer clicks "See what's online"; then the public
// catalogue is read, and nothing else.
test('Extras asks Shiro Cloud nothing until the writer asks to see what is online', async ({
  page,
}) => {
  // Ten pages, each waited on until the network is idle.
  test.setTimeout(60_000)
  const outside: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (
      !['localhost', '127.0.0.1'].includes(url.hostname) &&
      !['data:', 'blob:'].includes(url.protocol)
    )
      outside.push(url.pathname)
  })
  await page.route('https://api.meetshiro.com/**', (route) => route.fulfill({ json: [] }))
  for (const path of [
    '/#/?extras=discover',
    '/#/?extras=nooks',
    '/#/?extras=languages',
    '/#/p/sample/write?extras=discover',
    '/#/p/sample/write?extras=templates',
    '/#/p/sample/publish?extras=styles',
    '/#/p/sample/write?extras=tools',
    '/#/p/sample/write?extras=ai',
  ]) {
    await page.goto(path)
    await expect(page.getByTestId('extras')).toBeVisible()
    await page.waitForLoadState('networkidle')
  }
  // The focus panel's More nooks and the plugins page lead here too, still asking nothing.
  await page.goto('/#/settings/plugins?view=gallery')
  await expect(page.getByTestId('extras')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(outside).toEqual([])

  await page.evaluate(() => { const w = window as any; w.L = []; const t = () => Math.round(performance.now()); for (const k of ['mousedown','mouseup','click','pointerdown','pointerup','scroll','resize']) addEventListener(k, (e: any) => w.L.push([t(), k, e.target?.className?.slice?.(0, 60), e.clientX, e.clientY, document.querySelector('[data-testid=extras-see-online]')?.getBoundingClientRect().top, e.defaultPrevented]), true) })
  await page.getByTestId('extras-see-online').click()
  await page.getByTestId('extras-online-row').waitFor({ state: 'detached', timeout: 6000 }).catch(async () => { throw new Error('LOST ' + JSON.stringify(await page.evaluate(() => (window as any).L))) })
  await page.waitForLoadState('networkidle')
  // The public catalogue: listings, and what Shiro sells once with its prices.
  // The gallery is read once per shelf (skills and plugins, nooks, styles).
  expect([...new Set(outside)].sort()).toEqual(['/v1/public/catalogue', '/v1/public/gallery'])
})
