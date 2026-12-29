// A page of meetshiro.com opened from an app that sells nothing itself (Backend.store: the iPhone,
// iPad and Android apps). The stores do not let such an app lead to a page that sells, so the
// address says where it was opened from, and the site then shows the page without its menus, its
// Pricing links and its buttons to the web app (apps/site, lib/storeApp.ts, which reads the same
// two words from here). No Vue here: the site imports it.

import type { Backend } from './backend/types'

/** What the address carries: `?from=store-app`. */
export const STORE_MARK = { param: 'from', value: 'store-app' } as const

/** The address to open from a store app: a page of the website is marked, any other is as given. */
export function fromStoreApp(url: string): string {
  let to: URL
  try {
    to = new URL(url)
  } catch {
    return url
  }
  if (to.protocol !== 'https:' || !/^(www\.)?meetshiro\.com$/.test(to.hostname)) return url
  to.searchParams.set(STORE_MARK.param, STORE_MARK.value)
  return to.href
}

/** Every page a store app opens outside itself goes through `fromStoreApp`, whoever asks for it. */
export function markSitePages(backend: Pick<Backend, 'openExternal'>) {
  const open = backend.openExternal?.bind(backend)
  if (open) backend.openExternal = (url) => open(fromStoreApp(url))
}
