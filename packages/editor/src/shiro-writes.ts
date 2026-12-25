import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { findAllInDoc, rangeReads, type TextRange } from './ai'
import { insertProse } from './ghost'
import { sceneRange } from './scenes'

/**
 * Shiro writing in the text from the chat (Ask Shiro edits). While the model writes an edit, the
 * passage it replaces is struck through and the new words stream in after it on Shiro's pale wash,
 * followed by Shiro's caret like a co-writer's: a thin line with a flag holding Shiro's name and
 * three typing dots, for as long as it writes (Stop under the pointer). Once the edit lands, the
 * struck words fade away and the new ones stay highlighted until the writer's next keystroke or
 * for ten seconds (an outside agent's for a few seconds, then hoverable): hovering them shows what
 * they replaced. No rule in the margin: that belongs to the edit's card in the chat.
 * Decorations only; the text changes when the edit lands.
 */

/** An edit on its way, as the chat's model writes it. */
export interface WritingNow {
  /** The scene, in the continuous view where several scenes share the editor. */
  scene?: string
  kind: 'replace' | 'insert'
  old?: string
  anchor?: string
  position?: 'before' | 'after'
  /**
   * A scene written into its page: a whole one into an empty scene, or its next part after what it
   * holds (With AI's draft going on after a pause). It shows for as long as the scene reads as it
   * did when the edit began: once its words land there, the text itself takes its place.
   */
  full?: boolean
  /** Markdown, as far as it has come. */
  text: string
  /** Who writes, when not Shiro: the name on the flag. */
  by?: string
  /** The page is Shiro's (With AI's first draft): no wash on the words on their way. */
  quiet?: boolean
  /**
   * The scene holds only a template's headings and prompts (core `unwritten`): with `full`, they
   * give way whole to the words on their way, laid under the same headings, as they will when the
   * words land. Checked again here: a scene with words of its own hides nothing.
   */
  unwritten?: boolean
  /**
   * Before the first word of a whole scene: lines said under Shiro's caret (what it is doing, the
   * scene's brief). Laid over the empty scene, not in the text's flow, so they go with the first
   * word and the page does not move.
   */
  waiting?: string[]
}

/** An edit that landed, still marked in the margin. */
export interface ShiroChange {
  id: string
  scene?: string
  /** What the passage read before; empty for words added. */
  old: string
  new: string
  /** An outside agent's name, when it wrote it. */
  by?: string
  range: TextRange
  /** The words as they read in the editor when they landed: once the writer edits them, the mark goes. */
  seen: string
  /** The wash is still on (the first moments). */
  fresh: boolean
  /** When it landed here. */
  at: number
  /**
   * An outside agent's words keep their wash for `AGENT_MARK_MS` after they land: when it was
   * taken off, once it has been.
   */
  seenAt?: number
}

interface Arrival {
  from: number
  to: number
  at: number
}

interface Landing {
  id: string
  scene?: string
  old: string
  new: string
  by?: string
  near?: number
  until: number
  /** The edit this part of a change came with: its paragraphs are found in their order. */
  group?: string
  /** Marked before (a scene opened again, the app reloaded): hoverable at once, no wash. */
  read?: boolean
}

/** A change as it lands in the editor (`shiroLanded`). */
export interface LandedEdit {
  scene?: string
  old: string
  new: string
  by?: string
  /** One edit's parts, for their paragraphs to be found in order (`splitLanded`). */
  group?: string
  /** Already washed once: it comes back hoverable only, with no wash and no struck words. */
  read?: boolean
}

interface Gone {
  id: string
  pos: number
  text: string
  at: number
}

interface WritesState {
  now: WritingNow | null
  /** Where the edit on its way shows: the struck passage, or the point the words go. */
  target: TextRange | null
  /** What the scene read when a `full` edit began; null until the scene is in this editor. */
  base: string | null
  started: number
  arrived: Arrival[]
  /** When the edit ended, if it has not landed here yet: it stays until its words arrive. */
  ending: number | null
  landing: Landing[]
  changes: ShiroChange[]
  gone: Gone[]
  decos: DecorationSet
}

type Meta =
  | { now: WritingNow | null }
  | { land: LandedEdit[] }
  | { expire: true }
  | { drop: string }
  | { settle: true; all?: boolean }
  | { clear: true }

export const shiroWritesKey = new PluginKey<WritesState>('shiroWrites')

const FRESH_MS = 2600
/** How long the new words stay highlighted, if the writer does not type first. */
export const SHIRO_MARK_MS = 10_000
/**
 * An outside agent's words keep their wash this long after they land in the open text, then it
 * fades, whether or not they were on screen: the line under the scene's title and the list under
 * the agent's face still say what changed. The wash waited to be seen before (the app checked what
 * was on screen), and stayed until the writer typed whenever that check missed. The words stay
 * hoverable (what they replaced, Undo) until the writer types in the scene or opens another.
 */
export const AGENT_MARK_MS = 3000
const keptUntilTyping = (c: ShiroChange) => !!c.by
/** An agent's words whose wash is still on. */
const washed = (c: ShiroChange) => !!c.by && c.seenAt === undefined
/** When a change's mark is due to go, or null when it stays until the writer types. */
const goesAt = (c: ShiroChange) => (keptUntilTyping(c) ? null : c.at + SHIRO_MARK_MS)
const GONE_MS = 700
const LAND_WAIT_MS = 4000
/**
 * An outside agent's edit waits longer for its words: on Shiro Cloud it lands only once every
 * device had the time to play it (up to six seconds), then travels here.
 */
