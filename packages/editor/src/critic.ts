import { Extension, Mark, Node } from '@tiptap/core'
import type { Mark as PMMark, Node as PMNode } from '@tiptap/pm/model'
import { Mapping } from '@tiptap/pm/transform'
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Suggestions in the text, as CriticMarkup keeps them in the file: `{++added++}`, `{--removed--}`,
 * `{~~old~>new~~}`, `{==highlighted==}` and `{>>a comment<<}`. In the editor they are marks (and a
 * small node for a comment), drawn as tracked changes, each accepted or rejected on its own or all
 * at once. Word's tracked changes arrive this way on import. In suggesting mode, what the writer
 * types goes in as additions and what they delete stays, struck through, as a removal.
 */
const critic = (name: string, tag: string, cls: string) =>
  Mark.create({
    name,
    inclusive: false,
    excludes: '',
    addAttributes() {
      return {
        /** Half of a substitution (`{~~old~>new~~}`): written back as one. */
        sub: { default: false, rendered: false },
      }
    },
    parseHTML: () => [{ tag: `${tag}.${cls}` }],
    renderHTML: () => [tag, { class: cls }, 0],
  })

export const CriticAdd = critic('criticAdd', 'ins', 'critic-add')
export const CriticDel = critic('criticDel', 'del', 'critic-del')
export const CriticMark = critic('criticHighlight', 'mark', 'critic-highlight')

/** A reviewer's note in the text, `{>>like this<<}`: a small marker, its text on hover. */
export const CriticComment = Node.create({
  name: 'criticComment',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { text: { default: '', rendered: false } }
  },
  parseHTML: () => [
    { tag: 'span[data-critic-comment]', getAttrs: (el) => ({ text: el.getAttribute('title') }) },
  ],
  renderHTML: ({ node }) => [
    'span',
    {
      'data-critic-comment': '',
      class: 'critic-comment',
      title: String(node.attrs.text),
      'aria-label': String(node.attrs.text),
      role: 'note',
    },
    '※',
  ],
  renderText: () => '',
})

export const criticKey = new PluginKey('shiroCritic')

/** One suggestion in the text: where it is and what it does. */
export interface Suggestion {
  kind: 'add' | 'del' | 'sub' | 'highlight' | 'comment'
  from: number
  to: number
  /** For a substitution, where the removed part ends and the added part starts. */
  mid?: number
  text: string
}

const kindOf = (m: PMMark) =>
  m.type.name === 'criticAdd'
    ? 'add'
    : m.type.name === 'criticDel'
      ? 'del'
      : m.type.name === 'criticHighlight'
        ? 'highlight'
        : null

/** Every suggestion in the text, in reading order; a substitution's two halves as one. */
export function suggestions(doc: PMNode): Suggestion[] {
  const out: Suggestion[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'criticComment') {
      out.push({ kind: 'comment', from: pos, to: pos + 1, text: String(node.attrs.text) })
      return false
    }
    if (!node.isText) return true
    for (const m of node.marks) {
      const kind = kindOf(m)
      if (!kind) continue
      const last = out[out.length - 1]
      const end = pos + node.nodeSize
      // The same run continuing from the node before.
      if (
        last &&
        last.to === pos &&
        (last.kind === kind || (last.kind === 'sub' && kind === 'add' && m.attrs.sub))
      ) {
        last.to = end
        last.text += node.text
        continue
      }
      // A substitution's added half right after its removed half.
      if (last && last.to === pos && last.kind === 'del' && kind === 'add' && m.attrs.sub) {
        out[out.length - 1] = {
          ...last,
          kind: 'sub',
          mid: pos,
          to: end,
          text: `${last.text} → ${node.text}`,
        }
        continue
      }
      out.push({ kind, from: pos, to: end, text: node.text ?? '' })
    }
    return false
  })
  return out
}

/** The suggestion at a position, if one is there. */
export function suggestionAt(state: EditorState, pos: number): Suggestion | null {
  return suggestions(state.doc).find((s) => s.from <= pos && s.to >= pos) ?? null
}

/**
 * Takes `from..to` out of the text. When that is all of its paragraph, the paragraph goes too: one
 * the writer opened with Enter while suggesting and wrote in leaves no empty line once discarded.
 * The only paragraph of its parent stays, empty, as the text needs one.
 */
