import { notebookRoot } from './book'
import { listInbox, type InboxItem } from './inbox'
import { findMarkers } from './markers'
import {
  decodeIndex,
  entrySource,
  fuse,
  INDEX_DIR,
  indexDir,
  meaningSources,
  passages,
  preview,
  similarity,
  WordIndex,
  type IndexRow,
  type Passage,
  type PassageHit,
} from './meaning'
import { hiddenFromShiro, sceneInfo, statusesFor } from './meta'
import { COMMENTS_FILE, readComments, type Comment } from './review'
import { fold, occurrenceIn, searchVault } from './search'
import type { VaultFs } from './vault/fs'
import { Vault } from './vault/vault'
import type { WorldRoot } from './world/kinds'
import { World, type Entry } from './world/world'

/**
 * Search across projects (docs/search/projects.md): every book the writer has, by words and, where
 * a book already has its index, by meaning; and what is left to do in each. No model runs here:
 * a query's vector, when there is one, is made by the caller and handed in. Each book is opened by
 * the caller (`LibrarySource.load`), so the same functions serve Home on the desktop, the web and
 * the phone, Shiro Cloud's endpoint and the MCP servers.
 */

// ---------------------------------------------------------------- what is searched

export type LibraryKind = 'scene' | 'note' | 'entry' | 'inbox'
export const LIBRARY_KINDS: readonly LibraryKind[] = ['scene', 'note', 'entry', 'inbox']

/** What matched: a title, a synopsis, the text, an entry's name or its notes, a passage by meaning. */
export type LibraryMatch = 'title' | 'synopsis' | 'text' | 'name' | 'notes' | 'passage'

export interface LibraryHit {
  kind: LibraryKind
  /** The scene's, note's, entry's or Inbox item's id. */
  id: string
  title: string
  /** Where it sits: the chapter, the entry's folder; empty at the top. */
  where: string
  match: LibraryMatch
  snippet: string
  /** The match inside `snippet` and its length, for lighting it; -1 when nothing is lit. */
  at: number
  length: number
  /** A match in a scene's text: where it starts in the Markdown. */
  offset?: number
  /** And which occurrence of the words it is, as the text reads (Write's `fi`). */
  nth?: number
  /** A passage: its paragraphs, as the agent's `read` numbers them. */
  from?: number
  to?: number
  /** A scene's status. */
  status?: string | null
  /** An entry's notebook: World or Research. */
  root?: WorldRoot
  /** An Inbox item's file. */
  path?: string
}

/** The book's own rules for AI (`.shiro/settings.json` `ai`), which a search across books keeps. */
export interface BookRules {
  off?: boolean
  /** The book's setup is Local: only models on this computer run for it. */
  local?: boolean
  /** When the book may be read for search by meaning: Off, Local models only (the default), Any. */
  meaning?: 'off' | 'local' | 'any'
}

/** One project, opened for search. */
export interface LibraryBook {
  id: string
  title: string
  /** Null for a series' World and for the personal inbox. */
  vault: Vault | null
  world: World | null
  inbox: InboxItem[]
  /** Its number in its series. */
  book: number | null
  comments?: Comment[]
  rules?: BookRules
  /** Where its search index lives (`.shiro/index/`): the book's own file system. */
  fs?: VaultFs
}

export const BOOK_SETTINGS = '.shiro/settings.json'

/** The book's AI rules, or none when it has no settings. */
export async function readBookRules(fs: VaultFs): Promise<BookRules> {
  try {
    const ai = (JSON.parse(await fs.read(BOOK_SETTINGS)) as { ai?: Record<string, unknown> }).ai
    if (!ai || typeof ai !== 'object') return {}
    const meaning = ai.meaning
    return {
      ...(ai.off === true ? { off: true } : {}),
      ...(ai.kind === 'local' ? { local: true } : {}),
      ...(meaning === 'off' || meaning === 'local' || meaning === 'any' ? { meaning } : {}),
    }
  } catch {
    return {}
  }
}

/**
 * Opens a project for search: its text, its World (unless `world: false`, for a book whose World is
 * its series', searched once on its own), its Inbox, comments and AI rules.
 */
