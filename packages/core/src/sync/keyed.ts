import { checkItem, itemKey } from '../story/ledger'

/**
 * Keyed files (docs/analysis section 5.2): Shiro's JSON files that merge entry by entry, never
 * character by character. In a cloud project each is held in the document as its top-level
 * properties and its entries, one property of one entry per key, the way canvases are held card
 * by card; in a folder synced by another tool, a conflict copy is merged into the file by the same
 * keys. Every format here starts with `"v": 1`.
 */
export interface KeyedCollection {
  /** Where the entries are in the file: `['readings']`, `['map', 'pins']`. */
  path: string[]
  /** Arrays hold entries with a key; maps are objects of entries by key. */
  kind: 'array' | 'map'
  /** The key of an array entry. Null leaves the entry out. */
  key?: (item: Record<string, unknown>) => string | null
}

export interface KeyedFormat {
  id: string
  test(path: string): boolean
  collections: KeyedCollection[]
  /** Checks one entry as the file's reader would; null drops it (a half-merged entry). */
  check?(coll: number, item: Record<string, unknown>): Record<string, unknown> | null
  /**
   * The entry that must be written whole, even if only one property changed: one whose meaning
   * changed (a reading kept or rejected), so it survives an entry removed at the same time on
   * another device.
   */
  whole?(coll: number, before: Record<string, unknown>, after: Record<string, unknown>): boolean
}

const byId = (x: Record<string, unknown>) => (typeof x.id === 'string' && x.id ? x.id : null)

export const KEYED_FORMATS: KeyedFormat[] = [
  {
    id: 'ledger',
    test: (p) => /^\.shiro\/ledger\/[^/]+\.json$/.test(p),
    collections: [
      {
        path: ['readings'],
        kind: 'array',
        key: (x) => {
          const item = checkItem(x)
          return item ? itemKey(item) : null
        },
      },
      // A scene field's earlier values (EarlierValue), one entry per field.
      { path: ['earlier'], kind: 'map' },
    ],
    check: (c, x) => (c === 0 ? (checkItem(x) as Record<string, unknown> | null) : x),
    whole: (c, a, b) => c === 0 && (a.state !== b.state || a.kept !== b.kept),
  },
  {
    // Findings and dismissals (section 13.1), held by finding id.
    id: 'findings',
    test: (p) => p === '.shiro/findings.json',
    collections: [
      { path: ['dismissed'], kind: 'map' },
      { path: ['proposed'], kind: 'map' },
      { path: ['results'], kind: 'map' },
      { path: ['checks'], kind: 'map' },
    ],
  },
  {
    // One view per file (section 16): merged property by property.
    id: 'view',
    test: (p) => /(^|\/)\.shiro\/views\/[^/]+\.json$/.test(p),
    collections: [
      { path: ['series'], kind: 'array', key: (x) => (typeof x.name === 'string' ? x.name : null) },
    ],
  },
  {
    // Media boards, and the map block they gain (section 19): by item, pin, zone and route.
    id: 'board',
    test: (p) => /\.board\.json$/i.test(p),
    collections: [
      { path: ['items'], kind: 'array', key: byId },
      { path: ['map', 'pins'], kind: 'array', key: byId },
      { path: ['map', 'zones'], kind: 'array', key: byId },
      { path: ['map', 'routes'], kind: 'array', key: byId },
    ],
  },
  {
    // The relation vocabulary of a World (section 17.1), by label.
    id: 'relations',
    test: (p) => /(^|\/)\.relations\.json$/.test(p),
    collections: [
      {
        path: ['labels'],
        kind: 'array',
        key: (x) => (typeof x.label === 'string' ? x.label : null),
      },
    ],
  },
  {
    // The project's analysis settings (section 21.1): by analyzer.
    id: 'analysis',
    test: (p) => p === '.shiro/analysis.json',
    collections: [{ path: ['analyzers'], kind: 'map' }],
  },
]

export function keyedFormat(path: string): KeyedFormat | null {
  return KEYED_FORMATS.find((f) => f.test(path)) ?? null
}

