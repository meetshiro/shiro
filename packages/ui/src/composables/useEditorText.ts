import { customRef, type Ref } from 'vue'

/**
 * The text of the scene open in an editor, as the page around it holds it: what a new editor is
 * made from, and what the last key left. It changes with every key, yet nothing on the page is
 * drawn from the text itself: the editor reads it once, when it is made, and the page only asks
 * whether there is a text. So its readers are told when a text comes or goes, not at each key.
 * Told at each key, the page around the editor (and the editor's own component, whose `markdown`
 * it is) was drawn again for every letter typed.
 *
 * An editor made again reads the text as it is then: whatever makes it again (its key) draws
 * the page, and the page reads this.
 */
export function useEditorText(): Ref<string | null> {
  let text: string | null = null
  return customRef((track, trigger) => ({
    get() {
      track()
      return text
    },
    set(next) {
      const told = (text === null) !== (next === null)
      text = next
      if (told) trigger()
    },
  }))
}
