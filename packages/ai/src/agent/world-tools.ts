import { langOf, mainImage } from '@shiro/core'
import {
  KIND_FOLDERS,
  RELATION_TYPES,
  lookupDoi,
  lookupIsbn,
  makeKey,
  newId,
  namesOf,
  newMap,
  relink,
  renameInText,
  renamedCast,
  parseDoi,
  parseIsbn,
  parseReferences,
  readTravel,
  saveRelationLabel,
  setFactAt,
  sourceKey,
  travelBetween,
  formatDistance,
  mapDistance,
  routeLength,
  type Imported,
  type Entry,
  type EntryKind,
  type Fetch,
  type MapBlock,
  type MapPoint,
  type MediaBoard,
  type StyleKind,
  type StyleRule,
  type World,
  cleanWord,
  languageCode,
  mergeWords,
  readLexicon,
  readSamples,
  sortLexicon,
  wordKey,
  type LangSample,
  type LexWord,
  IMAGE_DIR,
  IMAGE_EXT,
  imageInfo,
  imageMarkdown,
  toBase64,
  type BinderNode,
} from '@shiro/core'
import { z } from 'zod'
import {
  findChapter,
  findScene,
  isEntryLocked,
  isHidden,
  isLocked,
  languageText,
  readFor,
  textOf,
  visibleEntries,
  type Book,
} from './book'
import { entryPrompt, IMAGE_STYLES, sidecarPath, type ImageStyle } from '../images'
import { fromBase64, named, sniffExtension, type ImportedFile } from '../files'
import { findOne } from './text'
import { addOp, approved, clip, fail, needConfirm, ok, tool } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'

/**
 * World and Research for agents: everything the writer does by hand in the lens, from Shiro's
 * chat and over MCP alike (docs/world/README.md, "Agents"). Changes to an entry's file (fields,
 * notes, aliases, relations, its images) go through the change set, so they wait as proposals in
 * Manual and undo as one. Changes to the World's other files (folders, shelves, boards, maps, the
 * style sheet) ask the writer in Manual, as whiteboards do; moving and trashing always ask.
 */

// ---------------------------------------------------------------- finding things

const lower = (s: string) => s.trim().toLowerCase()

/** An entry the agent may see: by id, name or alias, never one hidden from Shiro. */
export function entryNamed(b: Book, ref: string | undefined): Entry | undefined {
  if (!ref?.trim()) return undefined
  const r = lower(ref.replace(/^\[\[|\]\]$/g, ''))
  const all = visibleEntries(b, { pages: true })
  // By its id (one it had before a rename or its first save too), its name, an alias, or its
  // path under the root (`Ideas/Plan`), which tells apart two pages of one name in a Carnet.
  const was = b.world?.get(ref.trim())?.id
  const path = (e: Entry) => lower(e.path.replace(/\.md$/i, ''))
  const under = b.world?.root ? `${lower(b.world.root)}/` : ''
  return (
    all.find((e) => e.id === ref || e.id === was) ??
    all.find((e) => lower(e.name) === r) ??
    all.find((e) => e.aliases.some((a) => lower(a) === r)) ??
    all.find(
      (e) => path(e) === r.replace(/\.md$/, '') || path(e) === `${under}${r.replace(/\.md$/, '')}`,
    )
  )
}

/**
 * Who else holds a name, as a name or an alias: an entry Shiro sees, one hidden from it, or none.
 * `self` (the entry being renamed or given aliases) does not count.
 */
function nameHeldBy(b: Book, name: string, self?: Entry): 'visible' | 'hidden' | null {
  const n = lower(name)
  const holds = (e: Entry) =>
    e.id !== self?.id && (lower(e.name) === n || e.aliases.some((a) => lower(a) === n))
  if (visibleEntries(b, { pages: true }).some(holds)) return 'visible'
  if (b.world?.list(undefined, { pages: true }).some(holds)) return 'hidden'
  return null
}

/**
 * The answer when an entry hidden from Shiro holds a name: a second holder would break its links,
 * and nothing of it is told (not its kind, place, other names, which name matched, or its text).
 */
const heldByHidden = (name: string) =>
  `The name ${name} belongs to an entry hidden from Shiro. Choose another name, or ask the writer.`

/** Said when a create or update sets include: never, which hides the entry from the agent too. */
const hidesIt = (name: string, id: string | undefined, applied: boolean) =>
  `${applied ? '' : 'Once the writer applies it, '}${name}${id ? ` (id ${id})` : ''} is hidden from Shiro: from ${applied ? 'now' : 'then'} on you cannot list, read, search or change it. Only the writer can show it again, from its page in World.`

function boardNamed(w: World, ref: string | undefined): MediaBoard | undefined {
  if (!ref?.trim()) return undefined
  const r = lower(ref)
  return w.boards.find((x) => x.id === ref) ?? w.boards.find((x) => lower(x.name) === r)
}

const boardsLine = (w: World) =>
  w.boards.length
    ? `Boards: ${w.boards.map((x) => `${x.name}${x.map ? ' (map)' : ''}`).join(', ')}.`
    : 'There are no media boards yet.'

/** A file of the World by path, or a board tile by its caption or file name. */
async function worldFile(w: World, ref: string | undefined): Promise<string | null> {
  if (!ref?.trim()) return null
  const r = ref.trim()
  if (await w.fs.exists(r)) return r
  const withRoot = w.root ? `${w.root}/${r.replace(/^\/+/, '')}` : r.replace(/^\/+/, '')
  if (await w.fs.exists(withRoot)) return withRoot
  const k = lower(r)
  for (const board of w.boards)
    for (const it of board.items)
      if (lower(it.caption) === k || lower(it.file.split('/').pop() ?? '') === k) return it.file
  return null
}

/** The folder under the root a reference names: a kind (`character`), its folder, or the writer's. */
function folderNamed(w: World, ref: string): string | null {
  const r = lower(ref)
  // A Carnet's folders are the writer's own, whatever their names: no kind has one there.
  if (w.carnet) return w.folders().find((f) => lower(f) === r) ?? null
  const kind = (Object.keys(KIND_FOLDERS) as EntryKind[]).find((k) => k === r)
  if (kind) return KIND_FOLDERS[kind]
  const known = [...new Set([...Object.values(KIND_FOLDERS), ...w.folders()])]
  return known.find((f) => lower(f) === r) ?? null
}

/**
 * A folder by its path from the World's root, at any depth (`Characters/House Vey`), a kind's
 * name for its folder (character), or `/` for the root itself. Null when there is none.
 */
function dirNamed(w: World, ref: string | undefined): string | null {
  const r = (ref ?? '').trim().replace(/^\/+|\/+$/g, '')
  if (!r) return ''
  const [head = '', ...rest] = r.split('/')
  const top = folderNamed(w, head)
  if (!top) return null
  const path = [top, ...rest].join('/')
  return w.allFolders().find((f) => lower(f) === lower(path)) ?? (rest.length ? null : top)
}
const dirText = (dir: string) => dir || 'the root'

function kindFor(folder: string): EntryKind {
  const hit = (Object.entries(KIND_FOLDERS) as [EntryKind, string][]).find(
    ([, f]) => lower(f) === lower(folder),
  )
  return hit ? hit[0] : 'custom'
}

/** World changes that are not an entry's file: they ask in Manual, as whiteboards do. */
function askInManual(ctx: ToolCtx, name: string, input: unknown, question: string) {
  return ctx.mode === 'manual' && !approved(ctx, name, input)
    ? needConfirm(ctx, name, input, question)
    : null
}

function asks(ctx: ToolCtx, name: string, input: unknown, question: string) {
  return approved(ctx, name, input) ? null : needConfirm(ctx, name, input, question)
}

const said = (r: 'applied' | 'waiting' | 'stale' | 'refused', done: string, proposed: string) =>
  r === 'waiting' ? proposed : r === 'applied' ? done : `Could not change: ${done.toLowerCase()}`

/** Proposes (Manual) or makes (Auto) a change to an entry's file. */
async function changeEntry(
  ctx: ToolCtx,
  e: Entry,
  data: Record<string, unknown>,
  body: string,
  done: string,
  /** A line to add once the change is made or proposed, told whether it was made. */
  note?: (applied: boolean) => string,
): Promise<ToolResult> {
  const r = await addOp(ctx, {
    kind: 'entry',
    entry: e.id,
    name: e.name,
    before: { data: { ...e.data }, body: e.body },
    after: { data, body },
  })
  let line = said(r, done, `Proposed: ${done}`)
  if (note && (r === 'applied' || r === 'waiting')) line += ` ${note(r === 'applied')}`
  return r === 'refused' || r === 'stale' ? fail(line) : ok(line, line)
}

// ---------------------------------------------------------------- entries

const value = z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string())])

const entriesSchema = z.object({
  action: z.enum([
    'list',
    'create',
    'update',
    'rename',
    'move',
    'duplicate',
    'turn_into',
    'trash',
    'cast',
    'link',
    'unlink',
  ]),
  name: z.string().optional().describe('The entry: its name, an alias or its id. Not for list.'),
  kind: z
    .string()
    .optional()
    .describe(
      `One of ${Object.keys(KIND_FOLDERS).join(', ')}. create: the new entry's kind. list: only this kind. A folder of the writer's own makes custom entries.`,
    ),
  folder: z
    .string()
    .optional()
    .describe(
      "create, move, list: a kind's folder (Characters) or one of the writer's own. Moving to another kind's folder changes the kind.",
    ),
  shelf: z
    .string()
    .optional()
    .describe('create, move, list: a shelf inside the folder, `House Vey` or `House Vey/Cadets`.'),
  at: z
    .string()
    .optional()
    .describe(
      "create, move: a folder by its whole path from the root (`Characters/House Vey/Cadets`), in place of folder and shelf; `/` is the root itself, where a page has no kind. Moving into another kind's folder changes the kind.",
    ),
  fields: z
    .record(z.string(), value)
    .optional()
    .describe(
      'create, update: fields by key (role, age, appearance, description, members…): text, a number, true or false, or a list. Links to entries are written [[Name]]. null clears a field.',
    ),
  notes: z.string().optional().describe('create, update: the notes, in Markdown.'),
  notes_mode: z
    .enum(['add', 'replace', 'edit'])
    .optional()
    .describe(
      'update: add the notes at the end (default), replace them all, or edit: put `notes` in place of the exact passage `quote`, found once in the notes.',
    ),
  quote: z
    .string()
    .optional()
    .describe('update with notes_mode edit: the passage to change, quoted exactly from the notes.'),
  aliases: z
    .array(z.string())
    .optional()
    .describe('create, update: every other name it goes by; this list replaces the one it has.'),
  include: z
    .enum(['always', 'mentioned', 'never'])
    .optional()
    .describe(
      'create, update: when Shiro sees the entry: always, when mentioned (default) or never. Never hides it from Shiro, you included: you can no longer list, read, search or change it, and only the writer can show it again in World. Set it only when the writer asks.',
    ),
  citation: z
    .string()
    .optional()
    .describe(
      'create a Research source from a DOI, an ISBN, BibTeX, RIS or CSL JSON; the name is optional then.',
    ),
  from_scene: z
    .string()
    .optional()
    .describe(
      'create: make the entry from a scene of the book (its title or id): the name defaults to its title, the notes to its text. It leaves the book (to its trash) unless keep is true; leaving asks the writer.',
    ),
  from_chapter: z
    .string()
    .optional()
    .describe(
      'create: make one entry from a chapter (its name or id): a heading per scene, then its text. It leaves the book unless keep is true; leaving asks the writer.',
    ),
  keep: z
    .boolean()
    .optional()
    .describe('create with from_scene or from_chapter: true copies, leaving the book as it is.'),
  asOfBook: z.number().int().optional(),
  role: z.enum(['lead', 'supporting', 'mentioned', 'new']).optional().describe('cast'),
  new_name: z
    .string()
    .optional()
    .describe('rename: the new name. duplicate: the copy\'s name (default "<name> copy").'),
  to: z.string().optional().describe('link, unlink: the other entry.'),
  relation: z
    .string()
    .optional()
    .describe('link: how they relate ("mother of", "sworn to"). unlink: only this one.'),
  from: z
    .string()
    .optional()
    .describe('link: the position from which it holds, a scene id or `book:<n>`.'),
  until: z.string().optional().describe('link: the position from which it no longer holds.'),
  relation_type: z
    .enum(RELATION_TYPES)
    .optional()
    .describe("link: the relation's type, so the family tree and the map read it."),
  inverse: z.string().optional().describe('link: what the other side reads ("child of").'),
})
type EntriesInput = z.infer<typeof entriesSchema>