const AGENT_LAND_WAIT_MS = 10_000
const END_MS = 600

/** How long until the next mark is due to change, or null when none is. */
function nextDue(st: WritesState): number | null {
  const t = now()
  const due = [
    ...st.gone.map((g) => g.at + GONE_MS),
    ...st.changes.filter((c) => c.fresh).map((c) => c.at + FRESH_MS),
    ...st.changes.filter(washed).map((c) => c.at + AGENT_MARK_MS),
    ...st.changes.flatMap((c) => {
      const at = goesAt(c)
      return at === null ? [] : [at]
    }),
    ...st.landing.map((l) => l.until),
    ...(st.ending !== null ? [st.ending + END_MS] : []),
  ]
  return due.length ? Math.max(16, Math.min(...due) - t) : null
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
let seq = 0

/** The text as it reads on the page: no Markdown marks, paragraph breaks as line breaks. */
function plain(s: string) {
  return s.replace(/[*_]|\[\[|\]\]/g, '').replace(/\n\s*\n/g, '\n')
}
/**
 * `raw` from `start` to `end` as the page reads it: `plain`, and a heading's `##` gone too, where a
 * line starts (the start of the slice only when it starts a line of `raw`).
 */
function plainOf(raw: string, start: number, end: number) {
  const lineStart = start === 0 || raw[start - 1] === '\n'
  const s = raw
    .slice(start, end)
    .replace(/(^|\n)[ \t]*#{1,6}[ \t]+/g, (m, nl: string, at: number) =>
      at === 0 && !nl && !lineStart ? m : nl,
    )
  return plain(s)
}

/** Where `text` is in `scene` (or anywhere), nearest `near`. */
function locate(state: EditorState, text: string, scene?: string, near?: number): TextRange | null {
  const within = scene ? sceneRange(state, scene) : null
  // A scene the continuous view does not hold: not here.
  if (scene && !within && state.doc.firstChild?.type.name === 'sceneSection') return null
  const all = findAllInDoc(state, text).filter(
    (r) => !within || (r.from >= within.from && r.to <= within.to),
  )
  if (!all.length) return null
  if (near === undefined) return all[0]!
  return all.reduce((b, r) => (Math.abs(r.from - near) < Math.abs(b.from - near) ? r : b))
}

/**
 * Where a scene is in this editor: its section in the continuous view, the whole document in an
 * editor of one scene (which has no sections), or null when it is not here. A whole scene written
 * by an agent into an editor of one scene showed nothing on its way: the scene was looked for as a
 * section, and not found.
 */
function scopeOf(state: EditorState, scene?: string): TextRange | null {
  const whole = { from: 0, to: state.doc.content.size }
  if (!scene) return whole
  const r = sceneRange(state, scene)
  if (r) return r
  return state.doc.firstChild?.type.name === 'sceneSection' ? null : whole
}

/** The end of the last textblock in the scene (or the document). */
function endOf(state: EditorState, scene?: string): number | null {
  const within = scopeOf(state, scene)
  if (!within) return null
  let end: number | null = null
  state.doc.nodesBetween(within.from, within.to, (node, pos) => {
    if (node.isTextblock) end = pos + 1 + node.content.size
    return !node.isTextblock
  })
  return end
}

/** What the scene (or the document) reads, or null when the scene is not in this editor. */
function textIn(state: EditorState, scene?: string): string | null {
  const r = scopeOf(state, scene)
  return r ? state.doc.textBetween(r.from, r.to, ' ', ' ').trim() : null
}

function targetOf(
  state: EditorState,
  w: WritingNow,
  was: TextRange | null,
  base: string | null,
): TextRange | null {
  if (w.kind === 'replace') return w.old ? locate(state, w.old, w.scene, was?.from) : null
  if (w.anchor) {
    const r = locate(state, w.anchor, w.scene, was?.from)
    if (!r) return null
    const at = w.position === 'before' ? r.from : r.to
    return { from: at, to: at }
  }
  if (w.full && textIn(state, w.scene) !== base) return null
  const end = endOf(state, w.scene)
  return end === null ? null : { from: end, to: end }
}

/** The words arriving, the newest soaking in from a blur, then the dot. */
function writingWidget(
  st: WritesState,
  stopLabel: string,
  name: string,
  toneOf?: (name: string) => string,
) {
  const w = st.now!
  const el = document.createElement('span')
  el.className = 'sw-live'
  if (w.by) el.dataset.agent = toneOf?.(w.by) ?? 'other'
  el.contentEditable = 'false'
  el.setAttribute('aria-hidden', 'true')
  const raw = w.text
  // Beside its anchor, a space keeps the words apart, as the edit will.
  const lead = w.kind === 'insert' && w.anchor && w.position !== 'before' && raw && !/^\s/.test(raw)
  const trail =
    w.kind === 'insert' && w.anchor && w.position === 'before' && raw && !/\s$/.test(raw)
  const lead2 = w.kind === 'replace' && raw ? ' ' : ''
  if (lead || lead2) el.append(' ')
  const t = now()
  let at = 0
  for (const a of st.arrived) {
    const start = Math.max(a.from, at)
    const end = Math.min(a.to, raw.length)
    if (end <= start) continue
    if (start > at) el.append(plainOf(raw, at, start))
    const span = document.createElement('span')
    span.className = 'sw-new'
    span.style.animationDelay = `${-Math.round(t - a.at)}ms`
    span.textContent = plainOf(raw, start, end)
    el.append(span)
    at = end
  }
  if (at < raw.length) el.append(plainOf(raw, at, raw.length))
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'sw-stop'
  b.tabIndex = -1
  b.setAttribute('aria-label', stopLabel)
  b.dataset.tooltip = stopLabel
  const caret = document.createElement('span')
  caret.className = 'sw-caret'
  // The flag stays while Shiro writes: its name, and dots that type (a square under the pointer).
  const flag = document.createElement('span')
  flag.className = 'sw-flag'
  const who = document.createElement('span')
  who.className = 'sw-name'
  who.textContent = w.by || name
  const dots = document.createElement('span')
  dots.className = 'sw-dots'
  for (let i = 0; i < 3; i++) {
    const d = document.createElement('span')
    d.className = 'sw-dot'
    // Running on from where it was, so the dots do not restart with each word.
    d.style.animationDelay = `${-Math.round((t - st.started) % 1200) + i * 160}ms`
    dots.append(d)
  }
  const square = document.createElement('span')
  square.className = 'sw-square'
  flag.append(who, dots, square)
  b.append(caret, flag)
  el.append(b)
  if (trail) el.append(' ')
  return el
}

/** Shiro's caret: a thin line with a flag holding its name and typing dots (Stop under the pointer). */
function caretButton(stopLabel: string, who: string, pause = false): HTMLElement {
  const b = document.createElement('button')
  b.type = 'button'
  // A quiet edit (With AI's first draft) is paused, not stopped: two bars under the pointer.
  b.className = pause ? 'sw-stop sw-pause' : 'sw-stop'
  b.tabIndex = -1
  b.setAttribute('aria-label', stopLabel)
  b.dataset.tooltip = stopLabel
  const caret = document.createElement('span')
  caret.className = 'sw-caret'
  const flag = document.createElement('span')
  flag.className = 'sw-flag'
  const name = document.createElement('span')
  name.className = 'sw-name'
  name.textContent = who
  const dots = document.createElement('span')
  dots.className = 'sw-dots'
  for (let i = 0; i < 3; i++) {
    const d = document.createElement('span')
    d.className = 'sw-dot'
    d.style.animationDelay = `${i * 160}ms`
    dots.append(d)
  }
  const square = document.createElement('span')
  square.className = 'sw-square'
  flag.append(name, dots, square)
  b.append(caret, flag)
  return b
}

/** How long a new stretch of words on a page takes to come up (`.sw-new`), then is plain text. */
const SOAK_MS = 300

/**
 * A paragraph as the page reads it: a line break inside it a space, no link brackets. Its emphasis
 * marks stay, for `liveRuns` to draw.
 */
const inPara = (s: string) =>
  s
    .replace(/\[\[|\]\]/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .trimEnd()

/** A stretch of a paragraph on its way, in italics, bold, or plain. */
interface LiveRun {
  text: string
  em: boolean
  strong: boolean
}
/**
 * A paragraph's emphasis, as the editor will draw it once it lands: `*…*` and `_…_` italic, `**…**`
 * bold. One still open runs to the end, as it will once its close comes. An underscore inside a
 * word is a letter. The marks were stripped, and a thought in italics was plain until it landed.
 */
export function liveRuns(text: string): LiveRun[] {
  const out: LiveRun[] = []
  let em = false
  let strong = false
  let buf = ''
  const flush = () => {
    if (!buf) return
    const last = out.at(-1)
    if (last && last.em === em && last.strong === strong) last.text += buf
    else out.push({ text: buf, em, strong })
    buf = ''
  }
  const word = (c: string | undefined) => !!c && /[\p{L}\p{M}\p{N}]/u.test(c)
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (c === '*' && text[i + 1] === '*') {
      flush()
      strong = !strong
      i++
    } else if (c === '*' || (c === '_' && !(word(text[i - 1]) && word(text[i + 1])))) {
      flush()
      em = !em
    } else buf += c
  }
  flush()
  return out
}

/** A block of the page on its way: a paragraph, a heading (`h2` for `##`), or a break (`hr`). */
type LiveTag = 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'hr'
const ATX_LINE = /^[ \t]*(#{1,6})[ \t]+(.*)$/
/** A thematic break, as Markdown reads it: the editor's own break (`***` once it lands). */
const BREAK_LINE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/

/**
 * Markdown on its way, as the page's blocks: paragraphs at blank lines, and a heading line a block
 * of its own wherever it stands (`## Steps` over its paragraph with no blank line between). A last
 * line of `#` alone may yet become a heading: it waits for its space.
 */
export function liveBlocks(text: string): { tag: LiveTag; text: string }[] {
  const body = text.trimStart().replace(/(^|\n)[ \t]*#{1,6}$/, '$1')
  const out: { tag: LiveTag; text: string }[] = []
  for (const block of body.split(/\n[ \t]*\n\s*/)) {
    let lines: string[] = []
    const flush = () => {
      if (lines.length) out.push({ tag: 'p', text: inPara(lines.join('\n')) })
      lines = []
    }
    const all = block.split('\n')
    for (const l of all) {
      if (BREAK_LINE.test(l)) {
        flush()
        out.push({ tag: 'hr', text: '' })
        continue
      }
      const m = ATX_LINE.exec(l)
      if (!m) {
        lines.push(l)
        continue
      }
      flush()
      out.push({
        tag: `h${m[1]!.length}` as LiveTag,
        text: inPara(m[2]!).replace(/[ \t]+#+$/, ''),
      })
    }
    // A block that is only a break opens its (empty) paragraph, dropped below if it is last.
    if (lines.length || !all.some((l) => ATX_LINE.test(l) || BREAK_LINE.test(l))) flush()
  }
  // A break with nothing after it yet opens no empty paragraph.
  while (out.length > 1 && out.at(-1)!.tag === 'p' && !out.at(-1)!.text) out.pop()
  return out.length ? out : [{ tag: 'p', text: '' }]
}

/**
 * A whole scene on its way into an empty one, drawn as the scene will be: the manuscript's own
 * paragraphs and headings in a block where the scene's empty one was, Shiro's caret after the last word. Landing
 * then changes nothing on the page (one unbroken run on a wash became paragraphs, and the page
 * jumped by their spacing). The block is one element for as long as the scene is written: each
 * tick adds its words to the last paragraph in place, where rebuilding the whole scene's text 25
 * times a second halved the frame rate.
 */
/** A block of the live page: its element, the run its words are in, and those words' emphasis. */
interface LivePara {
  p: HTMLElement
  run: HTMLElement
  tag: LiveTag
  runs: (LiveRun & { el: HTMLElement })[]
}

class LivePage {
  private el: HTMLElement | null = null
  private id = ''
  private text = ''
  private shown: string[] = []
  private paras: LivePara[] = []
  /** The paragraphs that cannot change any more, and where the text after them starts. */
  private ready = { at: 0, count: 0 }
  private caret: HTMLElement | null = null
  private fresh: { span: HTMLElement; at: number }[] = []
  private note: HTMLElement | null = null

  /** The block for this edit, brought up to its words. */
  dom(w: WritingNow, stopLabel: string, name: string, toneOf?: (name: string) => string) {
    const id = `${w.scene ?? ''}|${w.by ?? ''}|${w.quiet ? 'q' : ''}`
    if (!this.el || id !== this.id || !w.text.startsWith(this.text)) {
      // Another edit, or the same one with its words revised: drawn again whole, without the fade.
      const el = this.el && id === this.id ? this.el : document.createElement('div')
      el.replaceChildren()
      el.style.minHeight = ''
      el.className = `sw-live sw-page${w.quiet ? ' sw-quiet' : ''}`
      if (w.by) el.dataset.agent = toneOf?.(w.by) ?? 'other'
      else delete el.dataset.agent
      el.contentEditable = 'false'
      el.setAttribute('aria-hidden', 'true')
      this.el = el
      this.id = id
      this.shown = []
      this.paras = []
      this.fresh = []
      this.note = null
      this.caret = caretButton(stopLabel, w.by || name, !!w.quiet)
      this.grow(w.text, false)
    } else if (w.text !== this.text) this.grow(w.text, true)
    else this.settle()
    // Pause becomes Pause now once pressed: the caret says what a press does now.
    if (this.caret && this.caret.getAttribute('aria-label') !== stopLabel) {
      this.caret.setAttribute('aria-label', stopLabel)
      this.caret.dataset.tooltip = stopLabel
    }
    this.waiting(w.text.trim() ? [] : (w.waiting ?? []))
    return this.el
  }

  forget() {
    this.el = null
    this.id = ''
    this.text = ''
    this.note = null
  }

  /**
   * The lines under the caret before the first word, or none. They are in the scene's flow, so
   * its section holds them: laid over the scene out of the flow, they ran past an empty scene's
   * end, where the section's paint containment (`content-visibility: auto`) cut them off and the
   * next scene's title came over them. When the words come, the block keeps the height it had
   * with them, so the scenes below do not move up as the first word takes their place.
   */
  private waiting(lines: string[]) {
    const said = lines.filter((l) => l.trim())
    if (!said.length) {
      if (this.note) {
        const h = this.el!.offsetHeight
        if (h) this.el!.style.minHeight = `${h}px`
        this.note.remove()
      }
      this.note = null
      return
    }
    if (!this.note) {
      this.note = document.createElement('div')
      this.note.className = 'sw-waiting'
      this.el!.append(this.note)
    }
    const now = Array.from(this.note.children, (c) => c.textContent ?? '')
    if (now.join('\n') === said.join('\n')) return
    this.note.replaceChildren(
      ...said.map((l) => {
        const p = document.createElement('p')
        p.textContent = l
        return p
      }),
    )
  }

  /** Words that have come up are plain text again: one text node a paragraph, not a span a tick. */
  private settle() {
    const t = now()
    const done = this.fresh.filter((f) => t - f.at >= SOAK_MS)
    if (!done.length) return
    this.fresh = this.fresh.filter((f) => t - f.at < SOAK_MS)
    const runs = new Set<Node>()
    for (const f of done) {
      const run = f.span.parentNode
      if (!run) continue
      f.span.replaceWith(f.span.textContent ?? '')
      runs.add(run)
    }
    for (const r of runs) r.normalize()
  }

  private grow(text: string, fade: boolean) {
    this.settle()
    const on = fade && text.startsWith(this.text)
    this.text = text
    // Only the text after the last paragraph that cannot change any more is read again: the
    // whole scene was parsed again 25 times a second.
    if (!on) this.ready = { at: 0, count: 0 }
    const parts = liveBlocks(text.slice(this.ready.at))
    const t = now()
    for (let j = Math.max(0, this.paras.length - 1 - this.ready.count); j < parts.length; j++) {
      const i = this.ready.count + j
      const { tag, text: now_ } = parts[j]!
      let para = this.paras[i]
      if (!para) {
        const p = document.createElement(tag)
        const run = document.createElement('span')
        run.className = 'sw-run'
        if (tag !== 'hr') p.append(run)
        this.el!.append(p)
        para = { p, run, tag, runs: [] }
        this.paras.push(para)
      } else if (para.tag !== tag) {
        // Its words turned out a heading or a break (or no longer one): the same run, in a block
        // of its kind; a break holds none.
        const p = document.createElement(tag)
        if (tag !== 'hr') p.append(para.run)
        para.p.replaceWith(p)
        para.p = p
        para.tag = tag
      }
      const was = this.shown[i] ?? ''
      if (now_ === was) continue
      this.shown[i] = now_
      this.draw(para, now_, fade, t)
    }
    // The caret goes with the last paragraph, never into a break.
    let host: LivePara | undefined
    for (let k = this.paras.length - 1; k >= 0 && !host; k--)
      if (this.paras[k]!.tag !== 'hr') host = this.paras[k]
    if (host && this.caret && this.caret.parentNode !== host.p) host.p.append(this.caret)
    // What comes before the last blank line is settled, its last block too: the next tick reads
    // from there. Counted with a word after it, so the rules for the text's very end do not apply.
    const tail = text.slice(this.ready.at)
    const sep = /\n[ \t]*\n\s*/g
    let cut: { end: number; next: number } | null = null
    for (let m = sep.exec(tail); m; m = sep.exec(tail))
      cut = { end: m.index, next: m.index + m[0].length }
    if (cut && cut.end > 0 && cut.next < tail.length) {
      const n = liveBlocks(`${tail.slice(0, cut.end)}\n\nx`).length - 1
      if (this.ready.count + n < this.paras.length)
        this.ready = { at: this.ready.at + cut.next, count: this.ready.count + n }
    }
  }

  /**
   * A paragraph's words, its emphasis drawn: words that only grew are added in place (faded in
   * with `fade`); anything else draws the run again.
   */
  private draw(para: LivePara, text: string, fade: boolean, t: number) {
    if (para.tag === 'hr') return
    const runs = liveRuns(text)
    const had = para.runs
    const grows =
      runs.length >= had.length &&
      had.every((h, k) => {
        const r = runs[k]!
        return (
          r.em === h.em &&
          r.strong === h.strong &&
          (k < had.length - 1 ? r.text === h.text : r.text.startsWith(h.text))
        )
      })
    if (!grows) {
      this.fresh = this.fresh.filter((f) => !para.run.contains(f.span))
      para.run.replaceChildren()
      para.runs = []
    }
    runs.forEach((r, k) => {
      let at = para.runs[k]
      if (!at) {
        // Plain words straight in the run; italics and bold in the editor's own marks.
        let el: HTMLElement = para.run
        if (r.strong) el = el.appendChild(document.createElement('strong'))
        if (r.em) el = el.appendChild(document.createElement('em'))
        if (el === para.run) el = para.run.appendChild(document.createElement('span'))
        at = { ...r, text: '', el }
        para.runs.push(at)
      }
      const more = r.text.slice(at.text.length)
      at.text = r.text
      if (!more) return
      if (fade && grows) {
        const span = document.createElement('span')
        span.className = 'sw-new'
        span.textContent = more
        at.el.append(span)
        this.fresh.push({ span, at: t })
      } else at.el.append(more)
    })
  }
}

function goneWidget(g: Gone) {
  const el = document.createElement('span')
  el.className = 'sw-gone'
  el.contentEditable = 'false'
  el.setAttribute('aria-hidden', 'true')
  el.style.animationDelay = `${-Math.round(now() - g.at)}ms`
  el.textContent = plain(g.text)
  return el
}

function build(
  state: EditorState,
  st: WritesState,
  stop: string,
  name: string,
  toneOf: ((name: string) => string) | undefined,
  page: LivePage,
): DecorationSet {
  const decos: Decoration[] = []
  for (const c of st.changes) {
    decos.push(
      Decoration.inline(
        c.range.from,
        c.range.to,
        c.by
          ? {
              // An agent's words: its colour for a few seconds, then hoverable only.
              class: `sw-text sw-by${c.seenAt !== undefined ? ' sw-read' : ''}`,
              'data-change': c.id,
              'data-agent': toneOf?.(c.by) ?? 'other',
            }
          : {
              class: c.fresh ? 'sw-text sw-fresh' : 'sw-text',
              'data-change': c.id,
              // The highlight's fade runs on from when it landed, whenever the marks are redrawn.
              style: `animation-delay: ${-Math.round(now() - c.at)}ms`,
            },
        { inclusiveStart: false, inclusiveEnd: false },
      ),
    )
  }
  for (const g of st.gone)
    decos.push(
      Decoration.widget(g.pos, () => goneWidget(g), {
        side: -1,
        key: `gone-${g.id}`,
        ignoreSelection: true,
      }),
    )
  if (st.now?.full && st.target) {
    // A whole scene: its paragraphs in a block after the scene's empty one, which gives way.
    const w = st.now
    const at = st.target.to
    const within = scopeOf(state, w.scene)
    // A scene of a template's headings and prompts alone gives way whole: the words on their way
    // are laid under the same headings, as they land. Anything else keeps its words on the page.
    let bare = !!w.unwritten && !!within
    if (bare && within)
      state.doc.nodesBetween(within.from, within.to, (node) => {
        if (node.isTextblock && node.content.size && node.type.name !== 'heading') bare = false
        return bare && !node.isTextblock
      })
    if (within)
      state.doc.nodesBetween(within.from, within.to, (node, pos) => {
        if (node.isTextblock && (bare || !node.content.size))
          decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'sw-replaced' }))
        return !node.isTextblock
      })
    decos.push(
      Decoration.widget(at + 1, () => page.dom(w, stop, name, toneOf), {
        side: -1,
        // One element for the whole scene: its words are added in place (LivePage).
        key: `live-page-${w.scene ?? ''}`,
        ignoreSelection: true,
      }),
    )
  } else if (st.now && st.target) {
    const r = st.target
    if (r.to > r.from) decos.push(Decoration.inline(r.from, r.to, { class: 'sw-old' }))
    decos.push(
      Decoration.widget(r.to, () => writingWidget(st, stop, name, toneOf), {
        side: st.now.kind === 'insert' && st.now.position === 'before' ? -1 : 1,
        key: `live-${r.to}-${st.now.text.length}`,
        ignoreSelection: true,
      }),
    )
  }
  return DecorationSet.create(state.doc, decos)
}

const read = (state: EditorState, r: TextRange) => state.doc.textBetween(r.from, r.to, '\n')

/**
 * Follows each change through an edit. The writer typing in its words takes the mark off: they
 * made them theirs. Text put back from the file (a reload) keeps it, found again by its words.
 */
function follow(state: EditorState, tr: Transaction, list: ShiroChange[]): ShiroChange[] {
  const reload = !!tr.getMeta('shiroReplace')
  const out: ShiroChange[] = []
  for (const c of list) {
    const from = tr.mapping.map(c.range.from, 1)
    const to = tr.mapping.map(c.range.to, -1)
    if (to > from && read(state, { from, to }) === c.seen) {
      out.push({ ...c, range: { from, to } })
      continue
    }
    if (!reload) continue
    const r = locate(state, c.new, c.scene, from)
    if (r) out.push({ ...c, range: r, seen: read(state, r) })
  }
  return out
}

export interface ShiroWritesOptions {
  /** The caret's button, or Escape: stops the edit on its way (`now`), or pauses a quiet one. */
  onStop: (now: WritingNow | null) => void
  /** What the caret's button says for the edit on its way. */
  stopLabel: (now: WritingNow | null) => string
  /** The name on the caret's flag. */
  name: () => string
  /** The `data-agent` tone an outside agent's caret and words take its colour from. */
  toneOf?: (name: string) => string
}

export const ShiroWrites = Extension.create<ShiroWritesOptions>({
  name: 'shiroWrites',
  addOptions() {
    return { onStop: () => {}, stopLabel: () => 'Stop', name: () => 'Shiro' }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    const empty = (): WritesState => ({
      now: null,
      target: null,
      base: null,
      started: 0,
      arrived: [],
      ending: null,
      landing: [],
      changes: [],
      gone: [],
      decos: DecorationSet.empty,
    })
    let timer: ReturnType<typeof setTimeout> | null = null
    const page = new LivePage()
    return [
      new Plugin<WritesState>({
        key: shiroWritesKey,
        state: {
          init: empty,
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(shiroWritesKey) as Meta | undefined
            let st: WritesState = old
            if (tr.docChanged) {
              st = {
                ...st,
                changes: follow(state, tr, st.changes),
                gone: st.gone.map((g) => ({ ...g, pos: tr.mapping.map(g.pos, -1) })),
              }
            }
            if (meta && 'clear' in meta) st = empty()
            else if (meta && 'now' in meta) {
              if (meta.now) {
                const same =
                  st.now &&
                  st.now.scene === meta.now.scene &&
                  st.now.kind === meta.now.kind &&
                  st.now.old === meta.now.old &&
                  st.now.anchor === meta.now.anchor &&
                  meta.now.text.startsWith(st.now.text)
                const t = now()
                const prevLen = same ? st.now!.text.length : 0
                const arrived = (same ? st.arrived : []).filter((a) => t - a.at < 700)
                if (meta.now.text.length > prevLen)
                  arrived.push({ from: prevLen, to: meta.now.text.length, at: t })
                // The same scene written on: what it read before the first word still counts.
                const on =
                  st.now && !!st.now.full && !!meta.now.full && st.now.scene === meta.now.scene
                st = {
                  ...st,
                  now: meta.now,
                  base: on ? st.base : null,
                  started: same ? st.started : t,
                  arrived,
                  ending: null,
                }
              } else if (st.now) {
                // Done writing: until the words land here, they stay on screen.
                st = { ...st, ending: now() }
              }
            } else if (meta && 'land' in meta) {
              const t = now()
              st = {
                ...st,
                landing: [
                  ...st.landing,
                  ...meta.land.map((l) => ({
                    id: `c${++seq}`,
                    ...(l.scene ? { scene: l.scene } : {}),
                    old: l.old,
                    new: l.new,
                    ...(l.by ? { by: l.by } : {}),
                    ...(st.target ? { near: st.target.from } : {}),
                    ...(l.group ? { group: l.group } : {}),
                    ...(l.read ? { read: true } : {}),
                    until: t + (l.by ? AGENT_LAND_WAIT_MS : LAND_WAIT_MS),
                  })),
                ],
              }
            } else if (meta && 'drop' in meta)
              st = { ...st, changes: st.changes.filter((c) => c.id !== meta.drop) }
            else if (meta && 'settle' in meta)
              // An outside agent's words stay hoverable while the writer types elsewhere: only
              // the mark the writer types into goes (`follow`). Shiro's own step aside at once.
              st = { ...st, changes: meta.all ? [] : st.changes.filter(keptUntilTyping) }
            else if (meta && 'expire' in meta) {
              const t = now()
              st = {
                ...st,
                gone: st.gone.filter((g) => t - g.at < GONE_MS),
                changes: st.changes
                  .filter((c) => {
                    const at = goesAt(c)
                    return at === null || t < at
                  })
                  .map((c) => (c.fresh && t - c.at >= FRESH_MS ? { ...c, fresh: false } : c))
                  .map((c) => (washed(c) && t - c.at >= AGENT_MARK_MS ? { ...c, seenAt: t } : c)),
                landing: st.landing.filter((l) => l.until > t),
              }
              // Ended with nothing to land here (Manual, refused, another scene): it goes.
              if (st.ending !== null && !st.landing.length && t - st.ending >= END_MS)
                st = { ...st, now: null, ending: null }
            }
            // Edits that landed in the file: marked once their words are in the text here.
            if (st.landing.length && (tr.docChanged || (meta && 'land' in meta))) {
              const waiting: Landing[] = []
              const found: ShiroChange[] = []
              const gone: Gone[] = []
              /** Where the last part found of each edit ends: its next paragraph is after it. */
              const ends = new Map<string, number>()
              for (const l of st.landing) {
                const r = l.new.trim()
                  ? l.group
                    ? locatePart(state, l, ends.get(l.group), [...st.changes, ...found])
                    : locate(state, l.new, l.scene, l.near)
                  : null
                if (!r) {
                  waiting.push(l)
                  continue
                }
                if (l.group) ends.set(l.group, r.to)
                const t = now()
                found.push({
                  id: l.id,
                  ...(l.scene ? { scene: l.scene } : {}),
                  old: l.old,
                  new: l.new,
                  ...(l.by ? { by: l.by } : {}),
                  range: r,
                  seen: read(state, r),
                  fresh: !l.read,
                  at: t,
                  ...(l.read ? { seenAt: t } : {}),
                })
                // The words it replaced fade out where they were (a rewrite, not words added).
                if (!l.read && l.old.trim() && !l.new.includes(l.old.trim()))
                  gone.push({ id: l.id, pos: r.from, text: l.old, at: t })
              }
              if (found.length) {
                st = {
                  ...st,
                  landing: waiting,
                  changes: [
                    ...st.changes.filter((c) => !found.some((f) => overlaps(f, c))),
                    ...found,
                  ],
                  gone: [...st.gone, ...gone],
                }
                if (st.ending !== null) st = { ...st, now: null, ending: null }
              }
            }
            if (st.now?.full && st.base === null) st = { ...st, base: textIn(state, st.now.scene) }
            if (st.now && (tr.docChanged || meta))
              st = { ...st, target: targetOf(state, st.now, st.target, st.base) }
            if (!st.now && (st.target || st.base !== null)) st = { ...st, target: null, base: null }
            if (st === old) return old
            return {
              ...st,
              decos: build(state, st, opts.stopLabel(st.now), opts.name(), opts.toneOf, page),
            }
          },
        },
        view() {
          return {
            update(view) {
              const st = shiroWritesKey.getState(view.state)
              // The page's block keeps its element from tick to tick (its decoration's key does
              // not change), so its new words are added here.
              if (st?.now?.full && st.target)
                page.dom(st.now, opts.stopLabel(st.now), opts.name(), opts.toneOf)
              else page.forget()
              const due = st ? nextDue(st) : null
              // The soonest mark to change sets the time, whatever was waiting before.
              if (timer) clearTimeout(timer)
              timer = null
              if (due === null) return
              timer = setTimeout(() => {
                timer = null
                if (!view.isDestroyed)
                  view.dispatch(view.state.tr.setMeta(shiroWritesKey, { expire: true }))
              }, due)
            },
            destroy() {
              if (timer) clearTimeout(timer)
              timer = null
            },
          }
        },
        props: {
          decorations: (state) => shiroWritesKey.getState(state)?.decos,
          handleDOMEvents: {
            mousedown(view, e) {
              if ((e.target as HTMLElement | null)?.closest?.('.sw-stop')) {
                e.preventDefault()
                opts.onStop(shiroWritesKey.getState(view.state)?.now ?? null)
                return true
              }
              return false
            },
          },
          handleKeyDown(view, e) {
            const now = shiroWritesKey.getState(view.state)?.now
            if (e.key !== 'Escape' || !now) return false
            opts.onStop(now)
            return true
          },
        },
      }),
    ]
  },
})

