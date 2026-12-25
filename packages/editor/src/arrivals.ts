import { Extension } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Words that just arrived from another writer, or from the writer's own other device, in a shared
 * cloud book (docs/coediting/README.md): tinted in that writer's colour for a few seconds, then
 * fading out, so a change made elsewhere is seen where it lands. Positions follow the text until
 * the tint is gone. Not an edit: no undo step, nothing saved, never in the Markdown.
 */
export interface Arrival {
  from: number
  to: number
  /** A CSS colour from the design tokens, as `var(--peer-2)`. */
  color: string
  /** When it arrived (ms). */
  at: number
  /** Who wrote it (a member's id), when known: their words stay one change to point at and undo. */
  who?: string
}

/**
 * A co-author's words since the writer last typed, as one change: the arrivals from the same person
 * that touch are one run. Pointed at, it shows who wrote it with Undo, like an agent's change
 * (ShiroWrites); the writer's own typing ends them all, as it settles an agent's.
 */
export interface PeerRun {
  id: string
  who: string
  color: string
  from: number
  to: number
  at: number
}

/** A run is forgotten this long after its last words. */
export const PEER_RUN_MS = 30 * 60_000

/** The tint holds this long, then fades for `ARRIVAL_FADE_MS` and is gone. */
export const ARRIVAL_HOLD_MS = 3000
export const ARRIVAL_FADE_MS = 1200

interface ArrivalsState {
  list: readonly Arrival[]
  runs: readonly PeerRun[]
  /** The list's phases when the set was built: a phase change rebuilds it. */
  key: string
  set: DecorationSet
}

export const arrivalsKey = new PluginKey<ArrivalsState>('shiroArrivals')

const phase = (a: Arrival, now: number) =>
  now - a.at < ARRIVAL_HOLD_MS ? 0 : now - a.at < ARRIVAL_HOLD_MS + ARRIVAL_FADE_MS ? 1 : 2

function build(
  doc: PMNodeType,
  list: readonly Arrival[],
  runs: readonly PeerRun[],
  now: number,
): DecorationSet {
  const max = doc.content.size
  const decos: Decoration[] = []
  for (const a of list) {
    const p = phase(a, now)
    const from = Math.max(0, Math.min(a.from, max))
    const to = Math.max(0, Math.min(a.to, max))
    if (p < 2 && to > from)
      decos.push(
        Decoration.inline(
          from,
          to,
          { class: p ? 'peer-arrived fading' : 'peer-arrived', style: `--peer: ${a.color}` },
          { inclusiveStart: false, inclusiveEnd: false },
        ),
      )
  }
  for (const r of runs) {
    const from = Math.max(0, Math.min(r.from, max))
    const to = Math.max(0, Math.min(r.to, max))
    if (to > from)
      decos.push(
        Decoration.inline(
          from,
          to,
          { class: 'peer-run', 'data-run': r.id },
          { inclusiveStart: false, inclusiveEnd: false },
        ),
      )
  }
  return decos.length ? DecorationSet.create(doc, decos) : DecorationSet.empty
}

let runSeq = 0
function addRuns(runs: readonly PeerRun[], list: readonly Arrival[]): PeerRun[] {
  const out = runs.map((r) => ({ ...r }))
  for (const a of list) {
    if (!a.who) continue
    const r = out.find((x) => x.who === a.who && a.from <= x.to && a.to >= x.from)
    if (r) {
      r.from = Math.min(r.from, a.from)
      r.to = Math.max(r.to, a.to)
      r.at = a.at
    } else
      out.push({
        id: `pr${++runSeq}`,
        who: a.who,
        color: a.color,
        from: a.from,
        to: a.to,
        at: a.at,
      })
  }
  return out
}

const keyOf = (list: readonly Arrival[], now: number) => list.map((a) => phase(a, now)).join('')

/** Tints words that just arrived from elsewhere (editor positions now). */
export function addArrivals(view: EditorView, list: readonly Omit<Arrival, 'at'>[]) {
  const fresh = list.filter((a) => a.to > a.from)
  if (!fresh.length) return
  const at = Date.now()
  view.dispatch(
    view.state.tr
      .setMeta(arrivalsKey, { add: fresh.map((a) => ({ ...a, at })) })
      .setMeta('addToHistory', false),
  )
}

