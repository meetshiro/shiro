// Binder names mirror file names: "01 The Harbour.md" is the scene "The Harbour" at position 1.

const PREFIX = /^(\d{1,4})[ ._-]+(.+)$/

export function splitName(name: string): { order: number | null; title: string; ext: string } {
  const dot = name.toLowerCase().endsWith('.md') ? name.length - 3 : -1
  const stem = dot >= 0 ? name.slice(0, dot) : name
  const ext = dot >= 0 ? '.md' : ''
  const m = PREFIX.exec(stem)
  return m
    ? { order: Number(m[1]), title: m[2]!.trim(), ext }
    : { order: null, title: stem.trim(), ext }
}

/** Characters no file system accepts in a name are replaced; the title in the binder keeps them. */
export function safeTitle(title: string): string {
  const t = title
    // eslint-disable-next-line no-control-regex -- control characters are not allowed in file names
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
  return t || 'Untitled'
}

export function makeName(title: string, order: number | null, ext: string, width = 2): string {
  const stem = safeTitle(title)
  return order === null ? `${stem}${ext}` : `${String(order).padStart(width, '0')} ${stem}${ext}`
}

/** What a book calls its chapters (book.ts `bookNames`): a story, an essay or a poem in a collection. */
export type ChapterWord = 'chapter' | 'story' | 'essay' | 'poem'
export const CHAPTER_WORDS: readonly ChapterWord[] = ['chapter', 'story', 'essay', 'poem']

/**
 * The book's words in each language it can be in (translations.ts `BOOK_LANGUAGES`). A word holding
 * `{n}` takes the number there ("第{n}章"); any other is followed by it ("Chapter 3").
 */
type Lang2 =
  'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' | 'it' | 'pt' | 'nl' | 'pl' | 'sv' | 'ko' | 'zh'
const CHAPTER_NAMES: Record<Lang2, Record<ChapterWord, string>> = {
  en: { chapter: 'Chapter', story: 'Story', essay: 'Essay', poem: 'Poem' },
  fr: { chapter: 'Chapitre', story: 'Nouvelle', essay: 'Essai', poem: 'Poème' },
  de: { chapter: 'Kapitel', story: 'Erzählung', essay: 'Essay', poem: 'Gedicht' },
  es: { chapter: 'Capítulo', story: 'Relato', essay: 'Ensayo', poem: 'Poema' },
  hi: { chapter: 'अध्याय', story: 'कहानी', essay: 'निबंध', poem: 'कविता' },
  it: { chapter: 'Capitolo', story: 'Racconto', essay: 'Saggio', poem: 'Poesia' },
  pt: { chapter: 'Capítulo', story: 'Conto', essay: 'Ensaio', poem: 'Poema' },
  nl: { chapter: 'Hoofdstuk', story: 'Verhaal', essay: 'Essay', poem: 'Gedicht' },
  pl: { chapter: 'Rozdział', story: 'Opowiadanie', essay: 'Esej', poem: 'Wiersz' },
  sv: { chapter: 'Kapitel', story: 'Novell', essay: 'Essä', poem: 'Dikt' },
  ja: { chapter: '第{n}章', story: '第{n}話', essay: 'エッセイ{n}', poem: '詩{n}' },
  ko: { chapter: '제{n}장', story: '이야기 {n}', essay: '에세이 {n}', poem: '시 {n}' },
  zh: { chapter: '第{n}章', story: '故事{n}', essay: '随笔{n}', poem: '诗{n}' },
}
const PART_NAMES: Record<Lang2, string> = {
  en: 'Part',
  fr: 'Partie',
  de: 'Teil',
  es: 'Parte',
  hi: 'भाग',
  it: 'Parte',
  pt: 'Parte',
  nl: 'Deel',
  pl: 'Część',
  sv: 'Del',
  ja: '第{n}部',
  ko: '제{n}부',
  zh: '第{n}部',
}
const SCENE_WORDS: Record<
  Lang2,
  { scene: string; section: string; newScene: string; newSection: string }
