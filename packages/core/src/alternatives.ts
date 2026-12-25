import { merge3 } from './diff'
import { parseFile, serializeFile } from './vault/frontmatter'
import { join } from './vault/fs'
import { newId } from './vault/ids'
import type { Vault } from './vault/vault'
import { countWords } from './vault/words'

/**
 * Scene alternatives (docs/alternatives/README.md): several named takes of one scene, all live.
 * One is in the book: its text is the scene file's, so compile, counts, search, World mentions,
 * exports and other apps see only it. The others are parked in `.shiro/alternatives/<scene>/`,
 * one Markdown file each (a ULID name, so co-authors adding alternatives at once never write over
 * each other), with its name, note, origin and its own POV and synopsis in front matter. The
 * in-book alternative has a file too, holding only its name and note.
 *
 * The scene's front matter names the one in the book (`alternative: Mara's POV`) while it has
 * others. Shiro writes that key and never switches because of it.
 *
 * Every change is one entry in the project's history, undone by reversing the action itself
 * (switching back, removing what was made, restoring what was removed), never by merging text.
 */
export const ALTERNATIVES_DIR = '.shiro/alternatives'
// As in authorship.ts and revisions.ts, which this module cannot import: the vault imports it.
const AUTHORSHIP_DIR = '.shiro/authorship'
const REVISIONS_DIR = '.shiro/revisions'
/** The scene front matter key that names the alternative in the book. */
export const ALTERNATIVE_KEY = 'alternative'
/** Front matter each alternative keeps for itself; everything else belongs to the scene. */
export const ALTERNATIVE_FIELDS = ['pov', 'synopsis'] as const
export type AlternativeField = (typeof ALTERNATIVE_FIELDS)[number]
/** At most this many per scene, so the list stays one a writer can hold in mind. */
export const ALTERNATIVES_LIMIT = 9

/** How an alternative came about. */
export type AlternativeOrigin =
  /** The scene's text when the first alternative was made. */
  | 'typed'
  /** A copy of another alternative. */
  | 'copied'
  | 'empty'
  /** A variant of Shiro's, kept (the Write bar's Keep as alternative). */
  | 'shiro'
  /** An outside agent's take, over MCP. */
  | 'agent'
  | 'plugin'
  | 'imported'

export interface Alternative {
  /** Stable, sortable by creation time. */
  id: string
  scene: string
  name: string
  note?: string
  origin: AlternativeOrigin
  /** Who made it: an agent's or a co-author's name. */
  by?: string
  /** ISO time it was made. */
  at: string
  pov?: unknown
  synopsis?: unknown
  /** The one whose text is the scene's. */
  inBook: boolean
  words: number
  /** Its file in ALTERNATIVES_DIR. */
  path: string
}

export type AlternativeAction =
  | 'create'
  | 'update'
  | 'use'
  | 'delete'
  | 'settle'
  /** An undone delete or settle putting alternatives back. */
  | 'restore'

/**
 * Everything an alternative action changes, recorded before and after it in the history: the
 * scene's text and the front matter alternatives carry, which one is in the book, and the
 * alternatives' files as text.
 */
export interface AlternativesState {
  book: string | null
  text: string
  meta: Record<string, unknown>
  files: Record<string, string>
}

const sceneKey = (scene: string) => encodeURIComponent(scene)
export const alternativesDir = (scene: string) => join(ALTERNATIVES_DIR, sceneKey(scene))
const fileOf = (scene: string, id: string) => join(alternativesDir(scene), `${id}.md`)
/** A parked alternative's authorship record and revision colours, moved in and out with its text. */
const sideAuthorship = (scene: string, id: string) =>
  join(alternativesDir(scene), `${id}.authorship`)
const sideRevisions = (scene: string, id: string) =>
  join(alternativesDir(scene), `${id}.revisions.json`)
const sceneAuthorship = (scene: string) => join(AUTHORSHIP_DIR, scene.replace(/[^\w-]/g, '_'))
const sceneRevisions = (scene: string) =>
  join(REVISIONS_DIR, `${scene.replace(/[\\/]/g, '_')}.json`)

const ORIGINS: readonly AlternativeOrigin[] = [
  'typed',
  'copied',
  'empty',
  'shiro',
  'agent',
  'plugin',
  'imported',
]

