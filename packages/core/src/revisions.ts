import { diffText } from './diff'
import { join, type VaultFs } from './vault/fs'
import { META_DIR } from './vault/vault'

// Revision colours: which stretches of a scene's text were written in which pass, and the text a
// pass deleted (kept so it can be shown struck through and put back). Kept beside the project in
// `.shiro/revisions/<scene>.json`, never in the Markdown, so exports, other apps and Git see clean
// text. Offsets are in the scene's plain text, as for the authorship record (blocks joined by a
// newline).

export const REVISIONS_DIR = join(META_DIR, 'revisions')

/** A stretch of plain text written during one pass. */
export interface RevisionRun {
  from: number
  to: number
  pass: string
}

/** Text a pass deleted, at a plain-text offset in the text as it is now. */
export interface DeletedText {
  id: string
  at: number
  text: string
  pass: string
}

export interface RevisionRecord {
  v: 1
  scene: string
  /** The scene's plain text when last recorded, to carry offsets over outside changes. */
  text: string
  runs: RevisionRun[]
  deleted: DeletedText[]
  updated: string
}

const pathOf = (scene: string) => join(REVISIONS_DIR, `${scene.replace(/[\\/]/g, '_')}.json`)

/** Sorted, without empty runs, neighbours of the same pass joined; a later run wins an overlap. */
export function normaliseRevisionRuns(runs: RevisionRun[]): RevisionRun[] {
  // Paint runs in order onto a list of boundaries, so the later run covers the earlier one.
  let out: RevisionRun[] = []
  for (const r of runs) {
    if (r.to <= r.from) continue
    const next: RevisionRun[] = []
    for (const o of out) {
      if (o.to <= r.from || o.from >= r.to) next.push(o)
      else {
        if (o.from < r.from) next.push({ ...o, to: r.from })
        if (o.to > r.to) next.push({ ...o, from: r.to })
      }
    }
    next.push({ ...r })
    out = next
  }
  out.sort((a, b) => a.from - b.from)
  const joined: RevisionRun[] = []
  for (const r of out) {
    const last = joined[joined.length - 1]
    if (last && last.to === r.from && last.pass === r.pass) last.to = r.to
    else joined.push(r)
  }
  return joined
}

/** One piece of a diff from an old text to a new one: kept as is, or changed. */
interface Piece {
  a: number
  b: number
  del: number
  ins: number
  same: boolean
}

function pieces(before: string, after: string): Piece[] | null {
  const out: Piece[] = []
  let a = 0
  let b = 0
  const same = (len: number) => {
    out.push({ a, b, del: len, ins: len, same: true })
    a += len
    b += len
  }
  for (const block of diffText(before, after).blocks) {
    if (block.kind === 'same') same(block.text.length)
    else
      for (const p of block.parts) {
        if (p.kind === 'same') same(p.text.length)
        else {
          out.push({ a, b, del: p.hunk.del.length, ins: p.hunk.add.length, same: false })
          a += p.hunk.del.length
          b += p.hunk.add.length
        }
      }
  }
  return a === before.length && b === after.length ? out : null
}

/**
 * Carries a record from an older text to a newer one changed elsewhere (another device, an
 * outside app, Shiro's agent while the scene was closed). Unchanged text keeps its colour; text
 * changed elsewhere loses it; deleted text stays where its neighbours went.
 */
export function carryRevisions(
  before: string,
  after: string,
  runs: RevisionRun[],
  deleted: DeletedText[],
): { runs: RevisionRun[]; deleted: DeletedText[] } {
  if (before === after) return { runs: normaliseRevisionRuns(runs), deleted }
  const ps = pieces(before, after)
  if (!ps) return { runs: [], deleted: [] }
  const outRuns: RevisionRun[] = []
  for (const r of runs)
    for (const p of ps) {
      if (!p.same) continue
      const a = Math.max(r.from, p.a)
      const b = Math.min(r.to, p.a + p.del)
      if (b > a) outRuns.push({ ...r, from: a - p.a + p.b, to: b - p.a + p.b })
    }
  const map = (at: number) => {
    for (const p of ps) {
      if (at < p.a || at > p.a + p.del) continue
      return p.same ? at - p.a + p.b : p.b + p.ins
    }
    return after.length
  }
  return {
    runs: normaliseRevisionRuns(outRuns),
    deleted: deleted.map((d) => ({ ...d, at: Math.min(map(d.at), after.length) })),
  }
}