function overlaps(a: { range: TextRange }, b: { range: TextRange }) {
  return a.range.from < b.range.to && b.range.from < a.range.to
}

/**
 * Where a part of a longer edit is (a paragraph of a scene written whole): not on words already
 * marked (a line of dialogue said twice is two marks), after the part before it when that was
 * found, else nearest where the edit was written.
 */
function locatePart(
  state: EditorState,
  l: Landing,
  after: number | undefined,
  taken: ShiroChange[],
): TextRange | null {
  const within = l.scene ? sceneRange(state, l.scene) : null
  if (l.scene && !within && state.doc.firstChild?.type.name === 'sceneSection') return null
  const all = findAllInDoc(state, l.new).filter(
    (r) =>
      (!within || (r.from >= within.from && r.to <= within.to)) &&
      !taken.some((c) => overlaps(c, { range: r })),
  )
  if (!all.length) return null
  if (after !== undefined) return all.find((r) => r.from >= after) ?? all[0]!
  if (l.near === undefined) return all[0]!
  const near = l.near
  return all.reduce((b, r) => (Math.abs(r.from - near) < Math.abs(b.from - near) ? r : b))
}

/** A Markdown block as the page reads it, for its words to be found: a heading without its `#`. */
const blockWords = (s: string) => s.replace(/^[ \t]*#{1,6}[ \t]+/, '').trim()
/** A scene's Markdown in its blocks (at blank lines), breaks and empty ones left out. */
function blocksOf(text: string): string[] {
  return text
    .split(/\n[ \t]*\n/)
    .map((b) => b.trim())
    .filter((b) => b && !BREAK_LINE.test(b))
}

/**
 * An edit that landed, in the parts the page marks: one a paragraph. A whole scene written (or
 * written again) was one mark over all of it, its card at the scene's end, and its Undo took the
 * whole scene out; now each paragraph is hoverable on its own, and Undo takes back that one.
 * Paragraphs a rewrite left as they were are not marked; paragraphs it changed one for one are
 * marked with what each read before; a run it rewrote into more or fewer paragraphs stays one
 * mark. An edit within one paragraph is returned as it is.
 */
export function splitLanded(old: string, next: string): { old: string; new: string }[] {
  const b = blocksOf(next)
  if (b.length < 2) return [{ old, new: next }]
  const a = old.trim() ? blocksOf(old) : []
  // The paragraphs both share, in order (longest common run of whole paragraphs).
  const n = a.length
  const m = b.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i]![j] =
        a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
  const out: { old: string; new: string }[] = []
  let ra: string[] = []
  let rb: string[] = []
  const flush = () => {
    if (rb.length) {
      if (!ra.length) for (const p of rb) out.push({ old: '', new: blockWords(p) })
      else if (ra.length === rb.length)
        rb.forEach((p, k) => out.push({ old: ra[k]!, new: blockWords(p) }))
      else out.push({ old: ra.join('\n\n'), new: rb.join('\n\n') })
    }
    ra = []
    rb = []
  }
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flush()
      i++
      j++
    } else if (j < m && (i >= n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) rb.push(b[j++]!)
    else ra.push(a[i++]!)
  }
  flush()
  return out.filter((c) => c.new.trim())
}

