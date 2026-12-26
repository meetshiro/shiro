import {
  listAlternatives,
  scenesWithAlternatives,
  fieldsOf,
  fieldText,
  sceneFields,
  sceneKeywords,
  stripPrompts,
  factAt,
  factAtPosition,
  factTypeOf,
  hiddenFromShiro,
  isPerBook,
  sceneInfo,
  glossSample,
  languageCode,
  languageWords,
  lexiconText,
  readLexicon,
  readSamples,
  sortLexicon,
  wordKey,
  bookNames,
  type BinderNode,
  type BookStructure,
  type CastMember,
  type Entry,
  type FactType,
  type SceneStructure,
  type StoryIndex,
  type Vault,
  type World,
} from '@shiro/core'

/**
 * What Shiro works on: one open book, its World (shared by the series when there is one), and
 * hooks into the open editor. Tools act through the vault and the World store, the same path the
 * writer's own edits take; the hooks let the app flush the open scene before Shiro reads it and
 * reload it after Shiro changes it.
 */
export interface Book {
  vault: Vault
  world: World | null
  /** This book's number in its series, or null for a standalone. */
  book: number | null
  series?: { name: string; total: number }
  cast: CastMember[]
  /** The book's folder from its series' or universe's root, for paths on whiteboards. */
  canvasPrefix?: string
  /** Summaries of the series' earlier books, so Shiro writes book N knowing books 1 to N-1. */
  earlier?: { book: number; title: string; summary: string }[]
  /** The book's structures (docs/structures), as the app loaded them. */
  structures?: { book: BookStructure | null; scenes: SceneStructure[] }
  hooks?: BookHooks
  /**
   * Where the story is, for facts that change from a scene (docs/analysis 7.2): the series' books
   * in reading order, the fact types, and the scene the writer is in. Without it, facts are read
   * as of this book.
   */
  story?: { index: StoryIndex; types?: readonly FactType[]; here?: () => string | null }
}

export interface BookHooks {
  /** Saves unsaved typing in this scene, so Shiro reads the latest text. */
  flush?(sceneId: string): Promise<void>
  /**
   * Called after Shiro changed a scene's text; `added` are the passages it wrote, and `edits` each
   * passage as it was and as it is now (empty `old` for an insertion), for the editor to show.
   */
  changed?(sceneId: string, added: string[], edits?: { old: string; new: string }[]): void
  /** The scene the writer is typing in right now, which Max never edits. */
  typingIn?(): string | null
  /**
   * Called after Shiro changed the book's outline: a chapter, part or scene added, renamed, moved
   * or taken out. Views that list the outline (the Board, With AI's beats) read it again.
   */
  outlineChanged?(): void
  /** Called when World entries or memory change. */
  worldChanged?(): void
  /** Called when Shiro added or answered a comment. */
  commentsChanged?(): void
  /** Called when Shiro moved bookmarks, as when the scenes it merged take their stars along. */
  bookmarksChanged?(): void
  /** Called after Shiro changed a whiteboard's cards, so the open whiteboard joins them in. */
  canvasChanged?(): void
  /** The whiteboard the writer is on, by id, if any: the whiteboard tool's default. */
  whiteboard?(): string | null
  /** Who is asking, for comments Shiro writes on their behalf. */
  writer?(): string
  /** Called when Shiro started, paused, finished or cleared a revision pass. */
  passesChanged?(): void
  /**
   * Opens Read the book (the manuscript report) with these chapters picked, or the whole book:
   * the writer sees what it reads and costs there, and starts it. False when the app cannot.
   */
  openReport?(scope: { kind: 'book' } | { kind: 'chapters'; ids: string[] }): boolean
  /** Called after a scene's alternatives changed (made, used, renamed, removed, or a parked one's text). */
  alternativesChanged?(sceneId: string): void
  /** Called after Shiro kept, filed or threw away an Inbox item. */
  inboxChanged?(): void
  /** Shows a note beside the text in Write, or none (the note tool's pin and unpin). */
  pinNote?(id: string | null): void
}

/** The display word for the unit of text: a scene in fiction, a section otherwise. */
/**
 * A scene's or note's text as the AI reads it: without the prompts a template left in it
 * (docs/templates), which are the writer's questions, not the manuscript.
 */
export function textOf(b: Book, id: string): string {
  // A scene or note the writer hid from Shiro reads as empty (see `isHidden`).
  if (isHidden(b, id)) return ''
  return stripPrompts(b.vault.bodyOf(id))
}