export interface KeyedEntry {
  coll: number
  key: string
  /** Place in its array, so the file is written back in the same order. */
  z: number
  value: Record<string, unknown>
}

export interface KeyedParts {
  /** Top-level properties, with the collections taken out. */
  meta: Record<string, unknown>
  entries: KeyedEntry[]
}

const isObj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x)

function getAt(o: Record<string, unknown>, path: string[]): unknown {
  let cur: unknown = o
  for (const k of path) cur = isObj(cur) ? cur[k] : undefined
  return cur
}

/** A copy of `o` without the value at `path`; its parents stay, empty or not. */
function without(o: Record<string, unknown>, path: string[]): Record<string, unknown> {
  if (!path.length) return o
  const [k, ...rest] = path as [string, ...string[]]
  if (!(k in o)) return o
  const out = { ...o }
  if (!rest.length) delete out[k]
  else if (isObj(out[k])) {
    const inner = without(out[k] as Record<string, unknown>, rest)
    out[k] = inner
  }
  return out
}

function setAt(o: Record<string, unknown>, path: string[], v: unknown) {
  let cur = o
  path.slice(0, -1).forEach((k) => {
    if (!isObj(cur[k])) cur[k] = {}
    cur = cur[k] as Record<string, unknown>
  })
  cur[path[path.length - 1]!] = v
}

/** Splits a keyed file into its parts. Null when the text is not a JSON object. */
export function splitKeyed(f: KeyedFormat, text: string): KeyedParts | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObj(raw)) return null
  let meta = raw
  const entries: KeyedEntry[] = []
  f.collections.forEach((c, coll) => {
    const at = getAt(raw as Record<string, unknown>, c.path)
    if (at === undefined) return
    if (c.kind === 'array' && Array.isArray(at)) {
      meta = without(meta, c.path)
      const seen = new Set<string>()
      at.forEach((x, z) => {
        if (!isObj(x)) return
        const key = c.key?.(x) ?? null
        if (key === null || seen.has(key)) return
        seen.add(key)
        entries.push({ coll, key, z, value: x })
      })
    } else if (c.kind === 'map' && isObj(at)) {
      meta = without(meta, c.path)
      Object.entries(at).forEach(([key, x], z) => {
        if (isObj(x)) entries.push({ coll, key, z, value: x })
      })
    }
  })
  return { meta, entries }
}

