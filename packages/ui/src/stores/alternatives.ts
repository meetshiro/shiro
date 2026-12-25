import { healScenes } from '../composables/restoreImages'
import {
  ALTERNATIVES_DIR,
  createAlternative,
  deleteAlternative,
  findAlternative,
  listAlternatives,
  readAlternative,
  scenesWithAlternatives,
  settleAlternative,
  updateAlternative,
  useAlternative,
  type Alternative,
  type CreateAlternativeOptions,
  type UpdateAlternativeOptions,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { saveEverything } from '../composables/saving'
import { useWorkspaceStore } from './workspace'

/**
 * Scene alternatives in the open project (docs/alternatives/README.md): each scene's list, which
 * one the writer has open, and the actions on them. Opening one never puts it in the book; only
 * `use` does. Every action saves the text waiting in this window first, and says when a scene's
 * text was replaced (`replaced`), so the open editor reads it again.
 */
export const useAlternativesStore = defineStore('alternatives', () => {
  const workspace = useWorkspaceStore()
  /** Scene id to its alternatives, for scenes that have some. */
  const lists = ref<Record<string, Alternative[]>>({})
  /** Scene id to the parked alternative open in Write; absent: the one in the book. */
  const opened = ref<Record<string, string>>({})
  /** Ticks when a scene's text was replaced by an action here: the scene's id. */
  const replaced = ref<{ scene: string; n: number } | null>(null)
  /** Ticks when a parked alternative's text changed outside its editor (Shiro, an agent). */
  const textChanged = ref(0)
  /** Write is asked to compare two alternatives, or to open one beside the text. */
  const request = ref<{
    kind: 'compare' | 'beside'
    scene: string
    alternative: string
    n: number
  } | null>(null)
  /** Ticks when the scene menu asks the panel for a new alternative. */
  const asked = ref(0)
  function askNew() {
    asked.value++
  }
  function ask(kind: 'compare' | 'beside', scene: string, alternative: string) {
    request.value = { kind, scene, alternative, n: (request.value?.n ?? 0) + 1 }
  }
  let loading: Promise<void> | null = null

  async function loadAll() {
    const v = workspace.vault
    if (!v) {
      lists.value = {}
      return
    }
    const next: Record<string, Alternative[]> = {}
    for (const id of await scenesWithAlternatives(v)) next[id] = await listAlternatives(v, id)
    if (workspace.vault !== v) return
    lists.value = next
    // An alternative open in Write that is gone, or now in the book, is no longer open.
    for (const [scene, alt] of Object.entries(opened.value)) {
      const a = findAlternative(next[scene] ?? [], alt)
      if (!a || a.inBook) delete opened.value[scene]
    }
  }
  function load() {
    loading = loadAll().finally(() => (loading = null))
    return loading
  }
  watch(
    () => [workspace.vault, workspace.externalChange] as const,
    (now, before) => {
      if (now[0] !== before?.[0]) opened.value = {}
      void load()
    },
    { immediate: true },
  )

  // Alternatives made, changed, put in the book or deleted from elsewhere: an agent on Shiro
  // Cloud, a co-author, the writer's other device, a tool writing the folder. Such a change is
  // often files under `.shiro/alternatives/` alone (a take made beside the text in the book), and
  // those reload nothing else: `externalChange` is for the book's own files, and a cloud book's
  // changes never tick it. The lists are read again from the change itself, so a take an agent
  // makes shows in the drawer as it lands, without reopening the book.
  let unbus: (() => void) | null = null
  let outside = new Set<string>()
  let outsideTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => workspace.vault,
    (v) => {
      unbus?.()
      clearTimeout(outsideTimer)
      outside = new Set()
      unbus = v
        ? v.changes.on((c) => {
            for (const f of c.files) {
              if (!f.startsWith(`${ALTERNATIVES_DIR}/`)) continue
              const dir = f.slice(ALTERNATIVES_DIR.length + 1).split('/')[0]
              if (!dir) continue
              try {
                outside.add(decodeURIComponent(dir))
              } catch {
                /* not a scene's folder */
              }
            }
            if (!outside.size) return
            // One reading for a burst: a take is several files (its text, its authorship).
            clearTimeout(outsideTimer)
            outsideTimer = setTimeout(() => {
              const scenes = [...outside]
              outside = new Set()
              void (async () => {
                // A full reading in flight (the book just opened) would put its older lists back.
                await loading
                if (workspace.vault !== v) return
                for (const scene of scenes) if (v.node(scene)) await refresh(scene)
                // A parked take's text may be what changed: where one is open, it reads again.
                textChanged.value++
              })()
            }, 120)
          })
        : null
    },
    { immediate: true },
  )

  async function refresh(scene: string) {
    const v = workspace.vault
    if (!v) return
    const list = await listAlternatives(v, scene)
    const next = { ...lists.value }
    if (list.length) next[scene] = list
    else delete next[scene]
    lists.value = next
    const open = opened.value[scene]
    if (open && !list.some((a) => a.id === open && !a.inBook)) delete opened.value[scene]
  }

  const listFor = (scene: string | null | undefined): Alternative[] =>
    (scene && lists.value[scene]) || []
  const inBook = (scene: string | null | undefined) => listFor(scene).find((a) => a.inBook) ?? null
  /** The parked alternative open in Write for this scene, if any. */
  function openFor(scene: string | null | undefined): Alternative | null {
    if (!scene) return null
    const id = opened.value[scene]
    const a = id ? listFor(scene).find((x) => x.id === id) : undefined
    return a && !a.inBook ? a : null
  }

  /** Opens one in Write (the one in the book with null). Saves the text open now first. */
  async function open(scene: string, alt: string | null) {
    await saveEverything()
    const a = alt ? findAlternative(listFor(scene), alt) : null
    const next = { ...opened.value }
    if (a && !a.inBook) next[scene] = a.id
    else delete next[scene]
    opened.value = next
  }

  function changedText(scene: string) {
    replaced.value = { scene, n: (replaced.value?.n ?? 0) + 1 }
    workspace.touch()
  }

  async function create(scene: string, opts: CreateAlternativeOptions, openIt = true) {
    const v = workspace.vault
    if (!v) throw new Error('No project open')
    await saveEverything()
    const made = await createAlternative(v, scene, opts)
    await refresh(made.scene)
    workspace.touch()
    if (openIt) await open(made.scene, made.id)
    return made
  }

  async function update(scene: string, alt: string, patch: UpdateAlternativeOptions) {
    const v = workspace.vault
    if (!v) return
    await saveEverything()
    const before = inBook(scene)
    await updateAlternative(v, scene, alt, patch)
    await refresh(scene)
    // The one in the book carries the scene's POV and synopsis.
    if (before?.id === alt) workspace.touch()
  }

  /**
   * Puts an alternative in the book. Says its words and those of the text it replaced, counted
   * once both are saved: the list from before may predate the last words typed in either.
   */
  async function use(scene: string, alt: string) {
    const v = workspace.vault
    if (!v) return null
    await saveEverything()
    const out = inBook(scene)?.id
    const a = await useAlternative(v, scene, alt)
    // The alternative's images come back with its text (never lose a file, C4).
    await healScenes([scene])
    delete opened.value[scene]
    await refresh(scene)
    changedText(scene)
    const was = listFor(scene).find((x) => x.id === out)?.words ?? 0
    return { ...a, was }
  }

  async function remove(scene: string, alt: string) {
    const v = workspace.vault
    if (!v) return
    await saveEverything()
    await deleteAlternative(v, scene, alt)
    if (opened.value[scene] === alt) delete opened.value[scene]
    await refresh(scene)
    workspace.touch()
  }

  async function settle(
    scene: string,
    alt: string,
    opts: { keep: boolean; snapshotName: (name: string) => string },
  ) {
    const v = workspace.vault
    if (!v) return { kept: 0 }
    await saveEverything()
    const was = inBook(scene)?.id
    const r = await settleAlternative(v, scene, alt, opts)
    delete opened.value[scene]
    await refresh(scene)
    if (was !== alt) changedText(scene)
    else workspace.touch()
    return r
  }

  async function read(scene: string, alt: string) {
    const v = workspace.vault
    if (!v) return ''
    return readAlternative(v, scene, alt)
  }

  /**
   * After Shiro, an agent or an undo changed alternatives: read them again. Where another one is
   * in the book now, the scene's text was replaced.
   */
  async function changed(scene?: string) {
    const before = { ...lists.value }
    if (scene) await refresh(scene)
    else await load()
    for (const id of scene ? [scene] : Object.keys({ ...before, ...lists.value })) {
      const was = (before[id] ?? []).find((a) => a.inBook)?.id
      const now = inBook(id)?.id
      if (was !== now) changedText(id)
    }
    textChanged.value++
  }

  return {
    lists,
    opened,
    replaced,
    textChanged,
    request,
    ask,
    asked,
    askNew,
    load,
    refresh,
    listFor,
    inBook,
    openFor,
    open,
    create,
    update,
    use,
    remove,
    settle,
    read,
    changed,
    changedText,
  }
})
