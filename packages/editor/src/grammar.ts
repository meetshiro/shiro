import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { proseText } from './spellcheck'
import {
  blocksIn,
  carryTouched,
  composing,
  holdsAll,
  touchedBlocks,
  wholeDoc,
  type Stretch,
} from './touched'

export type GrammarCategory = 'grammar' | 'style' | 'typography'

/** A problem in one paragraph, from a checker plugin, with what the writer reads about it. */
export interface GrammarIssue {
  /** Offsets in the paragraph's text, `end` excluded. */
  start: number
  end: number
  /** `<plugin>/<checker>/<rule>`: the key for turning it off. */
  rule: string
  category: GrammarCategory
  message: string
  /** The rule's name and why it exists. */
  title?: string
  explanation?: string
  replacements?: string[]
}

/** Checks paragraphs off the main thread; returns the issues of each, in the same order. */
export interface GrammarChecker {
  check(paragraphs: string[]): Promise<GrammarIssue[][]>
}

/** What is checked inside dialogue: everything, grammar and typography only, or nothing. */
export type DialogueCheck = 'all' | 'grammar' | 'none'

export interface GrammarOptions {
  checker: GrammarChecker | null
  /** Wait this long after typing stops before checking. */
  delay: number
  dialogue: () => DialogueCheck
  /**
   * Whether to underline an issue: places the writer ignored, rules turned off, the style
   * sheet. Asked again on `refreshGrammar`.
   */
  keep: (issue: GrammarIssue, text: string) => boolean
}

export const grammarKey = new PluginKey<DecorationSet>('shiroGrammar')

/** Paragraphs sent to the checker at once. */
const BATCH = 100
/** Paragraph texts remembered per editor, with their issues. */
const CACHE = 4000
/** More blocks than this waiting at a pause: the underlines are all drawn again, in one go. */
const MANY = 200

/**
 * Where the dialogue is in a paragraph: between “ ” « » or straight double quotes, between
 * ‘ and a closing ’ that is not an apostrophe, and the whole paragraph when it opens with a
 * dialogue dash. A quote left open runs to the end of the paragraph, as dialogue that goes on
 * into the next one does.
 */
