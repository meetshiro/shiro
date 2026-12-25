import {
  ProseAnalyzer,
  type ProseBaseline,
  type ProseFinding,
  type ProseRange,
  type ProseReport,
  type ProseRule,
  type ProseSentence,
  type ProseSettings,
} from '@shiro/core'
import { Extension } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Mapping } from '@tiptap/pm/transform'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { speakable } from './readaloud'
import { sceneRange } from './scenes'
import { same } from './same'

/**
 * The prose report in the text: what each check finds is highlighted where it is, and the
 * linguistic focus fades everything but one kind of text (dialogue, adverbs, the passive...).
 * The report runs on the text as shown, a moment after typing stops, and only while it is on.
 */

/** Parts of speech the focus can keep bright; they need a tagger (English). */
export type ProsePart = 'noun' | 'verb' | 'adjective'

/** What the focus keeps bright: dialogue, narration, a part of speech, or what a check finds. */
export type ProseFocus = 'dialogue' | 'narration' | ProsePart | ProseRule
const PARTS: readonly string[] = ['noun', 'verb', 'adjective']

export interface ProseConfig {
  on: boolean
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  settings?: ProseSettings
  baseline?: ProseBaseline | null
  /** Findings ignored where they are, by id. */
  dismissed?: string[]
  /** Words the book knows (its Notebook's names and terms), never rare. */
  known?: string[]
  /** The scenes before this text, in reading order: what the reader met before it. */
  before?: string[]
  /** Changes when something outside the text does (the rest of the book): read again. */
  revision?: number
  /**
   * The scene the report keeps to, in a view that holds several (the whole book): opened from a
   * scene, it reads that scene alone. Left out, or a scene the text does not hold: all of it.
   */
  scene?: string | null
  /** The checks whose findings are highlighted. */
  show: ProseRule[]
  focus: ProseFocus | null
}

/** The report, with its findings, sentences and dialogue placed in the document. */
export interface ProseResult {
  report: ProseReport
  marks: ProseFinding[]
  sentences: ProseSentence[]
  dialogue: ProseRange[]
  parts: Record<ProsePart, ProseRange[]> | null
}

export interface ProseOptions {
  /** Counts the report, in a worker in the app; on this thread when left out. */
  analyze: ((text: string, config: ProseConfig) => Promise<ProseReport>) | null
  onReport: (result: ProseResult | null) => void
  /** A click on a highlighted passage. */
  onMark: (mark: ProseFinding) => void
  /** The tooltip for a highlighted passage. */
  describe: (mark: ProseFinding) => string
}

interface ProseState {
  config: ProseConfig
  /** The report where it was placed when it came. */
  result: ProseResult | null
  /**
   * What was typed since: the report's ranges follow it when they are next read (a click, a
   * step, a change of what is shown), not on every key. A book has tens of thousands of them.
   */
  drift: Mapping | null
  current: ProseRange | null
  decos: DecorationSet
}

interface ProseMeta {
  config?: Partial<ProseConfig>
  result?: ProseResult | null
  current?: ProseRange | null
}

export const proseKey = new PluginKey<ProseState>('shiroProse')

const OFF: ProseConfig = { on: false, lang: 'en', show: [], focus: null }

/**
 * The document's prose as the report reads it, one paragraph per line, and the document
 * position of each character. Headings are left out, as are private notes and deletions.
 */
export function proseSource(
  doc: PmNode,
  range?: { from: number; to: number } | null,
): { text: string; at: number[] } {
  let text = ''
  const at: number[] = []
  const visit = (node: PmNode, pos: number) => {
    if (range && (pos + node.nodeSize <= range.from || pos >= range.to)) return false
    if (!node.isTextblock) return true
    if (node.type.name === 'heading') return false
    let raw = ''
    node.forEach((child) => (raw += child.isText ? child.text : ' '.repeat(child.nodeSize)))
    const spoken = speakable(raw)
    if (!spoken.text.trim()) return false
    if (text) {
      text += '\n'
      at.push(at[at.length - 1]! + 1)
    }
    text += spoken.text
    for (const i of spoken.index) at.push(pos + 1 + i)
    return false
  }
  if (range) doc.nodesBetween(range.from, range.to, visit)
  else doc.descendants(visit)
  return { text, at }
}

