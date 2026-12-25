import { carryRevisions, carryRevisionsAcross, readRevisions, writeRevisions } from '@shiro/core'
import {
  clearRevisionPass,
  loadRevisionRuns,
  markdownPlainText,
  readRevisionRuns,
  sceneRange,
  setRevisionPass,
  showRevisions,
} from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import { watch } from 'vue'
import { usePassesStore } from '../stores/passes'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/** The colours being written, by any view, to wait for before reading them. */
let writing: Promise<unknown> = Promise.resolve()

/**
 * Revision colours for Write: puts each scene's colours back when its text loads, saves them each
 * time the scene is saved, and keeps the editor in step with the active pass, the posture and the
 * writer's display choices. One editor holds one scene, or several in the continuous view.
 */
export function useRevisions(opts: { continuous?: boolean } = {}) {
  const workspace = useWorkspaceStore()
  const passes = usePassesStore()
  const ui = useUiStore()
  /** The text as last changed: it outlives the editor, for a save that lands after it closes. */
  let last: EditorState | null = null
  let ed: Editor | null = null

  const rangeIn = (state: EditorState, id: string) =>
    opts.continuous ? (sceneRange(state, id) ?? undefined) : undefined

  /** What the editor shows: everything in Revise, the writer's choice outside it. */
  function sync() {
    if (!ed || ed.isDestroyed) return
    setRevisionPass(ed.view, passes.writing, passes.colors)
    const shown = passes.mode === 'revise' || ui.revision.outside ? ui.revision.show : 'hidden'
    showRevisions(ed.view, shown, ui.revision.deletions)
  }
  watch(() => [passes.writing, passes.colors, passes.mode, ui.revision] as const, sync, {
    deep: true,
  })
  watch(
    () => passes.cleared.n,
    () => {
      if (ed && !ed.isDestroyed) clearRevisionPass(ed.view, passes.cleared.pass)
    },
  )

  function track(e: Editor) {
    if (ed === e) return
    ed = e
    last = e.state
    e.on('transaction', ({ editor }) => (last = editor.state))
    sync()
  }

  /** Puts the saved colours back on a freshly loaded editor. */
  async function restore(e: Editor, ids: string[]) {
    track(e)
    const v = workspace.vault
    if (!v || !ids.length) return
    await writing
    const before = new Map(
      ids.map((id) => [id, readRevisionRuns(e.state, rangeIn(e.state, id)).text]),
    )
    const records = await Promise.all(ids.map((id) => readRevisions(v.fs, id)))
    if (e.isDestroyed) return
    const parts = ids.flatMap((id, i) => {
      const rec = records[i]
      if (!rec) return []
      const range = rangeIn(e.state, id)
      const now = readRevisionRuns(e.state, range).text
      // Changed elsewhere since, or typed into while the record loaded: carry the colours over.
      let { runs, deleted } = carryRevisions(rec.text, before.get(id) ?? '', rec.runs, rec.deleted)
      if (now !== before.get(id))
        ({ runs, deleted } = carryRevisions(before.get(id) ?? '', now, runs, deleted))
      return [{ ...(range ? { range } : {}), runs, deleted }]
    })
    if (parts.length) loadRevisionRuns(e.view, parts)
  }

  /**
   * Saves a scene's colours once its text is saved. In the continuous view `section` is the id
   * the scene had when the view opened, if its first save gave it a new one.
   */
  async function saved(id: string, section = id) {
    const v = workspace.vault
    const state = last
    if (!v || !state) return
    const range = rangeIn(state, section)
    if (opts.continuous && !range) return
    // The colours are a convenience beside the text: a failed write never stops the writer.
    const done = writeRevisions(v.fs, id, readRevisionRuns(state, range)).catch(() => {})
    writing = Promise.all([writing, done])
    await done
  }

  /** After a split or a merge: the scenes it made keep the colours their text had. */
  async function carry(sources: string[], targets: string[]) {
    const v = workspace.vault
    if (!v) return
    await writing
    const texts = await Promise.all(
      targets.map(async (id) => ({ id, text: markdownPlainText((await v.readScene(id)).body) })),
    )
    await carryRevisionsAcross(v.fs, sources, texts).catch(() => {})
  }

  return { track, restore, saved, sync, carry }
}