export async function readRevisions(fs: VaultFs, scene: string): Promise<RevisionRecord | null> {
  const p = pathOf(scene)
  try {
    if (!(await fs.exists(p))) return null
    const r = JSON.parse(await fs.read(p)) as RevisionRecord
    if (r.v !== 1 || typeof r.text !== 'string') return null
    return { ...r, runs: r.runs ?? [], deleted: r.deleted ?? [] }
  } catch {
    return null
  }
}

/** Saves a scene's revision colours; an empty record removes the file. */
export async function writeRevisions(
  fs: VaultFs,
  scene: string,
  next: { text: string; runs: RevisionRun[]; deleted: DeletedText[] },
  now = new Date(),
): Promise<RevisionRecord | null> {
  const p = pathOf(scene)
  const runs = normaliseRevisionRuns(next.runs)
  const deleted = next.deleted.filter((d) => d.text)
  if (!runs.length && !deleted.length) {
    if (await fs.exists(p)) await fs.remove(p)
    return null
  }
  const prev = await readRevisions(fs, scene)
  if (
    prev &&
    prev.text === next.text &&
    JSON.stringify(prev.runs) === JSON.stringify(runs) &&
    JSON.stringify(prev.deleted) === JSON.stringify(deleted)
  )
    return prev
  const rec: RevisionRecord = {
    v: 1,
    scene,
    text: next.text,
    runs,
    deleted,
    updated: now.toISOString(),
  }
  await fs.write(p, JSON.stringify(rec))
  return rec
}

/** Scenes with revision colours. */
export async function revisedScenes(fs: VaultFs): Promise<string[]> {
  if (!(await fs.exists(REVISIONS_DIR))) return []
  return (await fs.list(REVISIONS_DIR))
    .filter((e) => e.kind === 'file' && e.name.endsWith('.json'))
    .map((e) => e.name.slice(0, -5))
}

/**
 * Clears one pass's colours and deleted text from every scene (or every pass's, with `null`).
 * The text itself never changes. Returns how many scenes changed.
 */
export async function clearPassColours(fs: VaultFs, pass: string | null): Promise<number> {
  let changed = 0
  for (const scene of await revisedScenes(fs)) {
    const rec = await readRevisions(fs, scene)
    if (!rec) continue
    const runs = pass === null ? [] : rec.runs.filter((r) => r.pass !== pass)
    const deleted = pass === null ? [] : rec.deleted.filter((d) => d.pass !== pass)
    if (runs.length === rec.runs.length && deleted.length === rec.deleted.length) continue
    await writeRevisions(fs, scene, { text: rec.text, runs, deleted })
    changed++
  }
  return changed
}

/**
 * After scenes were split or merged: each resulting scene keeps the colours its text had in the
 * scenes it came from, and the deleted text near it.
 */
export async function carryRevisionsAcross(
  fs: VaultFs,
  sources: string[],
  targets: { id: string; text: string }[],
  now = new Date(),
): Promise<void> {
  let text = ''
  const runs: RevisionRun[] = []
  const deleted: DeletedText[] = []
  for (const id of sources) {
    const rec = await readRevisions(fs, id)
    if (!rec) continue
    if (text) text += '\n'
    for (const r of rec.runs)
      runs.push({ ...r, from: r.from + text.length, to: r.to + text.length })
    for (const d of rec.deleted) deleted.push({ ...d, at: d.at + text.length })
    text += rec.text
  }
  if (!text) return
  // Each deleted passage goes to one scene: the one whose share of the old text held it.
  let start = 0
  for (const [i, t] of targets.entries()) {
    const end = i === targets.length - 1 ? Infinity : start + t.text.length
    const mine = deleted.filter((d) => d.at >= start && d.at <= end)
    start = end + 1
    const carried = carryRevisions(text, t.text, runs, mine)
    await writeRevisions(fs, t.id, { text: t.text, ...carried }, now)
  }
}

/** Forgets a scene's colours (the scene was deleted). */
export async function forgetRevisions(fs: VaultFs, scene: string): Promise<void> {
  const p = pathOf(scene)
  if (await fs.exists(p)) await fs.remove(p)
}

/** Characters written in each pass in one record, for the Board and reports. */
export function revisedChars(rec: Pick<RevisionRecord, 'runs'>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of rec.runs) out[r.pass] = (out[r.pass] ?? 0) + (r.to - r.from)
  return out
}
