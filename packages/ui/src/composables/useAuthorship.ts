import {
  carryAuthorship,
  carryRuns,
  fillFromLog,
  fillGaps,
  hasGap,
  LOG_MIN,
  readAuthorship,
  recordAuthorship,
  type AuthorEvent,
  type AuthorRun,
  type LoggedPassage,
} from '@shiro/core'
import {
  isReplace,
  loadRuns,
  markdownPlainText,
  readPeople,
  readRuns,
  sceneRange,
} from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import { vaultPassages } from '../authorship'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/** The record being written, by any view, to wait for before reading it. */
let writing: Promise<unknown> = Promise.resolve()

/** After text came in from elsewhere, how long to wait for the rest of it before filling. */
const REFILL_MS = 1200

/**
 * The authorship record for Write: puts each scene's saved origins back when its text loads, and
 * records them again each time the scene is saved. One editor holds one scene, or several in the
 * continuous view, where each scene is its own section.
 *
 * Words that reach a scene without the editor have no origin in it: Shiro or an outside agent (over
 * MCP) writing the file, a co-author's typing. Their origin comes from the record (what another
 * device recorded) and from the AI log (`fillFromLog`): when the scene loads, when such text
 * comes into the open editor, and on each save, which never makes known words unrecorded.
 */
export function useAuthorship(opts: { continuous?: boolean } = {}) {
  const workspace = useWorkspaceStore()
  const ui = useUiStore()
  /** The text as last changed: it outlives the editor, for a save that lands after it closes. */
  let last: EditorState | null = null
  let seen: Editor | null = null
  /** The scenes the editor holds, as last restored. */
  let held: string[] = []
  let refillTimer: ReturnType<typeof setTimeout> | null = null

  function track(ed: Editor) {
    if (seen === ed) return
    seen = ed
    last = ed.state
    ed.on('transaction', ({ editor, transaction }) => {
      last = editor.state
      // Text put in from the file or the shared text: Shiro, an agent, a co-author.
      if (transaction.docChanged && isReplace(transaction)) {
        if (refillTimer) clearTimeout(refillTimer)
        refillTimer = setTimeout(() => {
          refillTimer = null
          if (!editor.isDestroyed) void fill(editor, held)
        }, REFILL_MS)
      }
    })
    ed.on('destroy', () => {
      if (refillTimer) clearTimeout(refillTimer)
      refillTimer = null
    })
  }

  const rangeIn = (state: EditorState, id: string) =>
    opts.continuous ? (sceneRange(state, id) ?? undefined) : undefined

  /** Puts the record's origins back on a freshly loaded editor. */
  async function restore(ed: Editor, ids: string[]) {
    track(ed)
    held = ids
    await fill(ed, ids)
  }

  /**
   * Gives origins to the text in the editor that has none: from the record carried to the text
   * as it is, then from the AI log. What the editor already knows stays as it is.
   */
  async function fill(ed: Editor, ids: string[]) {
    const v = workspace.vault
    if (!v || !ui.authorship.record || !ids.length) return
    const before = new Map(ids.map((id) => [id, readRuns(ed.state, rangeIn(ed.state, id))]))
    // Nothing to fill: every stretch already has its origin.
    const open = ids.filter((id) => {
      const r = before.get(id)!
      return hasGap(r.text, r.runs, LOG_MIN)
    })
    if (!open.length) return
    await writing
    const records = await Promise.all(open.map((id) => readAuthorship(v.fs, id)))
    let logged: Map<string, LoggedPassage[]> | null = null
    const parts: { id: string; runs: AuthorRun[]; events: Record<string, AuthorEvent> }[] = []
    for (const [i, id] of open.entries()) {
      const rec = records[i]
      const now = before.get(id)!
      const known = rec ? carryRuns(rec.text, now.text, rec.runs) : []
      let runs = fillGaps(now.runs, known)
      let events = { ...rec?.events, ...now.events }
      if (hasGap(now.text, runs, LOG_MIN)) {
        logged ??= await vaultPassages(v)
        ;({ runs, events } = fillFromLog(now.text, runs, events, logged.get(id) ?? []))
      }
      // Only what was missing goes on the text.
      const added = runs.filter(
        (r) =>
          !now.runs.some((x) => x.from <= r.from && x.to >= r.to && x.o === r.o && x.id === r.id),
      )
      if (added.length) parts.push({ id, runs: added, events })
    }
    if (!parts.length || ed.isDestroyed) return
    // The writer may have typed while the record loaded: carry the runs to the text as it is.
    loadRuns(
      ed.view,
      parts.map((p) => {
        const range = rangeIn(ed.state, p.id)
        const then = before.get(p.id)?.text ?? ''
        const now = readRuns(ed.state, range).text
        return {
          ...(range ? { range } : {}),
          runs: then === now ? p.runs : carryRuns(then, now, p.runs),
          events: p.events,
        }
      }),
    )
  }

  /**
   * Records a scene's origins once its text is saved. In the continuous view `section` is the id
   * the scene had when the view opened, if its first save gave it a new one.
   */
  async function saved(
    id: string,
    section = id,
    people?: readonly { from: number; to: number; by: string }[],
  ) {
    const v = workspace.vault
    const state = last
    if (!v || !state || !ui.authorship.record) return
    const range = rangeIn(state, section)
    if (opts.continuous && !range) return
    // Cloud books: who wrote each stretch, beside how it arrived.
    const next = {
      ...readRuns(state, range),
      // Words that came in from elsewhere keep the origin the record gave them.
      keep: true,
      ...(people ? { people: readPeople(state, people, range) } : {}),
    }
    // The record is a convenience beside the text: a failed write never stops the writer.
    const done = recordAuthorship(v.fs, id, next).catch(() => {})
    writing = Promise.all([writing, done])
    await done
  }

  /** After a split or a merge: the scenes it made keep the origins their text had. */
  async function carry(sources: string[], targets: string[]) {
    const v = workspace.vault
    if (!v || !ui.authorship.record) return
    await writing
    const texts = await Promise.all(
      targets.map(async (id) => ({ id, text: markdownPlainText((await v.readScene(id)).body) })),
    )
    await carryAuthorship(v.fs, sources, texts).catch(() => {})
  }

  return {
    track,
    restore,
    fill: (ed: Editor) => fill(ed, held),
    saved,
    carry,
    settled: () => writing,
  }
}
