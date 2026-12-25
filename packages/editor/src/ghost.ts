import { Extension } from '@tiptap/core'
import { Fragment, Slice, type Node as PMNodeType, type Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { authoredBy, type AuthoredBy } from './authorship'
import { markdownToDoc } from './markdown'
import { inScript, scriptSlice } from './script'

/**
 * Ghost text (AI spec section 3.2): what Write proposes, shown at the caret in the secondary text
 * colour. It is a decoration, never part of the document, and its position follows every edit.
 * Accepting inserts it in one transaction, so one undo takes it back.
 */
export interface Ghost {
  /** Document position the text goes in at. */
  pos: number
  text: string
  /** Still streaming. */
  busy?: boolean
  /** Rest of scene: where each beat after the first starts in `text`, drawn with a divider. */
  breaks?: number[]
  /**
   * Blocks the text takes the place of once accepted, hidden while it shows: the empty headings a
   * template left in a scene, which a draft writes under. `from` and `to` sit between blocks. Gone
   * as soon as the writer changes anything in them; the text then goes in at `pos` as usual.
   */
  replace?: { from: number; to: number }
}

/** A stretch of a streaming ghost, `text.slice(from, to)`, that arrived at `at` (ms). */
interface Arrival {
  from: number
  to: number
  at: number
}

interface GhostState {
  ghost: Ghost | null
  decos: DecorationSet
  /** The streaming ghost's recent arrivals, to draw each new stretch soaking in. */
  arrived: Arrival[]
}

export const ghostKey = new PluginKey<GhostState>('shiroGhost')

type Meta = { ghost: Ghost | null }

/** How long a new stretch of a streaming ghost takes to soak in (`.ai-ghost-new` in the app). */
export const GHOST_SOAK_MS = 700

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * The arrivals after `ghost` replaces `prev`'s: a streaming ghost that grew keeps its recent ones
 * and adds the new stretch. A new run, or a different text, shows at once.
 */
function arrivals(prev: GhostState | undefined, ghost: Ghost | null): Arrival[] {
  const old = prev?.ghost
  if (!ghost?.busy || !old?.busy) return []
  const t = now()
  const live = (prev?.arrived ?? []).filter((a) => t - a.at < GHOST_SOAK_MS)
  if (ghost.text === old.text) return live
  if (!ghost.text.startsWith(old.text)) return []
  return [...live, { from: old.text.length, to: ghost.text.length, at: t }]
}

/**
 * Appends `raw.slice(from, to)` as it reads. Stretches that arrived in the last moment go in
 * `.ai-ghost-new` spans, their animation started as long ago as they arrived, so it carries on
 * across redraws instead of starting over.
 */
function appendText(el: HTMLElement, raw: string, from: number, to: number, arrived: Arrival[]) {
  const t = now()
  let at = from
  for (const a of arrived) {
    const start = Math.max(a.from, at)
    const end = Math.min(a.to, to)
    if (end <= start) continue
    if (start > at) el.append(plain(raw.slice(at, start)))
    const span = document.createElement('span')
    span.className = 'ai-ghost-new'
    span.style.animationDelay = `${-Math.round(t - a.at)}ms`
    span.textContent = plain(raw.slice(start, end))
    el.append(span)
    at = end
  }
  if (at < to) el.append(plain(raw.slice(at, to)))
}

function build(
  state: EditorState,
  g: Ghost | null,
  arrived: Arrival[] = [],
  stop = 'Stop',
): DecorationSet {
  if (!g || (!g.text && !g.busy)) return DecorationSet.empty
  const size = state.doc.content.size
  // Drawn where it will go: in place of the blocks it replaces, which hide meanwhile.
  const pos = Math.min(Math.max(0, g.replace ? g.replace.from : g.pos), size)
  const hidden: Decoration[] = []
  if (g.replace)
    state.doc.nodesBetween(g.replace.from, Math.min(g.replace.to, size), (node, at) => {
      if (at >= g.replace!.from && at + node.nodeSize <= g.replace!.to)
        hidden.push(Decoration.node(at, at + node.nodeSize, { class: 'ai-ghost-replaced' }))
      return false
    })
  return DecorationSet.create(state.doc, [
    ...hidden,
    Decoration.widget(
      pos,
      () => {
        const el = document.createElement('span')
        el.className = `ai-ghost${g.busy ? ' busy' : ''}`
        el.contentEditable = 'false'
        el.setAttribute('aria-live', 'polite')
        const cuts = [0, ...(g.breaks ?? []).filter((b) => b > 0 && b < g.text.length)]
        cuts.forEach((from, i) => {
          if (i > 0) {
            const d = document.createElement('span')
            d.className = 'ai-ghost-divider'
            d.setAttribute('aria-hidden', 'true')
            el.append(d)
          }
          const part = document.createElement('span')
          part.className = 'ai-ghost-beat'
          part.dataset.beat = String(i)
          appendText(part, g.text, from, cuts[i + 1] ?? g.text.length, arrived)
          el.append(part)
        })
        // While Shiro writes: a dot after the last word, which turns into Stop under the pointer.
        if (g.busy) {
          const b = document.createElement('button')
          b.type = 'button'
          b.className = 'ai-ghost-stop'
          b.tabIndex = -1
          b.setAttribute('aria-label', stop)
          b.dataset.tooltip = stop
          const dot = document.createElement('span')
          dot.className = 'ai-ghost-dot'
          const square = document.createElement('span')
          square.className = 'ai-ghost-square'
          b.append(dot, square)
          el.append(b)
        }
        return el
      },
      {
        side: 1,
        key: `ghost-${pos}-${g.replace ? 'r' : ''}${g.text.length}-${g.busy ? 1 : 0}-${(g.breaks ?? []).join('.')}`,
        ignoreSelection: true,
      },
    ),
  ])
}

/**
 * Whether the writer typed at `pos`: an insertion exactly there that leaves the caret at its end.
 * Changes from collaborators (no caret move) and accepting (a meta) do not count.
 */
function typedAt(tr: Transaction, pos: number): boolean {
  if (tr.getMeta('y-sync$') || !tr.selectionSet) return false
  let hit = false
  tr.mapping.maps.forEach((m, i) => {
    const at = tr.mapping.slice(0, i).map(pos, 1)
    m.forEach((from, to, _nf, newTo) => {
      if (from === at && to === at && tr.selection.head === tr.mapping.slice(i + 1).map(newTo, 1))
        hit = true
    })
  })
  return hit
}

const sameChar = (a: string, b: string) => {
  const f = (c: string) =>
    /[‘’]/.test(c) ? "'" : /[“”«»]/.test(c) ? '"' : /[\u00a0\u202f]/.test(c) ? ' ' : c
  return f(a) === f(b)
}

/**
 * What is left of a ghost's text once `typed` (what the writer just typed at its start) is taken
 * off its front, or null when the writer typed something else. Markdown emphasis in the ghost
 * is skipped, smart quotes match straight ones.
 */
export function typeThrough(ghost: string, typed: string): string | null {
  if (!typed) return null
  let i = 0
  for (const c of typed) {
    while (i < ghost.length && /[*_]/.test(ghost[i]!) && !/[*_]/.test(c)) i++
    if (i >= ghost.length || !sameChar(ghost[i]!, c)) return null
    i++
  }
  return ghost.slice(i)
}

/** The text as it reads, without Markdown marks: emphasis, links' brackets, headings' hashes. */
const plain = (s: string) => s.replace(/[*_]|\[\[|\]\]/g, '').replace(/^#{1,6}[ \t]+/gm, '')

export type GhostKey =
  | 'accept'
  | 'word'
  | 'sentence'
  | 'dismiss'
  | 'next'
  | 'previous'
  | 'again'
  /** Keep the variant shown as an alternative of the scene, not in the book (docs/alternatives). */
  | 'keep'

/**
 * The ghost's keys by default: Enter keeps it, Mod-Enter keeps it as an alternative, Tab writes it
 * again, Esc stops or dismisses it; Mod-Right takes a word, Mod-Shift-Right a sentence.
 */
export function defaultGhostKey(e: KeyboardEvent): GhostKey | null {
  const mod = e.metaKey || e.ctrlKey
  if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey) return 'accept'
  if (e.key === 'Enter' && mod && !e.shiftKey && !e.altKey) return 'keep'
  if (e.key === 'Tab' && !e.shiftKey && !mod && !e.altKey) return 'again'
  if (e.key === 'Escape') return 'dismiss'
  if (mod && !e.shiftKey && !e.altKey && e.key === 'ArrowRight') return 'word'
  if (mod && e.shiftKey && e.key === 'ArrowRight') return 'sentence'
  if (e.altKey && !mod && (e.key === ']' || e.code === 'BracketRight')) return 'next'
  if (e.altKey && !mod && (e.key === '[' || e.code === 'BracketLeft')) return 'previous'
  if (mod && e.altKey && e.code === 'KeyR') return 'again'
  return null
}

/** Blocks where Tab indents a line (verse, letters) or moves between cells (tables). */
function tabIndentsHere(state: EditorState): boolean {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d)
    if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') return true
    if (n.type.name === 'callout' && ['verse', 'letter'].includes(String(n.attrs.kind))) return true
  }
  return false
}