export async function openLibraryBook(
  fs: VaultFs,
  o: {
    id: string
    title?: string
    book?: number | null
    world?: boolean
    inbox?: boolean
  },
): Promise<LibraryBook> {
  const vault = await Vault.open(fs, o.title ?? 'Untitled')
  const world =
    o.world === false ? null : await World.open(fs, notebookRoot(vault.project)).catch(() => null)
  const inbox = o.inbox === false ? [] : await listInbox(fs).catch(() => [])
  const comments = readComments(await fs.read(COMMENTS_FILE).catch(() => null))
  return {
    id: o.id,
    title: o.title ?? vault.project.title,
    vault,
    world,
    inbox,
    book: o.book ?? null,
    comments,
    rules: await readBookRules(fs),
    fs,
  }
}

/** A series' (or universe's) World, searched once for all its books. */
export async function openSeriesWorld(
  fs: VaultFs,
  o: { id: string; title: string; root: WorldRoot },
): Promise<LibraryBook> {
  return {
    id: o.id,
    title: o.title,
    vault: null,
    world: await World.open(fs, o.root),
    inbox: [],
    book: null,
  }
}

/** The personal inbox on Shiro Cloud ("Unsorted"), searched as a group of its own. */
export async function openInboxGroup(
  fs: VaultFs,
  o: { id: string; title: string },
): Promise<LibraryBook> {
  return {
    id: o.id,
    title: o.title,
    vault: null,
    world: null,
    inbox: await listInbox(fs).catch(() => []),
    book: null,
  }
}

// ---------------------------------------------------------------- by words

export interface SearchOptions {
  query: string
  kinds?: readonly LibraryKind[]
  /** Scenes with one of these statuses only (compared folded); keeps scenes only. */
  status?: readonly string[]
  /** Hits kept per book. */
  limit?: number
  /**
   * The search is an agent's: scenes and notes hidden from Shiro, entries set to never and those
   * of a later book stay out, as in every agent tool.
   */
  agent?: boolean
}

const SNIPPET = 48

/** A few words around a match, whitespace collapsed, with where the match sits in them. */
function around(text: string, at: number, length: number): { snippet: string; at: number } {
  const start = Math.max(0, at - SNIPPET)
  const end = Math.min(text.length, at + length + SNIPPET)
  const lead = start > 0 ? '…' : ''
  const pre = text.slice(start, at).replace(/\s+/g, ' ')
  const cut = text.slice(start, end).replace(/\s+/g, ' ')
  return { snippet: `${lead}${cut}${end < text.length ? '…' : ''}`, at: lead.length + pre.length }
}

/** Whether an agent may see this entry in this book (as `visibleEntries`). */
function entryVisible(e: Entry, book: number | null): boolean {
  if (e.include === 'never') return false
  const first = e.data.first_book
  return !(book !== null && typeof first === 'number' && first > book)
}

const kindSet = (o: SearchOptions) =>
  new Set<LibraryKind>(o.kinds?.length ? o.kinds : LIBRARY_KINDS)
const statusSet = (o: SearchOptions) =>
  o.status?.length ? new Set(o.status.map((s) => fold(s.trim()))) : null

