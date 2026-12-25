// The desktop app's windows share what the interface keeps per project (the tabs, what is beside the
// text, the lens each opens on, World's recent entries) through one localStorage key, and hear one
// another's saves through the `storage` event. Each value carries a stamp per project: when it was
// last changed, and by which window. A window takes another's value only when it was changed after
// its own, so two saves that cross settle on the later one in both windows. Taking a value keeps its
// stamp, and saving what was taken stamps nothing, so the next window has nothing newer to take
// back. Without stamps, two windows that saved at the same moment took each other's tabs, saved
// them, took them back, and so on: the row flickered between their tabs forever.

/** When a window last changed a project's value, on its clock, then the window, to break a tie. */
export type Stamp = [at: number, by: string]

export const SYNCED = ['beside', 'tabs', 'lastTab', 'worldRecent'] as const
export type SyncedField = (typeof SYNCED)[number]

/** Values per project, and their stamps, per field. */
export type Synced = Record<SyncedField, Record<string, unknown>>
export type Stamps = Partial<Record<SyncedField, Record<string, Stamp>>>

/** Whether `a` is later than `b`; no stamp is earlier than any. */
export function later(a: Stamp | undefined, b: Stamp | undefined): boolean {
  if (!a) return false
  if (!b) return true
  return a[0] !== b[0] ? a[0] > b[0] : a[1] > b[1]
}

/** A stamp for a change made now, after the value's last one, even if the clock went back. */
export function stampNow(by: string, prev: Stamp | undefined, now = Date.now()): Stamp {
  return [Math.max(now, (prev?.[0] ?? 0) + 1), by]
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * What to take from another window's save: per field, the projects it changed after this window
 * did. Returns only the fields that change, with the stamps to keep; nothing when there is none.
 */
export function merge(
  ours: Synced,
  ourStamps: Stamps,
  theirs: Partial<Synced>,
  theirStamps: Stamps,
): { values: Partial<Synced>; stamps: Stamps } | null {
  const values: Partial<Synced> = {}
  const stamps: Stamps = { ...ourStamps }
  let any = false
  for (const field of SYNCED) {
    const mine = ours[field]
    const other = theirs[field] ?? {}
    const otherStamps = theirStamps[field] ?? {}
    let next: Record<string, unknown> | null = null
    let nextStamps: Record<string, Stamp> | null = null
    for (const project of Object.keys(otherStamps)) {
      const theirStamp = otherStamps[project]
      if (!later(theirStamp, ourStamps[field]?.[project])) continue
      nextStamps ??= { ...ourStamps[field] }
      nextStamps[project] = theirStamp!
      const value = Object.hasOwn(other, project) ? other[project] : undefined
      if (same(value, mine[project])) continue
      next ??= { ...mine }
      if (value === undefined) delete next[project]
      else next[project] = value
    }
    if (nextStamps) {
      stamps[field] = nextStamps
      any = true
    }
    if (next) values[field] = next
  }
  return any ? { values, stamps } : null
}
