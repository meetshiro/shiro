import type { WebResult } from './agent/tools'
import { isPrivateHost } from './files'

/**
 * Web search for local and other models through the writer's Brave Search key. Claude keys use
 * Claude's own search instead (the Anthropic adapter adds it). Runs only when the writer asks.
 */
export async function braveSearch(
  query: string,
  key: string,
  f: typeof fetch = fetch,
): Promise<WebResult[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=8`
  const res = await f(url, { headers: { Accept: 'application/json', 'X-Subscription-Token': key } })
  if (!res.ok) throw new Error(`Brave Search: ${res.status}`)
  const body = (await res.json()) as {
    web?: { results?: { title: string; url: string; description?: string }[] }
  }
  return (body.web?.results ?? []).map((r) => ({
    title: r.title,
    url: r.url,
    snippet: stripTags(r.description ?? ''),
  }))
}

/** A page is read for at most this long: a server that never answers must not hold the turn. */
export const PAGE_TIMEOUT_MS = 20_000
/** And for at most this much, so an endless answer cannot fill memory. */
export const PAGE_MAX_BYTES = 2 * 1024 * 1024

/**
 * Whether an address is a page on the public web. The model picks what to fetch, and text it read
 * can tell it what to pick: an address on this machine or the local network is never one.
 */
function isPublicPage(raw: string): boolean {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return false
  }
  return /^https?:$/.test(u.protocol) && !u.username && !u.password && !isPrivateHost(u.hostname)
}

/** A page as plain text, without following its links. */
export async function fetchPageText(url: string, f: typeof fetch = fetch): Promise<string> {
  const refused = 'Only public web addresses can be fetched.'
  if (!isPublicPage(url)) throw new Error(refused)
  const res = await f(url, { redirect: 'follow', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) })
  // A public address can send the request on to a private one: that answer stays unread.
  if (res.url && !isPublicPage(res.url)) {
    await res.body?.cancel().catch(() => undefined)
    throw new Error(refused)
  }
  if (!res.ok) throw new Error(`${res.status}`)
  return htmlToText(await textUpTo(res, PAGE_MAX_BYTES))
}

/** The start of a response as text, read no further than `max` bytes. */
async function textUpTo(res: Response, max: number): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return (await res.text()).slice(0, max)
  const decoder = new TextDecoder()
  let out = ''
  let read = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const part = value.subarray(0, max - read)
    read += part.length
    out += decoder.decode(part, { stream: true })
    if (read >= max) {
      await reader.cancel().catch(() => undefined)
      break
    }
  }
  return out + decoder.decode()
}

export function stripTags(s: string): string {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

export function htmlToText(html: string): string {
  return stripTags(
    html
      .replace(/<(script|style|nav|footer|header|noscript)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|h\d|li|tr)>/gi, '\n\n')
      .replace(/<br\s*\/?>/gi, '\n'),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
}