/** Every match in one book by words, ranked: titles and names first, then by count. */
function wordHits(b: LibraryBook, o: SearchOptions): LibraryHit[] {
  const q = fold(o.query.trim())
  if (!q) return []
  const kinds = kindSet(o)
  const status = statusSet(o)
  const out: { hit: LibraryHit; rank: number; count: number }[] = []
  const v = b.vault
  if (v && (kinds.has('scene') || kinds.has('note'))) {
    for (const h of searchVault(v, o.query, Infinity)) {
      const node = v.node(h.id)
      if (!node) continue
      const kind: LibraryKind = node.kind === 'note' ? 'note' : 'scene'
      if (!kinds.has(kind) || (o.agent && hiddenFromShiro(node))) continue
      const st = kind === 'scene' ? sceneInfo(node).status : null
      if (status && (kind !== 'scene' || !st || !status.has(fold(st)))) continue
      out.push({
        hit: {
          kind,
          id: h.id,
          title: h.title,
          where: h.where,
          match: h.match,
          snippet: h.snippet,
          at: h.at,
          length: h.length,
          ...(h.offset !== undefined ? { offset: h.offset } : {}),
          ...(kind === 'scene' ? { status: st } : {}),
        },
        rank: h.match === 'title' ? (h.at === 0 ? 0 : 1) : h.match === 'synopsis' ? 2 : 3,
        count: h.count,
      })
    }
  }
  const w = b.world
  if (w && kinds.has('entry') && !status) {
    // A Carnet's every page, mind maps and whiteboards included (docs/specs/2026-12-06-carnet.md).
    for (const e of w.list(undefined, w.carnet ? { pages: true } : {})) {
      if (o.agent && !entryVisible(e, b.book)) continue
      const base = {
        kind: 'entry' as const,
        id: e.id,
        title: e.name,
        where: e.folder,
        root: w.root,
      }
      const named = [e.name, ...e.aliases].map((n) => ({ n, i: fold(n).indexOf(q) }))
      const hit = named.find((x) => x.i >= 0)
      if (hit) {
        out.push({
          hit: { ...base, match: 'name', snippet: hit.n, at: hit.i, length: q.length },
          rank: hit.i === 0 && hit.n === e.name ? 0 : 1,
          count: 1,
        })
        continue
      }
      // The kind, fields as of the book and notes: what the search model reads of an entry.
      const text = entrySource(e, b.book).text
      const folded = fold(text)
      const i = folded.indexOf(q)
      if (i < 0) continue
      let count = 0
      for (let k = i; k >= 0; k = folded.indexOf(q, k + q.length)) count++
      out.push({
        hit: { ...base, match: 'notes', ...around(text, i, q.length), length: q.length },
        rank: 3,
        count,
      })
    }
  }
  if (kinds.has('inbox') && !status) {
    for (const item of b.inbox) {
      const base = {
        kind: 'inbox' as const,
        id: item.id,
        title: item.title,
        where: '',
        path: item.path,
      }
      const ti = fold(item.title).indexOf(q)
      if (ti >= 0) {
        out.push({
          hit: { ...base, match: 'title', snippet: item.title, at: ti, length: q.length },
          rank: 1,
          count: 1,
        })
        continue
      }
      const i = fold(item.body).indexOf(q)
      if (i >= 0)
        out.push({
          hit: { ...base, match: 'text', ...around(item.body, i, q.length), length: q.length },
          rank: 3,
          count: 1,
        })
    }
  }
  return out.sort((a, b) => a.rank - b.rank || b.count - a.count).map((x) => x.hit)
}

/** Hits kept, each match in a text told which occurrence it is, for opening it at the words. */
function kept(b: LibraryBook, all: LibraryHit[], o: SearchOptions): LibraryHit[] {
  return all
    .slice(0, o.limit ?? 20)
    .map((h) =>
      h.match === 'text' && h.offset !== undefined && b.vault
        ? { ...h, nth: occurrenceIn(b.vault.bodyOf(h.id), o.query, h.offset) }
        : h,
    )
}

/** One book searched by words: its best hits, at most `limit` (20). */
export function searchBook(b: LibraryBook, o: SearchOptions): LibraryHit[] {
  return kept(b, wordHits(b, o), o)
}

// ---------------------------------------------------------------- by meaning

/** A space as the caller's search model gives it: its id and the length its vectors are kept at. */
export interface LibrarySpace {
  id: string
  keep: number
}

/**
 * The vectors of a book's index in a space, by passage hash, and whether the book has an index in
 * another space only (read with another search model).
 */
export async function readVectors(
  fs: VaultFs,
  space: LibrarySpace,
): Promise<{ vectors: Map<number, IndexRow>; elsewhere: boolean }> {
  const vectors = new Map<number, IndexRow>()
  const files = await fs.list(indexDir(space.id)).catch(() => [])
  for (const f of files) {
    if (f.kind !== 'file' || !f.name.endsWith('.bin')) continue
    const file = await fs
      .readBytes(`${indexDir(space.id)}/${f.name}`)
      .then(decodeIndex)
      .catch(() => null)
    if (!file || file.dims !== space.keep) continue
    for (const r of file.rows) vectors.set(r.hash, r)
  }
  let elsewhere = false
  if (!vectors.size) {
    const spaces = await fs.list(INDEX_DIR).catch(() => [])
    elsewhere = spaces.some((s) => s.kind === 'dir' && s.name !== space.id)
  }
  return { vectors, elsewhere }
}

