import {
  applyEdits,
  applyTextEdits,
  bodyStart,
  textMembers,
  type MemberRun,
  onlySuggestions,
  textEdits,
  type LiveCan,
  type LiveText,
  type TextEdit,
  Y,
} from '@shiro/core'
import type { Editor } from '@tiptap/core'
import { Fragment, Slice, type MarkType, type Node as PMNodeType } from '@tiptap/pm/model'
import { PluginKey, type Transaction } from '@tiptap/pm/state'
import {
  blockMap,
  docToMarkdown,
  markdownToDoc,
  noteRefs,
  notesMarkdown,
  planFromRefs,
  serializeBlock,
  splitFootnotes,
  type NoteRef,
  type NotesOut,
  type PMNode,
} from './markdown'
import { docToScript, isScript, scriptNodes } from './script'
import { keepDomSelection } from './domSelection'
import { keepTypedSpace } from './typed-space'

/**
 * Live co-editing (docs/coediting/README.md): an open editor bound to its scene's `Y.Text`, both
 * ways, without changing what is stored. The `Y.Text` holds the scene's Markdown file, front
 * matter included; the editor holds the body.
 *
 * - Each change in the editor goes into the `Y.Text` at once, as the few characters of Markdown it
 *   changed. The body is kept as a list of its top-level blocks with where each one's Markdown is
 *   (`blockMap`): a block the change did not touch keeps its Markdown byte for byte, a block it
 *   touched is written again and only the characters that differ go in. Footnote definitions at
 *   the end are one more block. Markdown that cannot be cut into blocks read alone (a link defined
 *   once and used elsewhere) is written whole, still as the smallest edit.
 * - Changes from elsewhere (another writer, another device, Shiro writing the file) are read from
 *   the `Y.Text`: only the blocks they touched are read again, and they go in as one transaction
 *   marked remote, which undo, the authorship record, autosave and Shiro's ghost leave alone. The
 *   change is the smallest one between the old blocks and the new, so the caret stays put.
 * - During an input method composition nothing comes in or goes out; both wait for its end.
 * - What goes out follows the writer's role at each write: a co-author's edits, an editor's
 *   suggestions only (anything else is put back from the `Y.Text`), nothing from a viewer.
 *
 * The network is not this file's business: the sync provider sends the `Y.Text`'s changes in
 * batches (cloud.ts), so a binding costs no more than one message per batch.
 */

export const liveKey = new PluginKey('shiroLive')

/**
 * An input method that said it was composing, and has said nothing for this long while the
 * editor's view is not composing, is taken as done (its `compositionend` was lost).
 */
const IME_QUIET_MS = 1000

/** Whether a transaction is another writer's change put in by a live binding. */
export const isLiveRemote = (tr: { getMeta: (k: PluginKey | string) => unknown }) =>
  !!tr.getMeta(liveKey)

/** A block of the body: its Markdown's place, and the editor blocks it reads as. */
interface Span {
  from: number
  to: number
  nodes: PMNodeType[]
  /** The footnote ids its Markdown was written with. */
  ids: string
  /** An empty paragraph: in the editor, not in the Markdown. */
  virtual?: boolean
  /** Written by the last flush: to be read back before it is trusted. */
  fresh?: boolean
}

export interface LiveBindingOptions {
  /** In a continuous view, the scene section bound (`sceneSection` id); else the whole document. */
  section?: string
  /** After each local change went into the `Y.Text`: the body as it now is. */
  onLocal?: (body: string) => void
  /**
   * After a change that was held back (typed during a composition) went into the `Y.Text` on its
   * own, with no change in the editor to go with it: the body as it now is. The editor's own
   * `update` came earlier, when the body did not hold the change yet.
   */
  onSettled?: (body: string) => void
  /** After a change from elsewhere was put in the editor: the body as it now is. */
  onRemote?: (body: string) => void
  /**
   * After text from elsewhere was put in the editor: where it now is (editor positions), and the
   * Yjs client that wrote it, which is the writing device's awareness client too.
   */
  onArrived?: (ranges: { from: number; to: number }[], client: number) => void
  /** A change the role does not allow was put back (`suggest`: it was not only suggestions). */
  onRefused?: (can: LiveCan) => void
}

const META = (tr: Transaction) =>
  tr
    .setMeta(liveKey, { remote: true })
    .setMeta('addToHistory', false)
    .setMeta('preventUpdate', true)
    .setMeta('shiroReplace', true)
    // The ghost's own test for a collaborator's change (ghost.ts).
    .setMeta('y-sync$', { remote: true })

const isEmptyPara = (n: PMNodeType) => n.type.name === 'paragraph' && n.content.size === 0
const collapse = (s: string) => s.replace(/\n{3,}/g, '\n\n')

/** Moves a position of a text through edits made to it (positions in the text before). */
function mapPos(p: number, edits: readonly TextEdit[], assoc: -1 | 1): number {
  let shift = 0
  for (const e of [...edits].sort((a, b) => a.at - b.at)) {
    const end = e.at + e.del
    if (end < p || (end === p && (e.del > 0 || assoc > 0))) shift += e.ins.length - e.del
    else if (e.at < p) return e.at + shift + (assoc > 0 ? e.ins.length : 0)
    else break
  }
  return p + shift
}

/**
 * The text a `Y.Text` event inserted, in the text after it, and the client that wrote it: the one
 * whose clock moved most in the transaction (a change from elsewhere is one device's, as a rule).
 */
function eventInserts(
  event: Y.YTextEvent,
  tr: Y.Transaction,
): { ranges: { from: number; to: number }[]; client: number | null } {
  const ranges: { from: number; to: number }[] = []
  let at = 0
  for (const d of event.delta) {
    if (d.retain) at += d.retain
    else if (typeof d.insert === 'string') {
      if (d.insert.trim()) ranges.push({ from: at, to: at + d.insert.length })
      at += d.insert.length
    }
  }
  let client: number | null = null
  let most = 0
  for (const [c, clock] of tr.afterState) {
    const moved = clock - (tr.beforeState.get(c) ?? 0)
    if (moved > most) {
      client = c
      most = moved
    }
  }
  return { ranges, client }
}

