import { parseFile, serializeFile } from '../vault/frontmatter'
import { basename, dirname, join, MemoryFs, type VaultFs } from '../vault/fs'
import { safeTitle } from '../vault/names'
import { hash53, INDEX_DIR } from '../meaning'
import { parseCanvas, serializeCanvas } from '../canvas'
import { parseBookmarks } from '../bookmarks'
import {
  isReading,
  LEDGER_DIR,
  mergeLedgerFiles,
  parseLedger,
  parseScopeName,
  readingId,
  scopeName,
  serializeLedger,
  type Reading,
} from '../story/ledger'
import { WORLD_SCAN_FILE } from './scan'
import { FINDINGS_FILE } from '../sync/roles'
import { customKindId, KINDS_DIR, readCustomKinds, type CustomKind } from './customkinds'
import { isPerBook } from './facts'
import { isPageKind, type EntryKind, type WorldRoot } from './kinds'
import {
  ORDER_FILE,
  World,
  whiteboardFile,
  type Entry,
  type FolderOrder,
  type Relation,
} from './world'

/**
 * Joining a book's World (or Research) into a series' (docs/series/joining-books.md). `planMerge`
 * reads both and says what would happen, without writing anything: the review step shows it.
 * `applyMerge` does it, with the writer's answers, and says every file it wrote or changed, so a
 * failure later in the join can put the series back as it was (`undoMerge`). The text never
 * stores entry ids, but the book's ledger, bookmarks and whiteboards do: `rewriteEntryIds` points
 * them at the ids the entries have in the series.
 *
 * Two entries are the same when `sameEntry` says so: the same kind, and the name of one is the
 * name or an alias of the other. The same name under different kinds, or an alias two differently
 * named entries share, is shown and never merged.
 */

/** What the matcher compares of an entry: its kind (custom kinds by the series' key), names. */
export interface Matchable {
  /** `character`, …, or `custom:<key>` for a custom kind (`custom:` for a page of no kind). */
  kind: string
  name: string
  aliases: readonly string[]
}

/**
 * A name as the matcher compares it: Unicode NFC, trimmed, spaces collapsed, case ignored, and
 * straight and curly apostrophes alike (O'Brien, O’Brien).
 */
