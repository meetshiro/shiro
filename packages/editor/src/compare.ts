import { diffText } from '@shiro/core'
import { Extension } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { plainSegments } from './authorship'
import { markdownToDoc } from './markdown'

/**
 * Compare while writing (docs/alternatives): another text's words, set beside this one, mark what
 * this text has that the other does not, and a thin tick where the other has words this one lacks.
 * Both stay editable; the marks are decorations, read again a moment after each change, never in
 * the document, the Markdown or the undo history. In a view of several scenes, only one scene's
 * section is compared.
 */
export interface CompareWith {
  /** The other text, as Markdown. */
  markdown: string
  /** In a view of several scenes, the scene compared. */
  scene?: string | null
}

type Segment = ReturnType<typeof plainSegments>['segments'][number]

interface CompareState {
  /** The other text's plain words, and the scene compared. */
  other: { text: string; scene: string | null } | null
  decos: DecorationSet
}

export const compareKey = new PluginKey<CompareState>('shiroCompare')

type Json = { type: string; text?: string; content?: Json[] }
const INLINE = new Set(['text', 'hardBreak', 'footnote', 'htmlInline', 'image', 'mention'])
const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock'])

/** Markdown's plain text, as the editor counts it (plainSegments): blocks joined by a newline. */
export function plainOf(markdown: string): string {
  const blocks: string[] = []
  const walk = (n: Json) => {
    const kids = n.content ?? []
    const textblock =
      TEXTBLOCKS.has(n.type) || (kids.length > 0 && kids.every((k) => INLINE.has(k.type)))
    if (textblock && n.type !== 'doc') {
      blocks.push(
        kids
          .map((k) => (k.type === 'text' ? (k.text ?? '') : k.type === 'hardBreak' ? '\n' : ''))
          .join(''),
      )
      return
    }
    if (!kids.length && n.type !== 'doc') return void blocks.push('')
    kids.forEach(walk)
  }
  try {
    walk(markdownToDoc(markdown) as Json)
  } catch {
    return markdown
  }
  let n = blocks.length
  while (n > 0 && !blocks[n - 1]) n--
  return blocks.slice(0, n).join('\n')
}

/** Where the text compared sits: the whole document, or one scene's section. */
function region(doc: PMNodeType, scene: string | null): { node: PMNodeType; base: number } | null {
  if (!scene) return { node: doc, base: 0 }
  let out: { node: PMNodeType; base: number } | null = null
  doc.forEach((node, pos) => {
    if (!out && node.type.name === 'sceneSection' && node.attrs.id === scene)
      out = { node, base: pos + 1 }
  })
  return out
}

/** Document positions for a run of plain text, one per text node it crosses. */
function spans(segments: Segment[], from: number, to: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = []
  for (const s of segments) {
    const a = Math.max(from, s.at)
    const b = Math.min(to, s.at + s.len)
    if (a < b) out.push({ from: s.pos + (a - s.at), to: s.pos + (b - s.at) })
  }
  return out
}
/** The document position of a plain text offset, or null between blocks. */
function posAt(segments: Segment[], at: number): number | null {
  for (const s of segments) if (at >= s.at && at <= s.at + s.len) return s.pos + (at - s.at)
  return null
}

function build(state: EditorState, other: CompareState['other']): DecorationSet {
  if (!other) return DecorationSet.empty
  const r = region(state.doc, other.scene)
  if (!r) return DecorationSet.empty
  const { text, segments } = plainSegments(r.node, r.base)
  const diff = diffText(other.text, text)
  const decos: Decoration[] = []
  let at = 0
  for (const b of diff.blocks) {
    if (b.kind === 'same') {
      at += b.text.length
      continue
    }
    for (const p of b.parts) {
      if (p.kind === 'same') {
        at += p.text.length
        continue
      }
      const add = p.hunk.add
      // What this text has: marked, line by line (a mark never spans blocks).
      for (const s of spans(segments, at, at + add.length))
        if (state.doc.textBetween(s.from, s.to).trim())
          decos.push(Decoration.inline(s.from, s.to, { class: 'cmp-add' }))
      // What only the other has, where this one has nothing: a tick, its words on hover.
      if (!add.trim() && p.hunk.del.trim()) {
        const pos = posAt(segments, at)
        if (pos !== null) {
          const words = p.hunk.del.trim()
          decos.push(
            Decoration.widget(
              pos,
              () => {
                const el = document.createElement('span')
                el.className = 'cmp-gone'
                el.title = words
                el.setAttribute('aria-hidden', 'true')
                return el
              },
              { side: -1, key: `gone:${pos}:${words}` },
            ),
          )
        }
      }
      at += add.length
    }
  }
  return DecorationSet.create(state.doc, decos)
}

/** Sets the text to compare with, or none. */
export function setCompareWith(view: EditorView, w: CompareWith | null) {
  const other = w ? { text: plainOf(w.markdown), scene: w.scene ?? null } : null
  view.dispatch(view.state.tr.setMeta(compareKey, { other }).setMeta('addToHistory', false))
}

const READ_AGAIN = 250

export const CompareMarks = Extension.create({
  name: 'compareMarks',
  addProseMirrorPlugins() {
    let timer: ReturnType<typeof setTimeout> | undefined
    return [
      new Plugin<CompareState>({
        key: compareKey,
        state: {
          init: () => ({ other: null, decos: DecorationSet.empty }),
          apply(tr, prev, _old, next) {
            const meta = tr.getMeta(compareKey) as
              { other?: CompareState['other']; again?: true } | undefined
            if (meta && 'other' in meta) {
              const other = meta.other ?? null
              return { other, decos: build(next, other) }
            }
            if (meta?.again) return { ...prev, decos: build(next, prev.other) }
            if (!prev.other || !tr.docChanged) return prev
            return { ...prev, decos: prev.decos.map(tr.mapping, tr.doc) }
          },
        },
        props: {
          decorations: (state) => compareKey.getState(state)?.decos ?? null,
        },
        view: () => ({
          update(view, prevState) {
            const s = compareKey.getState(view.state)
            if (!s?.other || view.state.doc.eq(prevState.doc)) return
            clearTimeout(timer)
            timer = setTimeout(() => {
              if (!view.isDestroyed)
                view.dispatch(
                  view.state.tr.setMeta(compareKey, { again: true }).setMeta('addToHistory', false),
                )
            }, READ_AGAIN)
          },
          destroy: () => clearTimeout(timer),
        }),
      }),
    ]
  },
})