export function unitWord(b: Book): { one: string; many: string } {
  const lang = b.vault.project.language
  const section = bookNames(b.vault.project, b.vault.series).scene === 'section'
  if (lang === 'de')
    return section ? { one: 'Abschnitt', many: 'Abschnitte' } : { one: 'Szene', many: 'Szenen' }
  if (lang === 'es')
    return section ? { one: 'sección', many: 'secciones' } : { one: 'escena', many: 'escenas' }
  if (lang === 'hi') return section ? { one: 'खंड', many: 'खंड' } : { one: 'दृश्य', many: 'दृश्य' }
  if (lang === 'ja') return section ? { one: '節', many: '節' } : { one: 'シーン', many: 'シーン' }
  if (section) return { one: 'section', many: 'sections' }
  return lang === 'fr' ? { one: 'scène', many: 'scènes' } : { one: 'scene', many: 'scenes' }
}

export interface OutlineRow {
  id: string
  title: string
  /** Its chapter's name (Vault.chapterOf); '' for a scene loose in the book or in a part. */
  chapter: string
  /** Its chapter, else the part or the manuscript it is loose in. */
  chapterId: string
  /** The part of the book it is in (Vault.partOf), if any. */
  part?: string
  partId?: string
  /** 1-based reading order. */
  n: number
  words: number
  synopsis: string
  status: string | null
  /** Its label, one of the project's (meta.ts). */
  label: string | null
  /** Left out of the published book (`compile: false`), though still in the project. */
  leftOut: boolean
  pov: string | null
  /** Its keywords, and its custom fields as `Name: value` (docs/fields). */
  keywords: string[]
  fields: string[]
  locked: boolean
  /** Hidden from Shiro: its place in the book only, with no title or details. */
  hidden: boolean
  /** The alternative in the book, for a scene with alternatives (`outlineRows` only). */
  alternative?: string | null
  alternatives?: {
    id: string
    name: string
    words: number
    inBook: boolean
    pov: string | null
    note?: string
  }[]
}

/** What Shiro is told in place of a hidden scene's title. */
export const HIDDEN_TITLE = '(hidden from Shiro)'

/**
 * The book's scenes in reading order, as Shiro sees them. A scene the writer hid from Shiro keeps
 * its place and size, so order and counts hold, but not its title, synopsis, status or POV.
 */
export function outline(b: Book): OutlineRow[] {
  const v = b.vault
  const defs = fieldsOf(v)
  return v.scenes().map((s, i) => {
    const chapter = v.chapterOf(s.id)
    const part = v.partOf(s.id)
    const info = sceneInfo(s)
    const hidden = isHidden(b, s.id)
    return {
      id: s.id,
      title: hidden ? HIDDEN_TITLE : s.title,
      chapter: chapter?.title ?? '',
      chapterId: chapter?.id ?? part?.id ?? v.manuscript.id,
      ...(part ? { part: part.title, partId: part.id } : {}),
      n: i + 1,
      words: s.words,
      synopsis: hidden ? '' : info.synopsis,
      status: hidden ? null : info.status,
      label: hidden ? null : info.label,
      leftOut: s.meta.compile === false,
      pov: hidden ? null : info.pov,
      keywords: hidden ? [] : sceneKeywords(s),
      fields: hidden
        ? []
        : sceneFields(s, defs).map((f) => `${f.def.name}: ${fieldText(f.def, f.value)}`),
      locked: isLocked(b, s.id),
      hidden,
    }
  })
}

/**
 * The outline with each scene's alternatives: the name of the one in the book and the others.
 * A scene hidden from Shiro shows none.
 */
export async function outlineRows(b: Book): Promise<OutlineRow[]> {
  const rows = outline(b)
  const has = new Set(await scenesWithAlternatives(b.vault))
  for (const r of rows) {
    if (r.hidden || !has.has(r.id)) continue
    const list = await listAlternatives(b.vault, r.id)
    const meta = b.vault.node(r.id)?.meta ?? {}
    r.alternative = list.find((a) => a.inBook)?.name ?? null
    r.alternatives = list.map((a) => {
      const pov = a.inBook ? meta.pov : a.pov
      return {
        id: a.id,
        name: a.name,
        words: a.words,
        inBook: a.inBook,
        pov: typeof pov === 'string' ? pov : null,
        ...(a.note ? { note: a.note } : {}),
      }
    })
  }
  return rows
}

/** Finds a scene by id, or by title when the model names it. */
export function findScene(b: Book, ref: string): BinderNode | undefined {
  const v = b.vault
  const byId = v.node(ref)
  if (byId && byId.kind !== 'folder') return byId
  const t = ref.trim().toLowerCase()
  // A hidden scene's title is not Shiro's to know, so it never finds one by it.
  return v.documents().find((n) => n.title.toLowerCase() === t && !hiddenFromShiro(n))
}