/** Fields as the entry stores them: per book in a series, and null removes one. */
function withFields(
  b: Book,
  e: Entry | null,
  fields: Record<string, unknown>,
  book: number | null,
): Record<string, unknown> {
  const data: Record<string, unknown> = { ...(e?.data ?? {}) }
  for (const [k, v] of Object.entries(fields)) {
    if (['id', 'type', 'name', 'relations', 'media', 'locked'].includes(k)) continue
    if (v === null || v === '') delete data[k]
    else data[k] = b.series && book !== null ? setFactAt(data[k], v, book) : v
  }
  return data
}

function withNames(data: Record<string, unknown>, i: EntriesInput) {
  if (i.aliases) {
    const list = i.aliases.map((a) => a.trim()).filter((a, j, all) => a && all.indexOf(a) === j)
    if (list.length) data.aliases = list
    else delete data.aliases
  }
  if (i.include) {
    if (i.include === 'mentioned') delete data.include
    else data.include = i.include
  }
  return data
}

const relationTo = (r: unknown) => {
  const o = (r ?? {}) as { to?: unknown; kind?: unknown }
  return {
    to: typeof o.to === 'string' ? o.to.replace(/^\[\[|\]\]$/g, '') : '',
    kind: typeof o.kind === 'string' ? o.kind : '',
  }
}

async function sourcesFrom(citation: string): Promise<Imported[] | string> {
  const refs = parseReferences(citation)
  if (refs.length) return refs
  const doi = parseDoi(citation)
  const isbn = doi ? null : parseIsbn(citation)
  if (!doi && !isbn) return 'The citation is no DOI, ISBN, BibTeX, RIS or CSL JSON.'
  const fetcher: Fetch | null = globalThis.fetch
    ? async (url, init) => {
        const res = await globalThis.fetch(url, init)
        return { ok: res.ok, json: () => res.json() as Promise<unknown> }
      }
    : null
  if (!fetcher) return 'Looking up a DOI or ISBN needs the network.'
  try {
    const item = doi ? await lookupDoi(doi, fetcher) : await lookupIsbn(isbn!, fetcher)
    return item ? [{ item }] : `Nothing found for ${doi ?? isbn}.`
  } catch {
    return `Could not look up ${doi ?? isbn}: no network.`
  }
}

const CSL_TYPES: Record<string, string> = {
  book: 'book',
  'article-journal': 'article',
  article: 'article',
  chapter: 'chapter',
  webpage: 'web',
  interview: 'interview',
  broadcast: 'podcast',
  motion_picture: 'video',
  dataset: 'dataset',
  report: 'report',
}

async function createEntry(i: EntriesInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  /** The scene or chapter that leaves the book once its entry is made (from_scene, from_chapter). */
  let leaving: BinderNode | null = null
  const w = b.world!
  const at = i.at === undefined ? undefined : dirNamed(w, i.at)
  if (at === null) return fail(`No folder "${i.at}". List the folders for their paths.`)
  const [atTop = '', ...atRest] = (at ?? '').split('/').filter(Boolean)
  const folder = at !== undefined ? atTop || null : i.folder ? folderNamed(w, i.folder) : null
  if (i.folder && !folder)
    return fail(
      `No folder "${i.folder}". The folders: ${[...new Set([...Object.values(KIND_FOLDERS), ...w.folders()])].join(', ')}. The writer's own folders are made with the folders tool.`,
    )
  // In a Carnet a folder never sets a kind: the kind is the one asked for, else a plain page,
  // and the page goes in the folder named, whatever its name (docs/specs/2026-12-06-carnet.md).
  const asked: EntryKind =
    i.kind && lower(i.kind) in KIND_FOLDERS
      ? (lower(i.kind) as EntryKind)
      : i.citation
        ? 'source'
        : 'custom'
  const kind: EntryKind = folder && !w.carnet ? kindFor(folder) : asked
  const shelfAt = at !== undefined ? atRest.join('/') : (i.shelf?.trim() ?? '')
  const where = {
    ...(at === '' || (w.carnet && !folder) ? { root: true } : {}),
    ...(folder && (w.carnet || folder !== KIND_FOLDERS[kind]) ? { folder } : {}),
    ...(shelfAt && (folder || !w.carnet) ? { shelf: shelfAt } : {}),
  }
  const made: { name: string; data: Record<string, unknown> }[] = []
  if (i.citation) {
    const items = await sourcesFrom(i.citation)
    if (typeof items === 'string') return fail(items)
    const taken = new Set(
      w
        .list('source')
        .map(sourceKey)
        .filter((k): k is string => !!k),
    )
    for (const { key: own, item } of items) {
      const key = own && !taken.has(own) ? own : makeKey(item, taken)
      taken.add(key)
      const name =
        (items.length === 1 && i.name?.trim()) ||
        (item.title ?? key).split(/[:.?]/)[0]!.trim() ||
        key
      made.push({
        name,
        data: { key, source_type: CSL_TYPES[item.type ?? ''] ?? 'book', csl: item },
      })
    }
  } else if (i.from_scene || i.from_chapter) {
    const from = fromBook(b, i)
    if (typeof from === 'string') return fail(from)
    const name = i.name?.trim() || from.node.title
    if (!i.keep) {
      const wait = asks(
        ctx,
        'entries',
        i,
        `Move ${from.node.title} out of the book, into the ${w.root === 'Research' ? 'Research' : 'Notebook'} as ${name}?`,
      )
      if (wait) return wait
    }
    made.push({
      name,
      data: i.keep ? { from_book: from.node.id } : from.chapter ? { moved_from: from.chapter } : {},
    })
    i = { ...i, notes: i.notes ?? from.notes }
    leaving = i.keep ? null : from.node
  } else {
    if (!i.name?.trim()) return fail('Give the name.')
    made.push({ name: i.name.trim(), data: {} })
  }
  const lines: string[] = []
  /** Names that were not made because an entry holds them already. */
  const refused = new Set<string>()
  for (const m of made) {
    // Two pages of a Carnet may share a name in two folders; not in one.
    const here = [where.folder ?? '', where.shelf ?? ''].filter(Boolean).join('/')
    const twin = (e: Entry) =>
      lower(e.name) === lower(m.name) && [e.folder, e.shelf].filter(Boolean).join('/') === here
    if (w.carnet ? visibleEntries(b, { pages: true }).some(twin) : entryNamed(b, m.name)) {
      lines.push(`${m.name} already exists${w.carnet ? ` in ${dirText(here)}` : ''}. Use update.`)
      refused.add(m.name)
      continue
    }
    if (w.carnet ? w.list(undefined, { pages: true }).some(twin) : w.find(m.name)) {
      lines.push(heldByHidden(m.name))
      refused.add(m.name)
      continue
    }
    const data = withNames(
      {
        // A Carnet's page with no kind has no `type:`.
        ...(w.carnet && kind === 'custom' ? {} : { type: kind }),
        ...m.data,
        ...withFields(b, null, i.fields ?? {}, null),
      },
      i,
    )
    if (b.book !== null) data.first_book = b.book
    const r = await addOp(ctx, {
      kind: 'entry',
      entry: '',
      name: m.name,
      before: null,
      after: {
        data,
        // A mind map with no ideas yet still has its centre.
        body: i.notes ?? (kind === 'mindmap' ? `# ${m.name}\n` : ''),
      },
      ...(Object.keys(where).length ? { where } : {}),
    })
    const place = where.root ? 'the root' : [where.folder, where.shelf].filter(Boolean).join('/')
    lines.push(
      said(
        r,
        `Created ${m.name} (${kind}${place ? `, in ${place}` : ''}).`,
        `Proposed ${m.name} (${kind}).`,
      ),
    )
    if (data.include === 'never' && (r === 'applied' || r === 'waiting'))
      lines.push(hidesIt(m.name, w.find(m.name)?.id, r === 'applied'))
  }
  // No entry made, nothing leaves: the scene stays where it is.
  if (leaving && !refused.has(made[0]!.name) && b.vault.node(leaving.id)) {
    // In Manual the entry waits for the writer; the scene leaves only once it is there.
    if (ctx.mode === 'manual')
      lines.push(
        `${leaving.title} stays in the book until the writer applies the entry; then move it with structure.`,
      )
    else if (w.find(made[0]!.name)) {
      await b.vault.trash(leaving.id)
      b.hooks?.changed?.(leaving.id, [])
      lines.push(`${leaving.title} left the book (it is in the trash, and can be restored).`)
    }
  }
  return ok(lines.join('\n'), lines.length === 1 ? lines[0]! : `Created ${made.length} entries`)
}

/** The scene or chapter an entry is made from, with its text as the entry's notes. */
function fromBook(
  b: Book,
  i: EntriesInput,
): { node: BinderNode; notes: string; chapter: string } | string {
  const v = b.vault
  if (i.from_scene) {
    const n = findScene(b, i.from_scene)
    if (!n || n.kind !== 'scene')
      return `No scene "${i.from_scene}". Read the outline for their titles.`
    if (!i.keep && v.scenes().length < 2) return 'The book keeps its last scene: copy it with keep.'
    const parent = v.parentOf(n.id)
    return {
      node: n,
      notes: textOf(b, n.id).trim(),
      chapter: parent && parent !== v.manuscript ? parent.title : '',
    }
  }
  const c = findChapter(b, i.from_chapter ?? '')
  if (!c || c.kind !== 'folder' || v.isPart(c))
    return `No chapter "${i.from_chapter}". Read the outline for their names.`
  const scenes = v.scenes(c)
  if (!i.keep && scenes.length >= v.scenes().length)
    return 'The book keeps one scene at least: copy the chapter with keep.'
  return {
    node: c,
    notes: scenes.map((s) => `## ${s.title}\n\n${textOf(b, s.id).trim()}`).join('\n\n'),
    chapter: '',
  }
}