/** The edits a `Y.Text` event made, in the text before it. */
function eventEdits(event: Y.YTextEvent): TextEdit[] {
  const out: TextEdit[] = []
  let at = 0
  for (const d of event.delta) {
    if (d.retain) at += d.retain
    else if (d.delete) {
      const last = out[out.length - 1]
      if (last && last.at + last.del === at && !last.ins) last.del += d.delete
      else out.push({ at, del: d.delete, ins: '' })
      at += d.delete
    } else if (typeof d.insert === 'string') {
      const last = out[out.length - 1]
      if (last && last.at + last.del === at) last.ins += d.insert
      else out.push({ at, del: 0, ins: d.insert })
    }
  }
  return out
}

/** The body offset of a file, cached by its front matter (a YAML read per remote change otherwise). */
const starts = new Map<string, number>()
function startOf(file: string): number {
  // A byte order mark (Windows editors write one) comes before the front matter, as in parseFile.
  const bom = file.charCodeAt(0) === 0xfeff ? 1 : 0
  if (!file.startsWith('---', bom)) return 0
  const close = /\n---[ \t]*(?:\r?\n|$)/.exec(file.slice(bom + 3))
  const head = close ? file.slice(0, bom + 3 + close.index + close[0].length + 2) : file
  const hit = starts.get(head)
  if (hit !== undefined) return hit
  const at = bodyStart(file)
  if (starts.size > 200) starts.clear()
  starts.set(head, at)
  return at
}

export class LiveBinding {
  private file = ''
  private start = 0
  /** The body's blocks, or null when it is written whole. */
  private spans: Span[] | null = null
  /** The footnote definitions at the end, and their Markdown as the plan last wrote it. */
  private tail: { from: number; to: number } | null = null
  private defsMd = ''
  private last: PMNodeType | null = null
  private applying = false
  private dirty = false
  /** Changes from elsewhere that came during a composition, in the file as each one found it. */
  private waiting: TextEdit[][] = []
  private destroyed = false
  /** Between compositionstart and compositionend, as the DOM tells it (the view's own flag may lag). */
  private ime = false
  /** When the input method last said it was composing. */
  private imeAt = 0
  private settleTimer: ReturnType<typeof setTimeout> | undefined
  private settleAt = 0
  private readonly mdCache = new WeakMap<PMNodeType, { key: string; md: string }>()
  private readonly refCache = new WeakMap<PMNodeType, NoteRef[]>()
  private readonly observer: (e: Y.YTextEvent, tr: Y.Transaction) => void
  private readonly onTr: (p: { transaction: Transaction }) => void
  private readonly onCompositionEnd: () => void
  private readonly onCompositionStart: () => void
  private readonly onBlur: () => void

  /** The bound text is a script (Fountain): written and read whole, a line per paragraph. */
  private get script(): boolean {
    const c = this.container(this.editor.state.doc)
    if (!c) return false
    if (this.opts.section) return isScript(c.node.attrs.format)
    return !!(this.editor.storage as { scriptMode?: { whole?: boolean } }).scriptMode?.whole
  }

  constructor(
    readonly editor: Editor,
    readonly live: LiveText,
    readonly opts: LiveBindingOptions = {},
  ) {
    this.observer = (e, tr) => this.fromText(e, tr)
    this.onTr = ({ transaction }) => this.fromEditor(transaction)
    this.onCompositionStart = () => {
      this.ime = true
      this.imeAt = Date.now()
    }
    this.onCompositionEnd = () => {
      this.ime = false
      this.settleSoon()
    }
    // A composition ends when the text loses focus, whether or not the browser says so.
    this.onBlur = () => {
      this.ime = false
      if (this.dirty || this.waiting.length) this.settleSoon()
    }
    live.text.observe(this.observer)
    editor.on('transaction', this.onTr)
    editor.view.dom.addEventListener('compositionstart', this.onCompositionStart)
    editor.view.dom.addEventListener('compositionupdate', this.onCompositionStart)
    editor.view.dom.addEventListener('compositionend', this.onCompositionEnd)
    editor.view.dom.addEventListener('blur', this.onBlur)
    this.resync()
  }

  /** The body as it is in the `Y.Text`, for the session's save of everything else. */
  body(): string {
    return this.file.slice(this.start)
  }

  // ---------------------------------------------------------------- positions (cursors)

  /**
   * An editor position as an offset in the file's Markdown (front matter included), for a
   * cursor others can follow. Exact in plain text; inside markup (a link's address, a special
   * block's title), the nearest character of text.
   */
  toFile(pos: number): number | null {
    const c = this.container(this.editor.state.doc)
    if (!c || pos < c.start || pos > c.start + c.node.content.size) return null
    const kids = this.children(c.node)
    const spans = this.spans ?? [{ from: 0, to: this.body().length, nodes: kids, ids: '' }]
    let at = c.start
    let k = 0
    for (const s of spans) {
      const size = s.nodes.reduce((n, x) => n + x.nodeSize, 0)
      const last = k === spans.length - 1
      if (pos < at + size || last) {
        const md = this.body().slice(s.from, s.to)
        const map = this.alignment(s.nodes, at, md)
        return this.start + s.from + mdOffset(map, pos)
      }
      at += size
      k++
    }
    return this.start
  }

