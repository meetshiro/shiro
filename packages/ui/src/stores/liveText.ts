/** Spaces typography adds, removes or swaps: never a difference in the words. */
const SPACE = /[ \u00a0\u202f\u2009]/
const DOUBLE = '“”„«»"'
const SINGLE = "‘’‚'"

/** A text's marks as typography leaves them comparable, each with where it sits in the text. */
function* marks(s: string): Generator<[string, number]> {
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    if (SPACE.test(c)) continue
    if (c === '…') {
      yield ['.', i]
      yield ['.', i]
      yield ['.', i]
    } else if (c === '—' || c === '–') {
      yield ['-', i]
      yield ['-', i]
    } else yield [DOUBLE.includes(c) ? '"' : SINGLE.includes(c) ? "'" : c, i]
  }
}

/**
 * How much of `next` says what `shown` says: where words on their way into the page go on from
 * when their text is revised under them. Typography is no difference (a straight quote turned
 * curly, French spacing, three dots made an ellipsis), so a text only tidied goes on from its last
 * word, never back to its first apostrophe (docs/start-with-ai, "The first draft").
 */
export function agreedLength(shown: string, next: string): number {
  if (next.startsWith(shown)) return shown.length
  const a = marks(shown)
  const b = marks(next)
  let end = 0
  for (;;) {
    const x = a.next()
    if (x.done) break
    const y = b.next()
    // `next` is shorter, or says something else from here.
    if (y.done) return next.length
    if (x.value[0] !== y.value[0]) return y.value[1]
    end = y.value[1] + 1
  }
  // All of it agrees: the space that followed the last word shown is shown too.
  if (SPACE.test(shown.at(-1) ?? '')) while (end < next.length && SPACE.test(next[end]!)) end++
  return end
}
