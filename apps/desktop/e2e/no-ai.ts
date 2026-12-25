import { expect, test as base, type Page } from '@playwright/test'

// Rule 0 of docs/templates/README.md, “Rules”: every template function works with the AI off,
// offline and signed out. A spec that imports `test` from here runs each test with the AI off
// (`shiro.ai`) and no network: a request leaving the app is aborted, and the test fails at its end,
// naming it, as privacy.spec.ts does for the whole app. A route the spec sets itself (a shared
// link's API, faked) answers before this one, so only what nothing answered counts.

/** Whether a request stays in the app: its own server, or the page's own memory. */
export const inApp = (url: URL) =>
  ['localhost', '127.0.0.1'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol)

/** Turns the AI off before the app reads its settings, and keeps it off through a spec's seed. */
export async function aiOff(page: Page) {
  await page.addInitScript(() => {
    const off = () => localStorage.setItem('shiro.ai', JSON.stringify({ off: true }))
    // A spec's seed clears localStorage once, after this script: the AI stays off through it.
    const clear = Storage.prototype.clear
    Storage.prototype.clear = function (this: Storage) {
      clear.call(this)
      if (this === localStorage) off()
    }
    off()
  })
}

export const test = base.extend<{ noAi: void }>({
  noAi: [
    async ({ page }, use) => {
      const outside: string[] = []
      await page.route(
        (url) => !inApp(url),
        (route) => {
          outside.push(route.request().url())
          return route.abort()
        },
      )
      await aiOff(page)
      await use()
      expect(outside, 'requests that left the app, with the AI off and no network').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