export interface GhostOptions {
  /** Keys: Enter keeps, Escape stops or dismisses, the rest are passed on. */
  onKey?: (key: GhostKey) => boolean
  /**
   * The writer's keys for the ghost (Settings, Shortcuts); null for keys that are not the
   * ghost's, undefined to use the defaults.
   */
  keyFor?: (e: KeyboardEvent) => GhostKey | null | undefined
  /** In verse, letters and tables, Tab indents or moves on instead of accepting (default). */
  tabIndents?: () => boolean
  /** The beat of a Rest of scene ghost under the pointer, for "Accept up to here". */
  onBeat?: (beat: number) => void
  /** The dot after a streaming ghost was clicked: stop writing. */
  onStop?: () => void
  /** The dot's label, "Stop (Esc)" in the writer's language. */
  stopLabel?: () => string
}

export const ShiroGhost = Extension.create<GhostOptions>({
  name: 'shiroGhost',
  addOptions() {
    return {
      onKey: () => false,
      onBeat: () => {},
      onStop: () => {},
      stopLabel: undefined,
      keyFor: undefined,
      tabIndents: undefined,
    }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    return [
      new Plugin<GhostState>({
        key: ghostKey,
        state: {
          init: () => ({ ghost: null, decos: DecorationSet.empty, arrived: [] }),
          apply(tr, old, _prev, state) {
            // The label is asked for when something is drawn, not at every key: it is a
            // translation, and most changes draw no ghost.
            const draw = (g: Ghost | null, arrived: Arrival[]) =>
              build(state, g, arrived, opts.stopLabel?.())
            const meta = tr.getMeta(ghostKey) as Meta | undefined
            if (meta) {
              const arrived = arrivals(old, meta.ghost)
              return { ghost: meta.ghost, decos: draw(meta.ghost, arrived), arrived }
            }
            if (!old.ghost || !tr.docChanged) return old
            // Typing at the ghost's start: letters the ghost would have written next are taken
            // from it (type-through); anything else dismisses it. Typing elsewhere leaves it be.
            if (typedAt(tr, old.ghost.pos)) {
              const start = tr.mapping.map(old.ghost.pos, -1)
              const end = tr.selection.head
              const rest = old.ghost.busy
                ? null
                : typeThrough(old.ghost.text, state.doc.textBetween(start, end, '\n\n'))
              if (rest === null || !rest.trim())
                return { ghost: null, decos: DecorationSet.empty, arrived: [] }
              const cut = old.ghost.text.length - rest.length
              const breaks = (old.ghost.breaks ?? []).map((b) => b - cut).filter((b) => b > 0)
              // Typed into what it would replace: it now goes in where the writer is.
              const ghost = { ...withoutReplace(old.ghost), pos: end, text: rest, breaks }
              return { ghost, decos: draw(ghost, []), arrived: [] }
            }
            // The ghost follows the text around it.
            const ghost: Ghost = { ...old.ghost, pos: tr.mapping.map(old.ghost.pos, 1) }
            const r = old.ghost.replace
            if (r) {
              delete ghost.replace
              const from = tr.mapping.map(r.from, 1)
              const to = tr.mapping.map(r.to, -1)
              // Only while the blocks it replaces are as they were: never over the writer's words.
              if (
                to > from &&
                tr.before.textBetween(r.from, r.to, '\n') === state.doc.textBetween(from, to, '\n')
              )
                ghost.replace = { from, to }
            }
            return { ghost, decos: draw(ghost, old.arrived), arrived: old.arrived }
          },
        },
        props: {
          decorations: (state) => ghostKey.getState(state)?.decos,
          handleDOMEvents: {
            mouseover(_view, e) {
              const el = (e.target as HTMLElement | null)?.closest?.('.ai-ghost-beat')
              if (el instanceof HTMLElement) opts.onBeat?.(Number(el.dataset.beat))
              return false
            },
            // A tap on a touch screen, where no pointer hovers.
            mousedown(_view, e) {
              // The dot after a streaming ghost stops it; the caret stays where it is.
              if ((e.target as HTMLElement | null)?.closest?.('.ai-ghost-stop')) {
                e.preventDefault()
                opts.onStop?.()
                return true
              }
              const el = (e.target as HTMLElement | null)?.closest?.('.ai-ghost-beat')
              if (el instanceof HTMLElement) opts.onBeat?.(Number(el.dataset.beat))
              return false
            },
          },
          handleKeyDown(view, e) {
            const ghost = ghostKey.getState(view.state)?.ghost
            if (!ghost) return false
            // Keys that confirm an accent or a conversion belong to the input method.
            if (view.composing || e.isComposing || e.keyCode === 229) return false
            const own = opts.keyFor?.(e)
            const key = own === undefined ? defaultGhostKey(e) : own
            if (!key) return false
            // Enter, Mod-Enter and Tab are the text's own keys away from the ghost: they act on it
            // only with the caret where it stands (a draft waiting at the end of the scene).
            const { selection } = view.state
            const atGhost = selection.empty && selection.head === ghost.pos
            if (!atGhost && (e.key === 'Enter' || e.key === 'Tab')) return false
            if (e.key === 'Tab' && (opts.tabIndents?.() ?? true))
              if (tabIndentsHere(view.state)) return false
            if (opts.onKey?.(key)) {
              e.preventDefault()
              return true
            }
            return false
          },
        },
      }),
    ]
  },
})

