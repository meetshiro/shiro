/**
 * Skills in the chat's message box: typed after `#`, and shown in the toolbar as small coloured
 * dots with the skill's initials. `/` stays for commands and `@` for what Shiro reads.
 */

/**
 * The word typed after a `#` at the end of the draft, or null when the `#` menu is closed. The `#`
 * starts the draft or follows a space, and its word starts with a letter, so "chapter #4" stays
 * plain text. A bare `#` opens the menu with every skill; a word no skill matches says so, and a
 * space or Escape leaves it as text.
 */
export function skillQuery(draft: string): string | null {
  const m = /(?:^|\s)#(\p{L}[\p{L}\p{M}\p{N}_-]*)?$/u.exec(draft)
  return m ? (m[1] ?? '') : null
}

/** The draft without its trailing `#word`, once a skill is picked from the menu. */
export function dropSkillQuery(draft: string): string {
  return draft.replace(/(^|\s)#[\p{L}\p{M}\p{N}_-]*$/u, '$1')
}

/** Up to two initials for a skill's dot: "Dialogue pass" is DP, "Save the Cat" is SC. */
export function skillInitials(title: string): string {
  const words = title
    .split(/[\s,·:/-]+/)
    .map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, ''))
    .filter(Boolean)
  const big = words.filter((w) => !SMALL.has(w.toLowerCase()))
  const picked = (big.length ? big : words).slice(0, 2)
  return picked.map((w) => [...w][0]!.toLocaleUpperCase()).join('')
}
const SMALL = new Set([
  'a',
  'an',
  'the',
  'of',
  'and',
  'or',
  'to',
  'in',
  'le',
  'la',
  'les',
  'de',
  'des',
  'du',
  'et',
  'un',
  'une',
])

/**
 * The label colour a skill's dot takes, the same one every time for the same skill. Ochre is left
 * out: white initials on it do not reach 4.5:1 in Paper.
 */
export const DOT_COLOURS = ['indigo', 'moss', 'plum', 'slate', 'vermilion'] as const
export type DotColour = (typeof DOT_COLOURS)[number]
export function skillColour(name: string): DotColour {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0
  return DOT_COLOURS[h % DOT_COLOURS.length]!
}