/** Why a book is searched by words though meaning was asked for. */
export type MeaningWhy = 'ai-off' | 'local-only' | 'no-index' | 'other-space' | 'no-model'

/** How the query was embedded: on this device, by Shiro Cloud, or with the writer's key. */
export type EmbedRoute = 'local' | 'cloud' | 'key'

/**
 * Whether a book lets a query embedded on this route be compared with its index (docs/search
 * 4.4): never with AI off or search by meaning off; only a local route for a book that stays on
 * this computer or that allows local models only (the default).
 */
export function meaningRefused(rules: BookRules | undefined, route: EmbedRoute): MeaningWhy | null {
  const r = rules ?? {}
  if (r.off || r.meaning === 'off') return 'ai-off'
  if (route !== 'local' && (r.local || (r.meaning ?? 'local') === 'local')) return 'local-only'
  return null
}

function hitOf(b: LibraryBook, p: Passage): LibraryHit {
  if (p.kind === 'entry') {
    const e = b.world?.get(p.source)
    return {
      kind: 'entry',
      id: p.source,
      title: p.title,
      where: e?.folder ?? '',
      match: 'passage',
      snippet: preview(p),
      at: -1,
      length: 0,
      ...(b.world ? { root: b.world.root } : {}),
    }
  }
  const v = b.vault
  const node = v?.node(p.source)
  const parent = v?.parentOf(p.source)
  const kind: LibraryKind = node?.kind === 'note' ? 'note' : 'scene'
  return {
    kind,
    id: p.source,
    title: p.title,
    where:
      parent && v && parent.id !== v.manuscript.id && parent.id !== v.notes.id ? parent.title : '',
    match: 'passage',
    // The first line carries the document's title (`embedText`): the row shows it apart.
    snippet: preview(p),
    at: -1,
    length: 0,
    from: p.from,
    to: p.to,
    ...(kind === 'scene' && node ? { status: sceneInfo(node).status } : {}),
  }
}

/**
 * One book by meaning: its passages ranked by words (BM25) and, when `vector` is given, by
 * meaning against the vectors it already has, the two merged as the book's own search merges them
 * (docs/search 5). Passages never include what is hidden from Shiro.
 */
export function meaningBook(
  b: LibraryBook,
  o: SearchOptions,
  m: { space: string; vector?: Float32Array | null; vectors?: Map<number, IndexRow> },
): { hits: LibraryHit[]; byMeaning: boolean } {
  const kinds = kindSet(o)
  const status = statusSet(o)
  const list = b.vault
    ? meaningSources(b.vault, b.world, b.book).flatMap((s) => passages(s, m.space))
    : b.world
      ? b.world
          .list()
          .filter((e) => e.include !== 'never')
          .flatMap((e) => passages(entrySource(e, b.book), m.space))
      : []
  const keep = (p: Passage) => {
    if (p.kind === 'entry') return kinds.has('entry') && !status
    const node = b.vault?.node(p.source)
    const kind: LibraryKind = node?.kind === 'note' ? 'note' : 'scene'
    if (!kinds.has(kind)) return false
    if (!status) return true
    const st = node && kind === 'scene' ? sceneInfo(node).status : null
    return !!st && status.has(fold(st))
  }
  const lang = b.vault?.project.language ?? 'en'
  const limit = o.limit ?? 20
  const byWords = new WordIndex(list, lang).search(o.query, 30, keep)
  let lists: PassageHit[][] = [byWords]
  let byMeaning = false
  if (m.vector && m.vectors?.size) {
    const q = m.vector
    const near = list
      .filter((p) => keep(p) && m.vectors!.has(p.hash))
      .map((p) => ({ passage: p, score: similarity(q, m.vectors!.get(p.hash)!) }))
      .sort((x, y) => y.score - x.score)
      .slice(0, 30)
    lists = [byWords, near]
    byMeaning = near.length > 0
  }
  return { hits: fuse(lists, limit, 2).map((h) => hitOf(b, h.passage)), byMeaning }
}

// ---------------------------------------------------------------- across books

