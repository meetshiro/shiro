import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { mapAnchors, placeAnchors, type TextRange } from './ai'
import { same } from './same'

/**
 * Marks on passages (docs/analysis 14.1): unreliable, mistaken, a lie, a dream, or the writer's own
 * kinds. They live in the ledger, never in the Markdown, and are anchored by their quote as
 * comments are, so they follow edits. Each shows as an underline in its kind's colour and line,
 * with its name on hover and for screen readers, so no mark is told apart by colour alone.
 */
export interface StoryMarkAnchor {
  id: string
  quote: string
  /** The kind's name, shown on hover and read out. */
  label: string
  /** A CSS colour, a design token as `var(--chart-2)`. */
  color: string
  line: 'solid' | 'dotted' | 'dashed' | 'wavy'
}

interface MarksState {
  anchors: StoryMarkAnchor[]
  ranges: Map<string, TextRange | null>
  decos: DecorationSet
}

export const storyMarksKey = new PluginKey<MarksState>('shiroStoryMarks')

function build(
  state: EditorState,
  anchors: StoryMarkAnchor[],
  ranges: Map<string, TextRange | null>,
) {
  const decos: Decoration[] = []
  for (const a of anchors) {
    const r = ranges.get(a.id)
    if (!r) continue
    decos.push(
      Decoration.inline(r.from, r.to, {
        class: `story-mark line-${a.line}`,
        style: `--story-mark: ${a.color}`,
        title: a.label,
        'aria-description': a.label,
        'data-story-mark': a.id,
      }),
    )
  }
  return DecorationSet.create(state.doc, decos)
}

export const ShiroStoryMarks = Extension.create({
  name: 'shiroStoryMarks',
  addProseMirrorPlugins() {
    return [
      new Plugin<MarksState>({
        key: storyMarksKey,
        state: {
          init: () => ({ anchors: [], ranges: new Map(), decos: DecorationSet.empty }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(storyMarksKey) as StoryMarkAnchor[] | undefined
            if (!meta && !tr.docChanged) return old
            const anchors = meta ?? old.anchors
            const known = tr.docChanged ? mapAnchors(old.ranges, tr.mapping) : old.ranges
            const ranges = placeAnchors(
              state,
              anchors.map((a) => ({ id: a.id, text: a.quote })),
              known,
            )
            return { anchors, ranges, decos: build(state, anchors, ranges) }
          },
        },
        props: { decorations: (state) => storyMarksKey.getState(state)?.decos },
      }),
    ]
  },
})

export function setStoryMarks(view: EditorView, anchors: StoryMarkAnchor[]) {
  // The same marks again (the list is worked out anew after every save): nothing to draw.
  if (same(storyMarksKey.getState(view.state)?.anchors, anchors)) return
  view.dispatch(view.state.tr.setMeta(storyMarksKey, anchors))
}
