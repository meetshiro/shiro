import type { PassDef } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePluginsStore } from '../stores/plugins'
import { useWorkspaceStore } from '../stores/workspace'

export interface PluginPass {
  key: string
  plugin: string
  def: Omit<PassDef, 'id' | 'state'> & { id: string }
  after?: string
}

/** The passes the plugins on in this project bring, in the writer's language, and the project's. */
export function usePassChoices() {
  const { locale } = useI18n()
  const plugins = usePluginsStore()
  const workspace = useWorkspaceStore()
  const pluginPasses = computed<PluginPass[]>(() =>
    plugins.active.flatMap((p) =>
      (p.manifest.contributes.passes ?? []).map((x) => {
        const fr = locale.value === 'fr'
        return {
          key: `plugin:${p.manifest.id}/${x.id}`,
          plugin: fr && p.manifest.nameFr ? p.manifest.nameFr : p.manifest.name,
          after: x.after,
          def: {
            id: x.id,
            name: fr && x.titleFr ? x.titleFr : x.title,
            color: x.color,
            checklist: [...(fr && x.checklistFr ? x.checklistFr : x.checklist)],
            scope: { kind: 'all' as const },
            from: `plugin:${p.manifest.id}/${x.id}`,
            plugins: [p.manifest.id],
            ...(x.sentenceLevel ? { sentenceLevel: true } : {}),
          },
        }
      }),
    ),
  )
  const lang = computed(() => workspace.vault?.project.language ?? 'en')
  return { pluginPasses, lang }
}