function takeOut(tr: Transaction, from: number, to: number) {
  const $a = tr.doc.resolve(from)
  const $b = tr.doc.resolve(to)
  const whole =
    $a.depth > 0 &&
    $a.sameParent($b) &&
    $a.parent.isTextblock &&
    $a.parentOffset === 0 &&
    $b.parentOffset === $b.parent.content.size &&
    $a.node($a.depth - 1).childCount > 1
  return whole ? tr.delete($a.before(), $a.after()) : tr.delete(from, to)
}

/** Applies accepting or rejecting one suggestion to a transaction (positions in `tr.doc`). */
function resolve(tr: Transaction, s: Suggestion, accept: boolean) {
  const schema = tr.doc.type.schema
  const add = schema.marks.criticAdd!
  const del = schema.marks.criticDel!
  const hl = schema.marks.criticHighlight!
  if (s.kind === 'comment') return tr.delete(s.from, s.to)
  if (s.kind === 'highlight') return tr.removeMark(s.from, s.to, hl)
  if (s.kind === 'add') return accept ? tr.removeMark(s.from, s.to, add) : takeOut(tr, s.from, s.to)
  if (s.kind === 'del') return accept ? takeOut(tr, s.from, s.to) : tr.removeMark(s.from, s.to, del)
  // A substitution: keep the new half (accept) or the old one (reject).
  const mid = s.mid!
  if (accept) {
    tr.removeMark(mid, s.to, add)
    return tr.delete(s.from, mid)
  }
  tr.delete(mid, s.to)
  return tr.removeMark(s.from, mid, del)
}

/** Accepts or rejects the suggestion at a position. One undo step. */
export function resolveSuggestion(view: EditorView, pos: number, accept: boolean): boolean {
  const s = suggestionAt(view.state, pos)
  if (!s) return false
  view.dispatch(resolve(view.state.tr, s, accept).setMeta(criticKey, 'resolve'))
  return true
}

/** Accepts or rejects every suggestion (in a range), in one step. Returns how many. */
export function resolveAll(view: EditorView, accept: boolean, from = 0, to?: number): number {
  const end = to ?? view.state.doc.content.size
  const list = suggestions(view.state.doc).filter((s) => s.from >= from && s.to <= end)
  if (!list.length) return 0
  const tr = view.state.tr
  for (const s of [...list].reverse()) resolve(tr, s, accept)
  view.dispatch(tr.setMeta(criticKey, 'resolve'))
  return list.length
}

export interface CriticOptions {
  /** Typing becomes suggestions: additions and removals the owner reviews. */
  suggesting: () => boolean
  /** A click on a suggestion, to open its Accept and Reject. */
  onSuggestion: (pos: number) => void
}

/** Whether a position's text is the writer's own suggested addition (deleting it really deletes). */
function ownAddition(state: EditorState, from: number, to: number): boolean {
  let all = true
  state.doc.nodesBetween(from, to, (n) => {
    if (n.isText && !n.marks.some((m) => m.type.name === 'criticAdd')) all = false
  })
  return all
}

/** Marks `from..to` as removed (text already suggested as added is simply taken out). */
function suggestRemoval(tr: Transaction, from: number, to: number) {
  const add = tr.doc.type.schema.marks.criticAdd!
  const del = tr.doc.type.schema.marks.criticDel!
  const added: [number, number][] = []
  tr.doc.nodesBetween(from, to, (n, pos) => {
    if (n.isText && n.marks.some((m) => m.type === add))
      added.push([Math.max(pos, from), Math.min(pos + n.nodeSize, to)])
  })
  tr.addMark(from, to, del.create())
  for (const [a, b] of added.reverse()) tr.delete(a, b)
}

/**
 * Text a phone keyboard wrote while suggesting, not yet drawn as a suggestion. A keyboard that
 * composes (Android's for every word; the iPhone's for predictions, autocorrect and dictation)
 * writes into the page itself, and changing the text under it breaks the word it is building. So
 * what it writes is only noted here, with the text as it was before, and turned into suggestions
 * once the word is done: the words it added marked as added, the ones it took out put back, struck
 * through. Deletions that come with no key (a whole word, held backspace) are noted the same way.
 */
interface Pending {
  /** The text before the first noted change. */
  before: PMNode
  /** From `before` to the text now. */
  map: Mapping
  /** The changed stretch, in the text now. */
  from: number
  to: number
}

/** Each position of a stretch inside one textblock as one character (an inline node as U+FFFC). */
function chars(doc: PMNode, from: number, to: number): string {
  let s = ''
  doc.nodesBetween(from, to, (n, pos) => {
    if (n.isText) s += n.text!.slice(Math.max(0, from - pos), to - pos)
    else if (n.isInline && n.isLeaf) s += '\ufffc'
    return true
  })
  return s
}