function place(report: ProseReport, at: number[]): ProseResult {
  const place = <T extends ProseRange>(r: T): T => ({
    ...r,
    from: at[r.from] ?? 0,
    to: (at[r.to - 1] ?? 0) + 1,
  })
  return {
    report,
    marks: report.findings.map(place),
    sentences: report.sentences.map(place),
    dialogue: report.dialogue.map(place),
    parts: report.parts && {
      noun: report.parts.noun.map(place),
      verb: report.parts.verb.map(place),
      adjective: report.parts.adjective.map(place),
    },
  }
}

function mapResult(result: ProseResult, mapping: Mapping): ProseResult {
  const map = <T extends ProseRange>(r: T): T => ({
    ...r,
    from: mapping.map(r.from, 1),
    to: mapping.map(r.to, -1),
  })
  const live = <T extends ProseRange>(r: T) => r.from < r.to
  return {
    report: result.report,
    marks: result.marks.map(map).filter(live),
    sentences: result.sentences.map(map).filter(live),
    dialogue: result.dialogue.map(map).filter(live),
    parts: result.parts && {
      noun: result.parts.noun.map(map).filter(live),
      verb: result.parts.verb.map(map).filter(live),
      adjective: result.parts.adjective.map(map).filter(live),
    },
  }
}

/** The typing since the report, with one more change. */
function follow(drift: Mapping | null, change: Mapping): Mapping {
  const m = new Mapping()
  if (drift) m.appendMapping(drift)
  m.appendMapping(change)
  return m
}

/** Past this many changes the ranges are moved at once, so reading them later stays quick. */
const DRIFT = 64

const settled = new WeakMap<Omit<ProseState, 'decos'>, ProseResult>()
/** The report with its ranges where the text is now. */
function resultOf(s: Omit<ProseState, 'decos'> | undefined): ProseResult | null {
  if (!s?.result || !s.drift) return s?.result ?? null
  let r = settled.get(s)
  if (!r) settled.set(s, (r = mapResult(s.result, s.drift)))
  return r
}

/** What tells two highlights apart: where they are and how they look. */
const sign = (d: Decoration) => `${d.from}:${d.to}:${(d.spec as { sign: string }).sign}`

/** Past this many highlights to change, drawing them all again is quicker than changing each. */
const REDRAW = 400

function decorate(
  state: EditorState,
  s: Omit<ProseState, 'decos'>,
  opts: ProseOptions,
  drawn: DecorationSet,
) {
  const { config, current } = s
  const result = resultOf(s)
  if (!config.on || !result) return DecorationSet.empty
  const size = state.doc.content.size
  const fits = (r: ProseRange) => r.from < r.to && r.to <= size
  const decos: Decoration[] = []
  const inline = (r: ProseRange, attrs: Record<string, string>) =>
    decos.push(
      Decoration.inline(r.from, r.to, attrs, {
        sign: `${attrs.class}:${attrs.title ?? ''}`,
      }),
    )
  const show = new Set(config.show)
  for (const m of result.marks)
    if (show.has(m.rule) && fits(m))
      inline(m, {
        class: `prose-mark prose-${m.rule}`,
        'data-rule': m.rule,
        title: opts.describe(m),
      })
  const f = config.focus
  if (f === 'dialogue' || f === 'narration') {
    // Narration fades the dialogue; everything else fades all but what it keeps.
    const cls = f === 'dialogue' ? 'prose-keep' : 'prose-fade'
    for (const d of result.dialogue) if (fits(d)) inline(d, { class: cls })
  } else if (f && PARTS.includes(f)) {
    for (const w of result.parts?.[f as ProsePart] ?? [])
      if (fits(w)) inline(w, { class: 'prose-keep' })
  } else if (f) {
    for (const m of result.marks) if (m.rule === f && fits(m)) inline(m, { class: 'prose-keep' })
  }
  if (current && fits(current)) inline(current, { class: 'prose-current' })
  // A report after a pause mostly repeats the last one: the highlights that stand are kept as
  // they are, so the editor draws again only the paragraphs whose findings changed.
  const kept = new Map<string, Decoration[]>()
  for (const d of drawn.find()) {
    const k = sign(d)
    const same = kept.get(k)
    if (same) same.push(d)
    else kept.set(k, [d])
  }
  if (!kept.size) return DecorationSet.create(state.doc, decos)
  const add: Decoration[] = []
  for (const d of decos) {
    const same = kept.get(sign(d))
    if (same?.length) same.pop()
    else add.push(d)
  }
  const remove = [...kept.values()].flat()
  if (!add.length && !remove.length) return drawn
  if (add.length + remove.length > REDRAW) return DecorationSet.create(state.doc, decos)
  return drawn.remove(remove).add(state.doc, add)
}

