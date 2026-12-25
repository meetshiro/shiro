import {
  readScript,
  scriptKindStyle,
  specialFamily,
  type ScriptLine,
  type ScriptRole,
} from '@shiro/core'
import { Extension } from '@tiptap/core'
import { Fragment, Slice, type Node as PMNodeType, type Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { ghostKey } from './ghost'
import type { PMMark, PMNode } from './markdown'

/**
 * Scripts in the editor (docs/script). A screenplay or stage-play scene is Fountain, written as a
 * plain text editor would hold it: one paragraph per line of the file, an empty paragraph for a
 * blank line. Nothing in the document says what a line is. The layout (scene heading, cue,
 * dialogue, dual dialogue side by side) is read from the text with core's `readScript` as the
 * writer types, and drawn as decorations, so the file is always the text on screen.
 *
 * A script is either the whole document (one scene alone, `whole`) or a scene section whose
 * `format` is a script format (the continuous view). Inside one, typing is plain: Markdown's
 * shortcuts, smart typography and the slash and link menus stay out, since `#`, `>`, `/*`,
 * `[[` and straight quotes are Fountain's own.
 */

export const scriptKey = new PluginKey<ScriptState>('shiroScript')

/** Whether a scene format is written in Fountain. */
export const isScript = (format: unknown) => format === 'screenplay' || format === 'stage-play'

// ---------------------------------------------------------------- text <-> document

/** A Fountain body as paragraphs, one per line. */
export function scriptToDoc(text: string): PMNode {
  return { type: 'doc', content: scriptNodes(text) }
}

/** A Fountain body's lines as paragraph nodes (JSON). */
export function scriptNodes(text: string): PMNode[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) =>
      l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' },
    )
}

/** What a mark writes in Fountain: emphasis as Fountain writes it, anything else nothing. */
const FOUNTAIN_MARK: Record<string, string> = { italic: '*', bold: '**', underline: '_' }

function inlineText(content: readonly PMNode[] | undefined): string {
  let out = ''
  for (const n of content ?? []) {
    if (n.type === 'hardBreak') out += '\n'
    else if (n.type === 'text') {
      const ms = (n.marks ?? [])
        .map((m: PMMark) => FOUNTAIN_MARK[m.type])
        .filter((m): m is string => !!m)
      const open = ms.join('')
      out += `${open}${n.text ?? ''}${[...ms].reverse().join('')}`
    } else if (n.content) out += inlineText(n.content)
  }
  return out
}

/**
 * Paragraphs back as the Fountain body: one line each. A block that isn't a paragraph (pasted, or
 * made by a shortcut) gives its text, so nothing written is lost.
 */
export function docToScript(doc: PMNode): string {
  const lines: string[] = []
  const walk = (n: PMNode) => {
    if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'codeBlock')
      lines.push(inlineText(n.content))
    else if (
      n.content?.length &&
      n.content.every((c) => c.type === 'text' || c.type === 'hardBreak')
    )
      lines.push(inlineText(n.content))
    else for (const c of n.content ?? []) walk(c)
  }
  for (const c of doc.content ?? []) walk(c)
  return lines.join('\n')
}

/** Paragraph nodes for text going into a script (a paste, Shiro's ghost text). */
export function scriptSlice(schema: Schema, text: string): PMNodeType[] {
  return scriptNodes(text).map((n) => schema.nodeFromJSON(n))
}

// ---------------------------------------------------------------- where the scripts are

/** A script in the document: its position (the section, or -1 for the whole document). */
interface Container {
  /** Where its content starts. */
  start: number
  node: PMNodeType
  /** The section's position, for a node decoration; null for the whole document. */
  at: number | null
  /** A stage play: acts and scenes in capitals are headings. */
  stage: boolean
}

function containers(doc: PMNodeType, whole: boolean, stage: boolean): Container[] {
  if (whole) return [{ start: 0, node: doc, at: null, stage }]
  const out: Container[] = []
  doc.descendants((n, pos) => {
    if (n.type.name === 'sceneSection' && isScript(n.attrs.format)) {
      out.push({ start: pos + 1, node: n, at: pos, stage: n.attrs.format === 'stage-play' })
      return false
    }
    // A script passage in prose (`> [!script]`): its lines are laid out as a script's.
    if (isPassage(n)) {
      out.push({
        start: pos + 1,
        node: n,
        at: pos,
        stage: scriptKindStyle(n.attrs.kind) === 'stage',
      })
      return false
    }
    return n.type.name === 'sceneSection' || n.type.name === 'doc'
  })
  return out
}