function fromFile(scene: string, id: string, text: string, sceneBody: string): Alternative {
  const { data, body } = parseFile(text)
  const inBook = data.book === true
  const origin = ORIGINS.includes(data.origin as AlternativeOrigin)
    ? (data.origin as AlternativeOrigin)
    : 'typed'
  return {
    id,
    scene,
    name: typeof data.name === 'string' && data.name.trim() ? data.name : id,
    ...(typeof data.note === 'string' && data.note ? { note: data.note } : {}),
    origin,
    ...(typeof data.by === 'string' && data.by ? { by: data.by } : {}),
    at: typeof data.at === 'string' ? data.at : new Date(0).toISOString(),
    ...(data.pov !== undefined ? { pov: data.pov } : {}),
    ...(data.synopsis !== undefined ? { synopsis: data.synopsis } : {}),
    inBook,
    words: countWords(inBook ? sceneBody : body),
    path: fileOf(scene, id),
  }
}

function toFile(a: Omit<Alternative, 'words' | 'path' | 'scene'>, body: string): string {
  const data: Record<string, unknown> = {
    name: a.name,
    ...(a.note ? { note: a.note } : {}),
    origin: a.origin,
    ...(a.by ? { by: a.by } : {}),
    at: a.at,
    ...(a.inBook ? { book: true } : {}),
  }
  // The in-book one's POV and synopsis are the scene's own; only parked ones keep theirs.
  if (!a.inBook) {
    if (a.pov !== undefined) data.pov = a.pov
    if (a.synopsis !== undefined) data.synopsis = a.synopsis
  }
  return serializeFile(data, a.inBook ? '' : body)
}

// ---------------------------------------------------------------- reading

async function readFiles(vault: Vault, scene: string): Promise<Record<string, string>> {
  const dir = alternativesDir(scene)
  const out: Record<string, string> = {}
  for (const e of await vault.fs.list(dir).catch(() => [])) {
    if (e.kind !== 'file' || !e.name.endsWith('.md')) continue
    try {
      out[e.name.slice(0, -3)] = await vault.fs.read(join(dir, e.name))
    } catch {
      // A file that cannot be read is left alone, and not listed.
    }
  }
  return out
}

/** A scene's alternatives, oldest first. Empty when it has none. */
export async function listAlternatives(vault: Vault, scene: string): Promise<Alternative[]> {
  const files = await readFiles(vault, scene)
  const ids = Object.keys(files).sort()
  if (!ids.length) return []
  const body = vault.node(scene) ? (await vault.readScene(scene)).body : ''
  const list = ids.map((id) => fromFile(scene, id, files[id]!, body))
  // Exactly one is in the book: if none says so (a file lost or changed elsewhere), the first.
  if (!list.some((a) => a.inBook)) list[0] = { ...list[0]!, inBook: true, words: countWords(body) }
  else {
    let seen = false
    for (const a of list) {
      if (a.inBook && seen) a.inBook = false
      else if (a.inBook) seen = true
    }
  }
  return list
}

/** Scenes that have alternatives, by id. */
export async function scenesWithAlternatives(vault: Vault): Promise<string[]> {
  const out: string[] = []
  for (const e of await vault.fs.list(ALTERNATIVES_DIR).catch(() => [])) {
    if (e.kind !== 'dir') continue
    const id = decodeURIComponent(e.name)
    if (!vault.node(id)) continue
    const files = await vault.fs.list(join(ALTERNATIVES_DIR, e.name)).catch(() => [])
    if (files.filter((f) => f.kind === 'file' && f.name.endsWith('.md')).length > 1) out.push(id)
  }
  return out
}

/**
 * For a compile that prefers alternatives by a name (any case): each scene's alternative of that
 * name that is not in the book, its text by scene id. Scenes without one keep their own.
 */
export async function preferredTexts(vault: Vault, name: string): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const want = name.trim().toLowerCase()
  if (!want) return out
  for (const id of await scenesWithAlternatives(vault)) {
    const a = (await listAlternatives(vault, id)).find((x) => x.name.trim().toLowerCase() === want)
    if (a && !a.inBook) out.set(id, parseFile(await vault.fs.read(a.path)).body)
  }
  return out
}