/** Waits longer before reading a long text again: a whole book takes a moment. */
const delayFor = (doc: PmNode) => Math.min(1500, 300 + doc.content.size / 100)

export const ProseHighlights = Extension.create<ProseOptions>({
  name: 'shiroProse',
  addOptions() {
    return { analyze: null, onReport: () => {}, onMark: () => {}, describe: () => '' }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    let timer: ReturnType<typeof setTimeout> | undefined
    let analyzer: ProseAnalyzer | null = null
    const count =
      opts.analyze ??
      (async (text: string, c: ProseConfig) =>
        (analyzer ??= new ProseAnalyzer()).analyze(text, {
          lang: c.lang,
          ...(c.settings ? { settings: c.settings } : {}),
          baseline: c.baseline ?? null,
          dismissed: new Set(c.dismissed ?? []),
          ...(c.known ? { known: c.known } : {}),
        }))
    /** Bumped by each run: an answer to an older one is dropped. */
    let runs = 0

    const run = async (view: EditorView) => {
      clearTimeout(timer)
      if (view.isDestroyed) return
      const config = proseKey.getState(view.state)!.config
      if (!config.on) return
      const doc = view.state.doc
      const range = config.scene ? sceneRange(view.state, config.scene) : null
      const { text, at } = proseSource(doc, range)
      const n = ++runs
      let report: ProseReport
      try {
        report = await count(text, config)
      } catch {
        return
      }
      // Typing went on while it counted: the run that typing scheduled will answer.
      if (n !== runs || view.isDestroyed || view.state.doc !== doc) return
      if (!proseKey.getState(view.state)!.config.on) return
      const result = place(report, at)
      view.dispatch(view.state.tr.setMeta(proseKey, { result }).setMeta('addToHistory', false))
      opts.onReport(result)
    }
    const schedule = (view: EditorView, delay = delayFor(view.state.doc)) => {
      clearTimeout(timer)
      timer = setTimeout(() => void run(view), delay)
    }

    return [
      new Plugin<ProseState>({
        key: proseKey,
        state: {
          init: () => ({
            config: OFF,
            result: null,
            drift: null,
            current: null,
            decos: DecorationSet.empty,
          }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(proseKey) as ProseMeta | undefined
            if (!meta && !tr.docChanged) return old
            const config = meta?.config ? { ...old.config, ...meta.config } : old.config
            let result = meta?.result !== undefined ? meta.result : old.result
            let drift = meta?.result !== undefined ? null : old.drift
            let current = meta?.current !== undefined ? meta.current : old.current
            if (!config.on) {
              result = null
              drift = null
              current = null
            } else if (tr.docChanged && meta?.result === undefined) {
              // Highlights follow the words until the report runs again.
              if (result) {
                drift = follow(drift, tr.mapping)
                if (drift.maps.length > DRIFT) {
                  result = mapResult(result, drift)
                  drift = null
                }
              }
              current = current && {
                from: tr.mapping.map(current.from, 1),
                to: tr.mapping.map(current.to, -1),
              }
            }
            const next = { config, result, drift, current }
            const drawn = tr.docChanged ? old.decos.map(tr.mapping, tr.doc) : old.decos
            if (!meta) return { ...next, decos: drawn }
            return { ...next, decos: decorate(state, next, opts, drawn) }
          },
        },
        props: {
          decorations: (state) => proseKey.getState(state)?.decos,
          attributes: (state): Record<string, string> => {
            const c = proseKey.getState(state)?.config
            return c?.on && c.focus && c.focus !== 'narration' ? { class: 'prose-focus' } : {}
          },
          handleClick(view, _pos, event) {
            const el = (event.target as HTMLElement | null)?.closest?.('[data-rule]')
            const result = resultOf(proseKey.getState(view.state))
            if (!el || !result) return false
            const at = view.posAtDOM(el, 0)
            const rule = el.getAttribute('data-rule')
            const mark = result.marks.find((m) => m.rule === rule && m.from <= at && at < m.to)
            if (!mark) return false
            view.dispatch(
              view.state.tr.setMeta(proseKey, { current: mark }).setMeta('addToHistory', false),
            )
            opts.onMark(mark)
            return false
          },
        },
        view() {
          return {
            update(v, prev) {
              const now = proseKey.getState(v.state)!.config
              const before = proseKey.getState(prev)!.config
              if (!now.on) {
                clearTimeout(timer)
                if (before.on) opts.onReport(null)
                return
              }
              const reread =
                !before.on ||
                now.lang !== before.lang ||
                now.settings !== before.settings ||
                now.baseline !== before.baseline ||
                now.revision !== before.revision ||
                now.dismissed !== before.dismissed ||
                now.known !== before.known ||
                now.scene !== before.scene
              if (reread) schedule(v, 0)
              else if (!v.state.doc.eq(prev.doc)) schedule(v)
            },
            destroy: () => clearTimeout(timer),
          }
        },
      }),
    ]
  },
})