/** Shows the edit the chat's model is writing, or ends it (null). */
export function setShiroWriting(view: EditorView, w: WritingNow | null) {
  view.dispatch(view.state.tr.setMeta(shiroWritesKey, { now: w }))
}

/** Edits that landed in the scene's file: marked once their words are in the text. */
export function shiroLanded(view: EditorView, edits: LandedEdit[]) {
  if (edits.length) view.dispatch(view.state.tr.setMeta(shiroWritesKey, { land: edits }))
}

/**
 * Takes the highlights off what landed (the writer typed): Shiro's own words are theirs now. An
 * outside agent's stay hoverable until the writer types in them, or with `all`.
 */
export function settleShiroChanges(view: EditorView, o: { all?: boolean } = {}) {
  view.dispatch(
    view.state.tr.setMeta(shiroWritesKey, { settle: true, ...(o.all ? { all: true } : {}) }),
  )
}

/** Forgets every mark: another scene is open. */
export function clearShiroWrites(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(shiroWritesKey, { clear: true }))
}

export function shiroChanges(state: EditorState): ShiroChange[] {
  return shiroWritesKey.getState(state)?.changes ?? []
}

/** Where the edit on its way shows, if it does. */
export function shiroWritingAt(state: EditorState): TextRange | null {
  const st = shiroWritesKey.getState(state)
  return st?.now ? st.target : null
}