/** The names the project's alternatives go by, with how many scenes have each, most first. */
export async function alternativeNames(vault: Vault): Promise<{ name: string; scenes: number }[]> {
  const count = new Map<string, { name: string; scenes: number }>()
  for (const id of await scenesWithAlternatives(vault))
    for (const a of await listAlternatives(vault, id)) {
      const k = a.name.trim().toLowerCase()
      const c = count.get(k) ?? { name: a.name, scenes: 0 }
      c.scenes++
      count.set(k, c)
    }
  return [...count.values()].sort((a, b) => b.scenes - a.scenes || a.name.localeCompare(b.name))
}

/** An alternative by id or name (any case); with no ref, the one in the book. */
export function findAlternative(list: Alternative[], ref?: string | null): Alternative | undefined {
  if (!ref) return list.find((a) => a.inBook)
  const r = ref.trim().toLowerCase()
  return list.find((a) => a.id === ref) ?? list.find((a) => a.name.trim().toLowerCase() === r)
}

/** An alternative's text: the scene's for the one in the book. */
export async function readAlternative(vault: Vault, scene: string, ref: string): Promise<string> {
  const list = await listAlternatives(vault, scene)
  const a = findAlternative(list, ref)
  if (!a) throw new Error(`No alternative "${ref}"`)
  if (a.inBook) return (await vault.readScene(scene)).body
  return parseFile(await vault.fs.read(a.path)).body
}

/** The state an action changes (see AlternativesState). */
export async function alternativesState(vault: Vault, scene: string): Promise<AlternativesState> {
  const doc = await vault.readScene(scene)
  const files = await readFiles(vault, scene)
  const list = await listAlternatives(vault, scene)
  const meta: Record<string, unknown> = {}
  for (const k of [ALTERNATIVE_KEY, ...ALTERNATIVE_FIELDS])
    if (doc.data[k] !== undefined) meta[k] = doc.data[k]
  return { book: list.find((a) => a.inBook)?.id ?? null, text: doc.body, meta, files }
}

// ---------------------------------------------------------------- changing

interface Info {
  action: AlternativeAction
  name: string
}

/** Runs one action as one history entry (joining a batch under way, as a change set's). */
async function act<T>(vault: Vault, scene: string, info: Info, fn: () => Promise<T>): Promise<T> {
  return vault.history.batch(
    { what: 'alternative', label: info.name, detail: info.action },
    async () => {
      const before = vault.history.enabled ? await alternativesState(vault, scene) : null
      const out = await fn()
      if (before) {
        const after = await alternativesState(vault, scene)
        const n = vault.node(scene)
        if (n) await vault.history.alternative(n, info.action, info.name, before, after)
      }
      return out
    },
  )
}

/** Gives a scene added from outside its id first, so its alternatives never lose it. */
async function sceneId(vault: Vault, scene: string): Promise<string> {
  const n = vault.node(scene)
  if (!n || n.kind === 'folder') throw new Error(`No scene ${scene}`)
  if (!n.id.startsWith('path:')) return n.id
  return (
    await vault.saveScene(
      n.id,
      (await vault.readScene(n.id)).body,
      {},
      {
        record: false,
        history: false,
      },
    )
  ).id
}

async function writeAlt(vault: Vault, a: Alternative, body: string) {
  await vault.fs.mkdir(alternativesDir(a.scene))
  await vault.fs.write(a.path, toFile(a, body))
}

/** Writes the scene's text and front matter as an alternative action leaves them. */
async function writeScene(
  vault: Vault,
  scene: string,
  body: string | null,
  patch: Record<string, unknown>,
) {
  const doc = await vault.readScene(scene)
  const text = body ?? doc.body
  const changes = Object.entries(patch).some(
    ([k, v]) => JSON.stringify(doc.data[k]) !== JSON.stringify(v),
  )
  if (text === doc.body && !changes) return
  // Not today's writing, and not a text change of its own in the history: the action is.
  await vault.saveScene(scene, text, patch, { record: false, history: false })
}

async function moveIfThere(vault: Vault, from: string, to: string) {
  if (!(await vault.fs.exists(from))) return
  if (await vault.fs.exists(to)) await vault.fs.remove(to)
  await vault.fs.rename(from, to)
}

