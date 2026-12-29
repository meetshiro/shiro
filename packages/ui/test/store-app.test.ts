import { describe, expect, it, vi } from 'vitest'
import start from '../src/index.ts?raw'
import { LEGAL_PAGES } from '../src/legal'
import { HELP_PAGES, helpUrl } from '../src/onboarding/help'
import { fromStoreApp, markSitePages } from '../src/storeApp'
import { indexUrl, postUrl } from '../src/whatsNew/fresh'
import { PRODUCT_UPDATES } from '../src/whatsNew/updates'

// The website's pages opened from a phone app of a store: each address says where it comes from,
// and the site then shows no link to buy (apps/site/test/store-app.test.ts).

const LANGS = ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const

describe('a page of the website opened from a store app', () => {
  it('is marked, whichever page the app links to, in every language', () => {
    for (const lang of LANGS)
      for (const url of [
        helpUrl(lang),
        ...HELP_PAGES.map((p) => helpUrl(lang, p)),
        LEGAL_PAGES[lang].terms,
        LEGAL_PAGES[lang].privacy,
        indexUrl(lang),
        postUrl(PRODUCT_UPDATES[0]!, lang),
      ])
        expect(fromStoreApp(url)).toBe(`${url}?from=store-app`)
    expect(fromStoreApp('https://meetshiro.com/help/?q=1#top')).toBe(
      'https://meetshiro.com/help/?q=1&from=store-app#top',
    )
  })

  it('leaves every other address alone', () => {
    for (const url of [
      'https://app.meetshiro.com/#/settings/profile',
      'https://api.meetshiro.com/v1/auth/apple',
      'https://apps.apple.com/account/subscriptions',
      'https://notmeetshiro.com/help/',
      'mailto:hello@meetshiro.com',
      'not an address',
    ])
      expect(fromStoreApp(url)).toBe(url)
  })

  it('is marked by the app itself, so no screen has to remember it, and only in a store app', () => {
    const open = vi.fn()
    const backend = { openExternal: open }
    markSitePages(backend)
    backend.openExternal(LEGAL_PAGES.en.terms)
    expect(open).toHaveBeenCalledWith('https://meetshiro.com/terms/?from=store-app')
    // An app with no browser of its own to open is left as it is.
    const none = {}
    markSitePages(none)
    expect(none).toEqual({})
    // Before anything is mounted, for the whole app.
    expect(start).toMatch(
      /if \(backend\.store\) markSitePages\(backend\)\s+app\.provide\(BackendKey/,
    )
  })
})