> = {
  en: { scene: 'Scene', section: 'Section', newScene: 'New scene', newSection: 'New section' },
  fr: {
    scene: 'Scène',
    section: 'Section',
    newScene: 'Nouvelle scène',
    newSection: 'Nouvelle section',
  },
  de: {
    scene: 'Szene',
    section: 'Abschnitt',
    newScene: 'Neue Szene',
    newSection: 'Neuer Abschnitt',
  },
  es: {
    scene: 'Escena',
    section: 'Sección',
    newScene: 'Nueva escena',
    newSection: 'Nueva sección',
  },
  hi: { scene: 'दृश्य', section: 'खंड', newScene: 'नया दृश्य', newSection: 'नया खंड' },
  it: { scene: 'Scena', section: 'Sezione', newScene: 'Nuova scena', newSection: 'Nuova sezione' },
  pt: { scene: 'Cena', section: 'Seção', newScene: 'Nova cena', newSection: 'Nova seção' },
  nl: { scene: 'Scène', section: 'Sectie', newScene: 'Nieuwe scène', newSection: 'Nieuwe sectie' },
  pl: { scene: 'Scena', section: 'Sekcja', newScene: 'Nowa scena', newSection: 'Nowa sekcja' },
  sv: { scene: 'Scen', section: 'Avsnitt', newScene: 'Ny scen', newSection: 'Nytt avsnitt' },
  ja: {
    scene: 'シーン{n}',
    section: '第{n}節',
    newScene: '新しいシーン',
    newSection: '新しい節',
  },
  ko: { scene: '장면 {n}', section: '섹션 {n}', newScene: '새 장면', newSection: '새 섹션' },
  zh: { scene: '场景{n}', section: '第{n}节', newScene: '新场景', newSection: '新小节' },
}
const lang2 = (language: string | undefined): Lang2 => {
  const l = (language ?? '').toLowerCase().slice(0, 2)
  return l in CHAPTER_NAMES ? (l as Lang2) : 'en'
}
/** A word with its number: in its `{n}`, else after it ("Lesson 3", "Day 3", "第3課"). */
export const numbered = (word: string, n: number | string) =>
  word.includes('{n}') ? word.replace('{n}', String(n)) : `${word} ${n}`
/** What `numbered` makes of a word, with any number, as a pattern. */
const numberedPattern = (word: string) => {
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return word.includes('{n}') ? word.split('{n}').map(esc).join('\\d+') : `${esc(word)} \\d+`
}

/** The word for a chapter in the book's language: "Story", "Nouvelle". */
export const chapterWordIn = (language: string | undefined, word: ChapterWord = 'chapter') =>
  CHAPTER_NAMES[lang2(language)][word]

/** The name Shiro gives a chapter at `n` in the book, in the book's language: "Chapter 3", "Story 3". */
export function chapterTitle(
  language: string | undefined,
  n: number,
  word: ChapterWord = 'chapter',
  own?: string | null,
): string {
  return numbered(own?.trim() || chapterWordIn(language, word), n)
}

/** The name Shiro gives a part at `n` in the book, in the book's language: "Part 2", "Partie 2". */
export function partTitle(language: string | undefined, n: number): string {
  return numbered(PART_NAMES[lang2(language)], n)
}

/** Whether `title` is a part's name as Shiro gives it, in the book's language: "Part 2". */
export function isPartTitle(language: string | undefined, title: string): boolean {
  return new RegExp(`^${numberedPattern(PART_NAMES[lang2(language)])}$`).test(title)
}

/**
 * Whether `title` has that shape in the book's language, with any of the words: Shiro's name,
 * unless the writer said so. Any word, so a book that changes its word keeps its names Shiro's.
 */
export function isChapterTitle(
  language: string | undefined,
  title: string,
  own?: string | null,
): boolean {
  const words = [
    ...Object.values(CHAPTER_NAMES[lang2(language)]),
    ...(own?.trim() ? [own.trim()] : []),
  ]
  return new RegExp(`^(?:${words.map(numberedPattern).join('|')})$`).test(title)
}

/**
 * A chapter's own name, without the number a title can open with: "Chapter 3: The Tap",
 * "Chapitre III — Le robinet", "3. The Tap" are "The Tap". Shiro numbers chapters itself (the
 * Board, the Whole book, the export), so a number in the name would be said twice and stay behind
 * when the chapter moves. A title that is only the number ("Chapter 3") stays as it is.
 */
export function withoutChapterNumber(title: string): string {
  return chapterNumber(title)?.own ?? title.trim()
}

/**
 * The number a chapter title opens with, and the name after it: `said` when a chapter word says it
 * is one ("Chapter 3:", "第3章"), not when it is a bare number ("3.", "5)"). Null when it has none.
 */