/** Why a project was not searched. */
export type SkipWhy = 'e2e' | 'locked' | 'unreadable' | 'cancelled' | 'limit' | 'ai-off' | 'offline'

export interface Skipped {
  id: string
  title: string
  why: SkipWhy
}

/** A project to search: opened only when its turn comes. */
export interface LibrarySource {
  id: string
  title: string
  /** Opens it, or says why it cannot be searched. `close` lets go of it once searched. */
  load(): Promise<{ book: LibraryBook; close?: () => Promise<void> } | { skip: SkipWhy }>
}

export interface BookResult {
  id: string
  title: string
  hits: LibraryHit[]
  /** Hits found before `limit` cut them. */
  total: number
  /** How it was searched: as typed, by meaning, or ranked by words in place of meaning. */
  searched: 'text' | 'meaning' | 'words'
  /** Why meaning fell back to words. */
  why?: MeaningWhy
}

export interface LibraryResult {
  books: BookResult[]
  skipped: Skipped[]
}

export interface LibraryOptions extends SearchOptions {
  mode?: 'text' | 'meaning'
}

/** The query's vector for meaning: its space, its route, and the vector made at most once. */
export interface LibraryMeaning {
  space: LibrarySpace
  route: EmbedRoute
  vector(): Promise<Float32Array | null>
}

export interface EachOptions {
  signal?: AbortSignal
  /** Books open at once; 1 on a device, a few on the server. */
  concurrency?: number
}

/**
 * Opens each source in turn (a few at once with `concurrency`), runs `fn` on it and lets it go,
 * giving way to the event loop between two so typing never waits. Stops at `signal`: the books
 * not reached are skipped as `cancelled`. Results keep the order of `sources`.
 */
export async function eachBook<T>(
  sources: readonly LibrarySource[],
  fn: (b: LibraryBook) => Promise<T | { skip: SkipWhy }> | T | { skip: SkipWhy },
  o: EachOptions & { onBook?: (r: T, b: LibraryBook) => void } = {},
): Promise<{ results: T[]; skipped: Skipped[] }> {
  const results: (T | undefined)[] = new Array(sources.length)
  const skipped: (Skipped | undefined)[] = new Array(sources.length)
  let next = 0
  const run = async () => {
    for (;;) {
      const i = next++
      if (i >= sources.length) return
      const s = sources[i]!
      const skip = (why: SkipWhy) => (skipped[i] = { id: s.id, title: s.title, why })
      if (o.signal?.aborted) {
        skip('cancelled')
        continue
      }
      const opened = await s.load().catch(() => ({ skip: 'unreadable' as const }))
      if ('skip' in opened) {
        skip(opened.skip)
        continue
      }
      try {
        if (o.signal?.aborted) {
          skip('cancelled')
          continue
        }
        const r = await fn(opened.book)
        if (r && typeof r === 'object' && 'skip' in r) skip((r as { skip: SkipWhy }).skip)
        else {
          results[i] = r as T
          o.onBook?.(r as T, opened.book)
        }
      } catch {
        skip('unreadable')
      } finally {
        await opened.close?.().catch(() => {})
      }
      await new Promise((r) => setTimeout(r, 0))
    }
  }
  const n = Math.max(1, Math.min(o.concurrency ?? 1, sources.length))
  await Promise.all(Array.from({ length: n }, run))
  return {
    results: results.filter((r): r is T => r !== undefined),
    skipped: skipped.filter((s): s is Skipped => !!s),
  }
}