export function dialogueRanges(text: string): [number, number][] {
  if (/^\s*[—–]/.test(text)) return [[0, text.length]]
  const out: [number, number][] = []
  const close: Record<string, RegExp> = {
    '“': /”/g,
    '«': /»/g,
    '"': /"/g,
    '‘': /’(?![\p{L}\p{M}\p{N}])/gu,
  }
  const open = /[“«"‘]/g
  let m: RegExpExecArray | null
  while ((m = open.exec(text))) {
    // A straight quote after a letter closes nothing here; it is not dialogue's start.
    if (m[0] === '"' && /[\p{L}\p{M}\p{N}]/u.test(text[m.index - 1] ?? '')) continue
    const end = close[m[0]]!
    end.lastIndex = m.index + 1
    const c = end.exec(text)
    const to = c ? c.index + c[0].length : text.length
    out.push([m.index, to])
    open.lastIndex = to
  }
  return out
}

/** Whether `issue` is left alone because it sits in dialogue. */
export function inDialogue(
  issue: Pick<GrammarIssue, 'start' | 'end' | 'category'>,
  ranges: [number, number][],
  mode: DialogueCheck,
) {
  if (mode === 'all' || (mode === 'grammar' && issue.category !== 'style')) return false
  return ranges.some(([a, b]) => issue.start >= a && issue.end <= b)
}

interface Spec {
  issue: GrammarIssue
}

/**
 * Underlines grammar and style as the writer types, like the spellchecker: each paragraph's text
 * is sent to the checker once after typing pauses, answers are kept by text, and a paragraph
 * being edited keeps its other underlines until the new answer comes.
 *
 * A pause reads only the paragraphs touched since the last check (the whole text once, when the
 * editor opens, and after `refreshGrammar` or `recheckGrammar`), and draws only their underlines
 * again. The others keep theirs, whether their answer is still remembered or not.
 */
export const Grammar = Extension.create<GrammarOptions>({
  name: 'shiroGrammar',
  addOptions() {
    return { checker: null, delay: 600, dialogue: () => 'grammar', keep: () => true }
  },
  addProseMirrorPlugins() {
    const { checker, delay, dialogue, keep } = this.options
    if (!checker) return []
    const known = new Map<string, GrammarIssue[]>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let stale = false
    /** Counts the pauses waited for: a check that comes back after a newer one started is dropped. */
    let asked = 0
    /** The paragraphs touched since the last check, kept with the state so they move with the text. */
    const waitingKey = new PluginKey<readonly Stretch[]>('shiroGrammarWaiting')

    const blockDecos = (node: PMNode, pos: number, issues: GrammarIssue[], text: string) => {
      const mode = dialogue()
      const ranges = mode === 'all' ? [] : dialogueRanges(text)
      return issues
        .filter((i) => i.end <= text.length && !inDialogue(i, ranges, mode) && keep(i, text))
        .map((i) =>
          Decoration.inline(
            pos + 1 + i.start,
            pos + 1 + i.end,
            {
              class: `grammar-issue grammar-${i.category}`,
              'data-rule': i.rule,
              title: i.message,
              'aria-invalid': 'grammar',
              'aria-description': i.message,
            },
            { issue: i } satisfies Spec,
          ),
        )
    }

    /** Whether an underline sits where a change was made. */
    const blockTouched = (d: Decoration, tr: Transaction) => {
      let hit = false
      tr.mapping.maps.forEach((map, i) =>
        map.forEach((_a, _b, from, to) => {
          const rest = tr.mapping.slice(i + 1)
          if (d.from <= rest.map(to, 1) && d.to >= rest.map(from, -1)) hit = true
        }),
      )
      return hit
    }

    /** The old underlines of a paragraph with no answer, less what is now turned off or ignored. */
    const kept = (old: Decoration[], text: string) => {
      const mode = dialogue()
      const ranges = mode === 'all' ? [] : dialogueRanges(text)
      return old.filter((d) => {
        const issue = (d.spec as Spec).issue
        return !inDialogue(issue, ranges, mode) && keep(issue, text)
      })
    }

    /**
     * Every underline drawn again: fresh where the answer is known. A paragraph with no answer
     * (being edited, or one of more paragraphs than are remembered) keeps the ones it has.
     */
    const build = (state: EditorState, old?: DecorationSet) => {
      const decos: Decoration[] = []
      state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return true
        const text = proseText(node)
        const issues = known.get(text)
        if (issues) decos.push(...blockDecos(node, pos, issues, text))
        else if (old) decos.push(...kept(old.find(pos, pos + node.nodeSize), text))
        return false
      })
      return DecorationSet.create(state.doc, decos)
    }

    /** After a check: the paragraphs that waited for it are drawn again, the others stay. */
    const checked = (old: DecorationSet, waiting: readonly Stretch[], state: EditorState) => {
      if (holdsAll(state.doc, waiting)) return build(state, old)
      const blocks = blocksIn(state.doc, waiting)
      if (blocks.length > MANY) return build(state, old)
      const gone: Decoration[] = []
      const fresh: Decoration[] = []
      for (const { node, pos } of blocks) {
        const text = proseText(node)
        const issues = known.get(text)
        if (!issues) continue
        gone.push(...old.find(pos, pos + node.nodeSize))
        fresh.push(...blockDecos(node, pos, issues, text))
      }
      return old.remove(gone).add(state.doc, fresh)
    }

    const schedule = (view: EditorView) => {
      clearTimeout(timer)
      const mine = ++asked
      timer = setTimeout(async () => {
        // An input method is composing: drawing under it would break what it is writing. Looked
        // at again after the same wait, with nothing sent to the view until then.
        if (view.composing) return schedule(view)
        const fresh = new Set<string>()
        for (const { node } of blocksIn(view.state.doc, waitingKey.getState(view.state) ?? [])) {
          const text = proseText(node)
          if (text.trim() && !known.has(text)) fresh.add(text)
        }
        const texts = [...fresh]
        try {
          for (let i = 0; i < texts.length; i += BATCH) {
            const batch = texts.slice(i, i + BATCH)
            const found = await checker.check(batch)
            batch.forEach((t, j) => known.set(t, found[j] ?? []))
          }
        } catch {
          // The checker is not ready: what waited still waits, for the pause after the next key.
          return
        }
        // The writer typed on, or asked for everything again, while the checker worked: the pause
        // after that draws the answers.
        if (view.isDestroyed || mine !== asked) return
        if (view.composing) return schedule(view)
        view.dispatch(view.state.tr.setMeta(grammarKey, 'checked'))
        // Forgotten only once drawn: a book of more paragraphs than are remembered had lost the
        // underlines of its first ones before it showed them, and asked for them at every pause.
        if (known.size > CACHE)
          for (const k of [...known.keys()].slice(0, CACHE / 2)) known.delete(k)
      }, delay)
    }

    return [
      new Plugin<readonly Stretch[]>({
        key: waitingKey,
        state: {
          init: (_, state) => wholeDoc(state.doc),
          apply(tr, old) {
            const meta = tr.getMeta(grammarKey) as 'refresh' | 'recheck' | 'checked' | undefined
            if (meta === 'checked') return []
            // Drawn again everywhere: a paragraph whose answer is no longer remembered is asked
            // about again, so what a setting hid in it can show.
            if (meta) return wholeDoc(tr.doc)
            return carryTouched(old, tr)
          },
        },
      }),
      new Plugin<DecorationSet>({
        key: grammarKey,
        state: {
          init: (_, state) => build(state),
          apply(tr, old, prev, state) {
            const meta = tr.getMeta(grammarKey) as 'refresh' | 'recheck' | 'checked' | undefined
            if (meta === 'checked') return checked(old, waitingKey.getState(prev) ?? [], state)
            if (meta === 'recheck') {
              known.clear()
              stale = true
              return build(state)
            }
            if (meta) {
              stale = true
              return build(state, old)
            }
            if (!tr.docChanged) return old
            const mapped = old.map(tr.mapping, tr.doc)
            // While an input method composes, nothing near the caret is redrawn.
            if (composing(tr)) return mapped
            // Only the paragraphs a change touched are looked at again.
            let set = mapped
            for (const { node, pos } of touchedBlocks(tr)) {
              const inBlock = set.find(pos, pos + node.nodeSize)
              const text = proseText(node)
              const issues = known.get(text)
              if (!issues) {
                set = set.remove(inBlock.filter((d) => blockTouched(d, tr)))
                continue
              }
              set = set.remove(inBlock).add(state.doc, blockDecos(node, pos, issues, text))
            }
            return set
          },
        },
        props: {
          decorations: (state) => grammarKey.getState(state),
        },
        view(view) {
          schedule(view)
          return {
            update(v, prev) {
              if (stale || !v.state.doc.eq(prev.doc)) schedule(v)
              stale = false
            },
            destroy: () => clearTimeout(timer),
          }
        },
      }),
    ]
  },
})

