import { Extension } from '@tiptap/core'

/**
 * A line that marks the end of a scene the way manuscripts do: `***`, `* * *`, `#` or `⁂`, alone.
 * Shiro draws the break between scenes itself, so a writer typing one wants a new scene.
 */
export const SCENE_BREAK_LINE = /^\s*(?:\*\s?\*\s?\*|#|⁂)\s*$/

export interface SceneBreakSplitOptions {
  /**
   * Enter at the end of a break line, `from` and `to` the line's paragraph: true when the caller
   * made a new scene from it; false leaves Enter to the rest (a section break, a new line).
   */
  onBreak: (from: number, to: number) => boolean
}

/**
 * Typing a scene break and Enter starts a new scene there: the text after the
 * line goes to it. It runs before the section-break input rule, which would turn `***` into a
 * break inside the scene; `/section-break` still makes one.
 */
export const SceneBreakSplit = Extension.create<SceneBreakSplitOptions>({
  name: 'shiroSceneBreakSplit',
  priority: 1100,
  addOptions() {
    return { onBreak: () => false }
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { selection } = editor.state
        if (!selection.empty) return false
        const $h = selection.$head
        const p = $h.parent
        if (p.type.name !== 'paragraph' || $h.parentOffset !== p.content.size) return false
        if (!SCENE_BREAK_LINE.test(p.textContent)) return false
        return this.options.onBreak($h.before(), $h.after())
      },
    }
  },
})