function listEntries(i: EntriesInput, b: Book): ToolResult {
  const w = b.world!
  const folder = i.folder ? folderNamed(w, i.folder) : null
  const shelf = i.shelf?.trim()
  const list = visibleEntries(b, { pages: true }).filter(
    (e) =>
      (!i.kind || e.kind === i.kind) &&
      (!folder || e.folder === folder) &&
      (!shelf || e.shelf === shelf || e.shelf.startsWith(`${shelf}/`)),
  )
  const lines = list.map(
    (e) =>
      `${e.name} [${e.id}] (${e.kind}, ${[e.folder, e.shelf].filter(Boolean).join('/') || 'at the root'}${e.aliases.length ? `; also ${e.aliases.join(', ')}` : ''}${isEntryLocked(e) ? ', locked' : ''}${e.media.length ? `, ${e.media.length} files` : ''})`,
  )
  return ok((lines.join('\n') || 'No entries.').slice(0, 30000), `Listed ${list.length} entries`)
}

/** Moves an entry into a folder at any depth, or to the root; another kind's folder changes its kind. */
async function moveEntryAt(
  ctx: ToolCtx,
  e: Entry,
  at: string | undefined,
  i: EntriesInput,
): Promise<ToolResult> {
  const b = ctx.book
  const w = b.world!
  const dir = dirNamed(w, at)
  if (dir === null) return fail(`No folder "${at}". List the folders for their paths.`)
  const wait = asks(ctx, 'entries', i, `Move ${e.name} to ${dirText(dir)}?`)
  if (wait) return wait
  const moved = await w.moveInto(e.id, dir)
  b.hooks?.worldChanged?.()
  return ok(`Moved ${e.name} to ${dirText(dir)} (${moved.kind}).`, `Moved ${e.name}`)
}

/** Actions on an entry that ask the writer first, or act at once even in Manual. */
const ENTRY_ASKS = new Set(['move', 'trash', 'cast'])

/**
 * An entry the writer locked: nothing of it changes. Not an error, since nothing went wrong: the
 * agent is told why and what it can do instead. Gathering a suggestion (Manual, MCP's suggest),
 * a change to it may wait as a proposal, which the writer applies once they unlock it; null then.
 */
function lockedEntry(ctx: ToolCtx, e: Entry, action: string): ToolResult | null {
  if (ctx.mode === 'manual' && !ENTRY_ASKS.has(action)) return null
  const what = `${e.name} is locked by the writer, so it was left as it is.`
  return ok(
    ctx.suggests && !ENTRY_ASKS.has(action)
      ? `${what} To offer the change anyway, call suggest with tool "entries" and this same input: it waits for the writer, who can unlock ${e.name} and apply it. Tell them it is waiting.`
      : `${what} Tell the writer what you would change; they can unlock it in the World and ask again.`,
    `${e.name} is locked`,
  )
}

export const entries = tool({
  name: 'entries',
  description:
    "World and Research entries, as the writer handles them in the lens: list them (by kind, folder or shelf); create one (kind, folder or shelf, fields, notes, aliases, or a source from a DOI, ISBN, BibTeX or RIS); update its fields, notes, aliases or when Shiro sees it (optionally as of a book); rename it; move it to another shelf or folder; trash it; set its role in this book’s cast; link two entries (with a position from or until which it holds) or unlink them; duplicate it beside itself; turn it into another kind (turn_into with kind, or kind page for a page with no kind at the root). Pages with no kind live at the World’s root (create or move with at `/`). Moving and trashing ask the writer. Locked entries cannot change. Three kinds are pages rather than entries: a diagram (kind diagram, in Diagrams) is notes holding one or more ```mermaid blocks; a mind map (kind mindmap, in Mind maps) is notes with a `# Centre` heading and a nested `- ` list indented by two spaces, one item per idea, `[[Name]]` linking an idea to an entry. A picture (kind picture, in Pictures) is an image the writer dropped in: its file is its media, `caption` is the writer's line under it and `description` says what it shows; a picture is used by another entry when that entry's media lists the same file.",
  schema: entriesSchema,
  async run(i, ctx) {
    const b = ctx.book
    const w = b.world
    if (!w) return fail('This project has no World yet.')
    if (i.action === 'list') return listEntries(i, b)
    if (i.action === 'create') return createEntry(i, ctx)
    const e = entryNamed(b, i.name)
    if (!e) return fail(`No entry "${i.name ?? ''}". List the entries for their names.`)
    if (isEntryLocked(e)) {
      const held = lockedEntry(ctx, e, i.action)
      if (held) return held
    }
    switch (i.action) {
      case 'cast': {
        // The cast lives in the book's project file, so it changes at once, like any setting.
        const role = i.role ?? 'supporting'
        const cast = b.cast.filter((c) => c.entry !== e.name)
        cast.push({ entry: e.name, role })
        b.cast = cast
        await b.vault.saveProject({ cast })
        b.hooks?.worldChanged?.()
        return ok(`${e.name} is ${role} in this book.`, `Cast ${e.name} as ${role}`)
      }
      case 'rename': {
        const to = i.new_name?.trim()
        if (!to) return fail('Give the new name.')
        const held = nameHeldBy(b, to, e)
        if (held === 'visible') return fail(`${to} is already an entry.`)
        if (held === 'hidden') return fail(heldByHidden(to))
        const was = e.name
        const wait = askInManual(ctx, 'entries', i, `Rename ${was} to ${to}?`)
        if (wait) return wait
        const from = namesOf({ title: e.name, path: e.path })
        await w.rename(e.id, to)
        // Links to it follow, as when the writer renames it; the plain name in the prose is theirs.
        // In a Carnet the World followed the links itself, page by page (`World.relinked`).
        const linked = w.carnet ? [...w.relinked] : []
        for (const id of [...linked, ...(await relink(b.vault, w, from, to))])
          b.hooks?.changed?.(id, [])
        // Its place and role in this book's cast follow too: the cast names it.
        const cast = renamedCast(b.cast, from, to)
        if (cast) {
          b.cast = cast
          await b.vault.saveProject({ cast })
        }
        b.hooks?.worldChanged?.()
        const named = b.vault
          .scenes()
          .filter((s) => renameInText(b.vault.bodyOf(s.id), was, was).count).length
        return ok(
          `Renamed ${was} to ${to}; links to it follow.${named ? ` The old name is in the text of ${named} scenes: replace_all can change it there, after a preview.` : ''}`,
          `Renamed ${was} to ${to}`,
        )
      }
      case 'move': {
        if (i.at !== undefined) return moveEntryAt(ctx, e, i.at, i)
        const folder = i.folder ? folderNamed(w, i.folder) : e.folder
        if (!folder) return fail(`No folder "${i.folder}".`)
        const shelf = i.shelf?.trim() ?? (i.folder ? '' : e.shelf)
        const where = [folder, shelf].filter(Boolean).join('/')
        const wait = asks(ctx, 'entries', i, `Move ${e.name} to ${where}?`)
        if (wait) return wait
        const moved = await w.move(e.id, shelf, folder)
        b.hooks?.worldChanged?.()
        return ok(`Moved ${e.name} to ${where} (${moved.kind}).`, `Moved ${e.name}`)
      }
      case 'duplicate': {
        const name = i.new_name?.trim() || `${e.name} copy`
        const held = nameHeldBy(b, name)
        if (held === 'visible') return fail(`${name} is already an entry.`)
        if (held === 'hidden') return fail(heldByHidden(name))
        const wait = askInManual(ctx, 'entries', i, `Duplicate ${e.name} as ${name}?`)
        if (wait) return wait
        const copy = await w.duplicate(e.id, name)
        b.hooks?.worldChanged?.()
        return ok(`Made ${copy.name} [${copy.id}], a copy of ${e.name}.`, `Duplicated ${e.name}`)
      }
      case 'turn_into': {
        const k = lower(i.kind ?? '')
        // In a Carnet a page's kind is its `type:`, wherever it lives: it changes in place.
        if (w.carnet) {
          if (k !== 'page' && !(k in KIND_FOLDERS))
            return fail(`Give the kind: ${Object.keys(KIND_FOLDERS).join(', ')}, or page.`)
          if (k === (e.kind === 'custom' ? 'page' : e.kind))
            return ok(`${e.name} is one already.`, `${e.name} unchanged`)
          // Its kind is not one of its fields (a proposal carries those): it changes at once in
          // Auto, and asks in Manual, as the World's other arrangements do.
          const what = k === 'page' ? 'a page with no kind' : `a ${k}`
          const wait = askInManual(ctx, 'entries', i, `Make ${e.name} ${what}?`)
          if (wait) return wait
          await w.update(e.id, { type: k === 'page' ? undefined : k })
          b.hooks?.worldChanged?.()
          return ok(`${e.name} is now ${what}.`, `Made ${e.name} ${what}`)
        }
        if (k === 'page') return moveEntryAt(ctx, e, '/', i)
        if (!(k in KIND_FOLDERS))
          return fail(`Give the kind: ${Object.keys(KIND_FOLDERS).join(', ')}, or page.`)
        return moveEntryAt(ctx, e, KIND_FOLDERS[k as EntryKind], i)
      }
      case 'trash': {
        const wait = asks(ctx, 'entries', i, `Move ${e.name} to the trash?`)
        if (wait) return wait
        await w.trash(e.id)
        b.hooks?.worldChanged?.()
        return ok(`Moved ${e.name} to the trash.`, `Trashed ${e.name}`)
      }
      case 'link':
      case 'unlink': {
        const other = entryNamed(b, i.to)
        if (!other) return fail(`No entry "${i.to ?? ''}".`)
        const raw = Array.isArray(e.data.relations) ? [...(e.data.relations as unknown[])] : []
        if (i.action === 'unlink') {
          const keep = raw.filter((r) => {
            const x = relationTo(r)
            const same = w.find(x.to)?.id === other.id || lower(x.to) === lower(other.name)
            return !(same && (!i.relation || lower(x.kind) === lower(i.relation)))
          })
          if (keep.length === raw.length)
            return fail(
              `${e.name} has no relation to ${other.name}${i.relation ? ` (${i.relation})` : ''}.`,
            )
          const data = { ...e.data }
          if (keep.length) data.relations = keep
          else delete data.relations
          return changeEntry(ctx, e, data, e.body, `Unlinked ${e.name} and ${other.name}.`)
        }
        const kind = i.relation?.trim()
        if (!kind) return fail('Give the relation ("mother of", "sworn to").')
        if (i.relation_type) {
          await saveRelationLabel(w, {
            label: kind,
            type: i.relation_type,
            ...(i.inverse?.trim() ? { inverse: i.inverse.trim() } : {}),
          })
        }
        const has = raw.some((r) => {
          const x = relationTo(r)
          return lower(x.to) === lower(other.name) && lower(x.kind) === lower(kind)
        })
        if (has && !i.from && !i.until)
          return ok(`${e.name} is already ${kind} ${other.name}.`, 'Already linked')
        const next = raw.filter((r) => {
          const x = relationTo(r)
          return !(lower(x.to) === lower(other.name) && lower(x.kind) === lower(kind))
        })
        next.push({
          to: `[[${other.name}]]`,
          kind,
          ...(i.from ? { from: i.from } : {}),
          ...(i.until ? { until: i.until } : {}),
        })
        return changeEntry(
          ctx,
          e,
          { ...e.data, relations: next },
          e.body,
          `Linked ${e.name} to ${other.name} (${kind}).`,
        )
      }
      default: {
        const book = i.asOfBook ?? b.book
        if (book !== null && b.book !== null && book > b.book)
          return fail(`Book ${book} is after this one; facts from later books stay hidden.`)
        // A new alias another entry holds would make its name point two ways.
        for (const a of i.aliases ?? []) {
          if (!a.trim() || e.aliases.some((x) => lower(x) === lower(a))) continue
          const held = nameHeldBy(b, a.trim(), e)
          if (held === 'visible') return fail(`${a.trim()} is already an entry.`)
          if (held === 'hidden') return fail(heldByHidden(a.trim()))
        }
        const data = withNames(withFields(b, e, i.fields ?? {}, book), i)
        // An exact-quote edit, as edit makes in a scene: a Carnet's pages are changed this way.
        if (i.notes_mode === 'edit') {
          if (!i.quote) return fail('Give the passage to change as quote.')
          const n = e.body.split(i.quote).length - 1
          if (n !== 1)
            return fail(
              n
                ? `The quote is in ${e.name} ${n} times: quote more of it.`
                : `No such passage in ${e.name}: read it again and quote it exactly.`,
            )
        }
        const body =
          i.notes === undefined && i.notes_mode !== 'edit'
            ? e.body
            : i.notes_mode === 'edit'
              ? e.body.replace(i.quote!, () => i.notes ?? '')
              : i.notes_mode === 'replace'
                ? (i.notes ?? '')
                : `${e.body.trim()}\n\n${i.notes}`.trim()
        const hiding = i.include === 'never' && e.include !== 'never'
        return changeEntry(
          ctx,
          e,
          data,
          body,
          `Updated ${e.name}.`,
          hiding ? (applied) => hidesIt(e.name, e.id, applied) : undefined,
        )
      }
    }
  },
})