/** A script passage inside prose: a special block of the script family. */
const isPassage = (n: PMNodeType) =>
  n.type.name === 'callout' && specialFamily(String(n.attrs.kind)) === 'script'

/** Whether a position is inside a script. */
export function inScript(state: EditorState, pos: number, whole?: boolean): boolean {
  const s = scriptKey.getState(state)
  if (!s && whole === undefined) return false
  if (whole ?? s!.whole) return true
  const $p = state.doc.resolve(Math.min(pos, state.doc.content.size))
  for (let d = $p.depth; d > 0; d--) {
    const n = $p.node(d)
    if (isPassage(n)) return true
    if (n.type.name === 'sceneSection') return isScript(n.attrs.format)
  }
  return false
}

// ---------------------------------------------------------------- layout

interface ScriptState {
  whole: boolean
  /** A cue being typed and the rest of the name it may be: where it goes and the letters. */
  hint: { pos: number; rest: string } | null
  /**
   * The fresh line Enter just made after a blank one, until the writer types or moves: a second
   * Enter there is taken, so writing Fountain's own blank line doesn't make two.
   */
  fresh: number | null
  decos: DecorationSet
  /** One scene alone: it has dual dialogue (the page becomes a grid). */
  dual: boolean
  /** Each script's lines as last read, by its node, with the open line they were read with. */
  cache: WeakMap<PMNodeType, { open: number; lines: ScriptLine[] }>
}

/** Which line of a container the caret is on, or -1. */
function openLine(c: Container, state: EditorState): number {
  const { from } = state.selection
  const end = c.start + c.node.content.size
  if (from < c.start || from > end) return -1
  let i = 0
  let found = -1
  c.node.forEach((child, offset) => {
    const a = c.start + offset
    if (from >= a && from <= a + child.nodeSize) found = i
    i++
  })
  return found
}

function rightAhead(lines: ScriptLine[], i: number): boolean {
  let j = i
  while (j < lines.length && lines[j]!.role === 'blank') j++
  return lines[j]?.dual === 'right'
}

/** Grid rows for dual dialogue: left speech and right speech start on the same row. */
function gridRows(lines: ScriptLine[]): { row: number; col: 'full' | 'left' | 'right' }[] {
  const out: { row: number; col: 'full' | 'left' | 'right' }[] = []
  let row = 1
  for (let i = 0; i < lines.length;) {
    const l = lines[i]!
    if (l.dual !== 'left') {
      out.push({ row: row++, col: 'full' })
      i++
      continue
    }
    // The left speech, the blank lines after it, then the right speech beside it.
    const top = row
    let r = row
    while (i < lines.length && lines[i]!.dual === 'left') {
      out.push({ row: r++, col: 'left' })
      i++
    }
    while (i < lines.length && lines[i]!.role === 'blank' && rightAhead(lines, i)) {
      out.push({ row: r++, col: 'left' })
      i++
    }
    let rr = top
    while (i < lines.length && lines[i]!.dual === 'right') {
      out.push({ row: rr++, col: 'right' })
      i++
    }
    row = Math.max(r, rr)
  }
  return out
}

/** A script's lines, read with the caret on line `open` (-1: not in it). */
function readLines(c: Container, open: number, cache: ScriptState['cache']): ScriptLine[] {
  let read = cache.get(c.node)
  if (!read || read.open !== open) {
    const texts: string[] = []
    c.node.forEach((n) => texts.push(n.textContent))
    read = { open, lines: readScript(texts, { ...(open >= 0 ? { open } : {}), stage: c.stage }) }
    cache.set(c.node, read)
  }
  return read.lines
}

const hasDual = (lines: ScriptLine[]) => lines.some((l) => l.dual)

