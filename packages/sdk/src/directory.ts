import {
  checkPackage,
  manifestFiles,
  panelAssets,
  parseManifest,
  withLocales,
  type PluginManifest,
  type PluginPackage,
} from './manifest'
import { PLUGIN_RUNTIME } from './runtime'

/**
 * Installing a plugin from a link (plugins spec section 10.2): its manifest, checked, then every
 * file it names beside it. Plugins from the gallery come as packages from Shiro Cloud instead.
 */

/** Plugin scripts above this size are refused. */
export const MAX_PLUGIN_BYTES = 1_000_000

const https = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v)

/**
 * Downloads a plugin package: the manifest, then each file it names, relative to it.
 * `expectId` guards against a link that points at another plugin's manifest.
 */
export async function loadPackage(
  manifestUrl: string,
  doFetch: typeof fetch = fetch,
  expectId?: string,
): Promise<PluginPackage> {
  if (!https(manifestUrl)) throw new Error('Plugins install over https only')
  const res = await doFetch(manifestUrl)
  if (!res.ok) throw new Error(`The manifest could not be read (${res.status})`)
  const parsed = parseManifest(await res.json())
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  if (expectId && parsed.manifest.id !== expectId)
    throw new Error('The manifest is for another plugin')
  const files: Record<string, string> = {}
  const get = async (f: string) => {
    const url = new URL(f, manifestUrl)
    if (url.protocol !== 'https:') throw new Error('Plugins install over https only')
    const r = await doFetch(url.toString())
    if (!r.ok) throw new Error(`${f} could not be read (${r.status})`)
    files[f] = await r.text()
  }
  for (const f of manifestFiles(parsed.manifest)) await get(f)
  // An HTML panel's own scripts and stylesheets come with it.
  for (const p of parsed.manifest.contributes.panels ?? [])
    if (p.html)
      for (const f of panelAssets(files[p.html] ?? '', p.html))
        if (!(f in files) && /\.(js|css|svg|json)$/i.test(f)) await get(f)
  // Optional files: the README for the listing, the French strings.
  for (const f of ['README.md', 'locales/fr.json', 'CHANGELOG.md'])
    await get(f).catch(() => undefined)
  const pkg = withLocales({ manifest: parsed.manifest, files })
  if (parsed.manifest.main && (files[parsed.manifest.main]?.length ?? 0) > MAX_PLUGIN_BYTES)
    throw new Error('The plugin is too large')
  const problems = checkPackage(pkg)
  if (problems.length) throw new Error(problems.join('\n'))
  return pkg
}

/** The script of a package that has one. */
export const scriptOf = (p: PluginPackage) =>
  p.manifest.main ? p.files[p.manifest.main] : undefined

export type { PluginManifest }

/** What a plugin must not reach on its own: the network, storage shared with Shiro, more workers. */
const BLOCKED = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'WebSocketStream',
  'WebTransport',
  'EventSource',
  'importScripts',
  'Worker',
  'SharedWorker',
  'BroadcastChannel',
  'indexedDB',
  'caches',
  // A font is loaded from an address: one more way to ask a server for something.
  'FontFace',
  'fonts',
]

/** The same, on `navigator`: storage and locks shared with Shiro's page, and its senders. */
const BLOCKED_NAVIGATOR = ['storage', 'locks', 'serviceWorker', 'sendBeacon']

/**
 * The script a plugin runs as: a dedicated worker, apart from Shiro's page and storage, with the
 * network taken away before the plugin's code starts, so it reaches the network only through
 * Shiro's `fetch`, within the manifest's hosts. The plugin talks to Shiro with `postMessage`.
 * `import()` is part of the language and cannot be taken away here: where the app has a content
 * security policy (desktop), that stops it loading remote scripts; the automatic check refuses it.
 */
export function sandboxScript(code: string): string {
  return [
    '"use strict";',
    ';(() => {',
    '  const take = (from, names) => { for (const k of names) {',
    '    for (let o = from; o; o = Object.getPrototypeOf(o)) {',
    '      try { if (Object.getOwnPropertyDescriptor(o, k)) delete o[k] } catch {}',
    '    }',
    '    try { Object.defineProperty(from, k, { value: undefined, writable: false, configurable: false }) } catch {}',
    '  } };',
    `  take(self, ${JSON.stringify(BLOCKED)});`,
    `  if (typeof navigator === "object" && navigator) take(navigator, ${JSON.stringify(BLOCKED_NAVIGATOR)});`,
    '})();',
    // definePlugin as a global: a plugin need not bundle the SDK.
    PLUGIN_RUNTIME,
    code,
  ].join('\n')
}