// ---------------------------------------------------------------- folders and shelves

const foldersSchema = z.object({
  action: z.enum([
    'list',
    'create',
    'move',
    'rename',
    'remove',
    'sort',
    'order',
    'create_folder',
    'create_shelf',
    'rename_shelf',
    'remove_shelf',
  ]),
  path: z
    .string()
    .optional()
    .describe(
      'create, move, rename, remove, sort, order: a folder by its whole path from the root (`Characters/House Vey`); for create, the folder to make it in (`/` or nothing for the root); for sort and order, `/` is the root.',
    ),
  to: z.string().optional().describe('move: the folder to move it into, by path; `/` is the root.'),
  mode: z
    .enum(['up', 'trash'])
    .optional()
    .describe(
      'remove: what becomes of what it holds: moved up to its parent (default) or trashed with it.',
    ),
  sort: z
    .enum(['own', 'name', 'edited', 'made', 'story', 'named'])
    .optional()
    .describe(
      'sort: own order, name, last edited, date made, first seen in the book, most named. With all, every folder takes it.',
    ),
  reverse: z.boolean().optional().describe('sort: reverse the order.'),
  folders_first: z.boolean().optional().describe('sort: folders above entries (default true).'),
  all: z.boolean().optional().describe('sort: every folder at once.'),
  names: z
    .array(z.string())
    .optional()
    .describe(
      'order: the folders and entries inside, by name, in the order to keep; the folder switches to own order. Ones left out follow.',
    ),
  folder: z
    .string()
    .optional()
    .describe(
      "A kind's folder (Characters) or one of the writer's own; for create_folder, its name.",
    ),
  shelf: z
    .string()
    .optional()
    .describe('The shelf, by its path in the folder (`House Vey/Cadets`).'),
  name: z.string().optional().describe('create_shelf, rename_shelf: the name.'),
  parent: z.string().optional().describe('create_shelf: the shelf to make it in.'),
})

type FoldersInput = z.infer<typeof foldersSchema>

export const folders = tool({
  name: 'folders',
  description:
    "World and Research folders, at any depth, as the writer handles them in the outline: list them with their paths and sorts; create one in any folder or at the root (a top folder of the writer's own makes custom entries; one inside keeps its parent's kind); move one into another folder or to the root; rename or remove one (remove moves what it holds up, or trashes it all with mode trash); set how a folder sorts (own order, name, last edited, date made, first seen in the book, most named; reverse; folders first) or every folder at once; put a folder's insides in an order of their own. A kind's own folder (Characters, Places…) stays at the root with its name. Moving a folder into another kind's changes its entries' kind. Older actions create_folder, create_shelf, rename_shelf, remove_shelf still work. Changes ask the writer in Manual; removing always asks.",
  schema: foldersSchema,
  async run(i, ctx) {
    const b = ctx.book
    const w = b.world
    if (!w) return fail('This project has no World yet.')
    if (i.action === 'list') {
      const all = visibleEntries(b, { pages: true })
      const sortText = (dir: string) => {
        const o = w.orderOf(dir)
        return o.sort && o.sort !== 'own'
          ? `, by ${o.sort}${o.reverse ? ' reversed' : ''}`
          : o.order?.length || o.sort
            ? ', own order'
            : ''
      }
      const roots = all.filter((e) => !e.folder).length
      const lines = [
        `/ (the root${roots ? `, ${roots} pages` : ''}${sortText('')})`,
        ...w.allFolders().map((f) => {
          const n = all.filter((e) => [e.folder, e.shelf].filter(Boolean).join('/') === f).length
          return `${f} (${kindFor(f.split('/')[0]!)}, ${n} entries${sortText(f)})`
        }),
      ]
      return ok(lines.join('\n'), `Listed ${lines.length - 1} folders`)
    }
    if (
      i.action === 'create' ||
      i.action === 'move' ||
      i.action === 'rename' ||
      i.action === 'remove' ||
      i.action === 'sort' ||
      i.action === 'order'
    )
      return folderAction(i, ctx)
    if (i.action === 'create_folder') {
      const name = (i.folder ?? i.name)?.trim()
      if (!name) return fail('Give the folder’s name.')
      if (folderNamed(w, name)) return fail(`${name} is already a folder.`)
      const wait = askInManual(ctx, 'folders', i, `Make a folder ${name}?`)
      if (wait) return wait
      const made = await w.createFolder(name)
      b.hooks?.worldChanged?.()
      return ok(`Made the folder ${made}; its entries are custom.`, `Made folder ${made}`)
    }
    const folder = i.folder ? folderNamed(w, i.folder) : null
    if (!folder) return fail(`Give the folder. The folders: ${w.folders().join(', ')}.`)
    const shelves = w.shelves(folder)
    if (i.action === 'create_shelf') {
      const name = i.name?.trim()
      if (!name) return fail('Give the shelf’s name.')
      const parent = i.parent?.trim() ?? ''
      if (parent && !shelves.includes(parent)) return fail(`${folder} has no shelf "${parent}".`)
      const wait = askInManual(ctx, 'folders', i, `Make a shelf ${name} in ${folder}?`)
      if (wait) return wait
      const made = await w.createShelf(folder, name, parent)
      b.hooks?.worldChanged?.()
      return ok(`Made the shelf ${made} in ${folder}.`, `Made shelf ${made}`)
    }
    const shelf = i.shelf?.trim() ?? ''
    if (!shelves.includes(shelf))
      return fail(
        `${folder} has no shelf "${shelf}".${shelves.length ? ` Its shelves: ${shelves.join(', ')}.` : ''}`,
      )
    if (i.action === 'rename_shelf') {
      const name = i.name?.trim()
      if (!name) return fail('Give the new name.')
      const wait = askInManual(ctx, 'folders', i, `Rename the shelf ${shelf} to ${name}?`)
      if (wait) return wait
      const made = await w.renameShelf(folder, shelf, name)
      b.hooks?.worldChanged?.()
      return ok(`Renamed the shelf to ${made}.`, `Renamed shelf ${shelf}`)
    }
    const wait = asks(
      ctx,
      'folders',
      i,
      `Remove the shelf ${shelf}? What is on it moves up; nothing is deleted.`,
    )
    if (wait) return wait
    await w.removeShelf(folder, shelf)
    b.hooks?.worldChanged?.()
    return ok(`Removed the shelf ${shelf}; its entries moved up.`, `Removed shelf ${shelf}`)
  },
})

async function folderAction(i: FoldersInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  const w = b.world!
  const dir = dirNamed(w, i.path)
  if (dir === null) return fail(`No folder "${i.path}". List the folders for their paths.`)
  const changed = () => b.hooks?.worldChanged?.()
  switch (i.action) {
    case 'create': {
      const name = i.name?.trim()
      if (!name) return fail('Give the folder’s name.')
      const wait = askInManual(ctx, 'folders', i, `Make a folder ${name} in ${dirText(dir)}?`)
      if (wait) return wait
      const made = await w.createFolderIn(dir, name)
      changed()
      return ok(`Made the folder ${made}.`, `Made folder ${made}`)
    }
    case 'sort': {
      if (!i.sort && i.reverse === undefined && i.folders_first === undefined)
        return fail('Give the sort, reverse or folders_first.')
      const what = i.all ? 'every folder' : dirText(dir)
      const wait = askInManual(ctx, 'folders', i, `Sort ${what}${i.sort ? ` by ${i.sort}` : ''}?`)
      if (wait) return wait
      if (i.all && i.sort) await w.sortAll(i.sort)
      const patch = {
        ...(i.sort && !i.all ? { sort: i.sort } : {}),
        ...(i.reverse !== undefined ? { reverse: i.reverse || undefined } : {}),
        ...(i.folders_first !== undefined
          ? { foldersFirst: i.folders_first ? undefined : false }
          : {}),
      }
      if (Object.keys(patch).length)
        for (const d of i.all ? ['', ...w.allFolders()] : [dir]) await w.setOrder(d, patch)
      changed()
      return ok(`Sorted ${what}.`, `Sorted ${what}`)
    }
    case 'order': {
      const names = i.names ?? []
      if (!names.length) return fail('Give the names, in order.')
      const inside = w
        .allFolders()
        .filter(
          (f) =>
            f.startsWith(dir ? `${dir}/` : '') && !f.slice(dir ? dir.length + 1 : 0).includes('/'),
        )
      const entriesIn = visibleEntries(b, { pages: true }).filter(
        (e) => [e.folder, e.shelf].filter(Boolean).join('/') === dir,
      )
      const keys: string[] = []
      for (const n of names) {
        const f = inside.find((x) => lower(x.slice(x.lastIndexOf('/') + 1)) === lower(n))
        if (f) {
          keys.push(`f:${f.slice(f.lastIndexOf('/') + 1)}`)
          continue
        }
        const e = entriesIn.find((x) => lower(x.name) === lower(n) || x.id === n)
        if (!e) return fail(`${dirText(dir)} holds no "${n}".`)
        keys.push(`e:${e.id}`)
      }
      const wait = askInManual(ctx, 'folders', i, `Put ${dirText(dir)} in your order?`)
      if (wait) return wait
      const rest = (w.orderOf(dir).order ?? []).filter((k) => !keys.includes(k))
      await w.setOrder(dir, { sort: 'own', order: [...keys, ...rest] })
      changed()
      return ok(`${dirText(dir)} now follows its own order.`, `Ordered ${dirText(dir)}`)
    }
  }
  if (!dir) return fail('Give the folder’s path.')
  if (w.isKindFolder(dir))
    return fail(`${dir} is a kind's folder: it stays at the root with its name.`)
  switch (i.action) {
    case 'move': {
      const to = dirNamed(w, i.to)
      if (to === null) return fail(`No folder "${i.to}". List the folders for their paths.`)
      if (to === dir || to.startsWith(`${dir}/`)) return fail('A folder cannot go inside itself.')
      const wait = asks(ctx, 'folders', i, `Move the folder ${dir} into ${dirText(to)}?`)
      if (wait) return wait
      const next = await w.moveFolder(dir, to)
      changed()
      return ok(`Moved the folder to ${next}.`, `Moved folder ${dir}`)
    }
    case 'rename': {
      const name = i.name?.trim()
      if (!name) return fail('Give the new name.')
      const wait = askInManual(ctx, 'folders', i, `Rename the folder ${dir} to ${name}?`)
      if (wait) return wait
      const next = await w.renameFolder(dir, name)
      changed()
      return ok(`Renamed the folder to ${next}.`, `Renamed folder ${dir}`)
    }
    default: {
      const mode = i.mode ?? 'up'
      const wait = asks(
        ctx,
        'folders',
        i,
        mode === 'trash'
          ? `Delete the folder ${dir} and move everything in it to the trash?`
          : `Delete the folder ${dir}? What it holds moves up; nothing is deleted.`,
      )
      if (wait) return wait
      await w.removeFolder(dir, mode)
      changed()
      return ok(
        mode === 'trash'
          ? `Deleted ${dir}; what it held is in the trash.`
          : `Deleted ${dir}; what it held moved up.`,
        `Deleted folder ${dir}`,
      )
    }
  }
}