/** Parks the scene's authorship and revision records with `out`, and brings `into`'s in. */
async function swapRecords(vault: Vault, scene: string, out: string, into: string) {
  const tmpA = join(alternativesDir(scene), `${into}.authorship.in`)
  const tmpR = join(alternativesDir(scene), `${into}.revisions.in`)
  await moveIfThere(vault, sideAuthorship(scene, into), tmpA)
  await moveIfThere(vault, sideRevisions(scene, into), tmpR)
  await moveIfThere(vault, sceneAuthorship(scene), sideAuthorship(scene, out))
  await moveIfThere(vault, sceneRevisions(scene), sideRevisions(scene, out))
  await moveIfThere(vault, tmpA, sceneAuthorship(scene))
  await moveIfThere(vault, tmpR, sceneRevisions(scene))
}

async function removeSidecars(vault: Vault, scene: string, id: string) {
  for (const p of [sideAuthorship(scene, id), sideRevisions(scene, id)])
    if (await vault.fs.exists(p)) await vault.fs.remove(p)
}

/** When only the one in the book is left, the scene goes back to a single text. */
async function collapseIfAlone(vault: Vault, scene: string) {
  const list = await listAlternatives(vault, scene)
  if (list.length > 1) return
  if (await vault.fs.exists(alternativesDir(scene))) await vault.fs.remove(alternativesDir(scene))
  await writeScene(vault, scene, null, { [ALTERNATIVE_KEY]: undefined })
}

export interface CreateAlternativeOptions {
  name: string
  note?: string
  /** `current` (the text in the book, the default), `empty`, or an alternative's id or name. */
  from?: string
  /** The whole text, instead of `from`: an agent's or Shiro's own take. */
  text?: string
  origin?: AlternativeOrigin
  by?: string
  pov?: unknown
  synopsis?: unknown
  /** The name for the scene's current text when this is its first alternative ("Original"). */
  currentName?: string
}

/**
 * Adds an alternative, not in the book. A scene's first one also makes one for its current text,
 * named `currentName`, which stays in the book. Returns the new one.
 */
export async function createAlternative(
  vault: Vault,
  ref: string,
  opts: CreateAlternativeOptions,
): Promise<Alternative> {
  const scene = await sceneId(vault, ref)
  const name = opts.name.trim()
  if (!name) throw new Error('An alternative needs a name')
  return act(vault, scene, { action: 'create', name }, async () => {
    let list = await listAlternatives(vault, scene)
    if (list.length >= ALTERNATIVES_LIMIT)
      throw new Error(`A scene keeps at most ${ALTERNATIVES_LIMIT} alternatives`)
    if (findAlternative(list, name)) throw new Error(`There is already an alternative "${name}"`)
    const doc = await vault.readScene(scene)
    const now = new Date()
    if (!list.length) {
      const id = newId(now.getTime() - 1)
      const current: Alternative = {
        id,
        scene,
        name: opts.currentName?.trim() || 'Original',
        origin: 'typed',
        at: now.toISOString(),
        inBook: true,
        words: countWords(doc.body),
        path: fileOf(scene, id),
      }
      if (current.name.toLowerCase() === name.toLowerCase()) current.name = `${current.name} 1`
      await writeAlt(vault, current, '')
      list = [current]
    }
    let body = ''
    let origin: AlternativeOrigin = opts.origin ?? 'copied'
    let pov = doc.data.pov
    let synopsis = doc.data.synopsis
    if (opts.text !== undefined) body = opts.text
    else if (opts.from === 'empty') {
      origin = opts.origin ?? 'empty'
    } else if (!opts.from || opts.from === 'current') body = doc.body
    else {
      const src = findAlternative(list, opts.from)
      if (!src) throw new Error(`No alternative "${opts.from}"`)
      body = src.inBook ? doc.body : parseFile(await vault.fs.read(src.path)).body
      if (!src.inBook) {
        pov = src.pov
        synopsis = src.synopsis
      }
    }
    const id = newId(now.getTime())
    const made: Alternative = {
      id,
      scene,
      name,
      ...(opts.note?.trim() ? { note: opts.note.trim() } : {}),
      origin,
      ...(opts.by ? { by: opts.by } : {}),
      at: now.toISOString(),
      ...((opts.pov ?? pov) !== undefined ? { pov: opts.pov ?? pov } : {}),
      ...((opts.synopsis ?? synopsis) !== undefined ? { synopsis: opts.synopsis ?? synopsis } : {}),
      inBook: false,
      words: countWords(body),
      path: fileOf(scene, id),
    }
    await writeAlt(vault, made, body)
    const book = list.find((a) => a.inBook)!
    await writeScene(vault, scene, null, { [ALTERNATIVE_KEY]: book.name })
    return made
  })
}

