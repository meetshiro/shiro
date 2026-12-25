/**
 * A key that belongs to a composition (Japanese, Chinese or Korean input): one under way, or, in
 * WebKit, the Enter or Escape that ends it, which arrives just after it ended with key code 229. The
 * scene editor checks the same; a field that went on, made a row or stepped back on it would act on
 * a word the writer was only confirming.
 */
export const composing = (e: KeyboardEvent): boolean => e.isComposing || e.keyCode === 229
