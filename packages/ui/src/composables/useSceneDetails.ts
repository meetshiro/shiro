import {
  detailsFor,
  fieldsOf,
  isBuiltinDetail,
  saveDetails,
  saveFields,
  detailOn,
  type DetailsLayout,
  type FieldChanges,
  type SceneFieldDef,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoardStore } from '../stores/board'
import { useWorkspaceStore } from '../stores/workspace'

/** Where each of Shiro's own details takes its name from, in the app's language. */
const BUILTIN_NAMES: Record<string, string> = {
  status: 'scene.status',
  label: 'scene.label',
  keywords: 'scene.keywords',
  inBook: 'scene.inBook',
  pov: 'scene.pov',
  cast: 'scene.castShort',
  mentioned: 'scene.mentionedShort',
  location: 'scene.location',
  storyTime: 'scene.storyTime',
  frame: 'scene.frame',
  sees: 'sees.label',
  words: 'scene.words',
  target: 'scene.target',
  format: 'scene.format',
}

/**
 * The project's scene fields and how the drawer lays out every detail (docs/fields): categories,
 * names, what is hidden and what cards leave out. Shared by Scene details, the fields editor and
 * the Board's Cards menu, so each writes the same way.
 */
export function useSceneDetails() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const board = useBoardStore()

  const fields = computed<SceneFieldDef[]>(() => {
    void workspace.version
    return workspace.vault ? fieldsOf(workspace.vault) : []
  })
  const layout = computed<DetailsLayout>(() => {
    void workspace.version
    const v = workspace.vault
    return detailsFor(
      v?.project ?? {},
      fields.value.map((f) => f.key),
      (d) => !v || detailOn(d, v.project, v.series),
    )
  })
  /** In a series, fields live in its series.json; a standalone book keeps them in project.json. */
  const inSeries = computed(() => {
    void workspace.version
    return !!workspace.series && !!workspace.vault?.series
  })

  /** A built-in's name in the app's language, before the writer renames it. */
  const builtinName = (id: string) => (BUILTIN_NAMES[id] ? t(BUILTIN_NAMES[id]) : id)
  /** A detail's name as the drawer shows it. */
  function nameOf(id: string): string {
    if (isBuiltinDetail(id)) return layout.value.names[id] ?? builtinName(id)
    const key = id.startsWith('field:') ? id.slice(6) : id
    return fields.value.find((f) => f.key === key)?.name ?? key
  }
  /** Shiro's own help for a built-in, in the app's language. */
  const builtinHelp = (id: string) => (isBuiltinDetail(id) ? t(`scene.help.${id}`) : '')
  /** What a detail is for, as its name's tooltip says it: Shiro's words for Shiro's, the writer's for theirs. */
  function helpOf(id: string): string {
    if (isBuiltinDetail(id)) return builtinHelp(id)
    const key = id.startsWith('field:') ? id.slice(6) : id
    return fields.value.find((f) => f.key === key)?.help ?? ''
  }
  const groupName = (g: { id: string; name?: string }) =>
    g.name ?? (['organise', 'story', 'writing'].includes(g.id) ? t(`scene.groups.${g.id}`) : g.id)

  const busy = ref(false)

  async function saveLayout(next: DetailsLayout) {
    const v = workspace.vault
    if (!v) return false
    await saveDetails(v, next)
    workspace.touch()
    return true
  }

  /** Writes the fields, and keeps the Board's filter in step with renamed or removed ones. */
  async function saveDefs(next: SceneFieldDef[], changes: FieldChanges = {}) {
    const v = workspace.vault
    if (!v) return 0
    const g = inSeries.value ? workspace.series : null
    const changed = await saveFields(v, next, changes, g ? { series: { fs: g.fs } } : {})
    if (g) workspace.seriesWritten()
    const f = board.filter.fields
    if (f) {
      for (const key of changes.removed ?? []) if (key in f) board.setField(key, undefined)
      for (const [key, moved] of Object.entries(changes.options ?? {})) {
        const any = board.filter.fields?.[key]?.any
        if (!any) continue
        const out = [
          ...new Set(any.flatMap((x) => (x in moved ? (moved[x] ? [moved[x]!] : []) : [x]))),
        ]
        board.setField(key, { ...board.filter.fields![key], any: out })
      }
    }
    if (changes.removed?.length || changes.options) board.collections = await v.readCollections()
    workspace.touch()
    return changed
  }

  return {
    fields,
    layout,
    inSeries,
    nameOf,
    builtinName,
    helpOf,
    builtinHelp,
    groupName,
    busy,
    saveLayout,
    saveDefs,
  }
}