/** Draws the underlines again: after the writer ignored one, turned a rule off or on. */
export function refreshGrammar(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(grammarKey, 'refresh'))
}

/** Forgets every answer and checks the text again: another checker, or another language. */
export function recheckGrammar(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(grammarKey, 'recheck'))
}

/** The underlined issue at `pos` (or touching it), with where it is and its paragraph's text. */
export function grammarIssueAt(state: EditorState, pos: number) {
  const set = grammarKey.getState(state)
  const d = set?.find(pos, pos).find((x) => x.from <= pos && x.to >= pos)
  if (!d) return null
  const $pos = state.doc.resolve(d.from)
  return {
    from: d.from,
    to: d.to,
    issue: (d.spec as Spec).issue,
    text: proseText($pos.parent),
  }
}

/**
 * What "Ignore" remembers: the rule, the words and a little of what surrounds them, so the same
 * slip elsewhere is still underlined and an edit nearby brings it back.
 */
export function ignoreKey(issue: Pick<GrammarIssue, 'rule' | 'start' | 'end'>, text: string) {
  const around = (a: number, b: number) => text.slice(Math.max(0, a), b).replace(/\s+/g, ' ')
  return `${issue.rule}|${around(issue.start - 24, issue.start)}[${around(issue.start, issue.end)}]${around(issue.end, issue.end + 24)}`
}
