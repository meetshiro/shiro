import { parseManifest, type PluginPackage } from '@shiro/sdk'
import { BUNDLED_PLUGINS } from './bundled'
import grammarMain from '../../../../examples/plugins/grammar/main.js?raw'
import grammarReadme from '../../../../examples/plugins/grammar/README.md?raw'
import grammarManifest from '../../../../examples/plugins/grammar/shiro-plugin.json?raw'

/**
 * Plugins that ship inside the app, so they work offline from the first launch: Grammar and
 * style (examples/plugins/grammar), and the ones in packages/ui/plugins, such as the Structure
 * board (docs/structures). They run like any other plugin, in their own worker and
 * within their permissions; the writer can turn them off, and a copy of the same id from the
 * library or the project takes their place.
 */
function bundled(manifest: string, files: Record<string, string>): PluginPackage {
  const r = parseManifest(JSON.parse(manifest))
  if (!r.ok) throw new Error(`A built-in plugin is broken: ${r.errors.join('; ')}`)
  return { manifest: r.manifest, files }
}

export const BUILTIN_PLUGINS: PluginPackage[] = [
  bundled(grammarManifest, { 'main.js': grammarMain, 'README.md': grammarReadme }),
  ...BUNDLED_PLUGINS,
]
