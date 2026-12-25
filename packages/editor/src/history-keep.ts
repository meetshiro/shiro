import type { Editor } from '@tiptap/core'
import { closeHistory, redo, redoDepth, undo, undoDepth } from '@tiptap/pm/history'
import { Node as ProseNode, type Schema } from '@tiptap/pm/model'
import { EditorState, Selection, type Plugin, type Transaction } from '@tiptap/pm/state'
import { Step } from '@tiptap/pm/transform'

// The undo history of an editor, handed to the editor made again over the same text (a new
// spelling, live editing turned on or off). Each editor has a schema of its own, so the old
// history cannot be given as it is: its steps hold the old editor's nodes. It is read out of the
// old state as plain steps, by undoing and redoing everything on a copy that only has the history,
// then written again in the new editor's schema and put in its state.

/** The history plugin of a state: prosemirror-history names it so, and keeps one per state. */
const historyOf = (state: EditorState): Plugin | undefined =>
  state.plugins.find((p) => (p as unknown as { key: string }).key === 'history$')

/**
 * A document as its blocks and text, marks left out. The marks that say how text arrived are put
 * back after an editor is made (the authorship record), so two editors over one text differ by
 * them for a moment; a step's positions only depend on what is compared here.
 */
function shape(node: ProseNode): unknown {
  if (node.isText) return node.text ?? ''
  const kids: unknown[] = []
  node.forEach((child) => {
    const s = shape(child)
    const last = kids.length - 1
    if (typeof s === 'string' && typeof kids[last] === 'string') kids[last] = `${kids[last]}${s}`
    else kids.push(s)
  })
  return [node.type.name, node.attrs, kids]
}

/** Whether two documents, of one schema or two, hold the same blocks and the same text. */
export function sameText(a: ProseNode, b: ProseNode): boolean {
  return JSON.stringify(shape(a)) === JSON.stringify(shape(b))
}

/** One thing Mod-Z takes back: its steps, and the selection it returns to. */
interface Event {
  steps: unknown[]
  before: unknown
}

/** Applies a history command to a state that only has the history, and returns what it did. */
function run(
  state: EditorState,
  command: typeof undo,
): { state: EditorState; tr: Transaction } | null {
  let tr: Transaction | null = null
  command(state, (t) => (tr = t))
  return tr ? { state: state.apply(tr), tr } : null
}

/** The old editor's history as plain data: the oldest document, each event, how many are undone. */
function read(old: EditorState): { first: unknown; events: Event[]; undone: number } | null {
  const plugin = historyOf(old)
  if (!plugin) return null
  const undone = redoDepth(old) as number
  if (!undoDepth(old) && !undone) return null
  // Only the history: no other plugin sees, changes or refuses what is tried on this copy.
  let state = old.reconfigure({ plugins: [plugin] })
  while (undoDepth(state)) {
    const next = run(state, undo)
    if (!next) return null
    state = next.state
  }
  const first = state.doc.toJSON()
  const events: Event[] = []
  while (redoDepth(state)) {
    // Undone, an event left the selection where it was before the event: redo starts from there.
    const before = state.selection.toJSON()
    const next = run(state, redo)
    if (!next) return null
    events.push({ steps: next.tr.steps.map((s) => s.toJSON()), before })
    state = next.state
  }
  return { first, events, undone }
}

/** The same history over the new editor's schema: a state that holds it, at the present text. */
function write(
  schema: Schema,
  plugin: Plugin,
  kept: { first: unknown; events: Event[]; undone: number },
): EditorState {
  let state = EditorState.create({ doc: ProseNode.fromJSON(schema, kept.first), plugins: [plugin] })
  for (const event of kept.events) {
    // The history notes the selection of the state an event starts from: undo returns to it.
    try {
      const before = Selection.fromJSON(state.doc, event.before as never)
      state = state.apply(state.tr.setSelection(before))
    } catch {
      // A selection this document cannot hold: undo leaves the caret where the change was.
    }
    // Each event apart, as the writer made them, whatever the time between two of them here.
    const tr = closeHistory(state.tr)
    for (const step of event.steps) tr.step(Step.fromJSON(schema, step))
    state = state.apply(tr)
  }
  for (let i = 0; i < kept.undone; i++) {
    const next = run(state, undo)
    if (!next) throw new Error('The history does not undo as it did')
    state = next.state
  }
  return state
}

/**
 * Gives an editor just made the undo history of the one it replaces, when both hold the same
 * text (`sameText`). False, and nothing changed, when they do not, when there is nothing to undo
 * or redo, or when the history cannot be written again exactly: a history over another text would
 * take back words at the wrong place. The caller says the two editors are of one scene.
 */
export function carryHistory(old: EditorState, editor: Editor): boolean {
  const now = editor.state
  const plugin = historyOf(now)
  if (!plugin || !sameText(old.doc, now.doc)) return false
  // The new editor already has something to undo: it is no longer the text as it was made.
  if (undoDepth(now) || redoDepth(now)) return false
  try {
    const kept = read(old)
    if (!kept) return false
    const rebuilt = write(now.schema, plugin, kept)
    if (!sameText(rebuilt.doc, now.doc)) return false
    // A state is its fields by plugin key: the same state again, with the history written above.
    // A copy and not `reconfigure`, which gives the state a new list of plugins: the view would
    // take every plugin for a new one and make its view again (the toolbars, the cursors).
    const next = Object.assign(Object.create(Object.getPrototypeOf(now)), now) as EditorState
    const field = (plugin as unknown as { key: string }).key
    ;(next as unknown as Record<string, unknown>)[field] = plugin.getState(rebuilt)
    editor.view.updateState(next)
    return true
  } catch {
    // A step the new schema does not read, or one that no longer applies: no history is carried.
    return false
  }
}

/** The state of an editor that just went, for the one made in its place. */
let left: { owner: object; scene: string; state: EditorState } | null = null

/**
 * An editor is going: its history waits for the editor made in its place, which is made in the
 * same turn. `owner` is whatever shows the editor (the page, a pane), so that the history of the
 * text in the book never goes to another pane that shows the same words, such as a new
 * alternative of the scene.
 */
export function leaveHistory(owner: object, scene: string, state: EditorState) {
  const mine = { owner, scene, state }
  left = mine
  // Not for an editor made later: the scene opened again after a while starts anew.
  queueMicrotask(() => {
    if (left === mine) left = null
  })
}

/**
 * An editor was just made: it takes the history of the one it replaces, when that one was shown
 * by the same owner for the same scene and held the same text (`carryHistory`).
 */
export function takeHistory(owner: object, scene: string, editor: Editor): boolean {
  const was = left
  left = null
  return !!was && was.owner === owner && was.scene === scene && carryHistory(was.state, editor)
}