export interface SaveAlternativeOptions {
  /** Count the words into today's writing (default on): the writer wrote them. */
  record?: boolean
  /** Typed in the editor: one stretch of typing is one history entry. */
  typing?: boolean
  /** The text the writer's editor started from, to merge with changes made elsewhere. */
  base?: string
}

/**
 * Saves an alternative's text. The one in the book is the scene: it saves as the scene does.
 * A parked one changes neither the book nor its counts; today's words count it.
 */
export async function saveAlternative(
  vault: Vault,
  scene: string,
  ref: string,
  body: string,
  opts: SaveAlternativeOptions = {},
): Promise<{ body: string; conflicts: number }> {
  const list = await listAlternatives(vault, scene)
  const a = findAlternative(list, ref)
  if (!a) throw new Error(`No alternative "${ref}"`)
  if (a.inBook) {
    const r = await vault.saveSceneMerged(scene, body, {}, opts)
    return { body: r.body, conflicts: r.conflicts }
  }
  const file = parseFile(await vault.fs.read(a.path))
  let conflicts = 0
  if (opts.base !== undefined && file.body !== opts.base && file.body !== body) {
    const m = merge3(opts.base, body, file.body)
    body = m.text
    conflicts = m.conflicts
  }
  if (body === file.body) return { body, conflicts }
  await vault.fs.write(a.path, serializeFile(file.data, body, file.yaml))
  const n = vault.node(scene)
  if (n) await vault.history.text(n, file.body, body, opts.typing === true, a.id)
  const delta = countWords(body) - countWords(file.body)
  if (delta && opts.record !== false) await vault.recordWords(delta)
  return { body, conflicts }
}

export interface UpdateAlternativeOptions {
  name?: string
  note?: string
  pov?: unknown
  synopsis?: unknown
}

/** Renames an alternative or changes its note, POV or synopsis. */
export async function updateAlternative(
  vault: Vault,
  scene: string,
  ref: string,
  patch: UpdateAlternativeOptions,
): Promise<Alternative> {
  const list = await listAlternatives(vault, scene)
  const a = findAlternative(list, ref)
  if (!a) throw new Error(`No alternative "${ref}"`)
  const name = patch.name?.trim()
  if (name !== undefined && !name) throw new Error('An alternative needs a name')
  if (name && name.toLowerCase() !== a.name.toLowerCase() && findAlternative(list, name))
    throw new Error(`There is already an alternative "${name}"`)
  return act(vault, scene, { action: 'update', name: name ?? a.name }, async () => {
    const file = parseFile(await vault.fs.read(a.path))
    const next: Alternative = {
      ...a,
      ...(name ? { name } : {}),
      ...(patch.note !== undefined ? { note: patch.note.trim() || undefined } : {}),
    }
    if (!next.note) delete next.note
    const scenePatch: Record<string, unknown> = {}
    for (const k of ALTERNATIVE_FIELDS) {
      if (!(k in patch)) continue
      if (a.inBook) scenePatch[k] = patch[k] === '' ? undefined : patch[k]
      else if (patch[k] === undefined || patch[k] === '') delete next[k]
      else next[k] = patch[k]
    }
    if (a.inBook && name) scenePatch[ALTERNATIVE_KEY] = name
    await writeAlt(vault, next, file.body)
    if (Object.keys(scenePatch).length) await writeScene(vault, scene, null, scenePatch)
    return { ...next, words: a.words }
  })
}

/**
 * Puts an alternative in the book: its text becomes the scene's, with its POV and synopsis, and
 * the one that was in the book is parked with them. Not today's writing.
 */
