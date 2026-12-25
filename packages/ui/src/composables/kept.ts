import { same } from '@shiro/editor'

/**
 * For a computed list worked out anew each time something in the project moves (a save bumps
 * the project's version): `next`, or the list given last time when it holds the same. What is
 * drawn from the list is then drawn again only when the list changed. Worked out anew, an
 * outline of every scene in the book was drawn again after each key and each save.
 */
export function kept<T>(): (next: T) => T {
  let last: { value: T } | null = null
  return (next) => {
    if (last && same(last.value, next)) return last.value
    last = { value: next }
    return next
  }
}