export function matchName(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[‘’ʼ′`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase()
}

const namesOf = (e: Pick<Matchable, 'name' | 'aliases'>) =>
  new Set([e.name, ...e.aliases].map(matchName).filter(Boolean))

/**
 * The same entry: the same kind, and the name of either is the name or one of the aliases of the
 * other. Two entries that only share an alias are not the same.
 */
export function sameEntry(a: Matchable, b: Matchable): boolean {
  if (a.kind !== b.kind) return false
  const na = matchName(a.name)
  const nb = matchName(b.name)
  if (!na || !nb) return false
  return na === nb || namesOf(b).has(na) || namesOf(a).has(nb)
}

/** Whether two entries share a name or an alias, whatever their kinds. */
function shareAName(a: Matchable, b: Matchable): boolean {
  const nb = namesOf(b)
  for (const n of namesOf(a)) if (nb.has(n)) return true
  return false
}

/** An entry as the plan names it. */
export interface MergeEntry {
  id: string
  name: string
  kind: EntryKind
  /** The custom kind's key, for an entry of one. */
  type?: string
  path: string
}

/**
 * What the writer decides for a field both entries hold with different values: a value per book
 * (the series' up to now, this book's from it), the series' value, this book's value, or the
 * series' value with this book's written into the notes.
 */
export type FieldAnswer = 'perBook' | 'series' | 'book' | 'note'

/** What the writer decides for notes that differ: both, the series' only, or this book's only. */
export type NotesAnswer = 'add' | 'series' | 'book'

export interface FieldConflict {
  key: string
  /** The series entry's value. */
  into: unknown
  /** The joining book's value. */
  incoming: unknown
  /**
   * False when a value per book cannot be made: one side already changes over time in its own
   * way (a progression, or a per-book map from the book), or the series already has a value at
   * this book's number. Its default is then `note`.
   */
  perBook: boolean
}

/** Where two merged entries disagree. */
export interface EntryConflicts {
  fields: FieldConflict[]
  /** The two notes, when both have some and they differ. */
  notes: { into: string; incoming: string } | null
}

export interface MergePair extends EntryConflicts {
  incoming: MergeEntry
  into: MergeEntry
  /** Fields that become per-book values unless the writer answers otherwise. */
  perBook: string[]
}

export interface MergeChoice {
  incoming: MergeEntry
  /** Every series entry it may be; the writer picks one, or none (kept apart). */
  candidates: MergeEntry[]
  /** Where it disagrees with each candidate, by the candidate's id. */
  conflicts: Record<string, EntryConflicts>
}

export interface MergeClash {
  incoming: MergeEntry
  into: MergeEntry
  /** `kind`: the same name under two kinds; `alias`: an alias two entries share. */
  why: 'kind' | 'alias'
}

export interface KindMatch {
  /** The incoming kind's key. */
  from: string
  /** The key it has in the series. */
  to: string
  name: string
  /** True when the series did not have it: it is added. */
  added: boolean
}

/** One root's part of a plan: World or Research. */
export interface RootPlan {
  root: WorldRoot
  pairs: MergePair[]
  choices: MergeChoice[]
  clashes: MergeClash[]
  /** Incoming entries that match nothing and join as they are (pages included). */
  asIs: MergeEntry[]
  /** Of those, the ones whose id the series already uses: they get a new one. */
  newIds: string[]
  /** Style sheet words the two spell differently. */
  styleClashes: string[]
}

export interface MergePlan {
  roots: RootPlan[]
  kinds: KindMatch[]
  /** Kept for `applyMerge`: what was read. */
  readonly sides: readonly { root: WorldRoot; into: World; from: World }[]
  readonly intoKinds: readonly CustomKind[]
  readonly fromKinds: readonly CustomKind[]
}

/** The writer's answers in the review step. */
export interface MergeChoices {
  /** Incoming entry ids to keep apart, though they match. */
  keepApart?: readonly string[]
  /** For an incoming entry with several candidates: the series entry it is. Unpicked: apart. */
  pick?: Readonly<Record<string, string>>
  /** Per incoming entry id, per field: what to keep. Unanswered: `defaultAnswer`. */
  fields?: Readonly<Record<string, Readonly<Record<string, FieldAnswer>>>>
  /** Per incoming entry id: which notes to keep. Unanswered: `add`. */
  notes?: Readonly<Record<string, NotesAnswer>>
}

/** A field's answer when the writer gave none: a value per book where one can be made. */
export const defaultAnswer = (c: Pick<FieldConflict, 'perBook'>): FieldAnswer =>
  c.perBook ? 'perBook' : 'note'

/** A field value as the review step shows it: lists joined, per-book values by book. */
export function mergeValueText(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (isPerBook(v))
    return Object.entries(v)
      .map(([k, x]) => `${k}: ${mergeValueText(x)}`)
      .join('; ')
  if (Array.isArray(v)) return v.map(mergeValueText).join(', ')
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v).replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '$1')
}

export interface MergeIo {
  /** The series' (or universe's) file system: the World joined into. */
  into: VaultFs
  /** The joining book's file system. */
  from: VaultFs
  /** The book's number once it has joined, for per-book values. */
  bookNumber: number
  /** For "From <title>" in notes and "<name> (<title>)" for entries kept apart. */
  bookTitle: string
  /**
   * The book's folder from the root of `into` (`The Long Shift`, or `Tide Keepers/The Long
   * Shift` in a universe): whiteboard cards that point at the book's own files get it in front.
   */
  prefix: string
  /** False in a preview: media files are not copied (their paths are still worked out). */
  media?: boolean
  /** The book's language, for the heading over its notes in a merged entry. English if unset. */
  language?: string
}

export interface MergeResult {
  /** Incoming entry id → its id in the series, for every id that changed. */
  ids: Map<string, string>
  /** Incoming board id → its id in the series, for every id that changed. */
  boards: Map<string, string>
  /** Paths written that did not exist before, in `into`. */
  written: string[]
  /** Paths changed in `into`, with what they held before. */
  changed: Map<string, string>
  /** Style sheet words now spelled two ways. */
  styleClashes: string[]
}

const RESERVED = new Set([
  'id',
  'type',
  'name',
  'aliases',
  'relations',
  'media',
  'include',
  'created',
  'locked',
  'canvas',
  'code',
])

const ROOTS: readonly WorldRoot[] = ['World', 'Research']

const ref = (e: Entry): MergeEntry => ({
  id: e.id,
  name: e.name,
  kind: e.kind,
  ...(e.kind === 'custom' && typeof e.data.type === 'string' && e.data.type !== 'custom'
    ? { type: e.data.type }
    : {}),
  path: e.path,
})

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const empty = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)

/** What becomes of each field of `incoming` merged into `into`. */
function mergeFields(
  into: Record<string, unknown>,
  incoming: Record<string, unknown>,
  bookNumber: number,
  answers: Readonly<Record<string, FieldAnswer>> = {},
): {
  patch: Record<string, unknown>
  perBook: string[]
  noted: [string, unknown][]
  conflicts: FieldConflict[]
} {
  const patch: Record<string, unknown> = {}
  const perBook: string[] = []
  const noted: [string, unknown][] = []
  const conflicts: FieldConflict[] = []
  for (const [k, v] of Object.entries(incoming)) {
    if (RESERVED.has(k) || empty(v)) continue
    const have = into[k]
    if (empty(have)) {
      patch[k] = v
      continue
    }
    if (same(have, v)) continue
    // A value that already changes over time is not guessed at, nor a book's slot taken.
    const slot = isPerBook(have) ? have[String(bookNumber)] : undefined
    const can =
      !isPerBook(v) && !isSteps(v) && !isSteps(have) && (slot === undefined || same(slot, v))
    const c: FieldConflict = { key: k, into: have, incoming: v, perBook: can }
    conflicts.push(c)
    let answer = answers[k] ?? defaultAnswer(c)
    if (answer === 'perBook' && !can) answer = 'note'
    if (answer === 'series') continue
    if (answer === 'book') patch[k] = v
    else if (answer === 'note') noted.push([k, v])
    else {
      patch[k] = isPerBook(have)
        ? { ...have, [String(bookNumber)]: v }
        : { '1': have, [String(bookNumber)]: v }
      perBook.push(k)
    }
  }
  return { patch, perBook, noted, conflicts }
}

/** Where two entries that are the same disagree: their fields and their notes. */
function conflictsOf(into: Entry, incoming: Entry, bookNumber: number): EntryConflicts {
  const a = into.body.trim()
  const b = incoming.body.trim()
  return {
    fields: mergeFields(into.data, incoming.data, bookNumber).conflicts,
    notes: a && b && a !== b ? { into: a, incoming: b } : null,
  }
}

const isSteps = (v: unknown) =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((x) => !!x && typeof x === 'object' && !Array.isArray(x) && 'value' in x)

/** Kinds of the book matched to the series': the same key, or the same name, is one kind. */
function matchKinds(into: readonly CustomKind[], from: readonly CustomKind[]): KindMatch[] {
  const taken = new Set(into.map((k) => k.id))
  const out: KindMatch[] = []
  for (const k of from) {
    const hit =
      into.find((x) => x.id === k.id) ??
      into.find((x) => x.name.trim().toLocaleLowerCase() === k.name.trim().toLocaleLowerCase())
    if (hit) {
      out.push({ from: k.id, to: hit.id, name: hit.name, added: false })
      continue
    }
    const id = taken.has(k.id) ? customKindId(k.name, taken) : k.id
    taken.add(id)
    out.push({ from: k.id, to: id, name: k.name, added: true })
  }
  return out
}

/** The kind the matcher compares: built-in kinds as they are, custom kinds by the series' key. */
function kindKey(e: Entry, kinds: ReadonlyMap<string, string>): string {
  if (e.kind !== 'custom') return e.kind
  const t = typeof e.data.type === 'string' && e.data.type !== 'custom' ? e.data.type : ''
  return `custom:${kinds.get(t) ?? t}`
}

const matchable = (e: Entry, kinds: ReadonlyMap<string, string>): Matchable => ({
  kind: kindKey(e, kinds),
  name: e.name,
  aliases: e.aliases,
})

/**
 * What joining `from` into `into` would do: entries that are the same (merged unless the writer
 * keeps them apart), entries with several candidates, names shown but not merged, what joins as
 * it is, and custom kinds. Reads only; cheap enough to run as the review dialog opens.
 */
export function planMerge(
  into: { worlds: readonly World[]; kinds: readonly CustomKind[] },
  from: { worlds: readonly World[]; kinds: readonly CustomKind[] },
  /** The book's number once joined: whether a per-book value can be made depends on it. */
  bookNumber = 2,
): MergePlan {
  const kinds = matchKinds(into.kinds, from.kinds)
  const kindMap = new Map(kinds.map((k) => [k.from, k.to]))
  /** The series' own entries are compared by their own keys. */
  const own = new Map<string, string>()
  const sides: { root: WorldRoot; into: World; from: World }[] = []
  const roots: RootPlan[] = []
  for (const f of from.worlds) {
    const i = into.worlds.find((w) => w.root === f.root)
    if (!i) throw new Error(`No ${f.root} to join into`)
    sides.push({ root: f.root, into: i, from: f })
    const plan: RootPlan = {
      root: f.root,
      pairs: [],
      choices: [],
      clashes: [],
      asIs: [],
      newIds: [],
      styleClashes: styleClashes(i.style, f.style),
    }
    const theirs = i.list(undefined, { pages: true })
    const usedIds = new Set(theirs.map((e) => e.id))
    const things = theirs.filter((e) => !isPageKind(e.kind))
    for (const e of f.list(undefined, { pages: true })) {
      if (isPageKind(e.kind)) {
        plan.asIs.push(ref(e))
        if (usedIds.has(e.id) || e.id.startsWith('path:')) plan.newIds.push(e.id)
        continue
      }
      const me = matchable(e, kindMap)
      const hits = things.filter((x) => sameEntry(me, matchable(x, own)))
      if (hits.length === 1) {
        const target = hits[0]!
        const { perBook } = mergeFields(target.data, e.data, bookNumber)
        plan.pairs.push({
          incoming: ref(e),
          into: ref(target),
          perBook,
          ...conflictsOf(target, e, bookNumber),
        })
      } else if (hits.length > 1)
        plan.choices.push({
          incoming: ref(e),
          candidates: hits.map(ref),
          conflicts: Object.fromEntries(hits.map((x) => [x.id, conflictsOf(x, e, bookNumber)])),
        })
      else {
        plan.asIs.push(ref(e))
        if (usedIds.has(e.id) || e.id.startsWith('path:')) plan.newIds.push(e.id)
      }
      for (const x of things) {
        if (hits.includes(x)) continue
        const them = matchable(x, own)
        if (!shareAName(me, them)) continue
        plan.clashes.push({
          incoming: ref(e),
          into: ref(x),
          why: me.kind === them.kind ? 'alias' : 'kind',
        })
      }
    }
    roots.push(plan)
  }
  return { roots, kinds, sides, intoKinds: into.kinds, fromKinds: from.kinds }
}

/** Words both style sheets have, spelled two ways (case or apostrophes). */
function styleClashes(a: readonly { word: string }[], b: readonly { word: string }[]): string[] {
  const out = new Set<string>()
  for (const x of b)
    for (const y of a)
      if (x.word !== y.word && matchName(x.word) === matchName(y.word)) out.add(y.word)
  return [...out].sort((p, q) => p.localeCompare(q))
}

/** The counts the review step shows, for these answers. */
export function mergeCounts(plan: MergePlan, choices: MergeChoices = {}) {
  const apart = new Set(choices.keepApart ?? [])
  let merged = 0
  let perBook = 0
  let keptApart = 0
  let asIs = 0
  let newIds = 0
  for (const r of plan.roots) {
    for (const p of r.pairs) {
      if (apart.has(p.incoming.id)) keptApart++
      else {
        merged++
        perBook += perBookOf(p.fields, choices.fields?.[p.incoming.id])
      }
    }
    for (const c of r.choices) {
      const pick = choices.pick?.[c.incoming.id]
      if (pick && !apart.has(c.incoming.id)) {
        merged++
        perBook += perBookOf(c.conflicts[pick]?.fields ?? [], choices.fields?.[c.incoming.id])
      } else keptApart++
    }
    asIs += r.asIs.length
    newIds += r.newIds.length
  }
  const styleClashes = plan.roots.flatMap((r) => r.styleClashes)
  return { merged, keptApart, asIs, newIds, perBook, styleClashes }
}

/** The heading over a joining book's notes in a merged entry, in the book's language. */
export function notesHeading(title: string, language?: string): string {
  const lang = (language ?? '').toLowerCase()
  if (lang.startsWith('fr')) return `Dans ${title}`
  if (lang.startsWith('de')) return `Aus ${title}`
  if (lang.startsWith('es')) return `De ${title}`
  return `From ${title}`
}

/** How many of these fields become per-book values, with these answers. */
function perBookOf(
  fields: readonly FieldConflict[],
  answers: Readonly<Record<string, FieldAnswer>> = {},
): number {
  return fields.filter((f) => f.perBook && (answers[f.key] ?? defaultAnswer(f)) === 'perBook')
    .length
}

// ---------------------------------------------------------------- applying

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/

/**
 * A new id for an entry whose id the series already uses. It comes from the old id and the book,
 * so the review step's preview and the join itself give the same one; the old id's time is kept.
 */
export function derivedId(old: string, salt: string, taken: ReadonlySet<string>): string {
  const time = ULID.test(old) ? old.slice(0, 10) : '0000000000'
  for (let n = 0; ; n++) {
    let rand = ''
    for (let part = 0; rand.length < 16; part++) {
      let h = hash53(`${old}\u0000${salt}\u0000${n}`, part)
      for (let i = 0; i < 8; i++) {
        rand += ALPHABET[h % 32]
        h = Math.floor(h / 32)
      }
    }
    const id = time + rand.slice(0, 16)
    if (!taken.has(id)) return id
  }
}

const CONVERSATIONS_DIR = '.shiro/conversations'
const TEXT = /\.(md|json|canvas|txt|csv|mmd|svg)$/i

/** Every file under `dir`, at any depth. */
async function walk(fs: VaultFs, dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await fs.list(dir)) {
    const p = join(dir, e.name)
    // Hidden folders (`.trash`, a sync tool's) are not part of the World.
    if (e.kind === 'dir') {
      if (!e.name.startsWith('.')) out.push(...(await walk(fs, p)))
    } else out.push(p)
  }
  return out
}

async function sameFile(a: VaultFs, pa: string, b: VaultFs, pb: string): Promise<boolean> {
  try {
    const [x, y] = await Promise.all([a.readBytes(pa), b.readBytes(pb)])
    return x.length === y.length && x.every((v, i) => v === y[i])
  } catch {
    return false
  }
}

/** `path`, or `stem 2.ext`, `stem 3.ext`… the first that is free in `fs` and not reserved. */
async function freeFile(fs: VaultFs, path: string, reserved: ReadonlySet<string>) {
  const dir = dirname(path)
  const name = basename(path)
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let p = path
  for (let i = 2; reserved.has(p) || (await fs.exists(p)); i++) p = join(dir, `${stem} ${i}${ext}`)
  return p
}

/**
 * Joins the book's World (and Research) into the series': entries the writer did not keep apart
 * are merged into the series' entry of the same name, the rest are copied, and the style sheet,
 * the folders' order, the custom kinds, boards, whiteboards and media come along. Writes only to
 * `io.into`; the book is not changed.
 */
export async function applyMerge(
  plan: MergePlan,
  choices: MergeChoices,
  io: MergeIo,
): Promise<MergeResult> {
  const result: MergeResult = {
    ids: new Map(),
    boards: new Map(),
    written: [],
    changed: new Map(),
    styleClashes: [],
  }
  const into = io.into
  const from = io.from
  const media = io.media !== false
  const salt = `${io.bookTitle}\u0000${io.bookNumber}`
  /** Remembers what a path held before the first write to it. */
  const touch = async (path: string) => {
    if (result.written.includes(path) || result.changed.has(path)) return
    if (await into.exists(path)) result.changed.set(path, await into.read(path))
    else result.written.push(path)
  }
  const writeText = async (path: string, text: string) => {
    await touch(path)
    await into.mkdir(dirname(path))
    await into.write(path, text)
  }

  // Custom kinds first: entries are retyped through the map.
  const kindMap = new Map(plan.kinds.map((k) => [k.from, k.to]))
  for (const k of plan.kinds) {
    if (!k.added) continue
    const src = `${KINDS_DIR}/${k.from}.md`
    const text = (await from.exists(src))
      ? await from.read(src)
      : serializeFile({ name: k.name }, '')
    await writeText(`${KINDS_DIR}/${k.to}.md`, text)
  }
  const retype = (data: Record<string, unknown>) => {
    const t = data.type
    return typeof t === 'string' && kindMap.has(t) && kindMap.get(t) !== t
      ? { type: kindMap.get(t) }
      : {}
  }

  const apart = new Set(choices.keepApart ?? [])
  for (const side of plan.sides) {
    const rp = plan.roots.find((r) => r.root === side.root)!
    const usedIds = new Set(side.into.list(undefined, { pages: true }).map((e) => e.id))
    /** Paths given to new files in this root, before they are written. */
    const reserved = new Set<string>()
    /** Old path → new path, for files of the incoming root that land elsewhere. */
    const paths = new Map<string, string>()

    // 1. Files that are not entries: media, boards, other files. Canvases wait for the ids.
    const entryPaths = new Set(side.from.list(undefined, { pages: true }).map((e) => e.path))
    const boards = new Set(side.from.boards.map((b) => b.path))
    const canvases: { from: string; to: string }[] = []
    const boardsToWrite: { from: string; to: string }[] = []
    const canvasOf = new Map(
      side.from.list('whiteboard').map((e) => [whiteboardFile(e), e] as const),
    )
    for (const p of await walk(from, side.root)) {
      // Hidden files (the folders' order, a folder's id) are the World's own, not the book's.
      if (
        entryPaths.has(p) ||
        basename(p).startsWith('.') ||
        p === join(side.root, 'style-sheet.md')
      )
        continue
      if (canvasOf.has(p)) continue
      let to = p
      if (await into.exists(p)) {
        if (await sameFile(from, p, into, p)) {
          paths.set(p, p)
          continue
        }
        to = await freeFile(into, p, reserved)
      }
      reserved.add(to)
      paths.set(p, to)
      if (boards.has(p)) boardsToWrite.push({ from: p, to })
      else if (/\.canvas$/i.test(p)) canvases.push({ from: p, to })
      else if (TEXT.test(p)) await writeText(to, await from.read(p))
      else if (media) {
        await touch(to)
        await into.writeBytes(to, await from.readBytes(p))
      }
    }
    const mapPath = (p: string) => paths.get(p) ?? p

    // 2. Entries.
    const merged = new Map<string, Entry>()
    for (const p of rp.pairs)
      if (!apart.has(p.incoming.id)) merged.set(p.incoming.id, side.into.get(p.into.id)!)
    for (const c of rp.choices) {
      const pick = choices.pick?.[c.incoming.id]
      const target = pick && !apart.has(c.incoming.id) ? side.into.get(pick) : undefined
      if (target && c.candidates.some((x) => x.id === target.id)) merged.set(c.incoming.id, target)
    }
    /** Series entries merged into, as they now stand, by id. */
    const updated = new Map<string, { data: Record<string, unknown>; body: string }>()
    const entryPath = new Map<string, string>()
    const whiteboards: { e: Entry; to: string }[] = []
    for (const e of side.from.list(undefined, { pages: true })) {
      const target = merged.get(e.id)
      if (target) {
        const cur = updated.get(target.id) ?? { data: { ...target.data }, body: target.body }
        const { patch, noted } = mergeFields(
          cur.data,
          e.data,
          io.bookNumber,
          choices.fields?.[e.id],
        )
        const own = matchName(String(cur.data.name ?? target.name))
        const aliases: string[] = []
        const seen = new Set([own])
        for (const a of [...strings(cur.data.aliases), e.name, ...e.aliases]) {
          const k = matchName(a)
          if (!k || seen.has(k)) continue
          seen.add(k)
          aliases.push(a)
        }
        const relations = [...relationsOf(cur.data.relations)]
        for (const r of e.relations)
          if (!relations.some((x) => sameRelation(x, r))) relations.push(r)
        const mediaList = [...strings(cur.data.media)]
        for (const m of e.media) if (!mediaList.includes(mapPath(m))) mediaList.push(mapPath(m))
        let body = cur.body
        const theirs = e.body.trim()
        const notes = choices.notes?.[e.id] ?? 'add'
        const differ = !!theirs && theirs !== body.trim()
        // This book's notes only: they replace the series'; fields noted still follow them.
        if (differ && notes === 'book') body = `${theirs}\n`
        const extra = [
          ...(differ && notes === 'add' ? [theirs] : []),
          ...noted.map(([k, v]) => `${k}: ${JSON.stringify(v)}`),
        ]
        if (extra.length)
          body = body.trim()
            ? `${body.trimEnd()}\n\n## ${notesHeading(io.bookTitle, io.language)}\n\n${extra.join('\n\n')}\n`
            : `${extra.join('\n\n')}\n`
        cur.data = {
          ...cur.data,
          ...patch,
          ...(aliases.length || cur.data.aliases !== undefined ? { aliases } : {}),
          ...(relations.length ? { relations } : {}),
          ...(mediaList.length ? { media: mediaList } : {}),
        }
        cur.body = body
        updated.set(target.id, cur)
        if (e.id !== target.id) result.ids.set(e.id, target.id)
        entryPath.set(e.path, target.path)
        continue
      }
      // Copied: as it is, or kept apart under a name of its own.
      const keptApart =
        rp.pairs.some((p) => p.incoming.id === e.id) ||
        rp.choices.some((c) => c.incoming.id === e.id)
      const name = keptApart ? `${e.name} (${io.bookTitle})` : e.name
      const want = keptApart ? join(dirname(e.path), `${safeTitle(name)}.md`) : e.path
      const to = await freeFile(into, want, reserved)
      reserved.add(to)
      entryPath.set(e.path, to)
      let id = e.id
      if (usedIds.has(id) || id.startsWith('path:')) id = derivedId(e.id, salt, usedIds)
      usedIds.add(id)
      if (id !== e.id) result.ids.set(e.id, id)
      const parsed = parseFile(await from.read(e.path))
      const patch: Record<string, unknown> = { id, ...retype(e.data) }
      if (keptApart || (to !== e.path && e.data.name === undefined)) patch.name = name
      if (e.media.length) patch.media = e.media.map(mapPath)
      if (e.kind === 'whiteboard') whiteboards.push({ e, to })
      const ordered = parsed.data.id === undefined ? { id, ...parsed.data, ...patch } : patch
      await writeText(to, serializeFile(ordered, parsed.body, parsed.yaml))
    }
    for (const [id, cur] of updated) {
      const e = side.into.get(id)!
      const parsed = parseFile(await into.read(e.path))
      await writeText(e.path, serializeFile(cur.data, cur.body, parsed.yaml))
    }

    // 3. Boards: their tiles follow the files; an id the series uses gets a new one.
    const boardIds = new Set(side.into.boards.map((b) => b.id))
    for (const b of boardsToWrite) {
      let raw: Record<string, unknown>
      try {
        raw = JSON.parse(await from.read(b.from)) as Record<string, unknown>
      } catch {
        await writeText(b.to, await from.read(b.from))
        continue
      }
      const id = typeof raw.id === 'string' ? raw.id : b.from
      if (boardIds.has(id)) {
        const next = derivedId(id, salt, boardIds)
        result.boards.set(id, next)
        raw.id = next
      }
      boardIds.add(String(raw.id))
      if (Array.isArray(raw.items))
        raw.items = (raw.items as Record<string, unknown>[]).map((it) =>
          typeof it?.file === 'string' ? { ...it, file: mapPath(it.file) } : it,
        )
      // A map's pins, zones and routes name entries by id.
      const map = raw.map as Record<string, unknown> | undefined
      if (map && typeof map === 'object') {
        const id = (v: unknown) => (typeof v === 'string' ? (result.ids.get(v) ?? v) : v)
        const each = (
          list: unknown,
          fn: (x: Record<string, unknown>) => Record<string, unknown>,
        ) =>
          Array.isArray(list)
            ? list.map((x) => (x && typeof x === 'object' ? fn(x as Record<string, unknown>) : x))
            : list
        raw.map = {
          ...map,
          ...(typeof map.image === 'string' ? { image: mapPath(map.image) } : {}),
          ...(map.pins
            ? {
                pins: each(map.pins, (x) => ({ ...x, ...(x.entry ? { entry: id(x.entry) } : {}) })),
              }
            : {}),
          ...(map.zones
            ? {
                zones: each(map.zones, (x) => ({
                  ...x,
                  ...(x.entry ? { entry: id(x.entry) } : {}),
                })),
              }
            : {}),
          ...(map.routes
            ? {
                routes: each(map.routes, (x) => ({
                  ...x,
                  ...(Array.isArray(x.ends) ? { ends: x.ends.map(id) } : {}),
                })),
              }
            : {}),
        }
      }
      await writeText(b.to, `${JSON.stringify(raw, null, 2)}\n`)
    }

    // 4. Whiteboards: each canvas beside its page, its cards pointing at the series' ids and paths.
    const card = (text: string) => {
      const c = parseCanvas(text)
      c.nodes = c.nodes.map((n) => {
        if (n.type !== 'file') return n
        const shiroId = n.shiroId ? (result.ids.get(n.shiroId) ?? n.shiroId) : undefined
        const file = n.file.startsWith(`${side.root}/`)
          ? (entryPath.get(n.file) ?? mapPath(n.file))
          : io.prefix && !n.file.startsWith(`${io.prefix}/`)
            ? `${io.prefix}/${n.file}`
            : n.file
        return { ...n, file, ...(shiroId ? { shiroId } : {}) }
      })
      return serializeCanvas(c)
    }
    for (const { e, to } of whiteboards) {
      const src = whiteboardFile(e)
      if (!(await from.exists(src))) continue
      const stem = basename(to).replace(/\.md$/i, '')
      const target = await freeFile(into, join(dirname(to), `${stem}.canvas`), reserved)
      reserved.add(target)
      await writeText(target, card(await from.read(src)))
      if (basename(target) !== basename(src) || e.data.canvas !== undefined) {
        const parsed = parseFile(await into.read(to))
        await into.write(to, serializeFile({ canvas: basename(target) }, parsed.body, parsed.yaml))
      }
    }
    for (const c of canvases) await writeText(c.to, card(await from.read(c.from)))

    // The relationship map: the series' positions stay; the book's come for its new entries.
    const mapState = join(side.root, '.map.json')
    if (await from.exists(mapState)) {
      const read = async (fs: VaultFs) => {
        try {
          return JSON.parse(await fs.read(mapState)) as {
            positions?: Record<string, unknown>
            dismissed?: unknown[]
          }
        } catch {
          return {}
        }
      }
      const mine = (await into.exists(mapState)) ? await read(into) : {}
      const theirs = await read(from)
      const positions = { ...(mine.positions ?? {}) }
      for (const [k, v] of Object.entries(theirs.positions ?? {})) {
        const id = result.ids.get(k) ?? k
        if (!(id in positions)) positions[id] = v
      }
      const pair = (k: unknown) => {
        if (typeof k !== 'string') return null
        const [a = '', b = ''] = k.split('|').map((x) => result.ids.get(x) ?? x)
        return a < b ? `${a}|${b}` : `${b}|${a}`
      }
      const dismissed = [
        ...new Set([
          ...(mine.dismissed ?? []).filter((x): x is string => typeof x === 'string'),
          ...(theirs.dismissed ?? []).map(pair).filter((x): x is string => !!x),
        ]),
      ].sort()
      const next = { ...mine, positions, ...(dismissed.length ? { dismissed } : {}) }
      if (!same(next, mine)) await writeText(mapState, `${JSON.stringify(next, null, 2)}\n`)
    }

    // 5. The style sheet: rows combined; a word spelled two ways keeps both, and is said.
    const style = side.into.style.slice()
    let styleChanged = false
    for (const r of side.from.style) {
      const hit = style.find((x) => x.word === r.word)
      if (hit) {
        if (!hit.note && r.note) {
          style[style.indexOf(hit)] = { ...hit, note: r.note }
          styleChanged = true
        }
        continue
      }
      if (style.some((x) => matchName(x.word) === matchName(r.word)))
        result.styleClashes.push(r.word)
      style.push(r)
      styleChanged = true
    }
    if (styleChanged) {
      const path = join(side.root, 'style-sheet.md')
      await touch(path)
      await side.into.saveStyle(style)
    }

    // 6. Folder orders: the series' own, then the incoming entries, their ids mapped.
    const key = (k: string) =>
      k.startsWith('e:') ? `e:${result.ids.get(k.slice(2)) ?? k.slice(2)}` : k
    const orders: Record<string, FolderOrder> = structuredClone(side.into.orders)
    let orderChanged = false
    for (const [dir, o] of Object.entries(side.from.orders)) {
      const have = orders[dir]
      const list = (o.order ?? []).map(key)
      if (!have) {
        orders[dir] = { ...o, ...(o.order ? { order: list } : {}) }
        orderChanged = true
        continue
      }
      if (!list.length) continue
      const mine = have.order ?? []
      const more = list.filter((k) => !mine.includes(k))
      if (!more.length) continue
      have.order = [...mine, ...more]
      orderChanged = true
    }
    if (orderChanged)
      await writeText(join(side.root, ORDER_FILE), `${JSON.stringify(orders, null, 2)}\n`)
  }
  return result
}