  /** A Markdown offset in the file (see `toFile`) as an editor position, or null outside the body. */
  fromFile(offset: number): number | null {
    const c = this.container(this.editor.state.doc)
    if (!c || offset < this.start) return null
    const off = offset - this.start
    const kids = this.children(c.node)
    const spans = this.spans ?? [{ from: 0, to: this.body().length, nodes: kids, ids: '' }]
    let at = c.start
    let best: { s: Span; at: number } | null = null
    for (const s of spans) {
      if (s.from <= off && !s.virtual) best = { s, at }
      else if (s.from <= off && !best) best = { s, at }
      at += s.nodes.reduce((n, x) => n + x.nodeSize, 0)
    }
    if (!best) return c.start + 1
    const md = this.body().slice(best.s.from, best.s.to)
    const map = this.alignment(best.s.nodes, best.at, md)
    return posAt(map, Math.min(off - best.s.from, md.length), best.at, best.s.nodes)
  }

  /** A cursor as others receive it: anchor and head as relative positions on the `Y.Text`. */
  encodeCursor(anchor: number, head: number): { a: string; h?: string } | null {
    const a = this.toFile(anchor)
    const h = anchor === head ? a : this.toFile(head)
    if (a === null || h === null) return null
    const rel = (i: number, assoc: number) =>
      toBase64(
        Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(this.live.text, i, assoc)),
      )
    const out: { a: string; h?: string } = { a: rel(a, 0) }
    if (h !== a) out.h = rel(h, 0)
    return out
  }

  /** Another writer's cursor in this editor's positions, or null when it is not in this text. */
  decodeCursor(c: { a: string; h?: string }): { anchor: number; head: number } | null {
    const abs = (b64: string) => {
      try {
        const p = Y.createAbsolutePositionFromRelativePosition(
          Y.decodeRelativePosition(fromBase64(b64)),
          this.live.doc,
        )
        return p && p.type === this.live.text ? this.fromFile(p.index) : null
      } catch {
        return null
      }
    }
    const anchor = abs(c.a)
    if (anchor === null) return null
    const head = c.h ? abs(c.h) : anchor
    return head === null ? null : { anchor, head }
  }

  /**
   * Who wrote what in this text (docs/coediting/README.md): each member's stretches of the body,
   * from the `Y.Text`'s own items and the book's authors map, as editor positions. `keep` picks
   * the stretches to show (recent ones, others' only).
   */
  memberRanges(keep: (r: MemberRun) => boolean = () => true): (MemberRun & { to: number })[] {
    const out: MemberRun[] = []
    const end = this.file.length
    for (const r of textMembers(this.live.text)) {
      if (r.to <= this.start || r.from >= end || !keep(r)) continue
      const from = this.fromFile(Math.max(r.from, this.start))
      const to = this.fromFile(Math.min(r.to, end))
      if (from === null || to === null || to <= from) continue
      const last = out[out.length - 1]
      if (last && last.by === r.by && last.to >= from && !!last.imp === !!r.imp)
        last.to = Math.max(last.to, to)
      else out.push({ ...r, from, to })
    }
    return out
  }

  private readonly aligned = new WeakMap<PMNodeType, { md: string; map: Alignment }>()
  /** Each character of a block's text with its offset in the block's Markdown (cached per block). */
  private alignment(nodes: PMNodeType[], at: number, md: string): Alignment {
    const key = nodes.length === 1 ? nodes[0]! : null
    const hit = key ? this.aligned.get(key) : undefined
    if (hit && hit.md === md) return shiftAlignment(hit.map, at)
    const map = align(nodes, md)
    if (key) this.aligned.set(key, { md, map })
    return shiftAlignment(map, at)
  }

  /** Whether the body's Markdown is kept block by block (else it is written whole). */
  get blockwise() {
    return this.spans !== null
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.live.text.unobserve(this.observer)
    this.editor.off('transaction', this.onTr)
    this.editor.view.dom.removeEventListener('compositionstart', this.onCompositionStart)
    this.editor.view.dom.removeEventListener('compositionupdate', this.onCompositionStart)
    this.editor.view.dom.removeEventListener('compositionend', this.onCompositionEnd)
    this.editor.view.dom.removeEventListener('blur', this.onBlur)
    clearTimeout(this.settleTimer)
  }

  private get composing() {
    return this.ime || this.editor.view.composing
  }

  // ---------------------------------------------------------------- the bound part of the editor

  private container(doc: PMNodeType): { node: PMNodeType; start: number } | null {
    if (!this.opts.section) return { node: doc, start: 0 }
    return sectionsOf(doc).get(this.opts.section) ?? null
  }

  private children(node: PMNodeType): PMNodeType[] {
    const out: PMNodeType[] = []
    node.forEach((c) => out.push(c))
    return out
  }

  // ---------------------------------------------------------------- from the editor

  private fromEditor(tr: Transaction) {
    if (this.destroyed || this.applying) return
    // The caret moved, a mark was drawn: the text is as it was. (With text held back by a
    // composition, any change is still the moment to send it.)
    if (!tr.docChanged && !this.dirty) return
    const c = this.container(this.editor.state.doc)
    if (!c || c.node === this.last) return
    if (this.composing || tr.getMeta('composition')) {
      this.dirty = true
      // The view is not composing: this is a composition's last change, read just after its end
      // (and after the end was settled, when the view read it late), or the end was never told.
      // Nothing else would send it: it would stay out of the shared text until the next key.
      if (!this.editor.view.composing) this.settleSoon(this.ime ? IME_QUIET_MS : 0)
      return
    }
    this.flush()
  }

  /** Settles shortly: at most one check waits, the soonest asked. */
  private settleSoon(ms = 0) {
    if (this.destroyed) return
    const at = Date.now() + ms
    if (this.settleTimer !== undefined && this.settleAt <= at) return
    clearTimeout(this.settleTimer)
    this.settleAt = at
    this.settleTimer = setTimeout(() => this.settle(), ms)
  }

  /** After a composition: what was typed goes out, then what came in meanwhile goes in. */
  private settle() {
    this.settleTimer = undefined
    if (this.destroyed) return
    // A composition whose end never came (its node was redrawn under it, a browser that tells
    // none): the view is not composing and the input method has been quiet. Held as composing
    // for good, nothing typed from then on would reach the shared text, or the file.
    const quiet = Date.now() - this.imeAt
    if (this.ime && !this.editor.view.composing) {
      if (quiet >= IME_QUIET_MS) this.ime = false
      else return this.settleSoon(IME_QUIET_MS - quiet)
    }
    if (this.composing) return
    if (this.dirty) {
      if (this.flush()) this.opts.onSettled?.(this.body())
    } else if (this.waiting.length) {
      this.waiting = []
      this.resync()
    }
  }

  /** The editor's changes since the last sync, into the `Y.Text`. True when something went in. */
  private flush(): boolean {
    const c = this.container(this.editor.state.doc)
    if (!c) return false
    this.dirty = false
    const kids = this.children(c.node)
    const src = this.body()
    const plan = this.planFor(kids)
    let out: {
      edits: TextEdit[]
      spans: Span[] | null
      tail: { from: number; to: number } | null
      defsMd: string
    } | null = this.spans ? this.blockEdits(kids, src, plan) : null
    // Blocks written again must read back as the editor holds them, and their neighbours as
    // before (a list's indent can take the paragraph after it in): else the body is written whole.
    if (out && !this.readsBack(out.spans!, out.tail, applyTextEdits(src, out.edits))) out = null
    if (!out)
      out = { edits: textEdits(src, this.wholeMarkdown(kids)), spans: null, tail: null, defsMd: '' }
    const next = applyTextEdits(src, out.edits)
    const can = this.live.can()
    const allowed =
      !out.edits.length || can === 'edit' || (can === 'suggest' && onlySuggestions(src, next))
    if (!allowed) {
      // Not this writer's to change: the text goes back to what everyone has.
      this.waiting = []
      this.resync()
      this.opts.onRefused?.(can)
      return false
    }
    if (out.edits.length) {
      let edits = out.edits.map((e) => ({ ...e, at: e.at + this.start }))
      // Changes from elsewhere came during the composition: these edits move past them.
      for (const w of this.waiting)
        edits = edits.map((e) => {
          const from = mapPos(e.at, w, -1)
          const to = Math.max(from, mapPos(e.at + e.del, w, -1))
          return { at: from, del: to - from, ins: e.ins }
        })
      this.live.doc.transact(() => applyEdits(this.live.text, 0, edits), this)
    }
    this.last = c.node
    if (this.waiting.length) {
      this.waiting = []
      this.resync()
    } else {
      this.file = this.file.slice(0, this.start) + next
      if (out.spans) {
        this.spans = out.spans
        this.tail = out.tail
        this.defsMd = out.defsMd
      } else {
        // Written whole: its blocks are found again in what was written.
        const map = this.script ? null : blockMap(next)
        this.spans = map ? this.assign(kids, map.blocks) : null
        this.tail = map?.notes ?? null
        if (this.spans) this.refreshIds(kids)
      }
      if (plan) this.renumber(plan.plan)
    }
    if (out.edits.length) this.opts.onLocal?.(this.body())
    return out.edits.length > 0
  }

  /**
   * Footnotes keep the number the text now gives them: a note numbered 2 that became 1 says 1,
   * so a note added later cannot take a number another one still holds.
   */
  private renumber(plan: NotesOut) {
    const c = this.container(this.editor.state.doc)
    if (!c) return
    const fix: { pos: number; id: string }[] = []
    let k = 0
    c.node.descendants((n, pos) => {
      if (n.type.name === 'footnote') {
        const id = plan.ids[k++]
        if (id !== undefined && String(n.attrs.id) !== id) fix.push({ pos: c.start + pos, id })
        return false
      }
      if (n.type.name === 'image') {
        k += noteRefs(nodeJson(n)).length
        return false
      }
      return true
    })
    if (!fix.length) return
    const tr = this.editor.state.tr
    for (const f of fix) tr.setNodeAttribute(f.pos, 'id', f.id)
    tr.setMeta('addToHistory', false).setMeta('preventUpdate', true).setMeta('shiroReplace', true)
    this.applying = true
    try {
      this.editor.view.dispatch(tr)
    } finally {
      this.applying = false
    }
    const c2 = this.container(this.editor.state.doc)!
    this.last = c2.node
    // The same blocks, as new nodes: the spans follow them.
    if (this.spans) {
      const kids = this.children(c2.node)
      let x = 0
      for (const s of this.spans) {
        s.nodes = kids.slice(x, x + s.nodes.length)
        x += s.nodes.length
      }
    }
  }

  /** Whether the blocks a flush wrote read back as the editor's, between unchanged neighbours. */
  private readsBack(
    spans: Span[],
    tail: { from: number; to: number } | null,
    body: string,
  ): boolean {
    const defs = tail ? splitFootnotes(body).notes : new Map<string, string>()
    let ok = true
    for (let k = 0; k < spans.length && ok; k++) {
      if (!spans[k]!.fresh) continue
      let n = k
      while (n < spans.length && (spans[n]!.fresh || spans[n]!.virtual)) n++
      let p = k - 1
      while (p >= 0 && spans[p]!.virtual) p--
      const from = p >= 0 ? spans[p]!.from : 0
      const to = n < spans.length ? spans[n]!.to : tail ? tail.from : body.length
      const map = blockMap(body.slice(from, to), defs)
      const real = spans
        .slice(Math.max(p, 0), Math.min(n + 1, spans.length))
        .filter((x) => !x.virtual)
      if (
        !map ||
        map.blocks.length !== real.length ||
        map.blocks.some((b, x) => b.from !== real[x]!.from - from || b.to !== real[x]!.to - from)
      ) {
        ok = false
        break
      }
      // The same kinds of block (what Markdown cannot hold, a trailing space, is no difference).
      map.blocks.forEach((b, x) => {
        const span = real[x]!
        if (
          ok &&
          span.fresh &&
          (b.nodes.length !== span.nodes.length ||
            b.nodes.some((j, y) => j.type !== span.nodes[y]!.type.name))
        )
          ok = false
      })
      k = n
    }
    for (const x of spans) delete x.fresh
    return ok
  }

  private wholeMarkdown(kids: PMNodeType[]): string {
    if (this.script)
      return docToScript({ type: 'doc', content: kids.map((k) => k.toJSON() as PMNode) })
    return docToMarkdown({ type: 'doc', content: kids.map((k) => k.toJSON() as PMNode) })
  }

  private refsOf(node: PMNodeType): NoteRef[] {
    let refs = this.refCache.get(node)
    if (!refs) {
      refs = node.type.name === 'paragraph' && !node.childCount ? [] : noteRefs(nodeJson(node))
      this.refCache.set(node, refs)
    }
    return refs
  }

  /** The footnote ids and definitions as the whole text would write them, or null if it has none. */
  private planFor(kids: PMNodeType[]): { plan: NotesOut; at: number[] } | null {
    const at: number[] = []
    const refs: NoteRef[] = []
    for (const k of kids) {
      at.push(refs.length)
      refs.push(...this.refsOf(k))
    }
    if (!refs.length) return null
    // The ids of definitions the text keeps as written are never given to a call (markdown.ts).
    const kept = new Set<string>()
    for (const k of kids) {
      const m = k.type.name === 'htmlBlock' && /^\[\^([^\]\s]+)\]:/.exec(String(k.attrs.html))
      if (m) kept.add(m[1]!)
    }
    return { plan: planFromRefs(refs, kept), at }
  }

  private mdOf(node: PMNodeType, plan: { plan: NotesOut; at: number[] } | null, index: number) {
    if (isEmptyPara(node)) return { md: '', ids: '' }
    const n = this.refsOf(node).length
    const ids = plan && n ? plan.plan.ids.slice(plan.at[index], plan.at[index]! + n).join(' ') : ''
    const hit = this.mdCache.get(node)
    if (hit && hit.key === ids) return { md: hit.md, ids }
    const notes = plan ? { ...plan.plan, next: plan.at[index]! } : undefined
    const md = collapse(serializeBlock(nodeJson(node), notes))
    this.mdCache.set(node, { key: ids, md })
    return { md, ids }
  }

  /**
   * The edits that bring the body's Markdown to the editor's blocks: the blocks that changed (and
   * those whose footnote numbers moved) are written again, every other byte stays.
   */
  private blockEdits(
    kids: PMNodeType[],
    src: string,
    plan: { plan: NotesOut; at: number[] } | null,
  ): {
    edits: TextEdit[]
    spans: Span[]
    tail: { from: number; to: number } | null
    defsMd: string
  } | null {
    const spans = this.spans!
    const old = spans.flatMap((s) => s.nodes)
    let i = 0
    while (i < old.length && i < kids.length && old[i] === kids[i]) i++
    let j = 0
    while (
      j < old.length - i &&
      j < kids.length - i &&
      old[old.length - 1 - j] === kids[kids.length - 1 - j]
    )
      j++
    const oe = old.length - j
    const ne = kids.length - j
    const grow = ne - oe
    const owner: number[] = []
    const firstChild: number[] = []
    spans.forEach((s, k) => {
      firstChild.push(owner.length)
      s.nodes.forEach(() => owner.push(k))
    })
    // The spans the change falls in: [ca, cb), or an insertion before span `ca` when ca === cb.
    let ca = -1
    let cb = -1
    if (i < oe) {
      ca = owner[i]!
      cb = owner[oe - 1]! + 1
    } else if (grow) {
      if (i < old.length && firstChild[owner[i]!] !== i) {
        ca = owner[i]!
        cb = ca + 1
      } else ca = cb = i < old.length ? owner[i]! : spans.length
    }
    const changed = new Set<number>()
    for (let k = Math.max(ca, 0); k < cb; k++) changed.add(k)
    // Footnotes renumbered elsewhere: those blocks are written again too.
    const newFirst = (k: number) => (ca < 0 || k < ca ? firstChild[k]! : firstChild[k]! + grow)
    spans.forEach((s, k) => {
      if (changed.has(k) || !s.nodes.length || s.virtual) return
      const first = newFirst(k)
      const ids = s.nodes
        .map((node, x) => this.mdOf(node, plan, first + x).ids)
        .join(' ')
        .trim()
      if (ids !== s.ids) changed.add(k)
    })
    const defs = plan ? notesMarkdown(plan.plan) : ''
    if (!changed.size && ca < 0 && defs === this.defsMd)
      return { edits: [], spans, tail: this.tail, defsMd: this.defsMd }
    const runs: { a: number; b: number }[] = []
    for (const k of [...changed].sort((x, y) => x - y)) {
      const r = runs[runs.length - 1]
      if (r && r.b === k) r.b = k + 1
      else runs.push({ a: k, b: k + 1 })
    }
    if (ca >= 0 && ca === cb) {
      runs.push({ a: ca, b: ca })
      runs.sort((x, y) => x.a - y.a || x.b - y.b)
    }
    const realBefore = (k: number) => {
      for (let x = k - 1; x >= 0; x--) if (!spans[x]!.virtual) return spans[x]!
      return null
    }
    const realAfter = (k: number) => {
      for (let x = k; x < spans.length; x++) if (!spans[x]!.virtual) return spans[x]!
      return this.tail
    }
    const edits: TextEdit[] = []
    const out: Span[] = []
    let delta = 0
    let next = 0
    for (const r of runs) {
      for (; next < r.a; next++) out.push(shift(spans[next]!, delta))
      const holdsChange = ca >= 0 && r.a <= ca && cb <= r.b && (r.a < r.b || ca === cb)
      const oldFrom = r.a < spans.length ? firstChild[r.a]! : old.length
      const oldTo = r.b > r.a ? firstChild[r.b - 1]! + spans[r.b - 1]!.nodes.length : oldFrom
      const before = ca < 0 || r.b <= ca
      const newFrom = holdsChange || before ? oldFrom : oldFrom + grow
      const newTo = holdsChange ? oldTo + grow : before ? oldTo : oldTo + grow
      const fresh = kids.slice(newFrom, Math.max(newFrom, newTo))
      const prev = realBefore(r.a)
      const after = realAfter(r.b)
      let from: number
      let to: number
      if (r.b > r.a) {
        from = spans[r.a]!.from
        to = spans[r.b - 1]!.to
      } else from = to = r.a < spans.length ? spans[r.a]!.from : prev ? prev.to : 0
      const mds = fresh.map((node, x) => ({ node, ...this.mdOf(node, plan, newFrom + x) }))
      const text = mds
        .filter((m) => m.md)
        .map((m) => m.md)
        .join('\n\n')
      let pre = ''
      let post = ''
      if (text) {
        if (prev && prev.to === from) pre = '\n\n'
        if (after && after.from === to) post = '\n\n'
      } else if (to > from) {
        // A run emptied: the blank lines beside it go too.
        if (after) to = after.from
        else if (prev) from = prev.to
      }
      let pos = from + delta + pre.length
      let wrote = false
      for (const m of mds) {
        if (!m.md) {
          out.push({ from: pos, to: pos, nodes: [m.node], ids: '', virtual: true })
          continue
        }
        if (wrote) pos += 2
        out.push({ from: pos, to: pos + m.md.length, nodes: [m.node], ids: m.ids, fresh: true })
        pos += m.md.length
        wrote = true
      }
      const replacement = pre + text + post
      for (const e of textEdits(src.slice(from, to), replacement))
        edits.push({ ...e, at: e.at + from })
      delta += replacement.length - (to - from)
      next = r.b
    }
    for (; next < spans.length; next++) out.push(shift(spans[next]!, delta))
    let tail = this.tail ? { from: this.tail.from + delta, to: this.tail.to + delta } : null
    if (defs === this.defsMd) return { edits, spans: out, tail, defsMd: defs }
    // The definitions changed: written at the end, after the last block.
    let body = applyTextEdits(src, edits)
    const lastReal = [...out].reverse().find((x) => !x.virtual)
    const end = lastReal ? lastReal.to : 0
    if (tail && defs) {
      body = body.slice(0, tail.from) + defs + body.slice(tail.to)
      tail = { from: tail.from, to: tail.from + defs.length }
    } else if (tail) {
      body = body.slice(0, end) + body.slice(tail.to)
      tail = null
    } else {
      const sep = end ? '\n\n' : ''
      body = body.slice(0, end) + sep + defs + body.slice(end)
      tail = { from: end + sep.length, to: end + sep.length + defs.length }
    }
    return { edits: textEdits(src, body), spans: out, tail, defsMd: defs }
  }

  // ---------------------------------------------------------------- from the Y.Text

  private fromText(event: Y.YTextEvent, tr: Y.Transaction) {
    if (this.destroyed || tr.origin === this) return
    const edits = eventEdits(event)
    if (!edits.length) return
    if (this.composing || this.dirty) {
      this.waiting.push(edits)
      // Held for a composition the view does not know of: looked at again shortly, since no
      // change of the writer's may come to let it in.
      if (!this.editor.view.composing) this.settleSoon(this.ime ? IME_QUIET_MS : 0)
      return
    }
    const file = this.live.text.toString()
    const start = startOf(file)
    const was = this.start
    if (edits.some((e) => e.at < was)) {
      // The body as the editor has it, read before the file is replaced: read after, it would be
      // the new file's own, and a change to the text made with the front matter would be missed.
      const had = this.body()
      this.file = file
      if (file.slice(start) === had) this.start = start
      else this.resync()
      return
    }
    const oldLength = this.body().length
    this.file = file
    this.start = start
    const body = file.slice(start)
    const moved = edits.map((e) => ({ ...e, at: e.at - was }))
    if (!this.spans || !this.windowed(moved, body, oldLength)) this.resync()
    this.opts.onRemote?.(this.body())
    if (this.opts.onArrived) this.arrived(event, tr)
  }

  /** Tells where the text a change from elsewhere inserted now is in the editor. */
  private arrived(event: Y.YTextEvent, tr: Y.Transaction) {
    const { ranges, client } = eventInserts(event, tr)
    if (client === null || !ranges.length) return
    const end = this.file.length
    const out: { from: number; to: number }[] = []
    for (const r of ranges) {
      if (r.to <= this.start || r.from >= end) continue
      const from = this.fromFile(Math.max(r.from, this.start))
      const to = this.fromFile(Math.min(r.to, end))
      if (from !== null && to !== null && to > from) out.push({ from, to })
    }
    if (out.length) this.opts.onArrived!(out, client)
  }

  /**
   * A change from elsewhere, read again only in the blocks it touched (and checked against the
   * block on each side, which must read as before). False when that cannot be done: everything is
   * read again then.
   */
  private windowed(edits: TextEdit[], body: string, oldLength: number): boolean {
    const spans = this.spans!
    const tail = this.tail
    if (tail && edits.some((e) => e.at + e.del >= tail.from)) return false
    const hit = new Set<number>()
    spans.forEach((s, k) => {
      if (edits.some((e) => e.at <= s.to && e.at + e.del >= s.from)) hit.add(k)
    })
    if (!hit.size) return false
    const a = Math.min(...hit)
    const b = Math.max(...hit) + 1
    let wa = a - 1
    while (wa >= 0 && spans[wa]!.virtual) wa--
    let wb = b
    while (wb < spans.length && spans[wb]!.virtual) wb++
    const delta = edits.reduce((n, e) => n + e.ins.length - e.del, 0)
    const winFrom = wa >= 0 ? spans[wa]!.from : 0
    const winTo = wb < spans.length ? spans[wb]!.to : tail ? tail.from : oldLength
    if (edits.some((e) => e.at < winFrom || e.at + e.del > winTo)) return false
    const text = body.slice(winFrom, winTo + delta)
    const defs = tail ? splitFootnotes(body).notes : new Map<string, string>()
    const map = blockMap(text, defs)
    if (!map) return false
    const blocks = map.blocks
    // The neighbours must still read as the same blocks, where they were.
    const first = wa >= 0 ? blocks[0] : null
    if (wa >= 0) {
      const s = spans[wa]!
      if (!first || first.from !== 0 || first.to !== s.to - s.from) return false
    }
    const lastB = wb < spans.length ? blocks[blocks.length - 1] : null
    if (wb < spans.length) {
      const s = spans[wb]!
      if (!lastB || lastB.to !== text.length || lastB.to - lastB.from !== s.to - s.from)
        return false
      if (lastB === first) return false
    }
    const middle = blocks.slice(wa >= 0 ? 1 : 0, wb < spans.length ? -1 : undefined)
    const fresh = middle.flatMap((m) => m.nodes)
    // Up to the first replaced span: what stays.
    const c = this.container(this.editor.state.doc)
    if (!c) return false
    const kids = this.children(c.node)
    const before = spans.slice(0, a).reduce((x, s) => x + s.nodes.length, 0)
    const count = spans.slice(a, b).reduce((x, s) => x + s.nodes.length, 0)
    if (!fresh.length && before + count === kids.length && before === 0) return false
    let pos = c.start
    for (let k = 0; k < before; k++) pos += kids[k]!.nodeSize
    let end = pos
    for (let k = before; k < before + count; k++) end += kids[k]!.nodeSize
    const ok = this.put(pos, end, fresh)
    if (!ok) return false
    // The spans after this change.
    const c2 = this.container(this.editor.state.doc)!
    const kids2 = this.children(c2.node)
    const made: Span[] = []
    let x = before
    for (const m of middle) {
      const nodes = kids2.slice(x, x + m.nodes.length)
      x += m.nodes.length
      made.push({ from: winFrom + m.from, to: winFrom + m.to, nodes, ids: '' })
    }
    const restFrom = x
    const after = spans.slice(b).map((s) => shift(s, delta))
    let y = restFrom
    for (const s of after) {
      s.nodes = kids2.slice(y, y + s.nodes.length)
      y += s.nodes.length
    }
    if (y !== kids2.length) return false
    const nextSpans = [...spans.slice(0, a), ...made, ...after]
    this.spans = nextSpans
    if (tail) this.tail = { from: tail.from + delta, to: tail.to + delta }
    this.refreshIds(kids2)
    this.last = c2.node
    return true
  }

  /** Every span's footnote ids as the plan now writes them. */
  private refreshIds(kids: PMNodeType[]) {
    if (!this.spans) return
    const plan = this.planFor(kids)
    let index = 0
    for (const s of this.spans) {
      s.ids = s.nodes
        .map((node) => this.mdOf(node, plan, index++).ids)
        .join(' ')
        .trim()
    }
    this.defsMd = plan ? notesMarkdown(plan.plan) : ''
  }

  /**
   * Puts `nodes` in place of the editor's blocks between `from` and `to` as the smallest change,
   * marked remote. Authorship marks (which the Markdown never holds) are not a difference.
   */
  private put(from: number, to: number, nodes: PMNode[]): boolean {
    const { state } = this.editor
    let next: Fragment
    try {
      next = Fragment.fromArray(nodes.map((n) => state.schema.nodeFromJSON(n)))
    } catch {
      return false
    }
    const au = state.schema.marks.authorship
    const plainDoc = au ? state.tr.removeMark(from, to, au).doc : state.doc
    const now = plainDoc.slice(from, to).content
    next = keepTypedSpace(state, from, to, now, next)
    const start = now.findDiffStart(next)
    if (start === null) return true
    const end = now.findDiffEnd(next)
    let a = end?.a ?? now.size
    let b = end?.b ?? next.size
    const overlap = start - Math.min(a, b)
    if (overlap > 0) {
      a += overlap
      b += overlap
    }
    let tr = META(state.tr)
    try {
      tr.replace(from + start, from + a, sliceFragment(next, start, b))
    } catch {
      tr = META(state.tr)
    }
    // The smallest change is checked: cut through a table or a list, ProseMirror may mend the
    // structure in its own way. Then the blocks go in whole (the caret moves only in that case).
    const got = tr.docChanged ? tr.doc.slice(from, from + next.size).content : null
    const plainGot = got && au ? stripMark(got, au) : got
    if (!plainGot || !plainGot.eq(next)) {
      tr = META(state.tr)
      tr.replaceWith(from, to, next)
    }
    this.applying = true
    try {
      this.editor.view.dispatch(keepDomSelection(this.editor.view, tr))
    } finally {
      this.applying = false
    }
    return true
  }

  /**
   * Reads the whole body again and makes the editor match it, changing only what differs. Used on
   * binding, after a composition, and whenever a change cannot be read block by block.
   */
  resync() {
    if (this.destroyed) return
    this.file = this.live.text.toString()
    this.start = startOf(this.file)
    const body = this.body()
    // A script is read whole, a line per paragraph: its lines are not Markdown blocks.
    const map = this.script ? null : blockMap(body)
    const c = this.container(this.editor.state.doc)
    if (!c) return
    let target: PMNode[] = this.script
      ? scriptNodes(body)
      : map
        ? map.blocks.flatMap((b) => b.nodes)
        : (markdownToDoc(body).content ?? [])
    // An empty paragraph at the end (where the caret goes after a heading) is not a difference.
    const kids = this.children(c.node)
    const lastKid = kids[kids.length - 1]
    if (
      !this.script &&
      lastKid &&
      isEmptyPara(lastKid) &&
      target[target.length - 1]?.type !== 'paragraph'
    )
      target = [...target, { type: 'paragraph' }]
    if (!target.length) target = [{ type: 'paragraph' }]
    this.put(c.start, c.start + c.node.content.size, target)
    const c2 = this.container(this.editor.state.doc)!
    this.last = c2.node
    this.tail = map?.notes ?? null
    this.spans = map ? this.assign(this.children(c2.node), map.blocks) : null
    if (this.spans) this.refreshIds(this.children(c2.node))
  }

  /** The editor's blocks shared out to the Markdown's: empty paragraphs it alone has are virtual. */
  private assign(kids: PMNodeType[], blocks: { from: number; to: number; nodes: PMNode[] }[]) {
    const out: Span[] = []
    let extra = kids.length - blocks.reduce((n, b) => n + b.nodes.length, 0)
    if (extra < 0) return null
    let k = 0
    let at = 0
    for (const b of blocks) {
      while (extra > 0 && kids[k] && isEmptyPara(kids[k]!)) {
        out.push({ from: at, to: at, nodes: [kids[k]!], ids: '', virtual: true })
        k++
        extra--
      }
      const nodes = kids.slice(k, k + b.nodes.length)
      if (nodes.length !== b.nodes.length || nodes.some((n, x) => n.type.name !== b.nodes[x]!.type))
        return null
      out.push({ from: b.from, to: b.to, nodes, ids: '' })
      k += nodes.length
      at = b.to
    }
    while (k < kids.length) {
      if (!isEmptyPara(kids[k]!)) return null
      out.push({ from: at, to: at, nodes: [kids[k]!], ids: '', virtual: true })
      k++
    }
    return out
  }
}