/**
 * Puts back what a change replaced (or takes out the words it added), as the writer's own edit
 * that Mod-Z takes back. False when its words are no longer there as Shiro wrote them.
 */
export function undoShiroChange(view: EditorView, id: string): boolean {
  const c = shiroChanges(view.state).find((x) => x.id === id)
  if (!c || !rangeReads(view.state, c.range, c.new)) return false
  const { state } = view
  const tr = state.tr
  let { from, to } = c.range
  if (c.old) {
    tr.delete(from, to)
    const ins = insertProse(state.apply(tr), from, c.old)
    for (const step of ins.steps) tr.step(step)
  } else {
    const $from = state.doc.resolve(from)
    const $to = state.doc.resolve(to)
    // Whole paragraphs added: they go, with no empty paragraph left behind (the first of a scene
    // too, when others stay).
    if (
      $from.parentOffset === 0 &&
      $to.parentOffset === $to.parent.content.size &&
      $from.depth === $to.depth &&
      ($from.before() > 0 || $from.node($from.depth - 1).childCount > 1)
    ) {
      from = $from.before()
      to = $to.after()
    } else if (state.doc.textBetween(from - 1, from) === ' ') from -= 1
    tr.delete(from, to)
  }
  tr.setMeta(shiroWritesKey, { drop: id })
  view.dispatch(tr)
  return true
}
