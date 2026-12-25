import {
  adaptationOf,
  adaptedFrom,
  adaptedFromOf,
  adaptSourceChanged,
  isBookFormat,
  isScriptFormat,
  readFrom,
  type AdaptationLink,
  type BinderNode,
  type Closeness,
  type ProjectFile,
  type Vault,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, markRaw, nextTick, ref, shallowRef, watch } from 'vue'
import { useAiStore } from './ai'
import { useShiroStore } from './shiro'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'

/** What the writer chose to adapt: a scene, a chapter, or the whole book. */
export interface AdaptScope {
  kind: 'scene' | 'chapter' | 'book'
  id?: string
  title: string
}

/**
 * Prose to script in the app (docs/script, "Adapt"): the dialog that asks how close, then Ask Shiro
 * runs the adapt tool; and the link both ways between the novel and its script project, for the
 * scene drawer ("In the screenplay", "From … · source changed").
 */
export const useAdaptStore = defineStore('adapt', () => {
  const workspace = useWorkspaceStore()

  /** The scope the dialog is open on. */
  const asking = ref<AdaptScope | null>(null)

  const project = computed<ProjectFile | null>(() => {
    void workspace.version
    return workspace.vault?.project ?? null
  })
  /** The open novel's script project, once adapted. */
  const link = computed<AdaptationLink | null>(() =>
    project.value ? adaptationOf(project.value) : null,
  )
  /** The open script's novel. */
  const source = computed(() => (project.value ? adaptedFromOf(project.value) : null))

  /** Whether the open book can be adapted: prose, not itself a script, with a model to write. */
  const can = computed(() => {
    void workspace.version
    const v = workspace.vault
    if (!v || source.value || useAiStore().toolsOff) return false
    const f = (v.project as { format?: unknown }).format
    return !(isBookFormat(f) && isScriptFormat(f))
  })

  /** The other side of the link, opened read-only for the drawer. */
  const other = shallowRef<Vault | null>(null)
  /** Ticks when `other` is read again. */
  const otherVersion = ref(0)
  async function loadOther() {
    const id = link.value?.project ?? source.value?.project
    if (!id) {
      other.value = null
      return
    }
    const v = await workspace
      .scriptProjects()
      .open(id)
      .catch(() => null)
    if ((link.value?.project ?? source.value?.project) !== id) return
    other.value = v ? markRaw(v) : null
    otherVersion.value++
  }
  watch(
    () => [workspace.vault, link.value?.project, source.value?.project] as const,
    () => void loadOther(),
    { immediate: true },
  )

  /** Novel side: the script scenes adapted from each scene of the book. */
  const scripted = computed<Map<string, BinderNode[]>>(() => {
    void otherVersion.value
    const v = workspace.vault
    return v && other.value && link.value ? adaptedFrom(other.value, v.project.id) : new Map()
  })

  /** Script side: a script scene's source in the novel, and whether its prose changed since. */
  function sourceOf(sceneId: string): { node: BinderNode; changed: boolean } | null {
    void otherVersion.value
    void workspace.version
    const v = workspace.vault
    const n = v?.node(sceneId)
    const from = n ? readFrom(n.meta) : null
    if (!n || !from || !other.value || from.project !== other.value.project.id) return null
    const src = other.value.node(from.scene)
    if (!src) return null
    return { node: src, changed: adaptSourceChanged(n.meta, other.value.bodyOf(src.id)) }
  }

  /** The closeness the dialog starts on: the last one chosen for this book. */
  const lastCloseness = computed<Closeness>(() => link.value?.closeness ?? 'balanced')

  /**
   * Runs the adaptation in Ask Shiro: a new chat with the writer's ask (`text`, from the dialog),
   * which uses the adapt tool. The closeness is kept for the next run.
   */
  async function run(o: { closeness: Closeness; text: string }) {
    const v = workspace.vault
    if (!asking.value || !v) return
    asking.value = null
    if (link.value && link.value.closeness !== o.closeness)
      await v.saveProject({ adaptation: { ...link.value, closeness: o.closeness } } as never)
    const text = o.text
    const shiro = useShiroStore()
    shiro.startNew()
    useUiStore().shiroOpen = true
    await nextTick()
    await shiro.send(text)
    // With no model to answer, the ask waits in the box for one.
    if (shiro.notice === 'noModel' || shiro.notice === 'locked') shiro.setPrefill(text)
  }

  // A new script project, or one written to, reads again when the writer comes back.
  watch(
    () => workspace.externalChange,
    () => void loadOther(),
  )

  return {
    asking,
    link,
    source,
    can,
    other,
    scripted,
    sourceOf,
    lastCloseness,
    run,
    reload: loadOther,
  }
})