// ---------------------------------------------------------------- media

const mediaSchema = z.object({
  action: z.enum([
    'list',
    'attach',
    'detach',
    'main',
    'create_board',
    'rename_board',
    'link_board',
    'add_to_board',
    'caption',
    'remove_tile',
    'import',
    'view',
    'insert',
  ]),
  entry: z.string().optional().describe('The entry. list: its files only.'),
  scene: z
    .string()
    .optional()
    .describe(
      "insert: the scene the picture goes in. import: bring the file into the book's pictures for this scene, without placing it.",
    ),
  anchor: z
    .string()
    .optional()
    .describe(
      'insert: an exact quote of the scene; the picture goes before or after its paragraph.',
    ),
  position: z.enum(['before', 'after']).optional().describe('insert: after the quote by default.'),
  alt: z
    .string()
    .optional()
    .describe('insert: what the picture shows, for readers who cannot see it.'),
  file: z
    .string()
    .optional()
    .describe(
      "A file of the World: its path, or a board tile's caption or file name (a file the writer added to the chat is a tile of the Uploads board). view, insert: or a picture of the book, such as assets/images/map.png.",
    ),
  board: z.string().optional().describe('The board, by name or id.'),
  name: z
    .string()
    .optional()
    .describe(
      "create_board, rename_board: its name. import: the file's name (default: the link's).",
    ),
  url: z
    .string()
    .optional()
    .describe(
      'import: a public https:// link to the file, such as a download link from another app.',
    ),
  data: z
    .string()
    .optional()
    .describe('import: or the file itself, in base64 (a data: URL works too).'),
  upload: z
    .string()
    .optional()
    .describe('import: or the id of an upload link the writer dropped the file on (files upload).'),
  main: z
    .boolean()
    .optional()
    .describe(
      "import: make it the entry's main image. Default: only when the entry has no file yet.",
    ),
  links: z
    .array(z.string())
    .optional()
    .describe('create_board, link_board: the entries it belongs to, by name.'),
  item: z.string().optional().describe('caption, remove_tile: the tile, by id or caption.'),
  caption: z.string().optional().describe('caption, add_to_board, import, insert: the caption.'),
})

const tileLine = (it: MediaBoard['items'][number]) =>
  `[${it.id}] ${it.caption || '(no caption)'} (${it.type}) ${it.file}`

export const media = tool({
  name: 'media',
  description:
    "World and Research media: list the boards and their tiles, or an entry's files; attach a file (one on a board, or one the writer added to the chat) to an entry, take it off, or make it the main image; make a board, rename it or link it to entries; add a file to a board, caption a tile or take it off. To bring in a file from outside Shiro (a picture made in another app, a photo the writer points to), import it from a public https:// link or as base64 data, for an entry (it is saved beside it and attached) or onto a board. Pictures (PNG, JPEG, GIF, WebP, AVIF), PDFs, recordings and clips, up to 50 MB; with a scene instead, the picture joins the book's pictures (PNG, JPEG or GIF) without being placed. view: see a picture of the World or the book (PNG, JPEG, GIF or WebP, up to 5 MB). insert: put a picture in a scene, before or after the paragraph of an exact quote, with alt text and a caption; it waits for the writer in Manual. Files are never deleted. Board changes ask the writer in Manual.",
  schema: mediaSchema,
  async run(i, ctx) {
    const b = ctx.book
    const w = b.world
    if (i.action === 'view') return viewPicture(i, ctx)
    if (i.action === 'insert') return insertPicture(i, ctx)
    if (i.action === 'import' && i.scene?.trim()) return importForScene(i, ctx)
    if (!w) return fail('This project has no World yet.')
    if (i.action === 'list') {
      if (i.entry) {
        const e = entryNamed(b, i.entry)
        if (!e) return fail(`No entry "${i.entry}".`)
        return ok(
          e.media.length
            ? e.media.map((m) => `${m === mainImage(e) ? 'main: ' : ''}${m}`).join('\n')
            : `${e.name} has no files.`,
          `Listed the files of ${e.name}`,
        )
      }
      const lines = w.boards.map(
        (x) =>
          `${x.name} [${x.id}]${x.map ? ' (map)' : ''}${x.links.length ? `, for ${x.links.join(', ')}` : ''}:\n${x.items.map((it) => `  ${tileLine(it)}`).join('\n') || '  (empty)'}`,
      )
      return ok(lines.join('\n') || 'There are no media boards yet.', 'Listed the media boards')
    }
    if (i.action === 'attach' || i.action === 'detach' || i.action === 'main') {
      const e = entryNamed(b, i.entry)
      if (!e) return fail(`No entry "${i.entry ?? ''}".`)
      if (isEntryLocked(e)) return fail(`${e.name} is locked.`)
      const path = e.media.find((m) => m === i.file) ?? (await worldFile(w, i.file))
      if (!path) return fail(`No file "${i.file ?? ''}" in the World. List the boards for files.`)
      const rest = e.media.filter((m) => m !== path)
      if (i.action === 'detach') {
        if (rest.length === e.media.length) return fail(`${path} is not one of ${e.name}'s files.`)
        const data = { ...e.data }
        if (rest.length) data.media = rest
        else delete data.media
        return changeEntry(ctx, e, data, e.body, `Took ${path} off ${e.name}.`)
      }
      const list =
        i.action === 'main'
          ? [path, ...rest]
          : e.media.includes(path)
            ? e.media
            : [...e.media, path]
      const data: Record<string, unknown> = { ...e.data, media: list }
      // Made the main image, it shows as one, even where the entry's images were only files.
      if (i.action === 'main' && data.image_view === 'none') delete data.image_view
      return changeEntry(
        ctx,
        e,
        data,
        e.body,
        i.action === 'main'
          ? `Made ${path} the main image of ${e.name}.`
          : `Attached ${path} to ${e.name}.`,
      )
    }
    if (i.action === 'import') {
      const e = i.entry?.trim() ? entryNamed(b, i.entry) : undefined
      if (i.entry?.trim() && !e) return fail(`No entry "${i.entry}".`)
      const board = e ? undefined : boardNamed(w, i.board)
      if (!e && !board)
        return fail(
          i.board?.trim()
            ? `No board "${i.board}". ${boardsLine(w)}`
            : 'Give the entry or the board the file is for.',
        )
      if (e && isEntryLocked(e)) return fail(`${e.name} is locked.`)
      if (!i.data?.trim() && !i.url?.trim() && !i.upload?.trim())
        return fail(
          'Give the file: a public https:// link (url), its bytes in base64 (data), or an upload id (upload).',
        )
      if (board) {
        const wait = askInManual(ctx, 'media', i, `Add a file to ${board.name}?`)
        if (wait) return wait
      }
      let got: ImportedFile
      try {
        if (i.data?.trim()) got = fromBase64(i.data, i.name)
        else if (i.upload?.trim()) {
          if (!ctx.takeUpload) return fail('Upload links are not available here.')
          const up = await ctx.takeUpload(i.upload.trim())
          if (!up) return fail('Nothing was dropped on that upload link yet. Ask the writer to.')
          got = named(up.data, i.name ?? up.name, 'file')
        } else if (!ctx.fetchFile)
          return fail(
            'This Shiro cannot reach links. Pass the file itself as base64 in data instead.',
          )
        else got = await ctx.fetchFile(i.url!.trim(), i.name)
      } catch (err) {
        return fail(`The file was not brought in. ${(err as Error).message}`)
      }
      if (board) {
        const next = await w.addToBoard(board.id, got.name, got.data)
        if (i.caption?.trim()) {
          next.items[next.items.length - 1]!.caption = i.caption.trim()
          await w.saveBoard(next)
        }
        b.hooks?.worldChanged?.()
        return ok(`Added ${got.name} to ${board.name}.`, `Added ${got.name} to ${board.name}`)
      }
      const path = await w.addFile(e!.folder, got.name, got.data)
      const asMain = i.main ?? !e!.media.length
      return changeEntry(
        ctx,
        e!,
        { ...e!.data, media: asMain ? [path, ...e!.media] : [...e!.media, path] },
        e!.body,
        asMain
          ? `Brought in ${path} as the main image of ${e!.name}.`
          : `Brought in ${path} and attached it to ${e!.name}.`,
      )
    }
    if (i.action === 'create_board') {
      const name = i.name?.trim()
      if (!name) return fail('Give the board’s name.')
      const links = (i.links ?? []).map((l) => entryNamed(b, l)?.name ?? l.trim()).filter(Boolean)
      const wait = askInManual(ctx, 'media', i, `Make a media board ${name}?`)
      if (wait) return wait
      const made = await w.createBoard(name, links)
      b.hooks?.worldChanged?.()
      return ok(`Made the board ${made.name} [${made.id}].`, `Made board ${made.name}`)
    }
    const board = boardNamed(w, i.board)
    if (!board) return fail(`No board "${i.board ?? ''}". ${boardsLine(w)}`)
    const save = async (next: MediaBoard, line: string) => {
      await w.saveBoard(next)
      b.hooks?.worldChanged?.()
      return ok(line, line)
    }
    if (i.action === 'rename_board') {
      const name = i.name?.trim()
      if (!name) return fail('Give the new name.')
      const wait = askInManual(ctx, 'media', i, `Rename the board ${board.name} to ${name}?`)
      return wait ?? save({ ...board, name }, `Renamed the board to ${name}.`)
    }
    if (i.action === 'link_board') {
      const links = (i.links ?? []).map((l) => entryNamed(b, l)?.name ?? l.trim()).filter(Boolean)
      const wait = askInManual(
        ctx,
        'media',
        i,
        `Link ${board.name} to ${links.join(', ') || 'no entry'}?`,
      )
      return (
        wait ??
        save({ ...board, links }, `${board.name} now belongs to ${links.join(', ') || 'no entry'}.`)
      )
    }
    if (i.action === 'add_to_board') {
      const path = await worldFile(w, i.file)
      if (!path) return fail(`No file "${i.file ?? ''}" in the World.`)
      const wait = askInManual(ctx, 'media', i, `Add ${path.split('/').pop()} to ${board.name}?`)
      if (wait) return wait
      const name = path.split('/').pop()!
      const next = await w.addToBoard(board.id, name, await w.fs.readBytes(path))
      if (i.caption?.trim()) {
        const last = next.items[next.items.length - 1]!
        last.caption = i.caption.trim()
        await w.saveBoard(next)
      }
      b.hooks?.worldChanged?.()
      return ok(`Added ${name} to ${board.name}.`, `Added ${name} to ${board.name}`)
    }
    const r = lower(i.item ?? '')
    const it =
      board.items.find((x) => x.id === i.item) ?? board.items.find((x) => lower(x.caption) === r)
    if (!it) return fail(`${board.name} has no tile "${i.item ?? ''}".`)
    if (i.action === 'caption') {
      const caption = i.caption?.trim() ?? ''
      const wait = askInManual(ctx, 'media', i, `Caption the tile “${clip(caption)}”?`)
      return (
        wait ??
        save(
          { ...board, items: board.items.map((x) => (x.id === it.id ? { ...x, caption } : x)) },
          `Captioned the tile ${caption}.`,
        )
      )
    }
    const wait = askInManual(ctx, 'media', i, `Take ${it.caption || it.file} off ${board.name}?`)
    return (
      wait ??
      save(
        { ...board, items: board.items.filter((x) => x.id !== it.id) },
        `Took ${it.caption || it.file} off ${board.name}; the file stays.`,
      )
    )
  },
})

