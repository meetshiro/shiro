// A Japanese book is written without spaces, so its length is its characters: `countWords` counts
// each kanji and kana as one, and what the interface calls 語 ("words") is 文字 ("characters") while
// a Japanese book is open. The Japanese strings are worded once, for words; the ones that say how
// long the writer's text is are turned into characters here.

/**
 * Strings where 語 is a word all the same: a dictionary's, a thesaurus's, a rule about words, what
 * the search understands, and what a plan's credits write, which is reckoned in words.
 */
const WORDS = [
  'world.language.',
  'world.style.',
  'write.thesaurus.',
  'write.indexTermHint',
  'publish.translate.names.',
  'publish.export.smallCaps',
  'publish.export.design.',
  'shiro.changes.check.banned',
  'board.reading.how',
  'hindi.',
  'prose.rules.',
  'prose.edit.',
  'prose.easyRead.',
  'prose.readabilityHelp',
  'help.pages.',
  'credit.',
  'settings.find.',
  'settings.plan.',
  'settings.actions.',
  'settings.skills.problems.',
  'settings.skills.editor.inspiredHint',
]

/** One string, its counts in characters: `{n}語` is `{n}文字`, 語数 is 文字数. */
export const inCharacters = (text: string): string =>
  text
    .replace(/(?<!単)語数/gu, '文字数')
    .replace(/([}\d千])語(?!(?!中)[\p{sc=Han}\p{sc=Katakana}])/gu, '$1文字')
    .replace(/(^|\| )語(?=$|（|／|\/|を執筆)/gu, '$1文字')
    .replace(/(すべての|入力した|新しい|書いた)語/gu, '$1文字')

/** A language's strings with every count of the writer's text in characters. */
export function countCharacters<T>(messages: T, prefix = ''): T {
  if (typeof messages === 'string') {
    if (WORDS.some((w) => prefix.startsWith(w))) return messages
    return inCharacters(messages) as T
  }
  if (!messages || typeof messages !== 'object') return messages
  return Object.fromEntries(
    Object.entries(messages).map(([k, v]) => [
      k,
      countCharacters(v, prefix ? `${prefix}.${k}` : k),
    ]),
  ) as T
}
