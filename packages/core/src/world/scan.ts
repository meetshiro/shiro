import { factAt, factText, setFactAt } from './facts'
import type { EntryKind } from './kinds'
import type { World } from './world'

/**
 * The World review queue (spec section 9, Scan): Shiro's proposals for new entries and field
 * updates, each citing the sentence it came from. In Manual mode they wait for the writer; in
 * Auto mode they are applied at once and stay in the queue as a log. The queue and the hash of
 * each scene already read live in the book's `.shiro/world-scan.json`.
 */

export interface WorldProposal {
  id: string
  /** A new entry, or fields for an entry that exists. */
  action: 'new' | 'update'
  kind: EntryKind
  name: string
  /** The entry's id, for an update. */
  entry?: string
  fields: Record<string, string>
  scene: string
  sceneTitle: string
  quote: string
  state: 'waiting' | 'applied'
}

export interface WorldScanFile {
  /** Scene id to the hash of the text last read. */
  scanned: Record<string, string>
  queue: WorldProposal[]
}

export const WORLD_SCAN_FILE = '.shiro/world-scan.json'

export function readWorldScan(text: string | null): WorldScanFile {
  try {
    const j = JSON.parse(text ?? '') as Partial<WorldScanFile>
    return {
      scanned: j.scanned && typeof j.scanned === 'object' ? j.scanned : {},
      queue: Array.isArray(j.queue) ? j.queue : [],
    }
  } catch {
    return { scanned: {}, queue: [] }
  }
}

/** Fields of a proposal that differ from the entry as of this book. */
export function changedFields(
  world: World,
  p: Pick<WorldProposal, 'name' | 'fields'>,
  book: number | null,
): Record<string, string> {
  const e = world.find(p.name)
  if (!e) return p.fields
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(p.fields))
    if (
      v.trim() &&
      factText(factAt(e.data[k], book).value).toLowerCase() !== v.trim().toLowerCase()
    )
      out[k] = v.trim()
  return out
}

/** Creates the entry or writes its fields as of this book. Returns the entry's id. */
export async function applyWorldProposal(
  world: World,
  p: WorldProposal,
  book: number | null,
): Promise<string> {
  const e = (p.entry && world.get(p.entry)) || world.find(p.name)
  if (!e) {
    const data: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(p.fields)) data[k] = setFactAt(undefined, v, book)
    return (await world.create(p.kind, p.name, data)).id
  }
  const patch: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(p.fields)) patch[k] = setFactAt(e.data[k], v, book)
  return (await world.update(e.id, patch)).id
}