// ---------------------------------------------------------------- pictures in the book

type MediaInput = z.infer<typeof mediaSchema>

/** The most a picture shown to an agent may weigh. */
export const VIEW_MAX_BYTES = 5 * 1024 * 1024
const VIEWABLE: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}

/** Files of entries kept from Shiro: not the agent's to see or place. */
function hiddenFiles(b: Book): Set<string> {
  const shown = new Set(visibleEntries(b, { pages: true }).map((e) => e.id))
  return new Set(
    (b.world?.list(undefined, { pages: true }) ?? [])
      .filter((e) => !shown.has(e.id))
      .flatMap((e) => e.media),
  )
}

/**
 * A picture by its path in the book (`assets/images/…`) or a file of the World, with the files
 * system it is on. Never a file of Shiro's own (`.shiro/`) nor one of an entry kept from Shiro.
 */
async function pictureAt(
  b: Book,
  ref: string | undefined,
): Promise<{ path: string; fs: Book['vault']['fs']; world: boolean } | null> {
  const r = (ref ?? '').trim().replace(/^\/+/, '')
  if (!r || r.split('/').some((p) => p === '..' || p.startsWith('.'))) return null
  if (hiddenFiles(b).has(r)) return null
  if (await b.vault.fs.exists(r).catch(() => false))
    return { path: r, fs: b.vault.fs, world: r.startsWith(`${b.world?.root ?? '\u0000'}/`) }
  const w = b.world
  if (!w) return null
  const p = await worldFile(w, r)
  return p && !hiddenFiles(b).has(p) ? { path: p, fs: w.fs, world: true } : null
}

async function viewPicture(i: MediaInput, ctx: ToolCtx): Promise<ToolResult> {
  const at = await pictureAt(ctx.book, i.file)
  if (!at) return fail(`No picture "${i.file ?? ''}". List the boards for World files.`)
  const data = await at.fs.readBytes(at.path)
  const ext = sniffExtension(data)
  const mime = ext ? VIEWABLE[ext] : undefined
  if (!mime) return fail(`${at.path} is not a picture Shiro can show: PNG, JPEG, GIF or WebP.`)
  if (data.length > VIEW_MAX_BYTES)
    return fail(`${at.path} is over ${VIEW_MAX_BYTES / 1024 / 1024} MB, too large to show.`)
  const label = at.path.split('/').pop()!
  const images = ctx.seeImage
    ? await ctx.seeImage(at.path, label)
    : [{ type: 'image' as const, mime, data: toBase64(data) }]
  const size = imageAspect(data)
  return {
    ...ok(
      `${at.path} (${mime}, ${Math.round(data.length / 1024)} KB${size ? `, ${size >= 1 ? 'landscape' : 'portrait'}` : ''}).`,
      `Viewed ${label}`,
    ),
    images,
  }
}

/** A file name for a picture of the book: its own name, lower case, without spaces. */
function pictureStem(name: string): string {
  const dot = name.lastIndexOf('.')
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return stem || 'image'
}

/**
 * Saves a picture to the book's `assets/images/`, as Write's Insert picture does, and returns its
 * path: the same bytes already there are used again. Only what every edition carries (PNG, JPEG,
 * GIF) goes in; null for anything else.
 */
async function saveBookPicture(
  fs: Book['vault']['fs'],
  name: string,
  data: Uint8Array,
): Promise<string | null> {
  const info = imageInfo(data)
  if (!info) return null
  await fs.mkdir(IMAGE_DIR)
  const stem = pictureStem(name)
  const ext = IMAGE_EXT[info.type]
  for (let n = 1; ; n++) {
    const path = `${IMAGE_DIR}/${stem}${n > 1 ? `-${n}` : ''}.${ext}`
    if (!(await fs.exists(path))) {
      await fs.writeBytes(path, data)
      return path
    }
    const have = await fs.readBytes(path).catch(() => new Uint8Array())
    if (have.length === data.length && have.every((x, k) => x === data[k])) return path
  }
}

const BOOK_KINDS = 'PNG, JPEG or GIF, which every edition carries'

/** A scene the agent may change: one it may see, not locked. */
function sceneFor(b: Book, ref: string | undefined): BinderNode | string {
  const n = ref?.trim() ? findScene(b, ref) : undefined
  if (!n || n.kind !== 'scene' || isHidden(b, n.id))
    return `No scene "${ref ?? ''}". Read the outline for ids.`
  if (isLocked(b, n.id)) return `${n.title} is locked. Only the writer can unlock it.`
  return n
}

/** media import with a scene: the file joins the book's pictures, not placed in the text. */
async function importForScene(i: MediaInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  const n = sceneFor(b, i.scene)
  if (typeof n === 'string') return fail(n)
  if (!i.data?.trim() && !i.url?.trim() && !i.upload?.trim())
    return fail(
      'Give the file: a public https:// link (url), its bytes in base64 (data), or an upload id (upload).',
    )
  const wait = askInManual(ctx, 'media', i, `Add a picture to the book for ${n.title}?`)
  if (wait) return wait
  let got: ImportedFile
  try {
    if (i.data?.trim()) got = fromBase64(i.data, i.name)
    else if (i.upload?.trim()) {
      if (!ctx.takeUpload) return fail('Upload links are not available here.')
      const up = await ctx.takeUpload(i.upload.trim())
      if (!up) return fail('Nothing was dropped on that upload link yet. Ask the writer to.')
      got = named(up.data, i.name ?? up.name, 'image')
    } else if (!ctx.fetchFile)
      return fail('This Shiro cannot reach links. Pass the file itself as base64 in data instead.')
    else got = await ctx.fetchFile(i.url!.trim(), i.name)
  } catch (err) {
    return fail(`The file was not brought in. ${(err as Error).message}`)
  }
  const path = await saveBookPicture(b.vault.fs, got.name, got.data)
  if (!path) return fail(`${got.name} is not a picture for the book. It takes ${BOOK_KINDS}.`)
  const line = `Brought in ${path} for ${n.title}`
  return ok(`${line}. Place it with media insert and this file.`, line)
}

/**
 * media insert: a picture block before or after the paragraph of an exact quote, as the editor
 * keeps it (`![alt](path "caption")`), through the change set, so Manual proposes it.
 */
async function insertPicture(i: MediaInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  const n = sceneFor(b, i.scene)
  if (typeof n === 'string') return fail(n)
  if (!i.anchor?.trim()) return fail('Give the anchor: an exact quote of the scene.')
  const at = await pictureAt(b, i.file)
  if (!at) return fail(`No picture "${i.file ?? ''}". List the boards for World files.`)
  const data = await at.fs.readBytes(at.path)
  if (!imageInfo(data)) return fail(`${at.path} cannot go in the book. It takes ${BOOK_KINDS}.`)
  await b.hooks?.flush?.(n.id)
  const body = await readFor(b, n.id)
  const hit = findOne(body, i.anchor)
  if (!hit.ok) return fail(hit.error)
  // A World file is copied into the book's pictures first, as Insert picture does: a file write.
  const inBook = at.fs === b.vault.fs && at.path.startsWith(`${IMAGE_DIR}/`)
  if (!inBook) {
    const wait = askInManual(ctx, 'media', i, `Put ${at.path.split('/').pop()} in ${n.title}?`)
    if (wait) return wait
  }
  const src = inBook ? at.path : await saveBookPicture(b.vault.fs, at.path.split('/').pop()!, data)
  if (!src) return fail(`${at.path} cannot go in the book. It takes ${BOOK_KINDS}.`)
  const md = imageMarkdown({
    src,
    alt: i.alt?.trim() ?? '',
    caption: i.caption?.trim() ?? '',
    width: 100,
    placement: 'inline',
  })
  const after = i.position !== 'before'
  let pos: number
  let text: string
  if (after) {
    const end = body.indexOf('\n\n', hit.match.to)
    pos = end < 0 ? body.trimEnd().length : end
    text = `\n\n${md}`
  } else {
    const start = body.lastIndexOf('\n\n', hit.match.from)
    pos = start < 0 ? 0 : start + 2
    text = `${md}\n\n`
  }
  const r = await addOp(ctx, {
    kind: 'insert',
    scene: n.id,
    title: n.title,
    before: body.slice(Math.max(0, pos - 80), pos),
    after: body.slice(pos, pos + 80),
    text,
    origin: 'assisted',
  })
  const what = `${src.split('/').pop()} ${after ? 'after' : 'before'} “${clip(i.anchor)}” in ${n.title}`
  const line = said(r, `Put ${what}.`, `Proposed: put ${what}.`)
  return r === 'refused' || r === 'stale' ? fail(line) : ok(line, line)
}

// ---------------------------------------------------------------- maps

// An array, not z.tuple: tuples become `items: [..]` in draft-7, which Claude rejects as draft 2020-12.
const point = z.array(z.number().min(0).max(1)).length(2)

const mapsSchema = z.object({
  action: z.enum([
    'read',
    'make',
    'scale',
    'inside',
    'pin',
    'unpin',
    'zone',
    'unzone',
    'route',
    'unroute',
    'distance',
  ]),
  board: z.string().optional().describe('The map: a media board, by name or id.'),
  image: z
    .string()
    .optional()
    .describe("make: the map's image, a tile of the board or a file of the World."),
  width: z.number().positive().optional().describe("scale: the image's width, in `unit`."),
  unit: z.string().optional().describe('scale: km, mi, leagues…'),
  entry: z.string().optional().describe('pin, unpin, zone, unzone, route, distance: the entry.'),
  to: z.string().optional().describe('route, unroute, distance: the entry at the other end.'),
  x: z.number().min(0).max(1).optional().describe('pin: across the image, 0 (left) to 1.'),
  y: z.number().min(0).max(1).optional().describe('pin: down the image, 0 (top) to 1.'),
  points: z
    .array(point)
    .optional()
    .describe('zone: its outline; route: the way, end to end. Each [x, y], 0 to 1.'),
  mode: z.string().optional().describe('route: how it is travelled (road, sea, river).'),
  from: z
    .string()
    .optional()
    .describe('pin, zone: the position it shows from (scene id or book:<n>).'),
  until: z.string().optional().describe('pin, zone: the position it shows until.'),
  parent: z
    .string()
    .optional()
    .describe('inside: the map this one is inside; `entry` names the pin on it. Empty: none.'),
})
type MapsInput = z.infer<typeof mapsSchema>