/** Turns the report on or off, or changes what it shows. */
export function setProse(view: EditorView, config: Partial<ProseConfig>) {
  // Only what differs is told. The app works its settings out anew after every save: the same
  // lists as new arrays, which read as a change, dispatched into the editor, and had the whole
  // text counted again.
  const now = proseKey.getState(view.state)?.config as Record<string, unknown> | undefined
  const changed: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(config)) if (!now || !same(now[k], v)) changed[k] = v
  if (!Object.keys(changed).length) return
  view.dispatch(
    view.state.tr
      .setMeta(proseKey, { config: changed as Partial<ProseConfig> })
      .setMeta('addToHistory', false),
  )
}

/** The finding being looked at: the last one stepped to or clicked. */
export function proseCurrent(state: EditorState): ProseFinding | null {
  const s = proseKey.getState(state)
  const c = s?.current
  return (c && resultOf(s)?.marks.find((m) => m.from === c.from && m.to === c.to)) || null
}

/** The report as it stands, placed in the document. */
export function proseResult(state: EditorState): ProseResult | null {
  return resultOf(proseKey.getState(state))
}

/** Marks a passage as the one being looked at, and scrolls it into view. */
export function proseReveal(view: EditorView, range: ProseRange | null) {
  view.dispatch(view.state.tr.setMeta(proseKey, { current: range }).setMeta('addToHistory', false))
  if (!range) return
  const at = view.domAtPos(range.from)
  const el = at.node.nodeType === 1 ? (at.node as HTMLElement) : at.node.parentElement
  el?.scrollIntoView({ block: 'center' })
}

/**
 * The next (or previous) finding of a check after the one being looked at, or after the caret;
 * from the last it goes round to the first. Returns where it is in the list.
 */
export function proseStep(
  view: EditorView,
  rule: ProseRule,
  dir: 1 | -1,
): { mark: ProseFinding; index: number; total: number } | null {
  const s = proseKey.getState(view.state)
  const marks = (resultOf(s)?.marks ?? []).filter((m) => m.rule === rule)
  if (!marks.length) return null
  const from = s?.current?.from ?? view.state.selection.from
  const here = s?.current ? from : from - (dir === 1 ? 1 : 0)
  let index =
    dir === 1 ? marks.findIndex((m) => m.from > here) : marks.findLastIndex((m) => m.from < here)
  if (index < 0) index = dir === 1 ? 0 : marks.length - 1
  const mark = marks[index]!
  proseReveal(view, mark)
  return { mark, index, total: marks.length }
}

/**
 * Writes what a check says a finding would read (`hint`), for one finding or for every one of the
 * check's, as one change that Mod-Z takes back. The words keep their marks. Returns how many.
 */
export function proseFix(view: EditorView, rule: ProseRule, one: ProseFinding | null = null) {
  const marks = (proseResult(view.state)?.marks ?? []).filter(
    (m) => m.rule === rule && m.hint !== undefined && (!one || m.id === one.id),
  )
  const only = one ? marks.filter((m) => m.from === one.from) : marks
  const { tr, doc } = view.state
  let n = 0
  // From the end, so the places before stay where they are.
  for (const m of [...only].sort((a, b) => b.from - a.from)) {
    // Typed over since the report: left alone.
    if (doc.textBetween(m.from, m.to) !== m.text) continue
    if (m.hint) tr.insertText(m.hint, m.from, m.to)
    else tr.delete(m.from, m.to)
    n++
  }
  if (n) view.dispatch(tr.setMeta(proseKey, { current: null }))
  return n
}
