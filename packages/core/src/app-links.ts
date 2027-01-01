import { captureLink, type CaptureAsk } from './inbox'

/**
 * Links that open the app at a place, from outside it: iPhone search (Spotlight), Handoff from
 * another device, a notification, Siri and Shortcuts, a Control Center control. Each one is a
 * route of the app, in one of two spellings:
 *
 * - `shiro://open?to=<route>`, the app's own scheme;
 * - the web app's address of the route, `https://app.meetshiro.com/#<route>`: Handoff and
 *   Spotlight need a web address, and a Mac without the app opens it in Safari.
 *
 * `shiro://sprint?minutes=20` starts a sprint in the book last open, and `shiro://capture…` asks
 * the Inbox for a capture (`captureLink`).
 */

/** The web app, where a place's web address leads. */
export const WEB_APP = 'https://app.meetshiro.com'

export type AppLink =
  | { kind: 'capture'; ask: CaptureAsk }
  | { kind: 'place'; route: string }
  | { kind: 'sprint'; minutes?: number }

/** The routes a link may open: a book (any lens), the Inbox, Home, settings. Nothing else. */
const ROUTE =
  /^\/(?:p\/[\w-]+(?:\/[\w-]+)?(?:\/settings(?:\/[\w-]+)?)?|inbox|settings(?:\/[\w-]+)?)?(?:\?[^#\s]*)?$/

/** A route as a link may name it, or null when it is not one the app opens from outside. */
export function safeRoute(route: string): string | null {
  const r = route.trim()
  return r.length <= 2000 && ROUTE.test(r) ? r : null
}

/** The web app's address of a route: `https://app.meetshiro.com/#/p/…`. */
export function placeUrl(route: string, base = WEB_APP): string {
  return `${base.replace(/\/+$/, '')}/#${route.startsWith('/') ? route : `/${route}`}`
}

/** The app's own link to a route: `shiro://open?to=%2Fp%2F…`. */
export function openLink(route: string): string {
  return `shiro://open?to=${encodeURIComponent(route)}`
}

const SPRINT_MINUTES_MAX = 240

function query(q: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const pair of q.split('&')) {
    if (!pair) continue
    const eq = pair.indexOf('=')
    const name = eq < 0 ? pair : pair.slice(0, eq)
    const raw = eq < 0 ? '' : pair.slice(eq + 1)
    try {
      out.set(name, decodeURIComponent(raw.replace(/\+/g, ' ')))
    } catch {
      // A broken escape: the value is left out.
    }
  }
  return out
}

/**
 * What a link asks of the app, or null when it is none of Shiro's. `web` is the web app's origin
 * its addresses are read from (the production one, or a test server's).
 */
export function appLink(link: string, web = WEB_APP): AppLink | null {
  const text = link.trim()
  const ask = captureLink(text)
  if (ask) return { kind: 'capture', ask }
  const own = /^shiro:\/\/([^?#]*)\/?(?:\?([^#]*))?$/s.exec(text)
  if (own) {
    const place = own[1]!.replace(/\/+$/, '')
    const q = query(own[2] ?? '')
    if (place === 'open') {
      const route = safeRoute(q.get('to') ?? '')
      return route ? { kind: 'place', route } : null
    }
    if (place === 'sprint') {
      const m = Number(q.get('minutes'))
      return Number.isInteger(m) && m > 0 && m <= SPRINT_MINUTES_MAX
        ? { kind: 'sprint', minutes: m }
        : { kind: 'sprint' }
    }
    return null
  }
  const origin = web.replace(/\/+$/, '')
  if (!text.startsWith(`${origin}/`)) return null
  const hash = text.indexOf('#')
  const route = safeRoute(hash < 0 ? '/' : text.slice(hash + 1) || '/')
  return route ? { kind: 'place', route } : null
}