/** Puts a keyed file back together, collections in their entries' order. */
export function joinKeyed(f: KeyedFormat, parts: KeyedParts): string {
  const out: Record<string, unknown> = structuredClone(parts.meta)
  f.collections.forEach((c, coll) => {
    let list = parts.entries
      .filter((e) => e.coll === coll)
      .sort((a, b) => a.z - b.z || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    if (f.check) {
      const checked: KeyedEntry[] = []
      for (const e of list) {
        const v = f.check(coll, e.value)
        if (v) checked.push({ ...e, value: v })
      }
      list = checked
    }
    // An empty collection is left out, but a ledger always has its `readings`.
    if (!list.length && f.id !== 'ledger') return
    setAt(
      out,
      c.path,
      c.kind === 'array'
        ? list.map((e) => e.value)
        : Object.fromEntries(list.map((e) => [e.key, e.value])),
    )
  })
  if (f.id === 'ledger' && !Array.isArray(out.readings)) out.readings = []
  // `v` first, as every format of the spec starts with it.
  const { v, ...rest } = out
  return `${JSON.stringify({ v: typeof v === 'number' ? v : 1, ...rest }, null, 1)}\n`
}

/**
 * A file merged with a conflict copy that another sync tool made of it: entries by key, the one
 * with the later `when` winning for the same key (the file's own when neither says), and the
 * copy's entries that the file lacks added. Top-level properties are the file's.
 */
export function mergeKeyedCopy(f: KeyedFormat, text: string, copy: string): string | null {
  const a = splitKeyed(f, text)
  const b = splitKeyed(f, copy)
  if (!a) return b ? joinKeyed(f, b) : null
  if (!b) return joinKeyed(f, a)
  const out = new Map<string, KeyedEntry>()
  const k = (e: KeyedEntry) => `${e.coll}\u0000${e.key}`
  for (const e of a.entries) out.set(k(e), e)
  let z = Math.max(0, ...a.entries.map((e) => e.z + 1))
  for (const e of b.entries) {
    const had = out.get(k(e))
    if (!had) out.set(k(e), { ...e, z: z++ })
    else {
      const w1 = typeof had.value.when === 'string' ? had.value.when : ''
      const w2 = typeof e.value.when === 'string' ? e.value.when : ''
      if (w2 > w1) out.set(k(e), { ...e, z: had.z })
    }
  }
  return joinKeyed(f, { meta: { ...b.meta, ...a.meta }, entries: [...out.values()] })
}

// ---------------------------------------------------------------- conflict copies

/**
 * The file a conflict copy was made of, from the names Dropbox, iCloud Drive, Syncthing,
 * Nextcloud, OneDrive and Google Drive give them. Null for any other name.
 *
 * - `ledger (Quentin's conflicted copy 2026-11-02).json`, `ledger (conflicted copy).json`
 * - `ledger.sync-conflict-20261102-101200-ABCDEFG.json` (Syncthing)
 * - `ledger (conflicted copy 2026-11-02 101200).json` (Nextcloud)
 * - `ledger 2.json` (iCloud Drive), `ledger (1).json` (Google Drive)
 * - `ledger-DESKTOP-AB12CD3.json` (OneDrive)
 */
export function conflictOriginal(path: string): string | null {
  const slash = path.lastIndexOf('/')
  const dir = slash >= 0 ? path.slice(0, slash + 1) : ''
  const name = path.slice(slash + 1)
  const m = /^(.*?)(\.[^.]+)$/.exec(name)
  if (!m) return null
  const [, stem, ext] = m as unknown as [string, string, string]
  const patterns = [
    /^(.+?) \([^()]*conflicted copy[^()]*\)$/i,
    /^(.+?)\.sync-conflict-\d{8}-\d{6}(?:-[A-Z0-9]+)?$/,
    /^(.+?) \(\d+\)$/,
    /^(.+?) \d+$/,
    /^(.+?)-[A-Z]+-[A-Z0-9]{5,}$/,
  ]
  for (const p of patterns) {
    const x = p.exec(stem)
    if (x) return `${dir}${x[1]}${ext}`
  }
  return null
}

/**
 * Merges the conflict copies among `paths` into their files and removes them (section 5.2), in a
 * folder another tool syncs. Returns the files merged into. A copy whose file is not a keyed file
 * of Shiro's, or not there, is left alone.
 */
export async function mergeConflictCopies(
  fs: import('../vault/fs').VaultFs,
  paths: string[],
): Promise<string[]> {
  const merged: string[] = []
  for (const copy of paths) {
    const original = conflictOriginal(copy)
    const f = original ? keyedFormat(original) : null
    if (!original || !f) continue
    try {
      if (!(await fs.exists(copy)) || !(await fs.exists(original))) continue
      const text = mergeKeyedCopy(f, await fs.read(original), await fs.read(copy))
      if (text === null) continue
      await fs.write(original, text)
      await fs.remove(copy)
      merged.push(original)
    } catch {
      // Left for the next time the folder changes.
    }
  }
  return merged
}

/** Conflict copies in the folders where Shiro keeps keyed files, for a project as it opens. */
export async function findConflictCopies(
  fs: import('../vault/fs').VaultFs,
  dirs = ['.shiro', '.shiro/ledger', '.shiro/views'],
): Promise<string[]> {
  const out: string[] = []
  for (const dir of dirs) {
    const list = await fs.list(dir).catch(() => [])
    for (const e of list) {
      if (e.kind !== 'file') continue
      const p = `${dir}/${e.name}`
      const o = conflictOriginal(p)
      if (o && keyedFormat(o)) out.push(p)
    }
  }
  return out
}
