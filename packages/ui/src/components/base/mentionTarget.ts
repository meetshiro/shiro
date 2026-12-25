/**
 * A rich text field as MentionMenu sees it (RichField's `mention`): its element, the words before
 * the caret in its paragraph, and a way to replace the last of them with a name.
 */
export interface MentionTarget {
  el: HTMLElement
  /** The text of the caret's paragraph, up to the caret. */
  before(): string
  /** Replaces the `n` characters before the caret with `text`; the caret goes after it. */
  insert(n: number, text: string): void
}