/** Width over height of a PNG, JPEG, GIF or WebP, from its header; null when unknown. */
export function imageAspect(d: Uint8Array): number | null {
  const u16 = (i: number, le = false) => (le ? d[i]! | (d[i + 1]! << 8) : (d[i]! << 8) | d[i + 1]!)
  const u32 = (i: number) =>
    ((d[i]! << 24) | (d[i + 1]! << 16) | (d[i + 2]! << 8) | d[i + 3]!) >>> 0
  let w = 0
  let h = 0
  if (d[0] === 0x89 && d[1] === 0x50) {
    w = u32(16)
    h = u32(20)
  } else if (d[0] === 0x47 && d[1] === 0x49) {
    w = u16(6, true)
    h = u16(8, true)
  } else if (d[0] === 0x52 && d[8] === 0x57 && d[12] === 0x56) {
    const kind = String.fromCharCode(d[12]!, d[13]!, d[14]!, d[15]!)
    if (kind === 'VP8X') {
      w = 1 + (d[24]! | (d[25]! << 8) | (d[26]! << 16))
      h = 1 + (d[27]! | (d[28]! << 8) | (d[29]! << 16))
    } else if (kind === 'VP8 ') {
      w = u16(26, true) & 0x3fff
      h = u16(28, true) & 0x3fff
    } else if (kind === 'VP8L') {
      const bits = d[21]! | (d[22]! << 8) | (d[23]! << 16) | (d[24]! << 24)
      w = (bits & 0x3fff) + 1
      h = ((bits >> 14) & 0x3fff) + 1
    }
  } else if (d[0] === 0xff && d[1] === 0xd8) {
    let i = 2
    while (i + 9 < d.length) {
      if (d[i] !== 0xff) return null
      const m = d[i + 1]!
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        h = u16(i + 5)
        w = u16(i + 7)
        break
      }
      i += 2 + u16(i + 2)
    }
  }
  return w > 0 && h > 0 ? h / w : null
}

const pct = (n: number) => `${Math.round(n * 100)}%`
const at = (p: MapPoint) => `(${pct(p[0])}, ${pct(p[1])})`

function mapText(b: Book, w: World, board: MediaBoard, m: MapBlock): string {
  const name = (id: string) => w.get(id)?.name ?? id
  const when = (x: { from?: string; until?: string }) =>
    x.from || x.until
      ? ` [${x.from ? `from ${x.from}` : ''}${x.from && x.until ? ' ' : ''}${x.until ? `until ${x.until}` : ''}]`
      : ''
  const unit = m.scale?.unit ?? ''
  const lang = langOf(b.vault.project.language)
  const parent = m.parent ? w.boards.find((x) => x.id === m.parent!.board) : undefined
  const parentPin = parent?.map?.pins.find((p) => p.id === m.parent!.pin)
  return [
    `${board.name} [${board.id}], image ${m.image}${m.scale ? `, ${m.scale.width} ${unit} across` : ', no scale'}${parent ? `, inside ${parent.name} at ${parentPin ? name(parentPin.entry) : '?'}` : ''}.`,
    'Positions are shares of the image: (0%, 0%) is the top left.',
    `Pins:\n${m.pins.map((p) => `  ${name(p.entry)} at ${at([p.x, p.y])}${when(p)}`).join('\n') || '  none'}`,
    `Zones:\n${m.zones.map((z) => `  ${name(z.entry)}: ${z.points.map(at).join(' ')}${when(z)}`).join('\n') || '  none'}`,
    `Routes:\n${
      m.routes
        .map((r) => {
          const len = routeLength(m, r)
          return `  ${name(r.ends[0])} to ${name(r.ends[1])}${r.mode ? ` by ${r.mode}` : ''}${len !== null ? `, ${formatDistance(len, unit, lang)}` : ''}`
        })
        .join('\n') || '  none'
    }`,
  ].join('\n')
}

function mapQuestion(i: MapsInput, board: string): string {
  switch (i.action) {
    case 'make':
      return `Make ${board} a map?`
    case 'scale':
      return `Set the scale of ${board} to ${i.width} ${i.unit ?? ''} across?`
    case 'inside':
      return i.parent ? `Put ${board} inside ${i.parent}?` : `Take ${board} out of its parent map?`
    case 'pin':
      return `Pin ${i.entry} on ${board}?`
    case 'zone':
      return `Draw the zone of ${i.entry} on ${board}?`
    case 'route':
      return `Draw a route from ${i.entry} to ${i.to} on ${board}?`
    default:
      return `Change ${board}: ${i.action} ${i.entry ?? ''}?`
  }
}

export const maps = tool({
  name: 'maps',
  description:
    'World maps: a media board whose image is a map, with pins, zones and routes for entries. Read a map; make a board a map from one of its images; set its scale; put it inside a pin of another map; pin an entry (or move its pin), draw its zone or a route between two entries (by road, sea…), each with a position it shows from or until; take them off; or measure the distance and travel time between two pinned entries. Positions are shares of the image, 0 to 1 from the top left. Changes ask the writer in Manual.',
  schema: mapsSchema,
  async run(i, ctx) {
    const b = ctx.book
    const w = b.world
    if (!w) return fail('This project has no World yet.')
    if (i.action === 'distance') {
      const a = entryNamed(b, i.entry)
      const z2 = entryNamed(b, i.to)
      if (!a || !z2) return fail(`No entry "${!a ? i.entry : i.to}".`)
      const own = readTravel(b.vault.project.travel)
      const speeds = Object.keys(own).length ? own : readTravel(b.vault.series?.travel)
      const leg = travelBetween(w.boards, a.id, z2.id, speeds)
      if (leg)
        return ok(
          `${a.name} to ${z2.name}: ${formatDistance(leg.distance, leg.unit)} ${leg.by === 'route' ? `by ${leg.modes.join(', ') || 'route'}` : 'as the crow flies'}, ${Math.round(leg.days * 10) / 10} days.`,
          `Measured ${a.name} to ${z2.name}`,
        )
      for (const board of w.boards) {
        const m = board.map
        const p = m?.pins.find((x) => x.entry === a.id)
        const q = m?.pins.find((x) => x.entry === z2.id)
        if (!m || !p || !q) continue
        const d = mapDistance(m, [p.x, p.y], [q.x, q.y])
        if (d === null) return fail(`${board.name} has no scale yet.`)
        return ok(
          `${a.name} to ${z2.name}: ${formatDistance(d, m.scale!.unit)} as the crow flies. No travel speeds are set (Publish › Story time), so no time.`,
          `Measured ${a.name} to ${z2.name}`,
        )
      }
      return fail(`No map has both ${a.name} and ${z2.name} pinned.`)
    }
    const board = boardNamed(w, i.board)
    if (!board) return fail(`No board "${i.board ?? ''}". ${boardsLine(w)}`)
    if (i.action === 'read') {
      if (!board.map)
        return fail(`${board.name} is no map yet. Make it one from one of its images.`)
      return ok(mapText(b, w, board, board.map), `Read the map ${board.name}`)
    }
    let m: MapBlock
    if (i.action === 'make') {
      const image = i.image?.trim()
        ? (board.items.find((x) => lower(x.caption) === lower(i.image!) || x.id === i.image)
            ?.file ?? (await worldFile(w, i.image)))
        : board.items.find((x) => x.type === 'image')?.file
      if (!image) return fail(`No image "${i.image ?? ''}" on ${board.name}.`)
      const aspect =
        imageAspect(await w.fs.readBytes(image).catch(() => new Uint8Array())) ?? undefined
      m = board.map ? { ...board.map, image, ...(aspect ? { aspect } : {}) } : newMap(image, aspect)
    } else {
      if (!board.map) return fail(`${board.name} is no map yet. Make it one first.`)
      m = structuredClone(board.map)
    }
    const entry = entryNamed(b, i.entry)
    const times = { ...(i.from ? { from: i.from } : {}), ...(i.until ? { until: i.until } : {}) }
    switch (i.action) {
      case 'scale':
        if (!i.width || !i.unit?.trim()) return fail('Give the width and the unit.')
        m.scale = { width: i.width, unit: i.unit.trim() }
        break
      case 'inside': {
        if (!i.parent?.trim()) {
          delete m.parent
          break
        }
        const parent = boardNamed(w, i.parent)
        if (!parent?.map || parent.id === board.id) return fail(`No other map "${i.parent}".`)
        const pin = parent.map.pins.find((p) => p.entry === entry?.id)
        if (!pin) return fail(`Give the entry pinned on ${parent.name} that this map opens from.`)
        m.parent = { board: parent.id, pin: pin.id }
        break
      }
      case 'pin': {
        if (!entry) return fail(`No entry "${i.entry ?? ''}".`)
        if (i.x === undefined || i.y === undefined) return fail('Give x and y, 0 to 1.')
        const old = m.pins.find((p) => p.entry === entry.id)
        if (old) Object.assign(old, { x: i.x, y: i.y }, times)
        else m.pins.push({ id: newId(), entry: entry.id, x: i.x, y: i.y, ...times })
        break
      }
      case 'zone': {
        if (!entry) return fail(`No entry "${i.entry ?? ''}".`)
        if ((i.points?.length ?? 0) < 3) return fail('A zone needs at least three points.')
        m.zones = m.zones.filter((z2) => z2.entry !== entry.id)
        m.zones.push({ id: newId(), entry: entry.id, points: i.points as MapPoint[], ...times })
        break
      }
      case 'route': {
        const other = entryNamed(b, i.to)
        if (!entry || !other) return fail(`No entry "${!entry ? i.entry : i.to}".`)
        const pa = m.pins.find((p) => p.entry === entry.id)
        const pb = m.pins.find((p) => p.entry === other.id)
        if (!pa || !pb) return fail(`Pin ${!pa ? entry.name : other.name} on ${board.name} first.`)
        const via = (i.points ?? []) as MapPoint[]
        const points: MapPoint[] = [[pa.x, pa.y], ...via, [pb.x, pb.y]]
        m.routes.push({
          id: newId(),
          ends: [entry.id, other.id],
          points,
          ...(i.mode?.trim() ? { mode: i.mode.trim() } : {}),
        })
        break
      }
      case 'unpin':
      case 'unzone':
      case 'unroute': {
        if (!entry) return fail(`No entry "${i.entry ?? ''}".`)
        const before = m.pins.length + m.zones.length + m.routes.length
        if (i.action === 'unpin') m.pins = m.pins.filter((p) => p.entry !== entry.id)
        if (i.action === 'unzone') m.zones = m.zones.filter((z2) => z2.entry !== entry.id)
        if (i.action === 'unroute') {
          const other = entryNamed(b, i.to)
          m.routes = m.routes.filter(
            (r) => !(r.ends.includes(entry.id) && (!other || r.ends.includes(other.id))),
          )
        }
        if (m.pins.length + m.zones.length + m.routes.length === before)
          return fail(`Nothing of ${entry.name} to take off ${board.name}.`)
        break
      }
    }
    const wait = askInManual(ctx, 'maps', i, mapQuestion(i, board.name))
    if (wait) return wait
    await w.saveBoard({ ...board, map: m })
    b.hooks?.worldChanged?.()
    const line = `${i.action === 'make' ? 'Made' : 'Changed'} the map ${board.name}${entry ? ` (${entry.name})` : ''}.`
    return ok(`${line}\n${mapText(b, w, board, m)}`, line)
  },
})

// ---------------------------------------------------------------- style sheet

