import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Focus's typing effect (docs/focus/README.md): letters just typed settle in like ink on paper,
 * rise into place, flare like phosphor and cool, or land as a dab of paint and dry. Each stretch typed is a decoration for a moment; its animation is started
 * as long ago as it was typed, so a redraw carries it on instead of starting over. Nothing is ever
 * written to the document.
 *
 * While an input method composes (a dead key: `^` then `e` for `ê`), the decorations stay exactly
 * as they were, only moved along with the text. Their style changes with every redraw, so drawing
 * them anew would replace the spans around the letter being composed; WebKit then drops the
 * composition and leaves `^e`.
 *
 * The letters composed take no effect. They cannot be drawn with it while the composition lasts,
 * so they are on the page in full from the moment they are typed. Given the effect once the
 * composition was over (at the next key), a letter already there went back to faint and blurred
 * and settled a second time: every `ê` flickered, and on a phone, where each word is composed,
 * the end of every word.
 */
export type TypingEffectName = 'ink' | 'rise' | 'glow' | 'dab' | 'none'

/** How long a letter shows as new (`.typed-ink`, `.typed-rise`, `.typed-glow`, `.typed-dab` in the app). */
export const TYPED_MS = 900

interface Typed {
  from: number
  to: number
  at: number
}

interface TypingState {
  typed: Typed[]
  /** During a composition: the decorations as last drawn, mapped through each change. */
  held: DecorationSet | null
}

export const typingKey = new PluginKey<TypingState>('shiroTyping')

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export const TypingEffect = Extension.create<{ effect: () => TypingEffectName }>({
  name: 'shiroTypingEffect',
  addOptions() {
    return { effect: () => 'none' }
  },
  addProseMirrorPlugins() {
    const effect = this.options.effect
    let timer: ReturnType<typeof setTimeout> | undefined
    let editorView: EditorView | null = null
    // What the decorations prop last drew, to hold still when a composition starts.
    let shown: DecorationSet = DecorationSet.empty
    return [
      new Plugin<TypingState>({
        key: typingKey,
        state: {
          init: () => ({ typed: [], held: null }),
          apply(tr, prev) {
            const held = editorView?.composing ? (prev.held ?? shown).map(tr.mapping, tr.doc) : null
            return { typed: track(tr, prev.typed), held }
          },
        },
        props: {
          decorations(state) {
            const st = typingKey.getState(state)
            if (st?.held) return st.held
            shown = draw(state, st?.typed ?? [])
            return shown
          },
        },
        view(view) {
          editorView = view
          return {
            update() {
              // Once the last letter has settled, a quiet redraw takes the decorations off.
              const list = typingKey.getState(view.state)?.typed ?? []
              clearTimeout(timer)
              if (list.length)
                timer = setTimeout(() => {
                  if (!view.isDestroyed)
                    view.dispatch(view.state.tr.setMeta('shiroTypingSettle', true))
                }, TYPED_MS + 30)
            },
            destroy() {
              clearTimeout(timer)
              editorView = null
            },
          }
        },
      }),
    ]

    /** The stretches still settling after this change, with any it typed. */
    function track(tr: Transaction, prev: Typed[]): Typed[] {
      const t = now()
      let live = prev.filter((x) => t - x.at < TYPED_MS)
      if (!tr.docChanged) return live
      live = live
        .map((x) => ({ ...x, from: tr.mapping.map(x.from, 1), to: tr.mapping.map(x.to, -1) }))
        .filter((x) => x.to > x.from)
      // Only typing counts: a short insertion by the writer, not a paste, an undo or sync.
      if (effect() === 'none' || tr.getMeta('paste') || tr.getMeta('uiEvent') === 'drop')
        return live
      if (tr.getMeta('addToHistory') === false || tr.getMeta('y-sync$')) return live
      // Composed text (see above): on the page already, and not to be started over.
      if (editorView?.composing || tr.getMeta('composition') !== undefined) return live
      tr.mapping.maps.forEach((map, i) => {
        map.forEach((_a, _b, from, to) => {
          if (to - from <= 0 || to - from > 3) return
          // Carry the range through the steps after this one.
          let f = from
          let e = to
          for (const m of tr.mapping.maps.slice(i + 1)) {
            f = m.map(f, 1)
            e = m.map(e, -1)
          }
          if (e > f) live.push({ from: f, to: e, at: t })
        })
      })
      return live
    }

    function draw(state: EditorState, list: Typed[]): DecorationSet {
      const kind = effect()
      if (!list.length || kind === 'none') return DecorationSet.empty
      const t = now()
      const size = state.doc.content.size
      return DecorationSet.create(
        state.doc,
        list
          .filter((x) => x.to <= size)
          .map((x) =>
            Decoration.inline(x.from, x.to, {
              class: `typed-${kind}`,
              style: `animation-delay:${-Math.round(t - x.at)}ms`,
            }),
          ),
      )
    }
  },
})