export async function useAlternative(
  vault: Vault,
  scene: string,
  ref: string,
): Promise<Alternative> {
  const list = await listAlternatives(vault, scene)
  const into = findAlternative(list, ref)
  if (!into) throw new Error(`No alternative "${ref}"`)
  const out = list.find((a) => a.inBook)!
  if (into.inBook) return into
  return act(vault, scene, { action: 'use', name: into.name }, async () => {
    const doc = await vault.readScene(scene)
    const incoming = parseFile(await vault.fs.read(into.path)).body
    const parked: Alternative = { ...out, inBook: false }
    for (const k of ALTERNATIVE_FIELDS) {
      if (doc.data[k] !== undefined) parked[k] = doc.data[k]
      else delete parked[k]
    }
    const marker = await vault.fs.read(out.path)
    await writeAlt(vault, parked, doc.body)
    const patch: Record<string, unknown> = { [ALTERNATIVE_KEY]: into.name }
    for (const k of ALTERNATIVE_FIELDS) patch[k] = into[k]
    let swapped = false
    try {
      await swapRecords(vault, scene, out.id, into.id)
      swapped = true
      await writeScene(vault, scene, incoming, patch)
    } catch (e) {
      // The scene still holds its own text: it stays the one in the book, with its records.
      if (swapped) await swapRecords(vault, scene, into.id, out.id).catch(() => undefined)
      await vault.fs.write(out.path, marker).catch(() => undefined)
      throw e
    }
    // The incoming text leaves its file only now that the scene holds it.
    await writeAlt(vault, { ...into, inBook: true }, '')
    return { ...into, inBook: true, words: countWords(incoming) }
  })
}

/** Removes a parked alternative. The one in the book cannot go: use another first. */
export async function deleteAlternative(vault: Vault, scene: string, ref: string): Promise<void> {
  const list = await listAlternatives(vault, scene)
  const a = findAlternative(list, ref)
  if (!a) throw new Error(`No alternative "${ref}"`)
  if (a.inBook) throw new Error(`${a.name} is in the book: use another alternative first`)
  await act(vault, scene, { action: 'delete', name: a.name }, async () => {
    await vault.fs.remove(a.path)
    await removeSidecars(vault, scene, a.id)
    await collapseIfAlone(vault, scene)
  })
}

export interface SettleOptions {
  /** Keep the others as kept snapshots (default on). */
  keep?: boolean
  /** The snapshot's name for an alternative ("Mara's POV (alternative)"). */
  snapshotName?: (name: string) => string
}

/**
 * Settles on one alternative: it goes in the book, and the scene goes back to a single text. The
 * others become kept snapshots, unless `keep` is false.
 */
export async function settleAlternative(
  vault: Vault,
  scene: string,
  ref: string,
  opts: SettleOptions = {},
): Promise<{ kept: number }> {
  const list = await listAlternatives(vault, scene)
  const a = findAlternative(list, ref)
  if (!a) throw new Error(`No alternative "${ref}"`)
  return act(vault, scene, { action: 'settle', name: a.name }, async () => {
    if (!a.inBook) await useAlternative(vault, scene, a.id)
    let kept = 0
    const name = opts.snapshotName ?? ((n: string) => `${n} (alternative)`)
    for (const other of await listAlternatives(vault, scene)) {
      if (other.inBook) continue
      if (opts.keep !== false) {
        const body = parseFile(await vault.fs.read(other.path)).body
        const snap = await vault.addSnapshot(scene, body, new Date(), name(other.name))
        await vault.pinSnapshot(scene, snap, true)
        kept++
      }
      await vault.fs.remove(other.path)
      await removeSidecars(vault, scene, other.id)
    }
    await collapseIfAlone(vault, scene)
    return { kept }
  })
}

// ---------------------------------------------------------------- undo (history.ts calls this)

/**
 * Takes back one alternative action from the states before and after it, by the inverse action:
 * a made alternative goes, a switch switches back, a rename names it back, removed alternatives
 * come back. What changed since is left: an alternative used again, renamed again or gone.
 */