const STYLE_KINDS = [
  'invented',
  'spelling',
  'capitals',
  'fixed',
] as const satisfies readonly StyleKind[]

export const styleSheet = tool({
  name: 'style_sheet',
  description:
    "The World's style sheet: invented words, preferred spellings, capitals, and names that must never change, which Shiro and the spellchecker follow. Read it, add or change a word, or take one off. Changes ask the writer in Manual.",
  schema: z.object({
    action: z.enum(['read', 'add', 'remove']),
    word: z.string().optional(),
    kind: z
      .enum(STYLE_KINDS)
      .optional()
      .describe('add: invented (default), spelling, capitals, fixed.'),
    note: z.string().optional().describe('add: a note, such as the spelling to avoid.'),
  }),
  async run(i, ctx) {
    const w = ctx.book.world
    if (!w) return fail('This project has no World yet.')
    if (i.action === 'read')
      return ok(
        w.style.map((r) => `${r.word} (${r.kind})${r.note ? `: ${r.note}` : ''}`).join('\n') ||
          'The style sheet is empty.',
        'Read the style sheet',
      )
    const word = i.word?.trim()
    if (!word) return fail('Give the word.')
    const rest = w.style.filter((r) => r.word !== word)
    if (i.action === 'remove' && rest.length === w.style.length)
      return fail(`${word} is not on the style sheet.`)
    const wait = askInManual(
      ctx,
      'style_sheet',
      i,
      i.action === 'add' ? `Add ${word} to the style sheet?` : `Take ${word} off the style sheet?`,
    )
    if (wait) return wait
    const next: StyleRule[] =
      i.action === 'add'
        ? [
            ...rest,
            {
              word,
              kind: i.kind ?? 'invented',
              ...(i.note?.trim() ? { note: i.note.trim() } : {}),
            },
          ]
        : rest
    await w.saveStyle(next)
    ctx.book.hooks?.worldChanged?.()
    const line =
      i.action === 'add' ? `Added ${word} to the style sheet.` : `Took ${word} off the style sheet.`
    return ok(line, line)
  },
})

// ---------------------------------------------------------------- invented languages

const lexWord = z.object({
  word: z.string().describe('As the book spells it.'),
  pos: z
    .string()
    .optional()
    .describe(
      'Part of speech: noun, verb, adjective, adverb, pronoun, preposition, conjunction, particle, interjection, number, name, phrase, or another.',
    ),
  meaning: z.string().optional().describe('What it means, one line; first sense first.'),
  say: z.string().optional().describe('Pronunciation: IPA, a respelling, or both.'),
  note: z.string().optional().describe('Etymology, register or usage.'),
  loan: z
    .boolean()
    .optional()
    .describe("Also used in the book's own prose; the spellchecker then accepts it everywhere."),
})

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** The language named, or the only one when there is one. */
function languageNamed(b: Book, ref: string | undefined): Entry | undefined {
  const all = visibleEntries(b).filter((e) => e.kind === 'language')
  if (!ref?.trim()) return all.length === 1 ? all[0] : undefined
  const r = lower(ref)
  return (
    entryNamed(b, ref) ??
    all.find((e) => languageCode(e) === r) ??
    all.find((e) => lower(e.name).startsWith(r))
  )
}

export const language = tool({
  name: 'language',
  description:
    'The World\'s invented languages, as the writer edits them on a Language entry: read one (its code, lexicon of words with part of speech, meaning and pronunciation, sample texts with their word-by-word gloss, and grammar notes), search its lexicon, add or change words, take words off, add or remove a sample text. To write in a language, read it first and use its words and grammar; mark the passage as <span lang="<code>">…</span> so it is checked against the lexicon. A word you invent goes in with coined: true, and the writer is always asked about it. Create a language with entries (kind language); its grammar is the entry\'s notes, changed with entries update. Changes are proposals in Manual.',
  schema: z.object({
    action: z.enum(['list', 'read', 'add_words', 'remove_words', 'add_sample', 'remove_sample']),
    language: z
      .string()
      .optional()
      .describe(
        'The language: its name, an alias, its id or its code. Optional when there is one.',
      ),
    search: z
      .string()
      .optional()
      .describe('read: only words whose spelling or meaning holds this.'),
    words: z
      .array(lexWord)
      .optional()
      .describe('add_words: the words; one spelled like a word already there changes it.'),
    coined: z
      .boolean()
      .optional()
      .describe('add_words: true when you invented these words. The writer is always asked.'),
    remove: z.array(z.string()).optional().describe('remove_words: the words to take off.'),
    sample: z
      .object({
        text: z.string().describe('The text in the language.'),
        translation: z.string().optional(),
        gloss: z
          .string()
          .optional()
          .describe("Only to override the lexicon's: one gloss per word, separated by spaces."),
      })
      .optional()
      .describe('add_sample.'),
    sample_number: z.number().int().optional().describe('remove_sample: the sample, from 1.'),
  }),
  async run(i, ctx) {
    const b = ctx.book
    if (!b.world) return fail('This project has no World yet.')
    if (i.action === 'list') {
      const all = visibleEntries(b).filter((e) => e.kind === 'language')
      return ok(
        all.length
          ? all
              .map(
                (e) =>
                  `${e.name} (code ${languageCode(e)}): ${plural(readLexicon(e.data).length, 'word')}, ${plural(readSamples(e.data).length, 'sample')}`,
              )
              .join('\n')
          : 'No invented languages yet. Create one with entries (action create, kind language).',
        'Listed the languages',
      )
    }
    const e = languageNamed(b, i.language)
    if (!e)
      return fail(
        i.language
          ? `No language "${i.language}". List the languages for their names.`
          : 'Name the language: this World has several, or none.',
      )
    if (i.action === 'read') return ok(languageText(e, i.search), `Read ${e.name}`)
    if (isEntryLocked(e)) return fail(`${e.name} is locked.`)
    const lexicon = readLexicon(e.data)
    const samples = readSamples(e.data)
    const write = (patch: Record<string, unknown>, done: string) =>
      changeEntry(ctx, e, { ...e.data, ...patch }, e.body, done)
    switch (i.action) {
      case 'add_words': {
        const words = (i.words ?? [])
          .filter((w) => w.word.trim())
          .map((w) => cleanWord(w as LexWord))
        if (!words.length) return fail('Give the words to add.')
        const list = words.map((w) => `${w.word}${w.meaning ? ` (${w.meaning})` : ''}`).join(', ')
        // Words Shiro made up are the writer's to accept: in Auto they ask first; in Manual the
        // change is a proposal anyway.
        if (i.coined && ctx.mode !== 'manual') {
          const wait = asks(
            ctx,
            'language',
            i,
            `Add ${words.length === 1 ? 'a new word' : `${words.length} new words`} to ${e.name}: ${list}?`,
          )
          if (wait) return wait
        }
        return write(
          { lexicon: sortLexicon(mergeWords(lexicon, words)) },
          `Added to ${e.name}: ${clip(list)}.`,
        )
      }
      case 'remove_words': {
        const keys = new Set((i.remove ?? []).map(wordKey))
        const next = lexicon.filter((w) => !keys.has(wordKey(w.word)))
        if (next.length === lexicon.length) return fail(`None of these words is in ${e.name}.`)
        return write(
          { lexicon: next.length ? next : undefined },
          `Took ${lexicon.length - next.length} word${lexicon.length - next.length === 1 ? '' : 's'} off ${e.name}.`,
        )
      }
      case 'add_sample': {
        const text = i.sample?.text.trim()
        if (!text) return fail('Give the sample text.')
        const s: LangSample = { text }
        if (i.sample?.translation?.trim()) s.translation = i.sample.translation.trim()
        if (i.sample?.gloss?.trim()) s.gloss = i.sample.gloss.trim()
        return write({ samples: [...samples, s] }, `Added a sample to ${e.name}: ${clip(text)}`)
      }
      case 'remove_sample': {
        const n = i.sample_number ?? 0
        if (n < 1 || n > samples.length)
          return fail(`${e.name} has ${samples.length} samples, numbered from 1.`)
        const next = samples.filter((_, j) => j !== n - 1)
        return write(
          { samples: next.length ? next : undefined },
          `Removed sample ${n} from ${e.name}.`,
        )
      }
    }
  },
})

// ---------------------------------------------------------------- images

export const image = tool({
  name: 'image',
  description:
    "Create an image with the writer's image model, as Create with Shiro does by hand: an entry's main image (a portrait for a character, from its fields unless you give the prompt), or a tile on a media board. It spends the writer's credits or key, so it always asks the writer first.",
  schema: z.object({
    entry: z.string().optional().describe('The entry the image is for; it becomes its main image.'),
    board: z.string().optional().describe('Or a media board to add it to.'),
    prompt: z.string().optional().describe("What to show. Default: from the entry's fields."),
    style: z
      .enum(Object.keys(IMAGE_STYLES) as [ImageStyle, ...ImageStyle[]])
      .optional()
      .describe('photo (default), painted, ink, watercolour.'),
    keep_face: z
      .boolean()
      .optional()
      .describe("Keep the face of the entry's main image, with a model that takes a reference."),
  }),
  async run(i, ctx) {
    const b = ctx.book
    const w = b.world
    if (!w) return fail('This project has no World yet.')
    if (!ctx.images) return fail('Images are made in Shiro itself; this client cannot make them.')
    const e = entryNamed(b, i.entry)
    const board = e ? undefined : boardNamed(w, i.board)
    if (!e && !board) return fail('Give the entry or the board the image is for.')
    if (e && isEntryLocked(e)) return fail(`${e.name} is locked.`)
    const model = ctx.images.model()
    if (!model)
      return fail(
        'No image model is set up. The writer adds a key in Settings › Keys, or uses Shiro Cloud.',
      )
    const prompt =
      `${(i.prompt ?? (e ? entryPrompt(e) : '')).trim()} ${IMAGE_STYLES[i.style ?? 'photo']}`.trim()
    if (!prompt) return fail('Say what the image shows.')
    const wait = asks(
      ctx,
      'image',
      i,
      `Create an image for ${e?.name ?? board!.name} with ${model}? “${clip(prompt)}”`,
    )
    if (wait) return wait
    const reference = i.keep_face && e ? mainImage(e) : undefined
    const made = await ctx.images.generate(prompt, reference)
    const what = e?.kind === 'character' ? 'portrait' : 'image'
    if (board) {
      const next = await w.addToBoard(board.id, `${board.name} image.${made.ext}`, made.data)
      const tile = next.items[next.items.length - 1]!
      await w.fs.write(
        sidecarPath(tile.file),
        `${JSON.stringify({ generated: { ...made.made, at: new Date().toISOString() } }, null, 2)}\n`,
      )
      b.hooks?.worldChanged?.()
      return ok(`Added an image to ${board.name}.`, `Created an image on ${board.name}`)
    }
    const path = await w.addFile(e!.folder, `${e!.name} ${what}.${made.ext}`, made.data)
    await w.fs.write(
      sidecarPath(path),
      `${JSON.stringify({ generated: { ...made.made, at: new Date().toISOString() } }, null, 2)}\n`,
    )
    const data: Record<string, unknown> = { ...e!.data, media: [path, ...e!.media] }
    if (data.image_view === 'none') delete data.image_view
    return changeEntry(ctx, e!, data, e!.body, `Made a new ${what} the main image of ${e!.name}.`)
  },
})

export const WORLD_TOOLS = [entries, folders, media, maps, styleSheet, language, image] as const