/** What one script draws: its own box, and each line by its role. */
function scriptDecos(c: Container, lines: ScriptLine[]): Decoration[] {
  const decos: Decoration[] = []
  const dual = hasDual(lines)
  const rows = dual ? gridRows(lines) : null
  if (c.at !== null)
    decos.push(
      Decoration.node(c.at, c.at + c.node.nodeSize, {
        class: `script-scene${dual ? ' script-dual' : ''}${c.stage ? ' script-stage' : ''}`,
      }),
    )
  let i = 0
  c.node.forEach((child, offset) => {
    const l = lines[i]
    const g = rows?.[i]
    i++
    if (!l) return
    const from = c.start + offset
    const cls = [`sc`, `sc-${l.role}`]
    if (l.dual) cls.push(`sc-${l.dual}`)
    decos.push(
      Decoration.node(from, from + child.nodeSize, {
        class: cls.join(' '),
        'data-sc': l.role,
        ...(g
          ? {
              style: `grid-row:${g.row};grid-column:${g.col === 'full' ? '1 / -1' : g.col === 'left' ? '1' : '2'}`,
            }
          : {}),
      }),
    )
  })
  return decos
}

function layout(
  state: EditorState,
  opts: Pick<ScriptModeOptions, 'whole' | 'stage'>,
  cache: ScriptState['cache'],
): { decos: DecorationSet; dual: boolean } {
  const decos: Decoration[] = []
  let anyDual = false
  for (const c of containers(state.doc, opts.whole, opts.stage)) {
    const lines = readLines(c, openLine(c, state), cache)
    anyDual ||= hasDual(lines)
    decos.push(...scriptDecos(c, lines))
  }
  return { decos: DecorationSet.create(state.doc, decos), dual: anyDual }
}

/** The script a position is in, as `containers` finds it, or null. */
function containerAt(
  doc: PMNodeType,
  pos: number,
  whole: boolean,
  stage: boolean,
): Container | null {
  if (whole) return { start: 0, node: doc, at: null, stage }
  const $p = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)))
  for (let d = 1; d <= $p.depth; d++) {
    const n = $p.node(d)
    const at = $p.before(d)
    if (n.type.name === 'sceneSection' && isScript(n.attrs.format))
      return { start: at + 1, node: n, at, stage: n.attrs.format === 'stage-play' }
    if (isPassage(n))
      return { start: at + 1, node: n, at, stage: scriptKindStyle(n.attrs.kind) === 'stage' }
    if (n.type.name !== 'sceneSection') return null
  }
  return null
}

/**
 * The layout after the caret moved and the text did not. A line reads differently only while
 * the caret is on it or next to it, so the only scripts read again are the one the caret left
 * and the one it entered, and only when it changed line there. What is drawn is kept unless a
 * line then reads as something else. Every line of every scene was laid out again at each arrow
 * key before: several milliseconds a key in a screenplay of a hundred scenes.
 */
function caretLayout(
  state: EditorState,
  was: EditorState,
  opts: Pick<ScriptModeOptions, 'whole' | 'stage'>,
  prev: ScriptState,
): { decos: DecorationSet; dual: boolean } {
  const { doc } = state
  const here = containerAt(doc, state.selection.from, opts.whole, opts.stage)
  const there = containerAt(doc, was.selection.from, opts.whole, opts.stage)
  let decos = prev.decos
  for (const c of there && there.at !== here?.at ? [there, here] : [here]) {
    if (!c) continue
    const open = openLine(c, state)
    // What is drawn was read with the caret where it was: asked of the state before, not of the
    // cache, which another state made from this one may have filled since.
    const before = openLine(c, was)
    if (open === before) continue
    const old = readLines(c, before, prev.cache)
    const lines = readLines(c, open, prev.cache)
    if (
      old.length === lines.length &&
      old.every((l, i) => l.role === lines[i]!.role && l.dual === lines[i]!.dual)
    )
      continue
    // Dual dialogue came or went: whether any script has some is asked of them all.
    if (hasDual(old) !== hasDual(lines)) return layout(state, opts, prev.cache)
    const from = c.at ?? 0
    const to = from + c.node.nodeSize
    decos = decos
      .remove(decos.find(from, to).filter((d) => d.from >= from && d.to <= to))
      .add(doc, scriptDecos(c, lines))
  }
  return { decos, dual: prev.dual }
}

// ---------------------------------------------------------------- the extension

