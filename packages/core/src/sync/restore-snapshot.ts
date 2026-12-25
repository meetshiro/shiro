import * as Y from 'yjs'
import { isCarnet, isCarnetPage } from '../project'
import { parseFile } from '../vault/frontmatter'
import { countWords } from '../vault/words'
import { trashAside } from '../vault/trash'
import { projectMaps, textsOf, YDocFs, type BlobStore } from './doc'

/**
 * Whole-document safety nets shared by Shiro Cloud and the devices (docs/files/never-lose-a-file.md,
 * section B). For a readable cloud book the server runs them on the document it stores. For an
 * end-to-end encrypted book (docs/sync/e2e.md) the server cannot, so the device does, with this
 * same code: one definition of a mass drop, one way to bring a book back.
 */

const HOUR = 60 * 60_000
const DAY = 24 * HOUR

export type SnapshotKind = 'hourly' | 'daily' | 'pre-drop' | 'manual'

/** How long each kind of snapshot, or of an encrypted book's checkpoint, is kept. */
export const SNAPSHOT_KEEP: Record<SnapshotKind, number> = {
  hourly: 2 * DAY,
  daily: 30 * DAY,
  'pre-drop': 90 * DAY,
  manual: 90 * DAY,
}

/** Whether a document is a Carnet's, by its `project.json` (docs/specs/2026-12-06-carnet.md). */
export function isCarnetDoc(doc: Y.Doc): boolean {
  const text = textsOf(doc).get('.shiro/project.json')?.toString()
  if (!text) return false
  try {
    return isCarnet(JSON.parse(text) as { kind?: unknown })
  } catch {
    return false
  }
}

/**
 * The words of a document's manuscript, as the projects list counts them; in a Carnet, of its
 * pages, so a mass drop of pages is caught as one of scenes is.
 */
export function manuscriptWords(doc: Y.Doc): number {
  const counts = isCarnetDoc(doc)
    ? isCarnetPage
    : (path: string) => path.startsWith('Manuscript/') && path.endsWith('.md')
  let words = 0
  for (const [path, text] of textsOf(doc).entries())
    if (counts(path)) words += countWords(parseFile(text.toString()).body)
  return words
}

/** What a mass drop is measured on: map entries (texts and files) and manuscript words. */
export function measureDoc(doc: Y.Doc) {
  const m = projectMaps(doc)
  const hashes = new Set<string>()
  for (const r of m.blobs.values()) if (r && typeof r.hash === 'string') hashes.add(r.hash)
  return {
    files: textsOf(doc).size + m.blobs.size + m.canvases.size + m.keyedMeta.size,
    words: manuscriptWords(doc),
    hashes: [...hashes],
  }
}

/** The fewest map entries (texts and files) a mass drop loses. */
const MASS_DROP_ENTRIES = 20

/**
 * The fewest manuscript words a mass drop loses: about a printed page. Like the entry floor, it
 * keeps a short manuscript from crying wolf: emptying a one-word scene, or cutting 89 words of
 * 274, is 30% but no text that matters. Below it the hourly and daily snapshots still hold the book.
 */
const MASS_DROP_WORDS = 300

/**
 * Whether a change is a mass drop: 20 or more map entries that are also a quarter of them, or
 * 300 or more manuscript words that are also 30% of them, gone against the state before.
 */
export function massDrop(
  before: { files: number; words: number },
  after: { files: number; words: number },
) {
  const lost = before.files - after.files
  const words = before.words - after.words
  return (
    (lost >= MASS_DROP_ENTRIES && lost >= before.files * 0.25) ||
    (words >= MASS_DROP_WORDS && words >= before.words * 0.3)
  )
}

export interface RestoreCounts {
  written: number
  setBack: number
  files: number
  trashed: number
  missing: number
}

const TRASH_LOG = '.trash/.log.json'

/** The snapshot's trash labels added to today's, today's winning. */
async function mergeTrashLog(from: YDocFs, to: YDocFs) {
  const read = async (fs: YDocFs) => {
    try {
      return (await fs.exists(TRASH_LOG))
        ? (JSON.parse(await fs.read(TRASH_LOG)) as Record<string, unknown>)
        : {}
    } catch {
      return {}
    }
  }
  const then = await read(from)
  const now = await read(to)
  const merged = { ...then, ...now }
  if (Object.keys(merged).length !== Object.keys(now).length)
    await to.write(TRASH_LOG, JSON.stringify(merged, null, 2))
}

/** Every file path of a document, hidden folders included. */
async function walk(fs: YDocFs, dir = ''): Promise<string[]> {
  const out: string[] = []
  for (const e of await fs.list(dir)) {
    const p = dir ? `${dir}/${e.name}` : e.name
    if (e.kind === 'dir') out.push(...(await walk(fs, p)))
    else out.push(p)
  }
  return out
}

/**
 * Brings a live document back to what a snapshot of it held, as a forward change: a text missing
 * now is written again, a different one set back, a file entry re-set (`keep` is asked to bring
 * its bytes back; false counts it missing). What exists now and not in the snapshot goes to the
 * trash, so today's work is never lost. Texts only: no file's bytes are read or written. The
 * caller keeps today's state first, so the restore itself can be undone the same way.
 */
export async function restoreDocument(
  snap: Y.Doc,
  live: Y.Doc,
  o: { now?: Date; keep?: (hash: string) => Promise<boolean> } = {},
): Promise<RestoreCounts> {
  const now = o.now ?? new Date()
  const counts: RestoreCounts = { written: 0, setBack: 0, files: 0, trashed: 0, missing: 0 }
  const none: BlobStore = {
    get: async () => {
      throw new Error('No bytes in a restore')
    },
    put: async () => undefined,
    has: async () => true,
  }
  const from = new YDocFs(snap, none)
  const to = new YDocFs(live, none)
  const then = await walk(from)
  const nowPaths = await walk(to)
  const want = new Set(then)
  const blobsThen = projectMaps(snap).blobs
  const blobsNow = projectMaps(live).blobs
  for (const p of then) {
    // The trash only grows: what is in it now stays as it is, its labels too.
    if (p === TRASH_LOG) {
      await mergeTrashLog(from, to)
      continue
    }
    if (p.startsWith('.trash/') && (await to.exists(p))) continue
    const entry = blobsThen.get(p)
    if (entry) {
      const cur = blobsNow.get(p)
      if (cur?.hash === entry.hash) continue
      if (cur) await trashAside(to, p, 'replaced', now)
      live.transact(() => blobsNow.set(p, { ...entry }))
      if (o.keep && !(await o.keep(entry.hash))) counts.missing++
      counts.files++
      continue
    }
    if (!from.isText(p)) continue
    const text = await from.read(p)
    if (!(await to.exists(p))) {
      await to.write(p, text)
      counts.written++
    } else if ((await to.read(p)) !== text) {
      await to.write(p, text)
      counts.setBack++
    }
  }
  for (const p of nowPaths)
    if (!want.has(p) && !p.startsWith('.trash/') && (await to.exists(p))) {
      await trashAside(to, p, 'replaced', now)
      counts.trashed++
    }
  return counts
}
