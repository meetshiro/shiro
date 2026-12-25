import { impliedPermissions, pluginContent } from '@shiro/ai'
import type { PluginManifest } from '@shiro/sdk'

type Translate = (key: string, named?: Record<string, unknown>, plural?: number) => string

/**
 * What a plugin brings and asks for, as the install dialogs show it (Settings › Plugins, and the
 * dialog for a plugin sent from outside Shiro in PluginSurface): one wording for both.
 */

/** "3 actions, 1 skill, a script": the layers with how many of each. */
export function layerCounts(m: PluginManifest, t: Translate): string[] {
  const out: string[] = []
  const n = (k: string, c: number) => c && out.push(t(`settings.plugins.count.${k}`, { n: c }, c))
  n('skills', m.skills?.length ?? 0)
  n('actions', m.actions?.length ?? 0)
  if (m.main) out.push(t('settings.plugins.count.script'))
  n('panels', m.contributes.panels?.length ?? 0)
  n('connectors', m.contributes.connectors?.length ?? 0)
  return out
}

/** What its actions may do by their kind, beyond its own permissions. */
export function impliedBeyond(m: PluginManifest, files: Record<string, string> | null): string[] {
  const own = files ? pluginContent({ manifest: m, files }).actions : []
  return impliedPermissions(own).filter((p) => !(m.permissions as string[]).includes(p))
}

/** Each permission in the writer's words; "nothing beyond its actions" when it asks for none. */
export function permissionLabels(list: readonly string[], t: Translate): string[] {
  return list.length
    ? list.map((p) => t(`settings.plugins.permissions.${p}`))
    : [t('settings.plugins.noPermission')]
}