export interface ScriptModeOptions {
  /** The whole document is one script scene (one scene alone, in a script format). */
  whole: boolean
  /** That one scene is a stage play (acts and scenes are headings, the page is set for the stage). */
  stage: boolean
  /** Suggesting mode is on: typing goes through tracked changes, not straight in. */
  suggesting: () => boolean
  /**
   * Names a cue can take beyond the script's own (the book's characters, in capitals): a name
   * started in capitals on a cue's line is finished in grey, and Tab takes it.
   */
  names: () => readonly string[]
}

/** The rest of a cue being typed: what's left of the first name that starts with it. */
export function cueCompletion(
  typed: string,
  own: readonly string[],
  names: readonly string[],
): string | null {
  const t = typed.trimStart()
  if (!t || t !== t.toUpperCase() || !/\p{L}/u.test(t)) return null
  const seen = new Set<string>()
  for (const n of [...own, ...names]) {
    const name = n.toUpperCase()
    if (seen.has(name)) continue
    seen.add(name)
    if (name.length > t.length && name.startsWith(t)) return name.slice(t.length)
  }
  return null
}

// ---------------------------------------------------------------- elements by key

/**
 * The elements Tab steps through, as Final Draft does: outside a speech, action, cue, scene
 * heading and transition; inside one, dialogue and parenthetical. Shift-Tab goes back.
 */
const OUTSIDE: readonly ScriptRole[] = ['action', 'character', 'heading', 'transition']
const SPEECH: readonly ScriptRole[] = ['dialogue', 'parenthetical']

const speaks = (l: ScriptLine | undefined) =>
  !!l && (l.role === 'character' || l.role === 'parenthetical' || l.role === 'dialogue')

/** What a line is for Tab and Enter: an empty one is the speech's next line or new action. */
function elementOf(lines: readonly ScriptLine[], i: number): ScriptRole | null {
  const l = lines[i]
  if (!l) return null
  if (l.role === 'blank') return speaks(lines[i - 1]) ? 'dialogue' : 'action'
  return l.role
}

/** A line's words without what makes it its element: a forcing mark, a transition's `>`, brackets. */
function bare(raw: string, role: ScriptRole): string {
  const t = raw.trim()
  if (role === 'parenthetical') return t.replace(/^\(\s*/, '').replace(/\s*\)$/, '')
  if (t.startsWith('>')) return t.slice(1).trim()
  if (/^[!@.]/.test(t) && t[1] !== t[0]) return t.slice(1).trimStart()
  return t
}

/** The ways to write `words` as `to`, plainest first: Fountain's forcing mark only if needed. */
function writings(words: string, to: ScriptRole): string[] {
  switch (to) {
    case 'character': {
      const name = words.toUpperCase()
      return name ? [name, `@${name}`] : ['@']
    }
    case 'heading':
      return words ? [words, `.${words}`] : ['.']
    case 'transition':
      return words ? [words, `> ${words}`] : ['> ']
    case 'parenthetical':
      return [`(${words})`]
    default:
      return words ? [words, `!${words}`] : ['']
  }
}

/** What Tab (or Shift-Tab) makes of a script line. */
export interface Retyped {
  role: ScriptRole
  /** The line's new text. */
  text: string
  /** A blank line goes in before it: a cue and a scene heading follow one. */
  blankBefore: boolean
  /** Where the caret goes in the new text. */
  caret: number
}

/**
 * Line `i` as the next element (`dir` 1) or the one before (-1), written as plain Fountain: the
 * words are kept, and a forcing mark is added only where the plain text would read as something
 * else (`@` for a cue with no speech yet, `.` for a heading that isn't INT. or EXT.). Null when the
 * line isn't one Tab steps through (a section, a note, a lyric).
 */
export function nextElement(
  texts: readonly string[],
  i: number,
  dir: 1 | -1,
  stage = false,
): Retyped | null {
  const read = readScript(texts, { open: i, stage })
  const from = elementOf(read, i)
  const cycle = SPEECH.includes(from!) ? SPEECH : OUTSIDE.includes(from!) ? OUTSIDE : null
  if (!from || !cycle) return null
  const to = cycle[(cycle.indexOf(from) + dir + cycle.length) % cycle.length]!
  const words = bare(texts[i]!, from)
  const blankBefore =
    (to === 'character' || to === 'heading') && i > 0 && texts[i - 1]!.trim() !== ''
  const ways = writings(words, to)
  const at = blankBefore ? i + 1 : i
  const text =
    ways.find((w) => {
      const next = [...texts.slice(0, i), ...(blankBefore ? [''] : []), w, ...texts.slice(i + 1)]
      return readScript(next, { open: at, stage })[at]?.role === to
    }) ?? ways.at(-1)!
  return {
    role: to,
    text,
    blankBefore,
    caret: to === 'parenthetical' ? text.length - 1 : text.length,
  }
}