/**
 * A whole book's scene sections, each with where its content starts: found once for a document,
 * for every binding of the view. Each binding looking for its own section, at every change, read
 * the list of sections once per scene: a hundred scenes, ten thousand looks per key.
 */
const sections = new WeakMap<PMNodeType, Map<string, { node: PMNodeType; start: number }>>()
function sectionsOf(doc: PMNodeType): Map<string, { node: PMNodeType; start: number }> {
  let found = sections.get(doc)
  if (!found) {
    found = new Map()
    const all = found
    doc.forEach((node, pos) => {
      const id = node.type.name === 'sceneSection' ? String(node.attrs.id) : null
      if (id !== null && !all.has(id)) all.set(id, { node, start: pos + 1 })
    })
    sections.set(doc, found)
  }
  return found
}

// ---------------------------------------------------------------- text against Markdown

/**
 * A block's text characters in order: each one's editor position (from the block's start) and
 * the offset of the same character in the block's Markdown. Found greedily, the Markdown read
 * forward from the last character found, so delimiters, escapes and list markers are stepped over.
 */
interface Alignment {
  pos: number[]
  md: number[]
}

function align(nodes: PMNodeType[], md: string): Alignment {
  const pos: number[] = []
  const chars: string[] = []
  let at = 0
  for (const n of nodes) {
    n.descendants((child, p) => {
      if (child.isText) {
        const t = child.text!
        for (let i = 0; i < t.length; i++) {
          pos.push(at + p + 1 + i)
          chars.push(t[i]!)
        }
      } else if (child.type.name === 'hardBreak') {
        pos.push(at + p + 1)
        chars.push('\n')
      }
      return true
    })
    at += n.nodeSize
  }
  const out: number[] = []
  let m = 0
  for (const ch of chars) {
    // Not too far ahead: a character the Markdown does not hold must not swallow the rest.
    const j = md.indexOf(ch, m)
    if (j >= 0 && j - m <= 64) {
      out.push(j)
      m = j + 1
    } else out.push(m)
  }
  return { pos, md: out }
}