export function setGhost(view: EditorView, ghost: Ghost | null) {
  view.dispatch(view.state.tr.setMeta(ghostKey, { ghost } satisfies Meta))
}

export function getGhost(state: EditorState): Ghost | null {
  return ghostKey.getState(state)?.ghost ?? null
}

/** The next word (with the space before it) or sentence of a ghost's text. */
export function ghostPart(text: string, part: 'word' | 'sentence' | 'paragraph' | 'all'): string {
  if (part === 'all') return text
  // A paragraph: up to the next blank line, keeping a break the text starts with.
  if (part === 'paragraph') return /^\s*[\s\S]*?(?=\n\s*\n|$)/.exec(text)?.[0] ?? text
  const re = part === 'word' ? /^\s*\S+/ : /^\s*[\s\S]*?(?:[.!?…](?:["”»’)]*)(?=\s|$)|\n\s*\n|$)/
  return re.exec(text)?.[0] ?? text
}

/**
 * Accepts the whole ghost or its next word or sentence: inserts it as the writer's text and
 * keeps the rest as the ghost. Returns what went in.
 */
export function acceptGhost(
  view: EditorView,
  part: 'word' | 'sentence' | 'paragraph' | 'all' | { beats: number } = 'all',
  by: AuthoredBy = { o: 'generated', via: 'ghost' },
): string {
  const g = getGhost(view.state)
  if (!g) return ''
  // Up to the end of a beat: the text before the next beat's start.
  const taken =
    typeof part === 'object'
      ? g.text.slice(0, (g.breaks ?? []).filter((b) => b > 0)[part.beats - 1] ?? g.text.length)
      : ghostPart(g.text, part)
  const rest = g.text.slice(taken.length)
  let tr: Transaction
  let end: number
  if (g.replace) {
    // In place of the empty headings: the text's own blocks, the rest following from the last.
    const nodes = proseNodes(view.state.schema, taken.replace(/^\s*\n\s*\n/, ''))
    tr = view.state.tr.replaceWith(g.replace.from, g.replace.to, nodes)
    end = g.replace.from + nodes.reduce((n, x) => n + x.nodeSize, 0) - 1
  } else {
    tr = insertProse(view.state, g.pos, taken)
    end = tr.mapping.map(g.pos, 1)
  }
  const breaks = (g.breaks ?? []).map((b) => b - taken.length).filter((b) => b > 0)
  tr.setMeta(ghostKey, {
    ghost: rest.trim() ? { ...withoutReplace(g), pos: end, text: rest, breaks } : null,
  } satisfies Meta)
  view.dispatch(authoredBy(tr, by).scrollIntoView())
  return taken
}

function withoutReplace(g: Ghost): Ghost {
  const out = { ...g }
  delete out.replace
  return out
}

/**
 * A transaction that inserts Markdown prose at `pos`. Text that starts with a blank line starts
 * a new paragraph; the first and last paragraphs join the text around them, as a paste does.
 */
export function insertProse(state: EditorState, pos: number, text: string): Transaction {
  const schema = state.schema
  // In a script, the text is Fountain: each line its own paragraph, blank lines kept.
  if (inScript(state, pos))
    return state.tr.replace(
      pos,
      pos,
      new Slice(Fragment.fromArray(scriptSlice(schema, text)), 1, 1),
    )
  const blocks = proseNodes(schema, text.replace(/^\s*\n\s*\n/, ''))
  const breakFirst = /^\s*\n\s*\n/.test(text)
  const paragraph = schema.nodes.paragraph!
  const content = breakFirst ? [paragraph.create(), ...blocks] : blocks
  // Keep the space before inline text, which Markdown parsing drops.
  const lead = !breakFirst ? (/^[ \t]+/.exec(text)?.[0] ?? '') : ''
  const tr = state.tr
  if (lead) tr.insertText(lead, pos)
  const at = pos + lead.length
  tr.replace(at, at, new Slice(Fragment.fromArray(content), 1, 1))
  return tr
}

function proseNodes(schema: Schema, text: string): PMNodeType[] {
  const doc = schema.nodeFromJSON(markdownToDoc(text.trim() ? text.trim() : ''))
  const out: PMNodeType[] = []
  doc.content.forEach((n) => out.push(n))
  return out.length ? out : [schema.nodes.paragraph!.create()]
}