/** Elements after which Enter starts a new one: a blank line, then the caret on a fresh line. */
const ENDS: readonly ScriptRole[] = ['heading', 'action', 'dialogue', 'transition', 'centered']

/** Puts plain text in a script: lines become paragraphs. */
function insertLines(view: EditorView, from: number, to: number, text: string): boolean {
  const { state } = view
  const nodes = scriptSlice(state.schema, text)
  const tr = state.tr
  if (nodes.length === 1) tr.insertText(nodes[0]!.textContent, from, to)
  else {
    tr.replace(from, to, new Slice(Fragment.fromArray(nodes), 1, 1))
  }
  view.dispatch(tr.scrollIntoView())
  return true
}

export const ScriptMode = Extension.create<ScriptModeOptions>({
  name: 'scriptMode',
  // Before typography (1000) and every input rule: text typed in a script goes in as typed.
  priority: 1100,

  addOptions() {
    return {
      whole: false,
      stage: false,
      suggesting: () => false,
      names: () => [],
    }
  },

  addStorage() {
    return { whole: this.options.whole }
  },

  addProseMirrorPlugins() {
    const opts = this.options
    return [
      new Plugin<ScriptState>({
        key: scriptKey,
        state: {
          init: (_c, state) => {
            const cache = new WeakMap()
            return {
              whole: opts.whole,
              cache,
              hint: null,
              fresh: null,
              ...layout(state, opts, cache),
            }
          },
          apply(tr, prev, old, state) {
            const moved = !old.selection.eq(state.selection)
            const fresh = tr.getMeta(FRESH) as number | null | undefined
            if (tr.getMeta('scriptHintOff')) return { ...prev, hint: null }
            if (!tr.docChanged && !moved) return fresh === undefined ? prev : { ...prev, fresh }
            const laid = tr.docChanged
              ? layout(state, opts, prev.cache)
              : caretLayout(state, old, opts, prev)
            const next = { ...prev, ...laid, fresh: fresh ?? null }
            // Only right after typing: a cue's name is offered while it is being written.
            next.hint = tr.docChanged && !tr.getMeta('shiroReplace') ? cueHint(state, opts) : null
            return next
          },
        },
        props: {
          decorations: (state) => {
            const s = scriptKey.getState(state)
            if (!s?.hint) return s?.decos ?? null
            const { pos, rest } = s.hint
            const ghost = () => {
              const span = document.createElement('span')
              span.className = 'sc-complete'
              span.textContent = rest
              span.setAttribute('aria-hidden', 'true')
              return span
            }
            return s.decos.add(state.doc, [
              Decoration.widget(pos, ghost, { side: 1, key: `cue:${rest}` }),
            ])
          },
          handleKeyDown(view, e) {
            if (view.composing || e.isComposing) return false
            const mod = e.metaKey || e.ctrlKey || e.altKey
            const plain = !e.shiftKey && !mod
            const s = scriptKey.getState(view.state)
            if (s?.hint && e.key === 'Tab' && plain) {
              e.preventDefault()
              view.dispatch(view.state.tr.insertText(s.hint.rest, s.hint.pos))
              return true
            }
            if (s?.hint && e.key === 'Escape') {
              view.dispatch(view.state.tr.setMeta('scriptHintOff', true))
              return false
            }
            if ((e.key !== 'Enter' && e.key !== 'Tab') || mod) return false
            const { selection } = view.state
            if (!inScript(view.state, selection.from)) return false
            // Shiro's draft waiting at the caret keeps its own Enter and Tab.
            const ghost = ghostKey.getState(view.state)?.ghost
            if (ghost && selection.empty && selection.head === ghost.pos) return false
            const typed = !opts.suggesting()
            const done =
              e.key === 'Tab'
                ? typed && retype(view, e.shiftKey ? -1 : 1, opts)
                : e.shiftKey
                  ? typed && newLine(view)
                  : (typed && (freshEnter(view) || elementEnter(view, opts))) || passageEnter(view)
            // Tab stays in the script, as in Final Draft, even on a line it doesn't change.
            if (done || e.key === 'Tab') e.preventDefault()
            return done || e.key === 'Tab'
          },
          // One scene alone: the page itself is the script.
          attributes: (state): Record<string, string> => {
            if (!opts.whole) return {}
            const dual = !!scriptKey.getState(state)?.dual
            return {
              class: `script-scene${dual ? ' script-dual' : ''}${opts.stage ? ' script-stage' : ''}`,
            }
          },
          handleTextInput(view, from, to, text) {
            if (view.composing || opts.suggesting() || !inScript(view.state, from)) return false
            const tr = view.state.tr.insertText(text, from, to)
            tr.setSelection(TextSelection.create(tr.doc, from + text.length))
            view.dispatch(tr)
            return true
          },
          handlePaste(view, event) {
            const { from, to } = view.state.selection
            if (!inScript(view.state, from)) return false
            const text = event.clipboardData?.getData('text/plain')
            if (!text) return false
            event.preventDefault()
            return insertLines(view, from, to, text)
          },
        },
      }),
    ]
  },
})

