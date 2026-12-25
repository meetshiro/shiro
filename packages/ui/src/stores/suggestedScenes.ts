import { suggestScenes, type SuggestedScene } from '@shiro/ai'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useAiStore } from './ai'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

/**
 * Suggested scenes on the Board (docs/board, "Gaps"): what Shiro thinks the outline is missing,
 * asked for by the writer, shown as dashed cards after the scene each one follows. Nothing is
 * written until the writer adds one; the suggestions last until the project closes.
 */
export const useSuggestedScenesStore = defineStore('suggestedScenes', () => {
  const workspace = useWorkspaceStore()
  const list = ref<(SuggestedScene & { key: string })[]>([])
  const busy = ref(false)
  /** The chapter a "what happens next" ask is for, while it runs (docs/board, "Nudges"). */
  const busyFor = ref<string | null>(null)
  /** Why the last ask gave nothing: no model, or the model failed. */
  const failed = ref<'model' | 'none' | 'error' | null>(null)
  let abort: AbortController | null = null

  /**
   * Asks for suggestions: for the whole outline, or, with `chapter`, for what happens next in that
   * chapter. A chapter's suggestions replace only that chapter's, after its last scene.
   */
  async function ask(
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
    opts: { chapter?: string } = {},
  ) {
    const ai = useAiStore()
    const b = useShiroStore().book()
    if (busy.value || ai.toolsOff || !b) return
    failed.value = null
    busy.value = true
    busyFor.value = opts.chapter ?? null
    const a = new AbortController()
    abort = a
    try {
      let m = await ai.handle('suggested-scenes')
      // A model on this computer may have started since Shiro last looked: the writer asked, so
      // look again once.
      if (!m) {
        await ai.discover()
        m = await ai.handle('suggested-scenes')
      }
      if (!m) return void (failed.value = 'model')
      const got = await suggestScenes(m, b, language, a.signal, opts)
      if (a.signal.aborted) return
      const made = got.map((s) => ({ ...s, key: crypto.randomUUID() }))
      const v = workspace.vault
      list.value = opts.chapter
        ? [...list.value.filter((s) => v?.chapterOf(s.after)?.id !== opts.chapter), ...made]
        : made
      if (!got.length) failed.value = 'none'
    } catch (e) {
      if (!a.signal.aborted) {
        console.error('Shiro: no suggested scenes', e)
        failed.value = 'error'
      }
    } finally {
      if (abort === a) abort = null
      busy.value = false
      busyFor.value = null
    }
  }

  function dismiss(key: string) {
    list.value = list.value.filter((s) => s.key !== key)
  }

  /**
   * Adds a suggestion as a scene after the one it follows (or, after a chapter, at its top), its
   * synopsis marked as Shiro's. The suggestions waiting after it in the same place now follow the
   * new scene, and the ones before it stay where they are, so their order holds whichever is kept
   * first.
   */
  async function accept(key: string): Promise<string | null> {
    const v = workspace.vault
    const s = list.value.find((x) => x.key === key)
    if (!v || !s) return null
    const after = v.node(s.after)
    if (!after) return null
    const top = after.kind === 'folder'
    const parent = top ? after : v.parentOf(s.after)
    if (!parent) return null
    const index = top ? 0 : parent.children.indexOf(after) + 1
    const made = await v.createScene(parent.id, s.title, index)
    if (s.synopsis) await v.updateMeta(made.id, { synopsis: s.synopsis, ai_filled: ['synopsis'] })
    const at = list.value.indexOf(s)
    list.value = list.value.map((x, i) =>
      x.key !== key && x.after === s.after && i > at ? { ...x, after: made.id } : x,
    )
    dismiss(key)
    workspace.touch()
    return made.id
  }

  /** Adds suggestions as they are (scenes of a chapter only partly kept), or puts a list back. */
  function add(more: (SuggestedScene & { key: string })[]) {
    list.value = [...list.value, ...more]
  }
  function restore(back: (SuggestedScene & { key: string })[]) {
    list.value = back
  }
  function clear() {
    list.value = []
  }

  watch(
    () => workspace.currentId,
    () => {
      abort?.abort()
      list.value = []
      failed.value = null
    },
  )

  return { list, busy, busyFor, failed, ask, dismiss, accept, add, restore, clear }
})