/**
 * Finds a chapter by id or name ("Chapter 3", "3", "Part One › The harbour"). A part named alone
 * gives its last chapter, where a scene put "in" it goes, or the part while it has none.
 */
export function findChapter(b: Book, ref: string): BinderNode | undefined {
  const v = b.vault
  const inPart = (n: BinderNode | undefined) =>
    n && v.isPart(n) ? (n.children.filter((c) => c.kind === 'folder').at(-1) ?? n) : n
  const byId = v.node(ref)
  if (byId?.kind === 'folder') return inPart(byId)
  const t = ref.trim().toLowerCase()
  const named = (f: { node: BinderNode; title: string }) =>
    [f.title, f.node.title].some((x) => x.toLowerCase() === t || x.toLowerCase() === `chapter ${t}`)
  const top = v.bookFolders().find(named)
  if (top) return inPart(top.node)
  // A folder inside a chapter, by its name.
  const folders: BinderNode[] = []
  const walk = (n: BinderNode) => {
    for (const c of n.children)
      if (c.kind === 'folder') {
        folders.push(c)
        walk(c)
      }
  }
  walk(v.manuscript)
  return inPart(folders.find((f) => f.title.toLowerCase() === t))
}

// ---------------------------------------------------------------- locks

/** Locks live in `.shiro/locks.json` for scenes, chapters and the book; entries carry `locked`. */
export interface Locks {
  book?: boolean
  ids: string[]
}

const LOCKS = '.shiro/locks.json'
const lockCache = new WeakMap<Vault, Locks>()

export async function readLocks(v: Vault): Promise<Locks> {
  try {
    const l = (await v.fs.exists(LOCKS))
      ? (JSON.parse(await v.fs.read(LOCKS)) as Locks)
      : { ids: [] }
    lockCache.set(v, l)
    return l
  } catch {
    return { ids: [] }
  }
}

export async function setLock(v: Vault, id: string | 'book', on: boolean): Promise<Locks> {
  const l = await readLocks(v)
  if (id === 'book') l.book = on
  else l.ids = on ? [...new Set([...l.ids, id])] : l.ids.filter((x) => x !== id)
  await v.fs.write(LOCKS, `${JSON.stringify(l, null, 2)}\n`)
  lockCache.set(v, l)
  return l
}

/** Locked when the scene, a folder above it, or the whole book is locked. */
export function isLocked(b: Pick<Book, 'vault'>, id: string): boolean {
  const l = lockCache.get(b.vault)
  if (!l) return false
  if (l.book) return true
  for (let n: BinderNode | undefined = b.vault.node(id); n; n = b.vault.parentOf(n.id))
    if (l.ids.includes(n.id)) return true
  return false
}

export function isEntryLocked(e: Entry): boolean {
  return e.data.locked === true
}

// ---------------------------------------------------------------- World as of this book

/**
 * An entry's fields as of this book, as plain text, for the model. Later facts stay hidden. With
 * the story index, a fact is read as of `at` (the scene being written, by default the open one):
 * Write in an earlier scene gets the value before a change, a later one the value after.
 */
/** A field of an entry as of a scene of the story's index. */
function factHere(b: Book, e: Entry, key: string, here: string) {
  return factAtPosition(
    e.data[key],
    here,
    { index: b.story!.index },
    factTypeOf(b.story!.types ?? [], key, e.kind),
  )
}

/** A field of an entry as of a scene, or as of the book when the story has no place for it. */
export function factOfEntry(b: Book, e: Entry, key: string, at: string | null) {
  const placed = b.story && at && b.story.index.books.some((x) => x.scenes.some((s) => s.id === at))
  return placed ? factHere(b, e, key, at) : factAt(e.data[key], b.book)
}

