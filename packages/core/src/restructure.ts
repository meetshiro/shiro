import { isReading, mergeLedgers, splitLedger } from './story/ledger'
import { isBookmarked, type Bookmark } from './bookmarks'
import type { Collection } from './collections'
import { allNotes, noteLinks } from './notes'
import { COMMENTS_FILE, PRIVATE_COMMENTS_FILE, readComments, writeComments } from './review'
import type { Comment } from './review'
import type { BinderNode, Vault } from './vault/vault'

/**
 * Splitting a scene in two and merging scenes into one (Write, Board and the agent's structure
 * tool). Both take a snapshot of every scene they change first. What points at a scene by its id
 * follows: comments, manual collections, bookmarks and notes linked to it.
 */

export interface SplitOptions {
  /** The new scene's title; by default the scene's own, marked as its continuation. */
  title?: string
  /** The snapshot's name. */
  snapshot?: string
}

/**
 * Splits a scene (or a note): `head` stays in it, `tail` goes to a new one right after it, which
 * takes a copy of its front matter. Comments quoting text that moved go with it.
 */
async function splitSceneNow(
  vault: Vault,
  id: string,
  head: string,
  tail: string,
  opts: SplitOptions = {},
): Promise<BinderNode> {
  const n = vault.node(id)
  if (!n || n.kind === 'folder') throw new Error(`Not a scene or note: ${id}`)
  const parent = vault.parentOf(id)
  if (!parent) throw new Error(`Not in a chapter: ${id}`)
  await vault.takeSnapshot(id, opts.snapshot ?? 'Before split')
  const keep = head.replace(/\s+$/, '')
  const moved = tail.replace(/^\s+/, '')
  // A file added from outside gets its id on this first save.
  const own = await vault.saveScene(id, keep, {}, { record: false })
  const more =
    { fr: '(suite)', de: '(Fortsetzung)', es: '(continuación)', hi: '(जारी)', ja: '（続き）' }[
      vault.project.language as 'fr' | 'de' | 'es' | 'hi' | 'ja'
    ] ?? '(continued)'
  // Japanese sets the full-width brackets against the title, with no space.
  const gap = vault.project.language === 'ja' ? '' : ' '
  const want = opts.title?.trim() || `${n.title}${gap}${more}`
  const title = freeTitle(parent, want)
  const index = parent.children.indexOf(n) + 1
  const made = await vault.createScene(parent.id, title, index, moved)
  // The new part is the writer's: the template's slot stays with the scene it made, so Set up
  // again and Save project as template find one scene by it (docs/templates/README.md, “Slots”).
  const { id: _id, type: _type, slot: _slot, template: _template, ...meta } = own.meta
  void _id
  void _type
  void _slot
  void _template
  const node = Object.keys(meta).length ? await vault.updateMeta(made.id, meta) : made
  if (n.kind === 'scene') await splitReadings(vault, own.id, node.id, keep, moved)

  await mapComments(vault, (c) =>
    (c.doc === id || c.doc === own.id) &&
    c.quote &&
    !keep.includes(c.quote) &&
    moved.includes(c.quote)
      ? { ...c, doc: node.id }
      : c,
  )
  await mapCollections(vault, (ids) =>
    ids.includes(own.id) && !ids.includes(node.id)
      ? ids.flatMap((x) => (x === own.id ? [x, node.id] : [x]))
      : ids,
  )
  for (const note of allNotes(vault.notes)) {
    const links = noteLinks(note)
    if (links.includes(own.id) && !links.includes(node.id))
      await vault.updateMeta(note.id, { links: [...links, node.id] })
  }
  return node
}

/**
 * The ledger follows a split (docs/analysis section 4.1): readings whose quote is in the second
 * part move to its ledger, in the same History entry as the split.
 */
async function splitReadings(vault: Vault, from: string, to: string, head: string, tail: string) {
  if (!SCOPE.test(from) || !SCOPE.test(to) || !(await vault.ledger.exists(from))) return
  const was = await vault.ledger.read(from)
  const parts = splitLedger(was, head, tail, to)
  const moved = parts.tail.readings.filter(isReading)
  if (!moved.length) return
  await vault.ledger.write(from, parts.head)
  await vault.ledger.write(to, parts.tail)
  for (const r of moved) {
    await vault.history.reading(from, vault.node(from)?.title ?? from, r, null)
    await vault.history.reading(to, vault.node(to)?.title ?? to, null, r)
  }
}