/**
 * Enter in a script passage: a new line, even after an empty one (a blank line is part of
 * Fountain). A second blank line at the end leaves the passage for the prose after it.
 */
function passageEnter(view: EditorView): boolean {
  const { state } = view
  const { $from } = state.selection
  if ($from.depth < 2 || !$from.parent.isTextblock) return false
  const box = $from.node($from.depth - 1)
  if (!isPassage(box)) return false
  const index = $from.index($from.depth - 1)
  const tr = state.tr
  const last = index === box.childCount - 1
  if (last && !$from.parent.content.size && index > 0 && !box.child(index - 1).content.size) {
    // Two blank lines at the end: they go, and the caret goes to a paragraph after the passage.
    const from = $from.before() - box.child(index - 1).nodeSize
    const after = $from.after($from.depth - 1)
    tr.insert(after, state.schema.nodes.paragraph!.create())
    tr.delete(from, $from.after())
    tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(after, -1) + 1))
  } else {
    tr.deleteSelection()
    tr.split(tr.selection.from)
  }
  view.dispatch(tr.scrollIntoView())
  return true
}

/** Meta for the fresh line Enter made (`ScriptState.fresh`). */
const FRESH = 'scriptFresh'

/** The script line the caret is on: its script's lines, which one, and whether it's a stage play. */
function lineHere(
  state: EditorState,
  opts: Pick<ScriptModeOptions, 'stage'>,
): { texts: string[]; index: number; stage: boolean } | null {
  const { $from } = state.selection
  if (!$from.parent.isTextblock || $from.depth < 1) return null
  const depth = $from.depth - 1
  const box = $from.node(depth)
  let stage: boolean
  if (depth === 0) {
    if (!scriptKey.getState(state)?.whole) return null
    stage = opts.stage
  } else if (box.type.name === 'sceneSection' && isScript(box.attrs.format))
    stage = box.attrs.format === 'stage-play'
  else if (isPassage(box)) stage = scriptKindStyle(box.attrs.kind) === 'stage'
  else return null
  const texts: string[] = []
  box.forEach((n) => texts.push(n.textContent))
  return { texts, index: $from.index(depth), stage }
}

/** Tab and Shift-Tab: the caret's line becomes the next element, or the one before. */
function retype(view: EditorView, dir: 1 | -1, opts: ScriptModeOptions): boolean {
  const { state } = view
  const here = lineHere(state, opts)
  const r = here && nextElement(here.texts, here.index, dir, here.stage)
  if (!r) return false
  const { $from } = state.selection
  const tr = state.tr.insertText(r.text, $from.start(), $from.end())
  let caret = $from.start() + r.caret
  if (r.blankBefore) {
    tr.insert($from.before(), state.schema.nodes.paragraph!.create())
    caret += 2
  }
  tr.setSelection(TextSelection.create(tr.doc, caret))
  view.dispatch(tr.scrollIntoView())
  return true
}