/** Puts `into` back as it was before `applyMerge`. */
export async function undoMerge(into: VaultFs, r: MergeResult): Promise<void> {
  for (const p of [...r.written].reverse()) if (await into.exists(p)) await into.remove(p)
  for (const [p, text] of r.changed) await into.write(p, text)
}

function strings(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string' && !!x.trim())
  return typeof v === 'string' && v.trim() ? [v] : []
}

function relationsOf(v: unknown): Relation[] {
  if (!Array.isArray(v)) return []
  return v.filter((r): r is Relation => !!r && typeof r === 'object' && typeof r.to === 'string')
}

const sameRelation = (a: Relation, b: Relation) =>
  a.to.replace(/^\[\[|\]\]$/g, '') === b.to.replace(/^\[\[|\]\]$/g, '') &&
  (a.kind ?? '') === (b.kind ?? '') &&
  (a.from ?? (a as { since?: string }).since ?? '') === (b.from ?? '') &&
  (a.until ?? '') === (b.until ?? '')

// ---------------------------------------------------------------- reading both sides

/** The World and Research a file system holds, and its custom kinds. */
export async function openSide(fs: VaultFs): Promise<{ worlds: World[]; kinds: CustomKind[] }> {
  const worlds: World[] = []
  for (const root of ROOTS) if (await fs.exists(root)) worlds.push(await World.open(fs, root))
  return { worlds, kinds: await readCustomKinds(fs) }
}