/** A language as Shiro reads it: code, lexicon, samples with their gloss, grammar notes. */
export function languageText(e: Entry, search?: string): string {
  const all = sortLexicon(readLexicon(e.data))
  const q = search?.trim() ? wordKey(search.trim()) : ''
  const words = q
    ? all.filter((w) => wordKey(w.word).includes(q) || wordKey(w.meaning ?? '').includes(q))
    : all
  const lang = languageWords(e)
  const samples = readSamples(e.data)
  const lines = [
    `${e.name}: an invented language, code ${languageCode(e)} (mark passages in it as <span lang="${languageCode(e)}">…</span>).`,
  ]
  for (const k of ['speakers', 'script', 'phonology'])
    if (typeof e.data[k] === 'string' && (e.data[k] as string).trim())
      lines.push(`${k}: ${(e.data[k] as string).trim()}`)
  lines.push(
    q
      ? `Lexicon, ${words.length} of ${all.length} words matching "${search!.trim()}":`
      : `Lexicon, ${all.length} words:`,
  )
  lines.push(words.length ? lexiconText(words) : '(none)')
  if (samples.length && !q) {
    lines.push('Samples (text / gloss / translation), numbered from 1:')
    samples.forEach((s, i) =>
      lines.push(
        `${i + 1}. ${s.text} / ${glossSample(s, lang)
          .map((g) => g.gloss ?? '?')
          .join(' ')}${s.translation ? ` / ${s.translation}` : ''}`,
      ),
    )
  }
  if (e.body.trim() && !q) lines.push(`Grammar notes:\n${e.body.trim()}`)
  return lines.join('\n')
}

export function entryText(b: Book, e: Entry, full = true, at?: string | null): string {
  if (e.kind === 'language') return languageText(e)
  const here = at !== undefined ? at : (b.story?.here?.() ?? null)
  const placed =
    b.story && here && b.story.index.books.some((x) => x.scenes.some((s) => s.id === here))
  const lines = [`${e.name} (${e.kind}${e.aliases.length ? `; also ${e.aliases.join(', ')}` : ''})`]
  const role = b.cast.find((c) => c.entry === e.name)?.role
  if (role) lines.push(`role in this book: ${role}`)
  for (const [k, v] of Object.entries(e.data)) {
    if (
      [
        'id',
        'type',
        'name',
        'aliases',
        'include',
        'relations',
        'media',
        'locked',
        'csl',
        'key',
        'highlights',
        'image_view',
        'cover_image',
        'cover_y',
        'ai_filled',
        // Which template made it, and what it offers to try in empty fields.
        'template',
        'suggestions',
        'created',
        'check',
        'tracker',
      ].includes(k)
    )
      continue
    const f = placed ? factHere(b, e, k, here) : factAt(v, b.book)
    if (f.value === null || f.value === undefined || f.value === '') continue
    lines.push(`${k}: ${typeof f.value === 'object' ? JSON.stringify(f.value) : String(f.value)}`)
  }
  for (const r of e.relations) lines.push(`relation: ${r.kind} ${r.to}`)
  if (e.media.length)
    lines.push(
      `files: ${e.media.map((m) => m.split('/').pop()).join(', ')}${e.media.length > 1 ? ' (the first is its main image)' : ''}`,
    )
  if (full && e.body.trim()) lines.push(`notes: ${e.body.trim()}`)
  return lines.join('\n')
}

/** Names and aliases of entries Shiro may see in this book, and names that only appear later. */
export function worldNames(b: Book): { names: string[]; later: string[] } {
  const names: string[] = []
  const later: string[] = []
  for (const e of b.world?.list() ?? []) {
    if (e.include === 'never') continue
    const first = e.data.first_book
    const from = typeof first === 'number' ? first : null
    const bucket = b.book !== null && from !== null && from > b.book ? later : names
    bucket.push(e.name, ...e.aliases)
  }
  return { names, later }
}

/** Entries Shiro may read: never-included ones and entries that first appear later are hidden. */
export function visibleEntries(b: Book, opts: { pages?: boolean } = {}): Entry[] {
  return (b.world?.list(undefined, opts) ?? []).filter((e) => {
    if (e.include === 'never') return false
    const first = e.data.first_book
    return !(b.book !== null && typeof first === 'number' && first > b.book)
  })
}

export { isPerBook }

/**
 * A scene or note the writer hid from Shiro (`ai: never` in its front matter, set from Write's
 * scene menu): no context, agent or MCP read sees its text.
 */
export function isHidden(b: Book, id: string): boolean {
  return hiddenFromShiro(b.vault.node(id))
}

/** A document's text read fresh for Shiro: empty when the writer hid it. */
export async function readFor(b: Book, id: string): Promise<string> {
  return isHidden(b, id) ? '' : stripPrompts((await b.vault.readScene(id)).body)
}

/** One line on a scene's alternatives, for tool answers: which is in the book, which others. */
export function alternativesLine(list: { id: string; name: string; inBook: boolean }[]): string {
  if (!list.length) return 'It has no alternatives.'
  const book = list.find((a) => a.inBook)
  const others = list.filter((a) => !a.inBook)
  return `In the book: ${book?.name ?? '?'}${others.length ? `; also ${others.map((a) => `${a.name} [${a.id}]`).join(', ')}` : ''}`
}