export async function revertAlternative(
  vault: Vault,
  scene: string,
  action: AlternativeAction,
  name: string,
  before: AlternativesState,
  after: AlternativesState,
): Promise<'done' | 'kept' | 'missing'> {
  if (!vault.node(scene)) return 'missing'
  const list = await listAlternatives(vault, scene)
  const has = (id: string) => list.some((a) => a.id === id)
  if (action === 'create') {
    const made = Object.keys(after.files).filter((id) => !(id in before.files))
    const gone = made.filter((id) => has(id) && !list.find((a) => a.id === id)!.inBook)
    if (!gone.length) return made.some(has) ? 'kept' : 'missing'
    await act(vault, scene, { action: 'delete', name: nameIn(after, gone[0]!) }, async () => {
      for (const id of gone) {
        await vault.fs.remove(fileOf(scene, id))
        await removeSidecars(vault, scene, id)
      }
      await collapseIfAlone(vault, scene)
    })
    return 'done'
  }
  if (action === 'use') {
    if (!before.book || !after.book) return 'missing'
    const now = list.find((a) => a.inBook)
    if (now?.id !== after.book) return 'kept'
    if (!has(before.book)) return 'missing'
    await useAlternative(vault, scene, before.book)
    return 'done'
  }
  if (action === 'update') {
    const id = Object.keys(after.files).find((k) => after.files[k] !== before.files[k])
    const was = id ? before.files[id] : undefined
    const a = id ? list.find((x) => x.id === id) : undefined
    if (!id || !was || !a) return 'missing'
    const old = fromFile(scene, id, was, before.text)
    const nowName = nameIn(after, id)
    if (a.name !== nowName) return 'kept'
    const patch: UpdateAlternativeOptions = { name: old.name, note: old.note ?? '' }
    for (const k of ALTERNATIVE_FIELDS) {
      const v = a.inBook ? before.meta[k] : old[k]
      patch[k] = v === undefined ? '' : v
    }
    await updateAlternative(vault, scene, id, patch)
    return 'done'
  }
  // delete, settle, restore: put back the alternatives that went, and the one in the book.
  if (action === 'restore') {
    const book = list.find((a) => a.inBook)
    if (!book) return 'missing'
    const back = Object.keys(after.files).filter((id) => !(id in before.files) && has(id))
    if (!back.length) return 'kept'
    await act(vault, scene, { action: 'settle', name: book.name }, async () => {
      for (const id of back) {
        await vault.fs.remove(fileOf(scene, id))
        await removeSidecars(vault, scene, id)
      }
      await collapseIfAlone(vault, scene)
    })
    return 'done'
  }
  const missing = Object.keys(before.files).filter((id) => !has(id))
  if (!missing.length) return 'kept'
  await act(vault, scene, { action: 'restore', name: nameIn(before, missing[0]!) }, async () => {
    const doc = await vault.readScene(scene)
    const files = { ...before.files }
    // Settling on one that was not in the book switched first: the settled one keeps today's
    // text, parked again, and the one in the book before comes back in.
    const settled = action === 'settle' ? idByName(before, name) : null
    const switched = !!settled && !!before.book && settled !== before.book
    if (switched && files[settled!]) {
      const parked = parseFile(files[settled!]!)
      const data = { ...parked.data }
      delete data.book
      for (const k of ALTERNATIVE_FIELDS) {
        if (doc.data[k] !== undefined) data[k] = doc.data[k]
        else delete data[k]
      }
      files[settled!] = serializeFile(data, doc.body)
    }
    await vault.fs.mkdir(alternativesDir(scene))
    for (const [id, text] of Object.entries(files))
      if (!has(id) || (switched && (id === settled || id === before.book)))
        await vault.fs.write(fileOf(scene, id), text)
    const patch: Record<string, unknown> = {}
    for (const k of [ALTERNATIVE_KEY, ...ALTERNATIVE_FIELDS]) patch[k] = before.meta[k]
    if (!switched) for (const k of ALTERNATIVE_FIELDS) delete patch[k]
    await writeScene(vault, scene, switched ? before.text : null, patch)
  })
  return 'done'
}

function idByName(state: AlternativesState, name: string): string | null {
  for (const [id, t] of Object.entries(state.files)) if (parseFile(t).data.name === name) return id
  return null
}

function nameIn(state: AlternativesState, id: string): string {
  const t = state.files[id]
  if (!t) return id
  const n = parseFile(t).data.name
  return typeof n === 'string' ? n : id
}