/** One opened book searched as asked: by words, or by meaning under the book's own rules. */
export async function searchOne(
  b: LibraryBook,
  o: LibraryOptions,
  meaning: LibraryMeaning | null,
): Promise<BookResult | { skip: SkipWhy }> {
  // No agent works on a book with AI off: it is not theirs to search.
  if (o.agent && b.rules?.off) return { skip: 'ai-off' }
  const base = { id: b.id, title: b.title }
  if (o.mode !== 'meaning') {
    const all = wordHits(b, o)
    return { ...base, hits: kept(b, all, o), total: all.length, searched: 'text' }
  }
  let why: MeaningWhy | null = meaning ? meaningRefused(b.rules, meaning.route) : 'no-model'
  let vector: Float32Array | null = null
  let vectors: Map<number, IndexRow> | undefined
  if (!why && meaning) {
    if (!b.fs) why = 'no-index'
    else {
      const r = await readVectors(b.fs, meaning.space)
      if (!r.vectors.size) why = r.elsewhere ? 'other-space' : 'no-index'
      else {
        vectors = r.vectors
        vector = await meaning.vector()
        if (!vector) why = 'no-model'
      }
    }
  }
  const r = meaningBook(b, o, {
    space: meaning?.space.id ?? 'words',
    ...(vector ? { vector, vectors } : {}),
  })
  return {
    ...base,
    hits: r.hits,
    total: r.hits.length,
    searched: r.byMeaning ? 'meaning' : 'words',
    ...(why ? { why } : {}),
  }
}

/**
 * Every source searched (docs/search/projects.md, section 2): books with a hit and those with
 * none, in the order given; those that could not be searched apart, with why. The query is
 * embedded once, and only when a book with an index allows the route.
 */
export async function searchLibrary(
  sources: readonly LibrarySource[],
  o: LibraryOptions,
  ctx: EachOptions & {
    meaning?: LibraryMeaning | null
    onBook?: (r: BookResult) => void
  } = {},
): Promise<LibraryResult> {
  let made: Promise<Float32Array | null> | null = null
  const meaning: LibraryMeaning | null = ctx.meaning
    ? { ...ctx.meaning, vector: () => (made ??= ctx.meaning!.vector().catch(() => null)) }
    : null
  const { results, skipped } = await eachBook(sources, (b) => searchOne(b, o, meaning), {
    ...ctx,
    ...(ctx.onBook ? { onBook: (r: BookResult) => ctx.onBook!(r) } : {}),
  })
  return { books: results, skipped }
}

// ---------------------------------------------------------------- what is left

export interface UnfinishedScene {
  id: string
  title: string
  where: string
  status: string
}

/** What is left in one book, counted from its files with no model. */
export interface BookUnfinished {
  id: string
  title: string
  /** Scenes with a status that is not the last of the book's list ("Final"). */
  scenes: UnfinishedScene[]
  tk: number
  highlights: number
  suggestions: number
  /** Comments not resolved. */
  comments: number
  inbox: number
  /** Everything above, for ordering books. */
  total: number
}

/**
 * What is left in a book (docs/search/projects.md 4.2): scenes not final, TK placeholders,
 * highlights and suggestions, open comments and Inbox items. A scene with no status is not
 * counted: a writer who does not use statuses has not said it is unfinished.
 */
export function unfinishedOf(b: LibraryBook): BookUnfinished {
  const scenes: UnfinishedScene[] = []
  let tk = 0
  let highlights = 0
  let suggestions = 0
  const v = b.vault
  if (v) {
    const statuses = statusesFor(v.project)
    const last = statuses[statuses.length - 1]
    for (const n of v.scenes()) {
      const st = sceneInfo(n).status
      if (st && st !== last) {
        const parent = v.parentOf(n.id)
        scenes.push({
          id: n.id,
          title: n.title,
          where: parent && parent.id !== v.manuscript.id ? parent.title : '',
          status: st,
        })
      }
      for (const m of findMarkers(v.bodyOf(n.id)))
        if (m.kind === 'tk') tk++
        else if (m.kind === 'highlight') highlights++
        else suggestions++
    }
  }
  const comments = (b.comments ?? []).filter((c) => !c.resolved).length
  const inbox = b.inbox.length
  return {
    id: b.id,
    title: b.title,
    scenes,
    tk,
    highlights,
    suggestions,
    comments,
    inbox,
    total: scenes.length + tk + highlights + suggestions + comments + inbox,
  }
}

/** What is left in every source, books with nothing left out, most first. */
export async function unfinishedLibrary(
  sources: readonly LibrarySource[],
  ctx: EachOptions & { onBook?: (r: BookUnfinished) => void } = {},
): Promise<{ books: BookUnfinished[]; skipped: Skipped[] }> {
  const { results, skipped } = await eachBook(sources, (b) => unfinishedOf(b), ctx)
  return { books: results.filter((r) => r.total > 0).sort((a, b) => b.total - a.total), skipped }
}