const wordChar = /[\p{L}\p{M}\p{N}'’-]/u

/** Turns what a keyboard changed into suggestions: what it added marked, what it took struck. */
function settle(tr: Transaction, p: Pending) {
  const doc = tr.doc
  const schema = doc.type.schema
  const add = schema.marks.criticAdd!
  const del = schema.marks.criticDel!
  const A = Math.max(0, Math.min(p.from, doc.content.size))
  const B = Math.max(A, Math.min(p.to, doc.content.size))
  const back = p.map.invert()
  const a = Math.max(0, Math.min(back.map(A, -1), p.before.content.size))
  const b = Math.max(a, Math.min(back.map(B, 1), p.before.content.size))
  const $A = doc.resolve(A)
  const $a = p.before.resolve(a)
  const inline =
    $A.sameParent(doc.resolve(B)) &&
    $A.parent.inlineContent &&
    $a.sameParent(p.before.resolve(b)) &&
    $a.parent.inlineContent
  if (inline) {
    // One paragraph: only what differs. A word swapped for another (autocorrect, a prediction)
    // shows as the whole word struck and the new one added, not a few letters of each.
    const was = chars(p.before, a, b)
    const now = chars(doc, A, B)
    let pre = 0
    while (pre < was.length && pre < now.length && was[pre] === now[pre]) pre++
    let suf = 0
    while (
      suf < was.length - pre &&
      suf < now.length - pre &&
      was[was.length - 1 - suf] === now[now.length - 1 - suf]
    )
      suf++
    if (pre < was.length - suf && pre < now.length - suf) {
      while (pre > 0 && wordChar.test(was[pre - 1]!)) pre--
      while (suf > 0 && wordChar.test(was[was.length - suf]!)) suf--
    }
    const nf = A + pre
    const nt = B - suf
    const of = a + pre
    const ot = b - suf
    if (nt > nf) {
      tr.removeMark(nf, nt, del)
      tr.addMark(nf, nt, add.create())
    }
    if (ot > of) {
      const slice = p.before.slice(of, ot)
      tr.replace(nf, nf, slice)
      suggestRemoval(tr, nf, nf + slice.size)
      // Nothing typed in its place: the caret stays before the struck words, as with Backspace.
      if (nt === nf) tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(nf, -1)))
    }
    return tr
  }
  // Across paragraphs. A new paragraph stays one (a suggestion cannot hold a break); the words
  // added are marked, and words taken out are put back, struck through, with the new ones after.
  const gone = p.before.textBetween(a, b, ' ', '\ufffc')
  if (!gone) {
    doc.nodesBetween(A, B, (n, pos) => {
      if (n.isText && !n.marks.some((m) => m.type === add || m.type === del))
        tr.addMark(Math.max(pos, A), Math.min(pos + n.nodeSize, B), add.create())
    })
    return tr
  }
  const typed = doc.textBetween(A, B, ' ', '')
  const slice = p.before.slice(a, b)
  tr.replace(A, B, slice)
  const end = A + slice.size
  if (typed && tr.doc.resolve(end).parent.inlineContent)
    tr.insert(end, schema.text(typed, [add.create()]))
  suggestRemoval(tr, A, end)
  return tr
}

/** A transaction made by the editor's own suggestion handling, not to be noted again. */
const OWN = 'input'