/** A merge: the others' readings join the merged scene's ledger. */
async function mergeReadings(vault: Vault, into: string, ids: string[]) {
  const scopes = ids.filter((x) => SCOPE.test(x))
  if (!SCOPE.test(into)) return
  const files = []
  for (const id of scopes)
    if (await vault.ledger.exists(id)) files.push(await vault.ledger.read(id))
  if (!files.length) return
  const merged = mergeLedgers([await vault.ledger.read(into), ...files], into)
  const had = new Set((await vault.ledger.read(into)).readings.filter(isReading).map((r) => r.id))
  await vault.ledger.write(into, merged)
  for (const f of files) {
    if (f.scope === into) continue
    for (const r of f.readings.filter(isReading)) {
      await vault.history.reading(f.scope, vault.node(f.scope)?.title ?? f.scope, r, null)
      if (!had.has(r.id))
        await vault.history.reading(into, vault.node(into)?.title ?? into, null, r)
    }
    await vault.ledger.remove(f.scope)
  }
}

const SCOPE = /^[\w-]{1,64}$/

/** One chapter of a scene that holds several: its title and its text, exactly as written. */
export interface ChapterPart {
  title: string
  body: string
}

/**
 * Where the chapters of one long scene begin: its top headings when at least two share a level
 * (`# Chapter One`), else lines alone that say "Chapter …" or "Chapitre …", as a pasted or
 * imported book has. Each part is the text from one start to the next, heading line included,
 * so the parts put back together are the scene to the character. Text before the first start
 * is a part of its own (with an empty title). Fewer than two parts: the scene has no chapters.
 */
export function chapterParts(body: string): ChapterPart[] {
  const lines = body.split('\n')
  const offsets: number[] = []
  let at = 0
  for (const l of lines) {
    offsets.push(at)
    at += l.length + 1
  }
  const headings: { line: number; level: number; title: string }[] = []
  const named: { line: number; title: string }[] = []
  let fence: string | null = null
  for (const [i, line] of lines.entries()) {
    // Nothing inside code counts as a heading.
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (f && (!fence || (f[0] === fence[0] && f.length >= fence.length))) {
      fence = fence ? null : f
      continue
    }
    if (fence) continue
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (h && h[2]) headings.push({ line: i, level: h[1]!.length, title: h[2] })
    const alone = !lines[i - 1]?.trim() && !lines[i + 1]?.trim()
    if (alone && CHAPTER_LINE.test(line)) named.push({ line: i, title: line.trim() })
  }
  const levels = [...new Set(headings.map((h) => h.level))].sort((a, b) => a - b)
  const top = levels.find((l) => headings.filter((h) => h.level === l).length >= 2)
  const starts =
    top !== undefined ? headings.filter((h) => h.level === top) : named.length >= 2 ? named : []
  if (starts.length < 2) return []
  const parts: ChapterPart[] = []
  const first = offsets[starts[0]!.line]!
  // Text before the first chapter is a part of its own; blank lines alone go with the first.
  const prologue = !!body.slice(0, first).trim()
  if (prologue) parts.push({ title: '', body: body.slice(0, first) })
  starts.forEach((st, i) => {
    const from = i === 0 && !prologue ? 0 : offsets[st.line]!
    const to = i + 1 < starts.length ? offsets[starts[i + 1]!.line]! : body.length
    parts.push({ title: plainHeading(st.title), body: body.slice(from, to) })
  })
  return parts
}

const CHAPTER_LINE = /^\s*(chapter|chapitre)\s+([0-9]+|[ivxlcdm]+|\p{L}+)\b.{0,60}$/iu

/** A heading as a title: without Markdown marks, on one line, not too long for a file name. */
function plainHeading(text: string): string {
  const plain = text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~=]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length > 80 ? `${plain.slice(0, 79).trimEnd()}…` : plain
}

export interface ChapterSplitOptions {
  /** The snapshot's name. */
  snapshot?: string
  /** A title for a chapter without one, from its number (1 for the first). */
  untitled?: (n: number) => string
}

/**
 * Splits a long scene where its chapters begin (`chapterParts`): the first part stays in it, each
 * other becomes a scene of its own right after it, in order, titled by its heading and with the
 * scene's labels and status (not its synopsis). One snapshot of the whole scene comes first, and
 * nothing is written unless the parts hold the whole text. Comments follow the text they quote;
 * collections and linked notes take the new scenes beside it. Returns the new scenes.
 */
