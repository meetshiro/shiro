import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'

// Dictionaries, for spelling and synonyms, are downloaded on the writer's click, from Shiro's
// mirror and then jsDelivr. The specs never reach either: both answer here from the pinned
// packages and the thesauri the repository builds, and every request is recorded, so a spec can
// check what was asked for and when.
const MIRROR = 'https://dictionaries.meetshiro.com'
const JSDELIVR = 'https://cdn.jsdelivr.net/npm'
const UI = fileURLToPath(new URL('../../../packages/ui', import.meta.url))
const rootOf = (pkg: string) =>
  join(UI, pkg.startsWith('shiro-thesaurus-') ? 'thesauri' : 'node_modules', pkg)

export async function serveDictionaries(
  page: Page,
  opts: { mirror?: 'files' | 'down' } = {},
): Promise<string[]> {
  const asked: string[] = []
  for (const host of [MIRROR, JSDELIVR])
    await page.route(`${host}/**`, async (route) => {
      const url = route.request().url()
      asked.push(url)
      if (host === MIRROR && opts.mirror === 'down') return route.abort('connectionrefused')
      const m =
        /\/((?:@[a-z0-9-]+\/)?[a-z-]+)@[\d.-]+\/((?:index|wiktionnaire)\.(?:aff|dic|thesaurus))$/.exec(
          url,
        )
      if (!m) return route.fulfill({ status: 404 })
      await route.fulfill({
        body: readFileSync(join(rootOf(m[1]!), m[2]!)),
        headers: { 'access-control-allow-origin': '*' },
      })
    })
  return asked
}

/** From an open scene, downloads a dictionary in Settings, as a writer does once, and comes back. */
export async function downloadFromSettings(page: Page, id: string) {
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
  const back = page.url()
  await page.goto('/#/settings/editor')
  const row = page.getByTestId(`dictionary-${id}`)
  await row.getByRole('button', { name: /^Download/ }).click()
  await expect(row.getByRole('button', { name: 'Remove' })).toBeVisible({ timeout: 10000 })
  await page.goto(back)
}
