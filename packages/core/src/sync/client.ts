/**
 * Which app this is, said on every request to Shiro Cloud: `mac/1.2.0`, `ios/1.2.0`,
 * `web/20261110.0912+3f9c2a1` (a build time that sorts, then the commit). Shiro Cloud counts
 * writers by app and version with it. Agents and MCP clients send nothing.
 *
 * Set once when the app starts (`setClientTag`), read by everything that calls Shiro Cloud: the
 * API client (api.ts), hosted AI calls (packages/ai, cloud.ts) and the sync address.
 */
export const CLIENT_HEADER = 'x-shiro-client'
/** The same value on the sync address, as a query parameter. */
export const CLIENT_PARAM = 'client'

/**
 * What this app knows that an older one does not, said beside its name: `carnet`, Carnets
 * (docs/specs/2026-12-06-carnet.md). Shiro Cloud keeps a Carnet away from an app that names
 * itself without saying it knows them: such an app would read it as a novel. Sent even when the
 * app has no name (a dev build), on every request and on the sync address.
 */
export const KNOWS_HEADER = 'x-shiro-knows'
export const KNOWS_PARAM = 'knows'
export const KNOWS = ['carnet'] as const

const PLATFORM = /^[a-z]{2,12}$/
const VERSION = /^\d[\dA-Za-z.-]{0,31}$/
const BUILD = /^[\dA-Za-z.-]{1,40}$/

let tag: string | null = null

/**
 * Names this app for Shiro Cloud. A platform or a version that would not be read there (a dev
 * build's `0.0.0-dev+dirty tree`) leaves the app unnamed rather than misnamed; a build that does
 * not fit is left off. Returns the tag, or null.
 */
export function setClientTag(platform: string, version: string, build?: string): string | null {
  tag =
    PLATFORM.test(platform) && VERSION.test(version)
      ? `${platform}/${version}${build && BUILD.test(build) ? `+${build}` : ''}`
      : null
  return tag
}

export const clientTag = () => tag

/** The headers to add to a request to Shiro Cloud: the app's name once it has one, what it knows. */
export const clientHeaders = (): Record<string, string> => ({
  ...(tag ? { [CLIENT_HEADER]: tag } : {}),
  [KNOWS_HEADER]: KNOWS.join(','),
})

/** A sync address with this app's name on it, when it has one, and what it knows. */
export function withClient(url: string): string {
  const params = [
    ...(tag ? [`${CLIENT_PARAM}=${encodeURIComponent(tag)}`] : []),
    `${KNOWS_PARAM}=${encodeURIComponent(KNOWS.join(','))}`,
  ]
  return `${url}${url.includes('?') ? '&' : '?'}${params.join('&')}`
}

/**
 * Whether an app knows `what`, from what it sent (`x-shiro-knows`, or `knows` on the sync
 * address) and its name. An app that names itself without saying does not; a caller with no name
 * at all (an agent, an MCP client: their API is versioned on its own) is served as one that does.
 */
export function clientKnows(
  what: (typeof KNOWS)[number],
  sent: { knows?: string | null; client?: string | null },
): boolean {
  if (sent.knows?.split(',').some((k) => k.trim() === what)) return true
  return !sent.client?.trim()
}

/**
 * Orders two versions part by part, numbers as numbers: `1.10.0` is after `1.9.3`, and the web's
 * build time `20261110.0912` is after `20261109.2359`. A missing part counts as 0.
 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.')
  const pb = b.split('.')
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = Number.parseInt(pa[i] ?? '0', 10) || 0
    const y = Number.parseInt(pb[i] ?? '0', 10) || 0
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}