function shiftAlignment(a: Alignment, at: number): Alignment {
  return at ? { pos: a.pos.map((p) => p + at), md: a.md } : a
}

/** The Markdown offset of an editor position: before the character there, or after the one before. */
function mdOffset(a: Alignment, pos: number): number {
  let prev = -1
  for (let i = 0; i < a.pos.length; i++) {
    if (a.pos[i] === pos) return a.md[i]!
    if (a.pos[i]! > pos) break
    prev = i
  }
  return prev >= 0 ? a.md[prev]! + 1 : 0
}

/** The editor position of a Markdown offset in a block: the reverse of `mdOffset`. */
function posAt(a: Alignment, off: number, at: number, nodes: PMNodeType[]): number {
  let prev = -1
  for (let i = 0; i < a.md.length; i++) {
    if (a.md[i] === off) return a.pos[i]!
    if (a.md[i]! > off) break
    prev = i
  }
  if (prev >= 0) return a.pos[prev]! + 1
  // Before any text: the start of the block's first text, or inside an empty block.
  const first = a.pos[0]
  if (first !== undefined) return first
  const node = nodes[0]
  return node && node.isTextblock ? at + 1 : at
}

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

function shift(s: Span, d: number): Span {
  return d ? { ...s, from: s.from + d, to: s.to + d } : s
}

/** A slice of a fragment between two positions, open where it cuts through a block. */
function sliceFragment(frag: Fragment, from: number, to: number): Slice {
  // Wrap in a throwaway node so ProseMirror can resolve positions in the fragment.
  const first = frag.firstChild
  if (!first) return Slice.empty
  const schema = first.type.schema
  return schema.topNodeType.create(null, frag).slice(from, to)
}

/** A fragment without one mark. */
function stripMark(frag: Fragment, mark: MarkType): Fragment {
  const nodes: PMNodeType[] = []
  frag.forEach((n) => {
    if (n.isText) nodes.push(mark.isInSet(n.marks) ? n.mark(mark.removeFromSet(n.marks)) : n)
    else nodes.push(n.copy(stripMark(n.content, mark)))
  })
  return Fragment.fromArray(nodes)
}

/** A node as the Markdown writer reads it. */
function nodeJson(n: PMNodeType): PMNode {
  return n.toJSON() as PMNode
}