async function splitIntoChaptersNow(
  vault: Vault,
  id: string,
  opts: ChapterSplitOptions = {},
): Promise<BinderNode[]> {
  const n = vault.node(id)
  if (!n || n.kind !== 'scene') throw new Error(`Not a scene: ${id}`)
  const parent = vault.parentOf(id)
  if (!parent) throw new Error(`Not in a chapter: ${id}`)
  const { body } = await vault.readScene(id)
  const parts = chapterParts(body)
  if (parts.length < 2) throw new Error('No chapters to split at')
  // The parts are slices of the text: put back together, they must be all of it.
  if (parts.map((p) => p.body).join('') !== body) throw new Error('The chapters do not add up')
  await vault.takeSnapshot(id, opts.snapshot ?? 'Before splitting into chapters')
  const [head, ...rest] = parts as [ChapterPart, ...ChapterPart[]]
  const own = await vault.saveScene(id, head.body.replace(/\s+$/, ''), {}, { record: false })
  const { id: _id, type: _type, synopsis: _synopsis, ...meta } = own.meta
  void _id
  void _type
  void _synopsis
  const made: BinderNode[] = []
  for (const [i, p] of rest.entries()) {
    const want = p.title || opts.untitled?.(i + 2) || `${n.title} ${i + 2}`
    made.push(
      await vault.createScene(parent.id, freeTitle(parent, want), undefined, p.body.trim(), meta),
    )
  }
  // Right after the scene, in order: one renumbering for the whole folder.
  const others = parent.children.filter((c) => !made.includes(c))
  const at = others.indexOf(own) + 1
  await vault.arrange(parent.id, [
    ...others.slice(0, at).map((c) => c.id),
    ...made.map((c) => c.id),
    ...others.slice(at).map((c) => c.id),
  ])

  const ids = [own.id, ...made.map((m) => m.id)]
  const where = (quote: string) => parts.findIndex((p) => p.body.includes(quote))
  await mapComments(vault, (c) => {
    if ((c.doc !== id && c.doc !== own.id) || !c.quote) return c
    const i = where(c.quote)
    return i > 0 ? { ...c, doc: ids[i]! } : c
  })
  await mapCollections(vault, (list) =>
    list.includes(own.id) && !made.some((m) => list.includes(m.id))
      ? list.flatMap((x) => (x === own.id ? ids : [x]))
      : list,
  )
  for (const note of allNotes(vault.notes)) {
    const links = noteLinks(note)
    if (links.includes(own.id))
      await vault.updateMeta(note.id, { links: [...new Set([...links, ...ids])] })
  }
  return made
}

export interface MergeOptions {
  /** Put between the texts; a blank line by default. `***` keeps a section break. */
  separator?: string
  /** The snapshot's name, on every scene merged. */
  snapshot?: string
}

/**
 * Merges scenes into the first of them in reading order: their texts follow one another, their
 * front matter is combined, their comments and links move to it, and the others go to the trash.
 */
async function mergeScenesNow(
  vault: Vault,
  ids: string[],
  opts: MergeOptions = {},
): Promise<BinderNode> {
  const order = vault.scenes().map((s) => s.id)
  const list = [...new Set(ids)]
  for (const id of list) if (!order.includes(id)) throw new Error(`Not a scene: ${id}`)
  list.sort((a, b) => order.indexOf(a) - order.indexOf(b))
  if (list.length < 2) throw new Error('Merging takes at least two scenes')
  const name = opts.snapshot ?? 'Before merge'
  for (const id of list) await vault.takeSnapshot(id, name)
  const [keep, ...rest] = list as [string, ...string[]]
  const docs = await Promise.all(list.map((id) => vault.readScene(id)))
  const sep = opts.separator?.trim() ? `\n\n${opts.separator.trim()}\n\n` : '\n\n'
  const body = docs
    .map((d) => d.body.trim())
    .filter(Boolean)
    .join(sep)
  const meta = mergeMeta(docs.map((d) => d.data))
  const node = await vault.saveScene(keep, body, meta, { record: false })
  await mergeReadings(vault, node.id, [keep, ...rest])
  for (const id of rest) await vault.trash(id)

  const gone = new Set([...rest, keep].filter((x) => x !== node.id))
  await mapComments(vault, (c) => (gone.has(c.doc) ? { ...c, doc: node.id } : c))
  const follow = (ids: string[]) => [...new Set(ids.map((x) => (gone.has(x) ? node.id : x)))]
  await mapCollections(vault, (ids) => (ids.some((x) => gone.has(x)) ? follow(ids) : ids))
  await mapBookmarks(vault, (id) => (gone.has(id) ? node.id : id))
  for (const note of allNotes(vault.notes)) {
    const links = noteLinks(note)
    if (links.some((x) => gone.has(x))) await vault.updateMeta(note.id, { links: follow(links) })
  }
  return node
}