/** Shift-Enter: a new line in the same element (another line of the speech or the action). */
function newLine(view: EditorView): boolean {
  const tr = view.state.tr.deleteSelection()
  tr.split(tr.selection.from)
  view.dispatch(tr.scrollIntoView())
  return true
}

/** Enter on the fresh line Enter just made: taken, the blank line is already there. */
function freshEnter(view: EditorView): boolean {
  const { state } = view
  const fresh = scriptKey.getState(state)?.fresh
  const { $from, empty } = state.selection
  if (fresh == null || !empty || $from.pos !== fresh || $from.parent.content.size) return false
  view.dispatch(state.tr.setMeta(FRESH, null))
  return true
}

/**
 * Enter at the end of a scene heading, an action paragraph, a speech or a transition starts the
 * next element: a blank line, then the caret on a fresh line. After a cue or a parenthetical it
 * is a plain new line, the speech's next (from inside a parenthetical's closing bracket too).
 */
function elementEnter(view: EditorView, opts: ScriptModeOptions): boolean {
  const { state } = view
  const { $from, empty } = state.selection
  const size = $from.parent.content.size
  if (!empty || !size) return false
  const here = lineHere(state, opts)
  if (!here) return false
  const { texts, index, stage } = here
  const role = readScript(texts, { open: index, stage })[index]?.role
  const rest = $from.parent.textContent.slice($from.parentOffset)
  if (role === 'parenthetical' && /^\s*\)\s*$/.test(rest)) {
    // Enter before a parenthetical's closing bracket: the bracket stays, the speech goes on.
    const tr = state.tr.split($from.end())
    tr.setSelection(TextSelection.create(tr.doc, $from.end() + 2))
    view.dispatch(tr.scrollIntoView())
    return true
  }
  if ($from.parentOffset !== size) return false
  if (role === 'character' && texts[index]!.trimStart().startsWith('@')) {
    // A cue Tab started with `@`: once its speech follows, capitals are enough, as Final Draft
    // writes a name.
    const name = texts[index]!.trim().slice(1).trimStart().toUpperCase()
    const next = [...texts.slice(0, index), name, '', ...texts.slice(index + 1)]
    if (!name || readScript(next, { open: index + 1, stage })[index]?.role !== 'character')
      return false
    const tr = state.tr.insertText(name, $from.start(), $from.end())
    tr.split(tr.mapping.map($from.end()))
    view.dispatch(tr.scrollIntoView())
    return true
  }
  if (!role || !ENDS.includes(role)) return false
  const p = state.schema.nodes.paragraph!
  const after = $from.after()
  const tr = state.tr.insert(after, [p.create(), p.create()])
  // After the blank paragraph (2) and into the fresh one (1).
  const fresh = after + 3
  tr.setSelection(TextSelection.create(tr.doc, fresh)).setMeta(FRESH, fresh)
  view.dispatch(tr.scrollIntoView())
  return true
}

/** The rest of the cue the caret is writing, if a known name starts with it. */
function cueHint(state: EditorState, opts: ScriptModeOptions): ScriptState['hint'] {
  const { $from, empty } = state.selection
  if (!empty || !$from.parent.isTextblock || $from.parentOffset !== $from.parent.content.size)
    return null
  // Read while the plugin's own state is being made: whether the document is one script is known.
  if (!inScript(state, $from.pos, opts.whole)) return null
  const container = $from.depth >= 2 ? $from.node($from.depth - 1) : state.doc
  const index = $from.index($from.depth - 1)
  // A cue starts after a blank line (or at the top).
  if (index > 0 && container.child(index - 1).textContent.trim()) return null
  const texts: string[] = []
  container.forEach((n) => texts.push(n.textContent))
  const speakers = readScript(texts)
    .filter((l, i) => l.role === 'character' && i !== index)
    .map((l) => l.speaker ?? l.text)
  const rest = cueCompletion($from.parent.textContent, speakers, opts.names())
  return rest ? { pos: $from.pos, rest } : null
}

/** Whether an editor holds one script scene alone. */
export const isScriptEditor = (editor: { storage: unknown }) =>
  !!(editor.storage as { scriptMode?: { whole?: boolean } }).scriptMode?.whole