export const ShiroCritic = Extension.create<CriticOptions>({
  name: 'shiroCritic',
  addOptions() {
    return { suggesting: () => false, onSuggestion: () => {} }
  },
  addExtensions() {
    return [CriticAdd, CriticDel, CriticMark, CriticComment]
  },
  addProseMirrorPlugins() {
    const opts = this.options
    let view: EditorView | null = null
    let seen = 0
    /** Whether a transaction is a phone keyboard's own change to the text, to be noted. */
    const fromKeyboard = (tr: Transaction) => {
      const input = (view as unknown as { input?: { domChangeCount?: number } } | null)?.input
      const count = input?.domChangeCount ?? 0
      const fresh = count !== seen
      seen = count
      if (!tr.docChanged || tr.getMeta(criticKey) || !opts.suggesting()) return false
      if (tr.getMeta('addToHistory') === false || tr.getMeta('history$')) return false
      const ui = tr.getMeta('uiEvent')
      return !!tr.getMeta('composition') || fresh || ui === 'cut' || ui === 'drop'
    }
    const settleSoon = () =>
      setTimeout(() => {
        const v = view
        if (v && !v.isDestroyed && !v.composing && criticKey.getState(v.state))
          v.dispatch(v.state.tr.setMeta(criticKey, 'settle'))
      }, 30)
    return [
      new Plugin<Pending | null>({
        key: criticKey,
        state: {
          init: () => null,
          apply(tr, p) {
            const noted = fromKeyboard(tr)
            if (tr.getMeta(criticKey) === 'settled') return null
            if (!noted) {
              if (!p || !tr.docChanged) return p
              const map = p.map.slice()
              map.appendMapping(tr.mapping)
              return { ...p, map, from: tr.mapping.map(p.from, -1), to: tr.mapping.map(p.to, 1) }
            }
            const next: Pending = p
              ? { ...p, map: p.map.slice() }
              : { before: tr.before, map: new Mapping(), from: Infinity, to: -Infinity }
            for (const step of tr.mapping.maps) {
              if (next.from <= next.to) {
                next.from = step.map(next.from, -1)
                next.to = step.map(next.to, 1)
              }
              step.forEach((_a, _b, s, e) => {
                next.from = Math.min(next.from, s)
                next.to = Math.max(next.to, e)
              })
            }
            next.map.appendMapping(tr.mapping)
            return next
          },
        },
        view(v) {
          view = v
          return {
            destroy: () => {
              view = null
            },
          }
        },
        // Once the keyboard is done with the word, what it wrote becomes suggestions.
        appendTransaction(_trs, _old, state) {
          const p = criticKey.getState(state) as Pending | null
          if (!p || !view || view.composing) return null
          const tr = state.tr.setMeta(criticKey, 'settled')
          if (opts.suggesting() && p.from <= p.to) settle(tr, p)
          return tr
        },
        props: {
          handleDOMEvents: {
            compositionend: () => {
              settleSoon()
              return false
            },
            blur: () => {
              settleSoon()
              return false
            },
          },
          handleClick(view, pos, event) {
            const el = (event.target as HTMLElement | null)?.closest?.(
              '.critic-add, .critic-del, .critic-highlight, .critic-comment',
            )
            if (!el) return false
            opts.onSuggestion(pos)
            return false
          },
          handleTextInput(view, from, to, text) {
            if (!opts.suggesting() || view.composing) return false
            const tr = view.state.tr
            if (to > from) suggestRemoval(tr, from, to)
            const at = tr.mapping.map(to)
            const add = view.state.schema.marks.criticAdd!.create()
            const marks = [
              ...(view.state.storedMarks ?? view.state.doc.resolve(from).marks()),
            ].filter((m) => m.type.name !== 'criticDel')
            tr.insert(at, view.state.schema.text(text, add.addToSet(marks)))
            tr.setSelection(TextSelection.create(tr.doc, at + text.length))
            view.dispatch(tr.scrollIntoView().setMeta(criticKey, OWN))
            return true
          },
          handleKeyDown(view, e) {
            if (!opts.suggesting() || view.composing) return false
            if (e.key !== 'Backspace' && e.key !== 'Delete') return false
            const { from, to, empty, $from } = view.state.selection
            let a = from
            let b = to
            if (empty) {
              if (e.key === 'Backspace') {
                if ($from.parentOffset === 0) return false
                a = from - 1
              } else {
                if ($from.parentOffset === $from.parent.content.size) return false
                b = to + 1
              }
            }
            const tr = view.state.tr
            if (ownAddition(view.state, a, b)) tr.delete(a, b)
            else {
              suggestRemoval(tr, a, b)
              // The caret steps over what is now struck through.
              const at = e.key === 'Backspace' ? tr.mapping.map(a, -1) : tr.mapping.map(b, 1)
              tr.setSelection(TextSelection.create(tr.doc, at))
            }
            view.dispatch(tr.scrollIntoView().setMeta(criticKey, OWN))
            e.preventDefault()
            return true
          },
          handlePaste(view, _e, slice) {
            if (!opts.suggesting()) return false
            const { from, to } = view.state.selection
            const tr = view.state.tr
            if (to > from) suggestRemoval(tr, from, to)
            const at = tr.mapping.map(to)
            tr.replace(at, at, slice)
            const end = tr.mapping.map(at, 1)
            const add = view.state.schema.marks.criticAdd!.create()
            const end2 = Math.min(at + slice.size, tr.doc.content.size)
            tr.addMark(at, Math.max(at, Math.min(end, end2)), add)
            view.dispatch(tr.scrollIntoView().setMeta(criticKey, OWN))
            return true
          },
        },
      }),
    ]
  },
})

export { rejectCriticMarkup } from '@shiro/core'