/**
 * Plans joining the book on `from` into the series on `into`. A root the book has and the series
 * lacks is opened empty in the series, so it can be joined into.
 */
export async function planJoin(into: VaultFs, from: VaultFs, bookNumber = 2): Promise<MergePlan> {
  const book = await openSide(from)
  const series = await openSide(into)
  for (const w of book.worlds)
    if (!series.worlds.some((x) => x.root === w.root))
      series.worlds.push(await World.open(into, w.root))
  return planMerge(series, book, bookNumber)
}

// ---------------------------------------------------------------- the book's own ids

/** What `rewriteEntryIds` changed in the book, to put back if the join fails after it. */
export interface RewriteResult {
  /** Paths changed, with what they held before; null for a file that was not there. */
  before: Map<string, string | null>
  /** Paths removed (renamed ledger files, the scan cache), with what they held. */
  removed: Map<string, string>
}

const mapEntryRef = (v: unknown, ids: ReadonlyMap<string, string>): unknown => {
  if (typeof v === 'string')
    return v.startsWith('entry:') && ids.has(v.slice(6)) ? `entry:${ids.get(v.slice(6))}` : v
  if (Array.isArray(v)) return v.map((x) => mapEntryRef(x, ids))
  return v
}

/**
 * Points the book's own files at its entries' ids in the series: the ledger (readings about an
 * entry, values that name one, and an entry's own ledger file), bookmarks, and Home's desk tabs.
 * A reading whose subject or value changed gets its id again from `readingId`, so a rejection
 * still holds when Shiro finds the same words again. The scan cache is dropped. Returns what it
 * changed, for `undoRewrite`.
 */
