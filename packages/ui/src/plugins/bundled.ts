import { parseManifest, withLocales, type PluginPackage } from '@shiro/sdk'

/**
 * Plugins that ship with Shiro, from packages/ui/plugins/<name>/: the Structure board
 * (docs/structures). They are always installed and on unless the writer turns them off; they never
 * join the Cloud library and cannot be removed.
 */
const files = import.meta.glob('../../plugins/*/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

function packages(): PluginPackage[] {
  const byFolder = new Map<string, Record<string, string>>()
  for (const [path, text] of Object.entries(files)) {
    const m = /\/plugins\/([^/]+)\/(.+)$/.exec(path)
    if (!m) continue
    const pkg = byFolder.get(m[1]!) ?? {}
    pkg[m[2]!] = text
    byFolder.set(m[1]!, pkg)
  }
  const out: PluginPackage[] = []
  for (const pkg of byFolder.values()) {
    const raw = pkg['shiro-plugin.json']
    if (!raw) continue
    const r = parseManifest(JSON.parse(raw))
    if (!r.ok) throw new Error(`A bundled plugin's manifest is wrong: ${r.errors.join('; ')}`)
    const rest = Object.fromEntries(Object.entries(pkg).filter(([f]) => f !== 'shiro-plugin.json'))
    out.push(withLocales({ manifest: r.manifest, files: rest }))
  }
  return out
}

export const BUNDLED_PLUGINS: PluginPackage[] = packages()