/** The writer typed: a co-author's words are no longer marked as theirs to undo. */
export function settlePeerRuns(view: EditorView) {
  if (!peerRuns(view.state).length) return
  view.dispatch(view.state.tr.setMeta(arrivalsKey, { settle: true }).setMeta('addToHistory', false))
}

/** A co-author's changes still marked (see `PeerRun`). */
export function peerRuns(state: EditorState): readonly PeerRun[] {
  return arrivalsKey.getState(state)?.runs ?? []
}

/** Takes a co-author's words out again, as the writer would delete them. False when it's gone. */
export function undoPeerRun(view: EditorView, id: string): boolean {
  const r = peerRuns(view.state).find((x) => x.id === id)
  if (!r || r.to <= r.from) return false
  const { state } = view
  let { from, to } = r
  const $from = state.doc.resolve(from)
  const $to = state.doc.resolve(to)
  // Whole paragraphs added: they go, with no empty paragraph left behind.
  if (
    $from.parentOffset === 0 &&
    $to.parentOffset === $to.parent.content.size &&
    $from.depth === $to.depth &&
    $from.before() > 0
  ) {
    from = $from.before()
    to = $to.after()
  } else if (state.doc.textBetween(from - 1, from) === ' ') from -= 1
  view.dispatch(state.tr.delete(from, to).setMeta(arrivalsKey, { drop: id }))
  return true
}

/** The tints showing now (for tests). */
export function arrivalsOf(state: EditorState): readonly Arrival[] {
  return arrivalsKey.getState(state)?.list ?? []
}

/** The arrivals' tints over the text (see `addArrivals`). */
export const Arrivals = Extension.create({
  name: 'shiroArrivals',
  addProseMirrorPlugins() {
    return [
      new Plugin<ArrivalsState>({
        key: arrivalsKey,
        state: {
          init: () => ({ list: [], runs: [], key: '', set: DecorationSet.empty }),
          apply(tr, old) {
            const meta = tr.getMeta(arrivalsKey) as
              { add?: Arrival[]; tick?: true; settle?: true; drop?: string } | undefined
            const now = Date.now()
            let list = old.list
            let runs = old.runs
            if (tr.docChanged && list.length)
              list = list.map((a) => ({
                ...a,
                from: tr.mapping.map(a.from, 1),
                to: tr.mapping.map(a.to, -1),
              }))
            if (tr.docChanged && runs.length)
              runs = runs
                .map((r) => ({
                  ...r,
                  from: tr.mapping.map(r.from, 1),
                  to: tr.mapping.map(r.to, -1),
                }))
                .filter((r) => r.to > r.from)
            if (meta?.add) {
              list = [...list, ...meta.add]
              runs = addRuns(runs, meta.add)
            }
            if (meta?.settle) runs = []
            if (meta?.drop) runs = runs.filter((r) => r.id !== meta.drop)
            if (meta) {
              list = list.filter((a) => phase(a, now) < 2 && a.to > a.from)
              if (runs.some((r) => now - r.at > PEER_RUN_MS))
                runs = runs.filter((r) => now - r.at <= PEER_RUN_MS)
            }
            if (list === old.list && runs === old.runs) return old
            const key = keyOf(list, now) + '|' + runs.map((r) => r.id).join(',')
            if (!meta && key === old.key)
              return { list, runs, key, set: old.set.map(tr.mapping, tr.doc) }
            return { list, runs, key, set: build(tr.doc, list, runs, now) }
          },
        },
        view(view) {
          // Moves each tint to its next phase while any shows.
          const timer = setInterval(() => {
            const s = arrivalsKey.getState(view.state)
            if (!s?.list.length || view.isDestroyed) return
            if (keyOf(s.list, Date.now()) + '|' + s.runs.map((r) => r.id).join(',') === s.key)
              return
            view.dispatch(
              view.state.tr.setMeta(arrivalsKey, { tick: true }).setMeta('addToHistory', false),
            )
          }, 200)
          return { destroy: () => clearInterval(timer) }
        },
        props: {
          decorations: (state) => arrivalsKey.getState(state)?.set ?? DecorationSet.empty,
        },
      }),
    ]
  },
})