/**
 * The front matter of merged scenes: the first scene's values win, empty ones are filled from the
 * others, synopses run on, lists (beats, cast) are joined and word targets add up.
 */
export function mergeMeta(all: Record<string, unknown>[]): Record<string, unknown> {
  const [first = {}, ...others] = all
  const out: Record<string, unknown> = { ...first }
  for (const m of others) {
    for (const [k, v] of Object.entries(m)) {
      if (k === 'id' || k === 'type' || empty(v)) continue
      const cur = out[k]
      if (empty(cur)) out[k] = v
      else if (k === 'synopsis' && typeof cur === 'string' && typeof v === 'string')
        out[k] = cur.trim() === v.trim() ? cur : `${cur.trim()} ${v.trim()}`
      else if (Array.isArray(cur) && Array.isArray(v)) out[k] = joinLists(cur, v)
      else if (k === 'target' && typeof cur === 'number' && typeof v === 'number') out[k] = cur + v
    }
  }
  return out
}

const empty = (v: unknown) =>
  v === undefined ||
  v === null ||
  (typeof v === 'string' && !v.trim()) ||
  (Array.isArray(v) && !v.length)

function joinLists(a: unknown[], b: unknown[]): unknown[] {
  const seen = new Set(a.map((x) => JSON.stringify(x)))
  return [...a, ...b.filter((x) => !seen.has(JSON.stringify(x)))]
}

/** A title no other item in the folder has, so files never collide when prefixes are off. */
function freeTitle(folder: BinderNode, want: string): string {
  const taken = new Set(folder.children.map((c) => c.title.toLowerCase()))
  if (!taken.has(want.toLowerCase())) return want
  for (let i = 2; ; i++) if (!taken.has(`${want} ${i}`.toLowerCase())) return `${want} ${i}`
}

/** Rewrites comments in the shared file and the writer's private one. */
async function mapComments(vault: Vault, fn: (c: Comment) => Comment) {
  for (const file of [COMMENTS_FILE, PRIVATE_COMMENTS_FILE]) {
    if (!(await vault.fs.exists(file))) continue
    const list = readComments(await vault.fs.read(file))
    const next = list.map(fn)
    if (next.some((c, i) => c !== list[i])) await vault.fs.write(file, writeComments(next))
  }
}

async function mapCollections(vault: Vault, fn: (ids: string[]) => string[]) {
  const list = await vault.readCollections()
  let changed = false
  const next = list.map((c): Collection => {
    if (c.kind !== 'manual') return c
    const ids = fn(c.ids)
    if (ids === c.ids) return c
    changed = true
    return { ...c, ids }
  })
  if (changed) await vault.saveCollections(next)
}

/** Points starred scenes somewhere else; two that land on the same scene keep one star. */
async function mapBookmarks(vault: Vault, fn: (id: string) => string) {
  const list = await vault.readBookmarks()
  const next: Bookmark[] = []
  for (const b of list) {
    const to = b.kind === 'doc' ? { ...b, id: fn(b.id) } : b
    if (!isBookmarked(next, to)) next.push(to)
  }
  if (next.length !== list.length || next.some((b, i) => b.id !== list[i]!.id))
    await vault.saveBookmarks(next)
}

/** Splits a scene as one change in the project's history. See `splitSceneNow`. */
export function splitScene(
  vault: Vault,
  id: string,
  head: string,
  tail: string,
  opts: SplitOptions = {},
): Promise<BinderNode> {
  const label = vault.node(id)?.title
  return vault.history.batch({ what: 'split', ...(label ? { label } : {}) }, () =>
    splitSceneNow(vault, id, head, tail, opts),
  )
}

/** Splits a scene at its chapters as one change in the project's history. */
export function splitIntoChapters(
  vault: Vault,
  id: string,
  opts: ChapterSplitOptions = {},
): Promise<BinderNode[]> {
  const label = vault.node(id)?.title
  return vault.history.batch({ what: 'splitChapters', ...(label ? { label } : {}) }, () =>
    splitIntoChaptersNow(vault, id, opts),
  )
}

/** Merges scenes as one change in the project's history. */
export function mergeScenes(
  vault: Vault,
  ids: string[],
  opts: MergeOptions = {},
): Promise<BinderNode> {
  const label = ids[0] ? vault.node(ids[0])?.title : undefined
  return vault.history.batch({ what: 'merge', ...(label ? { label } : {}) }, () =>
    mergeScenesNow(vault, ids, opts),
  )
}