function chapterNumber(title: string): { own: string; n: number | null; said: boolean } | null {
  const all = [...new Set(Object.values(CHAPTER_NAMES).flatMap((w) => Object.values(w)))]
  const words = [...all.filter((w) => !w.includes('{n}')), 'Ch\\.', 'Chap\\.'].join('|')
  const number = '(\\d{1,3}|[IVXLC]{1,7})'
  const said = new RegExp(`^(?:${words})\\s+${number}\\s*[:.)\\-–—·|]\\s+(.+)$`, 'iu')
  const bare = /^(\d{1,3})\s*[:.)\-–—·|]\s+(.+)$/u
  // "第3章 旅立ち", "제3장: 출발": the number inside the word, a space or a mark after it.
  const cjk = new RegExp(
    `^(?:${all
      .filter((w) => w.includes('{n}'))
      .map(numberedPattern)
      .join('|')})\\s*[:：.。、·|\\-–—]?\\s*(.+)$`,
    'u',
  )
  const t = title.trim()
  const w = said.exec(t)
  if (w?.[2]?.trim()) return { own: w[2].trim(), n: numberOf(w[1]!), said: true }
  const c = cjk.exec(t)
  if (c?.[1]?.trim())
    return { own: c[1].trim(), n: Number(/\d+/.exec(t)?.[0] ?? NaN) || null, said: true }
  const b = bare.exec(t)
  if (b?.[2]?.trim()) return { own: b[2].trim(), n: Number(b[1]), said: false }
  return null
}

/** A chapter's number, in figures or in Roman numerals. */
function numberOf(x: string): number | null {
  if (/^\d+$/.test(x)) return Number(x)
  const r: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 }
  const d = x
    .toUpperCase()
    .split('')
    .map((c) => r[c] ?? 0)
  return d.reduce((n, v, i) => n + (v < (d[i + 1] ?? 0) ? -v : v), 0) || null
}

/**
 * The chapters' own names, as `withoutChapterNumber` gives them, for a list of chapter titles in
 * their order: a title that opens with a bare number ("5. Mai") keeps it, unless the chapter
 * before or after it carries the number before or after it ("1. The call", "2. The road"). One
 * name that happens to start with a number is the writer's own; numbers in a row are a count.
 */
export function withoutChapterNumbers(titles: string[]): string[] {
  const read = titles.map(chapterNumber)
  return titles.map((t, i) => {
    const r = read[i]
    if (!r) return t.trim()
    if (r.said) return r.own
    const n = r.n
    const counted = n !== null && (read[i - 1]?.n === n - 1 || read[i + 1]?.n === n + 1)
    return counted ? r.own : t.trim()
  })
}

/** A scene's name by its place in its chapter, as a template's outline gives it: "Scene 2", "Scène 2". */
export function sceneTitle(
  language: string | undefined,
  n: number,
  word: 'scene' | 'section' = 'scene',
): string {
  return numbered(SCENE_WORDS[lang2(language)][word === 'section' ? 'section' : 'scene'], n)
}

/**
 * How Shiro names a scene the writer has not named (docs/specs/2026-11-22-scene-names.md): by its
 * number alone ("3"), by the book's word and its number ("Scene 3"), or as `word` with its title
 * to be typed first (`title`). A template may also give a pattern holding `{n}` ("Day {n}"), or
 * `{n:book}` to count through the book (`isBookWideNaming`).
 */
export type SceneNaming = 'number' | 'word' | 'title'
export const SCENE_NAMINGS: readonly SceneNaming[] = ['number', 'word', 'title']

/** A pattern's number: `{n}` counts in its chapter, `{n:book}` through the book. */
const NUMBER = /\{n(?::book)?\}/g

/** Whether `v` says how a scene is named: one of `SCENE_NAMINGS`, or a pattern holding `{n}`. */
export function isSceneNaming(v: unknown): v is string {
  return (
    typeof v === 'string' &&
    ((SCENE_NAMINGS as readonly string[]).includes(v) || (/\{n(?::book)?\}/.test(v) && !!v.trim()))
  )
}

/**
 * Whether a pattern numbers its scenes through the book (`Day {n:book}`): among the book's scenes
 * named by the same pattern, in the book's order, rather than among its chapter's scenes.
 */
export function isBookWideNaming(v: unknown): v is string {
  return typeof v === 'string' && v.includes('{n:book}')
}

/** The name `naming` gives the scene at `n` in its folder: "3", "Scène 3", "Day 3". */
export function autoSceneTitle(
  language: string | undefined,
  naming: string,
  n: number,
  word: 'scene' | 'section' = 'scene',
): string {
  if (naming === 'number') return String(n)
  if (naming === 'word' || naming === 'title') return sceneTitle(language, n, word)
  return naming.replace(NUMBER, String(n)).trim()
}

/** The title a new scene takes until the writer names it: "New scene", "Nouvelle section". */
export function newSceneTitle(language: string | undefined, word: 'scene' | 'section' = 'scene') {
  return SCENE_WORDS[lang2(language)][word === 'section' ? 'newSection' : 'newScene']
}