export async function rewriteEntryIds(
  fs: VaultFs,
  ids: ReadonlyMap<string, string>,
  boards: ReadonlyMap<string, string> = new Map(),
): Promise<RewriteResult> {
  const out: RewriteResult = { before: new Map(), removed: new Map() }
  const write = async (path: string, text: string) => {
    if (!out.before.has(path))
      out.before.set(path, (await fs.exists(path)) ? await fs.read(path) : null)
    await fs.write(path, text)
  }
  /** A cache file, removed for good: it is made again. */
  const dropBytes = async (path: string) => {
    if (await fs.exists(path)) await fs.remove(path)
  }
  const drop = async (path: string) => {
    if (!(await fs.exists(path))) return
    if (!out.removed.has(path)) out.removed.set(path, await fs.read(path))
    await fs.remove(path)
  }
  if (ids.size) {
    for (const f of await fs.list(LEDGER_DIR)) {
      if (f.kind !== 'file' || !f.name.endsWith('.json')) continue
      const path = join(LEDGER_DIR, f.name)
      const scope = f.name.slice(0, -'.json'.length)
      const parsed = parseScopeName(scope)
      const text = await fs.read(path)
      const file = parseLedger(text, scope)
      let changed = false
      file.readings = file.readings.map((x) => {
        if (!isReading(x)) return x
        const subject = mapEntryRef(x.subject, ids) as string
        const value = mapEntryRef(x.value, ids)
        if (subject === x.subject && same(value, x.value)) return x
        changed = true
        const next: Reading = { ...x, subject, ...(x.value !== undefined ? { value } : {}) }
        // A stub kept into the entry has no words of its own: its id stays.
        return x.kept === 'entry' ? next : { ...next, id: readingId(next) }
      })
      if (file.earlier && typeof file.earlier === 'object')
        for (const [k, e] of Object.entries(file.earlier)) {
          const list = e?.list?.map((x) => ({ ...x, value: mapEntryRef(x.value, ids) }))
          if (list && !same(list, e.list)) {
            file.earlier[k] = { list }
            changed = true
          }
        }
      // An entry's own ledger file follows the entry.
      const to =
        parsed?.kind === 'entry' && ids.has(parsed.id)
          ? scopeName({ kind: 'entry', id: ids.get(parsed.id)! })
          : null
      if (to) {
        const target = join(LEDGER_DIR, `${to}.json`)
        const there = (await fs.exists(target)) ? parseLedger(await fs.read(target), to) : null
        const next = there
          ? mergeLedgerFiles(there, { ...file, scope: to })
          : { ...file, scope: to }
        await write(target, serializeLedger(next))
        await drop(path)
      } else if (changed) {
        // Two readings that are now the same keep the later.
        file.readings = parseLedger(serializeLedger(file), scope).readings
        await write(path, serializeLedger(file))
      }
    }
  }
  const bookmarksPath = '.shiro/bookmarks.json'
  if ((ids.size || boards.size) && (await fs.exists(bookmarksPath))) {
    const list = parseBookmarks(await fs.read(bookmarksPath))
    const next = list.map((b) =>
      b.kind === 'entry' && ids.has(b.id)
        ? { ...b, id: ids.get(b.id)! }
        : b.kind === 'board' && boards.has(b.id)
          ? { ...b, id: boards.get(b.id)! }
          : b,
    )
    if (!same(next, list)) await write(bookmarksPath, `${JSON.stringify(next, null, 2)}\n`)
  }
  if (ids.size) {
    const id = (v: string) => ids.get(v) ?? v
    // Findings about an entry (what Shiro's reviews saved).
    if (await fs.exists(FINDINGS_FILE)) {
      try {
        const raw = JSON.parse(await fs.read(FINDINGS_FILE)) as Record<string, unknown>
        const results = raw.results as
          Record<string, { findings?: { subjects?: unknown }[] }> | undefined
        let changed = false
        for (const r of Object.values(results ?? {}))
          for (const f of r?.findings ?? [])
            if (
              Array.isArray(f.subjects) &&
              f.subjects.some((x) => typeof x === 'string' && ids.has(x))
            ) {
              f.subjects = f.subjects.map((x) => (typeof x === 'string' ? id(x) : x))
              changed = true
            }
        if (changed) await write(FINDINGS_FILE, `${JSON.stringify(raw, null, 2)}\n`)
      } catch {
        // A findings file that cannot be read is left as it is.
      }
    }
    // Conversations with Shiro: entries pinned to them, or left out of them.
    for (const f of await fs.list(CONVERSATIONS_DIR)) {
      if (f.kind !== 'file' || !f.name.endsWith('.json')) continue
      const path = join(CONVERSATIONS_DIR, f.name)
      try {
        const raw = JSON.parse(await fs.read(path)) as Record<string, unknown>
        const pinned = Array.isArray(raw.pinned)
          ? (raw.pinned as { kind?: string; id?: string }[]).map((p) =>
              p?.kind === 'entry' && typeof p.id === 'string' && ids.has(p.id)
                ? { ...p, id: id(p.id) }
                : p,
            )
          : raw.pinned
        const excluded = Array.isArray(raw.excluded)
          ? raw.excluded.map((x: unknown) => (typeof x === 'string' ? id(x) : x))
          : raw.excluded
        if (same(pinned, raw.pinned) && same(excluded, raw.excluded)) continue
        await write(
          path,
          `${JSON.stringify({ ...raw, pinned, ...(raw.excluded ? { excluded } : {}) }, null, 2)}\n`,
        )
      } catch {
        // Left as it is.
      }
    }
    // Notes linked to entries, by id, in their front matter.
    for (const path of await walk(fs, '')) {
      if (!/\.md$/i.test(path) || /^(World|Research)\//.test(path)) continue
      const text = await fs.read(path)
      if (!text.startsWith('---')) continue
      const parsed = parseFile(text)
      const links = parsed.data.links
      if (!Array.isArray(links) || !links.some((x) => typeof x === 'string' && ids.has(x))) continue
      const next = links.map((x) => (typeof x === 'string' ? id(x) : x))
      await write(path, serializeFile({ links: next }, parsed.body, parsed.yaml))
    }
    // The search index's files for those entries: a cache, made again.
    for (const space of await fs.list(INDEX_DIR)) {
      if (space.kind !== 'dir') continue
      for (const old of ids.keys()) await dropBytes(join(INDEX_DIR, space.name, `e.${old}.bin`))
    }
  }
  await drop(WORLD_SCAN_FILE)
  return out
}

/** Puts back what `rewriteEntryIds` changed. */
export async function undoRewrite(fs: VaultFs, r: RewriteResult): Promise<void> {
  for (const [p, text] of r.before) {
    if (text === null) {
      if (await fs.exists(p)) await fs.remove(p)
    } else await fs.write(p, text)
  }
  for (const [p, text] of r.removed) await fs.write(p, text)
}

/**
 * A copy in memory of the text a join reads and writes on a series (its World, Research and
 * custom kinds, without media), for the review step: each joining book is planned against the
 * series as the books before it leave it, without touching the disk.
 */
export async function previewSide(fs: VaultFs): Promise<MemoryFs> {
  const out = new MemoryFs()
  for (const root of [...ROOTS, KINDS_DIR]) {
    if (!(await fs.exists(root))) continue
    for (const p of await walkAll(fs, root))
      if (TEXT.test(p)) await out.write(p, await fs.read(p).catch(() => ''))
  }
  return out
}

/** Every file under `dir`, hidden ones included (the folders' order). */
async function walkAll(fs: VaultFs, dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await fs.list(dir)) {
    const p = join(dir, e.name)
    if (e.kind === 'dir') out.push(...(await walkAll(fs, p)))
    else out.push(p)
  }
  return out
}
