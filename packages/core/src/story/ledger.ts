import { hash53 } from '../meaning'
import { join, type VaultFs } from '../vault/fs'

/**
 * The ledger (docs/analysis section 5): one record format, the **reading**, for everything read
 * from the text, by Shiro, a plugin or the writer, with its evidence. Readings live in
 * `.shiro/ledger/<scope>.json`, one file per scene (and per chapter, book or entry for analyzers
 * of that scope). It is not a cache: it holds the writer's own readings too, so it syncs and is
 * backed up with the rest of `.shiro/`.
 */
export const LEDGER_DIR = '.shiro/ledger'
export const LEDGER_VERSION = 1

export type ReadingState = 'found' | 'kept' | 'rejected'

export interface Reading {
  /** `readingId`: the same reading of the same words keeps its id. */
  id: string
  /** An analyzer's id, `writer:<name>`, `agent`, `mcp`, or `plugin:<plugin id>/<analyzer>`. */
  by: string
  /** `scene`, `passage`, `reader`, or `entry:<id>`. */
  subject: string
  key: string
  value?: unknown
  /** A name the model gave that matched no entry, kept as written. */
  raw?: string
  from?: string
  until?: string
  stance?: string
  how?: string
  quote?: string
  context?: string
  note?: string
  state: ReadingState
  when?: string
  model?: string
  /** A stub: the reading was kept into the entry's front matter, which is now its only home. */
  kept?: 'entry'
  /** Imported from a value Shiro filled before the ledger existed: shown as "no source". */
  source?: 'none'
}

/** What tells Shiro a scope is current for one analyzer (sections 5.1 and 10.3). */
export interface RunRecord {
  key: '_run'
  by: string
  /** Hash of the scope's text, private notes and comments stripped. */
  text: string
  /** The definition that ran, with its version: `shiro/synopsis@3:9fk2`. */
  def: string
  /** Hash of the declared inputs (`reads`). */
  inputs: string
  when: string
  model?: string
  ok: boolean
  /** Why it failed, or what was cut short. */
  error?: string
  /** The run passed a limit and was cut short (section 5.1, Limits). */
  cut?: boolean
}

export type LedgerItem = Reading | RunRecord

export interface LedgerFile {
  v: number
  scope: string
  readings: LedgerItem[]
  /** The values each scene field held before, by field key (EarlierValue). */
  earlier?: Record<string, { list: EarlierValue[] }>
  /** Properties a newer Shiro wrote that this one does not know: kept as they are. */
  [k: string]: unknown
}

/**
 * A value a scene field held before it changed, Shiro's or the writer's: the field's card lists
 * the last few so the writer can take one back. Kept beside the readings, by field key.
 */
export interface EarlierValue {
  value: unknown
  /** `shiro` when Shiro had filled it, `writer` when the writer had set it. */
  by: 'shiro' | 'writer'
  when: string
}

/** How many earlier values a field keeps. */
export const EARLIER_MAX = 5

const emptyValue = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)

/** A field's earlier values, newest first. */
export function earlierOf(file: Pick<LedgerFile, 'earlier'>, key: string): EarlierValue[] {
  const all = file.earlier
  if (!all || typeof all !== 'object') return []
  const list = (all as Record<string, { list?: unknown }>)[key]?.list
  return Array.isArray(list)
    ? (list as EarlierValue[]).filter(
        (e) => e && typeof e === 'object' && !emptyValue(e.value) && typeof e.when === 'string',
      )
    : []
}

/**
 * Puts a value a field is leaving at the top of its earlier values. An empty value, or the same
 * value as the newest, changes nothing; the same value further down moves up.
 */
export function addEarlier(file: LedgerFile, key: string, e: EarlierValue): LedgerFile | null {
  if (emptyValue(e.value)) return null
  const id = JSON.stringify(e.value)
  const list = earlierOf(file, key)
  if (list[0] && JSON.stringify(list[0].value) === id) return null
  const next = [e, ...list.filter((x) => JSON.stringify(x.value) !== id)].slice(0, EARLIER_MAX)
  const all = (file.earlier && typeof file.earlier === 'object' ? file.earlier : {}) as Record<
    string,
    { list: EarlierValue[] }
  >
  return { ...file, earlier: { ...all, [key]: { list: next } } }
}

export const LIMITS = {
  readings: 500,
  value: 32 * 1024,
  file: 2 * 1024 * 1024,
} as const

export const isRun = (x: LedgerItem): x is RunRecord => x.key === '_run'
export const isReading = (x: LedgerItem): x is Reading => x.key !== '_run'

/** The key a ledger item is merged by: its id, or `_run:<by>` for a run record. */
export const itemKey = (x: LedgerItem): string => (isRun(x) ? `_run:${x.by}` : x.id)

// ---------------------------------------------------------------- scopes

export type LedgerScope =
  | { kind: 'scene'; id: string }
  | { kind: 'chapter'; id: string }
  | { kind: 'book' }
  | { kind: 'entry'; id: string }

const SAFE = /^[\w-]{1,64}$/

/** The scope's name in the ledger folder: `<sceneId>`, `chapter-<id>`, `book`, `entry-<id>`. */
export function scopeName(s: LedgerScope): string {
  if (s.kind === 'book') return 'book'
  if (!SAFE.test(s.id)) throw new Error(`Not a ledger scope id: ${s.id}`)
  return s.kind === 'scene' ? s.id : `${s.kind}-${s.id}`
}

export function parseScopeName(name: string): LedgerScope | null {
  if (name === 'book') return { kind: 'book' }
  const m = /^(chapter|entry)-([\w-]{1,64})$/.exec(name)
  if (m) return { kind: m[1] as 'chapter' | 'entry', id: m[2]! }
  return SAFE.test(name) ? { kind: 'scene', id: name } : null
}

export const ledgerPath = (scope: string) => join(LEDGER_DIR, `${scope}.json`)

/** The scope a ledger file is for, from its path; null for any other path. */
export function ledgerScopeOf(path: string): string | null {
  const m = /^\.shiro\/ledger\/([^/]+)\.json$/.exec(path)
  return m && parseScopeName(m[1]!) ? m[1]! : null
}

// ---------------------------------------------------------------- ids and evidence

/** Words as compared for evidence: case, spacing and typographic quotes do not matter. */
export function normalizeQuote(s: string): string {
  return s
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„«»″]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * A hash of `by`, `subject`, `key`, `value` and `quote`: the same reading of the same words keeps
 * its id, so a rejection holds while those words are in the text.
 */
export function readingId(r: Pick<Reading, 'by' | 'subject' | 'key' | 'value' | 'quote'>): string {
  const s = JSON.stringify([
    r.by,
    r.subject,
    r.key,
    r.value === undefined ? null : r.value,
    normalizeQuote(r.quote ?? ''),
  ])
  return `r${hash53(s).toString(36)}`
}

/**
 * Where a quote is in a text, comparing as `normalizeQuote` does. -1 when it is not there: the
 * reading has no evidence (principle 4), or its source changed.
 */
export function quoteIndex(text: string, quote: string | undefined): number {
  if (!quote?.trim()) return -1
  const want = normalizeQuote(quote)
  if (!want) return -1
  // Map each character of the normalized text back to the original, to report a real index.
  let norm = ''
  const at: number[] = []
  let space = true
  for (let i = 0; i < text.length; i++) {
    const c = normalizeQuote(text[i]!) || (/\s/.test(text[i]!) ? ' ' : '')
    if (!c) continue
    if (c === ' ') {
      if (space) continue
      space = true
    } else space = false
    for (const ch of c) {
      norm += ch
      at.push(i)
    }
  }
  const i = norm.indexOf(want)
  return i < 0 ? -1 : at[i]!
}

export const quoteIn = (text: string, quote: string | undefined) => quoteIndex(text, quote) >= 0

/** The words around a quote, as comments are anchored: the context of a new reading. */
export function contextOf(text: string, quote: string, around = 60): string {
  const i = quoteIndex(text, quote)
  if (i < 0) return ''
  const start = Math.max(0, i - around)
  const end = Math.min(text.length, i + quote.length + around)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`
}

/**
 * A kept or own reading whose quote is no longer in the text: shown as **source changed**, never
 * removed without the writer (section 5.4). Stubs and readings imported without a source have
 * nothing to compare.
 */
export function sourceChanged(r: Reading, text: string): boolean {
  if (r.kept === 'entry' || r.source === 'none' || !r.quote) return false
  return !quoteIn(text, r.quote)
}

/** Readings in a scene, in the order of their quotes in its text (section 4.1, Inside a scene). */
export function byPlaceInText<T extends Pick<Reading, 'quote'>>(text: string, list: T[]): T[] {
  const place = new Map(list.map((r) => [r, quoteIndex(text, r.quote)]))
  return [...list].sort((a, b) => {
    const x = place.get(a)!
    const y = place.get(b)!
    return (x < 0 ? Infinity : x) - (y < 0 ? Infinity : y)
  })
}

// ---------------------------------------------------------------- reading and writing files

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const STATES = new Set<ReadingState>(['found', 'kept', 'rejected'])

/** One item of a ledger file, checked. Null when it lacks what every item must have. */
export function checkItem(x: unknown): LedgerItem | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null
  const o = x as Record<string, unknown>
  if (o.key === '_run') {
    if (!str(o.by) || typeof o.text !== 'string' || typeof o.def !== 'string') return null
    return {
      ...o,
      inputs: typeof o.inputs === 'string' ? o.inputs : '',
      when: typeof o.when === 'string' ? o.when : '',
      ok: o.ok !== false,
    } as RunRecord
  }
  if (!str(o.id) || !str(o.by) || !str(o.key) || !STATES.has(o.state as ReadingState)) return null
  // A stub needs nothing else: queries, checks, views and prompts never read it.
  if (o.kept === 'entry')
    return {
      id: o.id,
      by: o.by,
      subject: str(o.subject) ? o.subject : '',
      key: o.key,
      state: 'kept',
      kept: 'entry',
    }
  if (!str(o.subject)) return null
  if (o.value !== undefined && JSON.stringify(o.value).length > LIMITS.value) return null
  return o as unknown as Reading
}

/** An empty ledger file for a scope. */
export const emptyLedger = (scope: string): LedgerFile => ({
  v: LEDGER_VERSION,
  scope,
  readings: [],
})

/**
 * Reads a ledger file. Items that cannot be read are left out, so a file merged by a sync tool
 * or edited by hand never breaks the rest; one id that appears twice keeps its later `when`.
 */
export function parseLedger(text: string, scope = ''): LedgerFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return emptyLedger(scope)
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyLedger(scope)
  const o = raw as Record<string, unknown>
  const list = Array.isArray(o.readings) ? o.readings : []
  const byKey = new Map<string, LedgerItem>()
  for (const x of list) {
    const item = checkItem(x)
    if (!item) continue
    const k = itemKey(item)
    const had = byKey.get(k)
    if (!had || (item.when ?? '') >= (had.when ?? '')) byKey.set(k, item)
  }
  return {
    ...o,
    v: typeof o.v === 'number' ? o.v : LEDGER_VERSION,
    scope: typeof o.scope === 'string' ? o.scope : scope,
    readings: [...byKey.values()],
  }
}

export function serializeLedger(f: LedgerFile): string {
  const { v, scope, readings, ...rest } = f
  return `${JSON.stringify({ v: v || LEDGER_VERSION, scope, readings, ...rest }, null, 1)}\n`
}

// ---------------------------------------------------------------- what changes a ledger

export interface RunInput {
  /** The analyzer (or `plugin:<id>/<analyzer>`) that ran. */
  by: string
  /** What it read this time, each with `state: 'found'`. Ids are made when missing. */
  readings: Omit<Reading, 'id' | 'state' | 'by'>[]
  run: Omit<RunRecord, 'key' | 'by'>
  /** The scope's text, to keep a rejection while its words are still there. */
  text?: string
}

export interface RunResult {
  file: LedgerFile
  /** Readings new to the ledger (not seen before by id). */
  added: Reading[]
  /** Found readings that did not come back, and were removed. */
  removed: Reading[]
  /** The run passed a limit and was cut short. */
  cut: boolean
}

/** A reading with its id made from its content. */
export function withId<T extends Omit<Reading, 'id'>>(r: T): T & { id: string } {
  return { ...r, id: readingId(r) }
}

/**
 * Applies one analyzer's run to a scope (section 5.4, Re-runs): a reading that comes back with
 * the same id keeps its state, so nothing flickers; a found reading that does not come back is
 * removed; kept readings and the writer's own stay. The run record replaces the last one.
 */
export function applyRun(file: LedgerFile, input: RunInput): RunResult {
  const now = input.run.when
  const fresh = new Map<string, Reading>()
  let cut = false
  for (const r of input.readings) {
    const full = withId({ ...r, by: input.by, state: 'found' as const, when: r.when ?? now })
    if (full.value !== undefined && JSON.stringify(full.value).length > LIMITS.value) {
      cut = true
      continue
    }
    if (!fresh.has(full.id)) fresh.set(full.id, full)
  }
  const added: Reading[] = []
  const removed: Reading[] = []
  const out: LedgerItem[] = []
  for (const item of file.readings) {
    if (isRun(item)) {
      if (item.by !== input.by) out.push(item)
      continue
    }
    if (item.by !== input.by) {
      out.push(item)
      continue
    }
    const back = fresh.get(item.id)
    if (back) {
      fresh.delete(item.id)
      // The same reading again: its state and the writer's note stay, the rest is this run's.
      out.push(
        item.kept === 'entry'
          ? item
          : {
              ...back,
              state: item.state,
              ...(item.note !== undefined ? { note: item.note } : {}),
            },
      )
    } else if (item.state === 'found') removed.push(item)
    else if (
      item.state === 'rejected' &&
      input.text !== undefined &&
      !quoteIn(input.text, item.quote)
    )
      // A rejection holds while its words are in the text, and goes with them.
      removed.push(item)
    else out.push(item)
  }
  const count = out.filter(isReading).length
  for (const r of fresh.values()) {
    if (count + added.length >= LIMITS.readings) {
      cut = true
      break
    }
    added.push(r)
    out.push(r)
  }
  const run: RunRecord = {
    ...input.run,
    key: '_run',
    by: input.by,
    ...(cut ? { cut: true } : {}),
  }
  out.push(run)
  let next: LedgerFile = { ...file, v: LEDGER_VERSION, readings: out }
  // A file over its limit drops this run's newest readings until it fits.
  while (serializeLedger(next).length > LIMITS.file && added.length) {
    const drop = added.pop()!
    cut = true
    next = { ...next, readings: next.readings.filter((x) => x !== drop) }
    run.cut = true
  }
  return { file: next, added, removed, cut }
}

/** Changes one reading; null when the ledger has no reading with that id. */
export function updateReading(
  file: LedgerFile,
  id: string,
  fn: (r: Reading) => Reading | null,
): { file: LedgerFile; before: Reading; after: Reading | null } | null {
  const i = file.readings.findIndex((x) => isReading(x) && x.id === id)
  if (i < 0) return null
  const before = file.readings[i] as Reading
  const after = fn({ ...before })
  const readings = file.readings.slice()
  if (after) readings[i] = after
  else readings.splice(i, 1)
  return { file: { ...file, readings }, before, after }
}

/** Keep (section 5.4). With `stub`, the reading went into the entry's front matter. */
export const keepReading = (r: Reading, stub = false): Reading =>
  stub
    ? { id: r.id, by: r.by, subject: r.subject, key: r.key, state: 'kept', kept: 'entry' }
    : { ...r, state: 'kept' }

export const rejectReading = (r: Reading): Reading => ({ ...r, state: 'rejected' })

/**
 * Adds readings from the writer, the chat agent, MCP or a plugin. The writer's own are kept;
 * a plugin's wait as found (section 20.2). A reading already there by id is replaced, keeping
 * its state.
 */
export function addReadings(
  file: LedgerFile,
  list: (Omit<Reading, 'id'> & { id?: string })[],
): { file: LedgerFile; added: Reading[] } {
  const readings = file.readings.slice()
  const added: Reading[] = []
  for (const r of list) {
    const full: Reading = { ...r, id: r.id ?? readingId(r) } as Reading
    const i = readings.findIndex((x) => isReading(x) && x.id === full.id)
    if (i >= 0) {
      const was = readings[i] as Reading
      readings[i] = { ...full, state: was.state === 'found' ? full.state : was.state }
    } else {
      if (readings.filter(isReading).length >= LIMITS.readings) break
      readings.push(full)
    }
    added.push(full)
  }
  return { file: { ...file, readings }, added }
}

/**
 * Clear what Shiro found (section 21.1): found readings and run records go; kept readings and
 * the writer's own stay.
 */
export function clearFound(file: LedgerFile): LedgerFile {
  return { ...file, readings: file.readings.filter((x) => isReading(x) && x.state !== 'found') }
}

/** The run record of one analyzer for this scope, if it ever ran. */
export const runOf = (file: LedgerFile, by: string): RunRecord | undefined =>
  file.readings.find((x): x is RunRecord => isRun(x) && x.by === by)

/** Readings that count: not stubs, not rejected, optionally kept only. */
export function liveReadings(file: LedgerFile, opts: { kept?: boolean } = {}): Reading[] {
  return file.readings.filter(
    (x): x is Reading =>
      isReading(x) &&
      x.kept !== 'entry' &&
      x.state !== 'rejected' &&
      (!opts.kept || x.state === 'kept'),
  )
}

/**
 * A ledger file merged with a conflict copy of it (section 5.2: Dropbox, iCloud Drive,
 * Syncthing): by reading id, the later `when` winning for the same id.
 */
export function mergeLedgerFiles(a: LedgerFile, b: LedgerFile): LedgerFile {
  const out = new Map<string, LedgerItem>()
  for (const x of a.readings) out.set(itemKey(x), x)
  for (const x of b.readings) {
    const k = itemKey(x)
    const had = out.get(k)
    if (!had || (x.when ?? '') > (had.when ?? '')) out.set(k, x)
  }
  return { ...b, ...a, readings: [...out.values()] }
}

// ---------------------------------------------------------------- scenes that change shape

/**
 * A split (section 4.1): the first part keeps the scene's id and ledger; readings whose quote is
 * in the second part move to its ledger. Run records stay with neither: both parts are new text.
 */
export function splitLedger(
  file: LedgerFile,
  head: string,
  tail: string,
  tailScope: string,
): { head: LedgerFile; tail: LedgerFile } {
  const h: LedgerItem[] = []
  const t: LedgerItem[] = []
  for (const x of file.readings) {
    if (isRun(x)) continue
    if (x.quote && !quoteIn(head, x.quote) && quoteIn(tail, x.quote)) t.push(x)
    else h.push(x)
  }
  return {
    head: { ...file, readings: h },
    tail: { ...emptyLedger(tailScope), readings: t },
  }
}

/** A merge: the merged scene keeps the first id; the others' readings join its ledger. */
export function mergeLedgers(files: LedgerFile[], scope: string): LedgerFile {
  const out = new Map<string, LedgerItem>()
  for (const f of files) for (const x of f.readings) if (isReading(x)) out.set(x.id, x)
  return { ...(files[0] ?? emptyLedger(scope)), scope, readings: [...out.values()] }
}

// ---------------------------------------------------------------- the store

/**
 * Reads and writes a project's ledger files. Writes to one scope go one at a time, each from the
 * file as it is then, so a run and a Keep on the same scene never write over each other on one
 * device; on two devices, keyed sync (sync/doc.ts) merges them reading by reading.
 */
export class LedgerStore {
  private queues = new Map<string, Promise<unknown>>()
  /** Called before the first ledger file of the project is written (the `schema` guard). */
  beforeFirstWrite: (() => Promise<void>) | null = null
  private wrote = false
  /** Called after each write, with the scope and the file as written. */
  onWrite: ((scope: string, file: LedgerFile) => void) | null = null

  constructor(readonly fs: VaultFs) {}

  async read(scope: string): Promise<LedgerFile> {
    try {
      return parseLedger(await this.fs.read(ledgerPath(scope)), scope)
    } catch {
      return emptyLedger(scope)
    }
  }

  async exists(scope: string): Promise<boolean> {
    return this.fs.exists(ledgerPath(scope)).catch(() => false)
  }

  /** Every scope with a ledger file. */
  async scopes(): Promise<string[]> {
    const list = await this.fs.list(LEDGER_DIR).catch(() => [])
    return list
      .filter((e) => e.kind === 'file' && e.name.endsWith('.json'))
      .map((e) => e.name.slice(0, -5))
      .filter((n) => parseScopeName(n))
  }

  /**
   * Changes one scope's file: `fn` gets the file as it is now and returns the next one, or null
   * to leave it. Returns what `fn` returned the file as.
   */
  update(scope: string, fn: (f: LedgerFile) => LedgerFile | null): Promise<LedgerFile | null> {
    const prev = this.queues.get(scope) ?? Promise.resolve()
    const next = prev.then(async () => {
      const now = await this.read(scope)
      const out = fn(now)
      if (!out) return null
      await this.write(scope, out)
      return out
    })
    this.queues.set(
      scope,
      next.catch(() => {}),
    )
    return next
  }

  /** Writes a whole file; prefer `update`. */
  async write(scope: string, file: LedgerFile): Promise<void> {
    if (!this.wrote) {
      this.wrote = true
      await this.beforeFirstWrite?.()
    }
    await this.fs.mkdir(LEDGER_DIR)
    await this.fs.write(ledgerPath(scope), serializeLedger({ ...file, v: LEDGER_VERSION, scope }))
    this.onWrite?.(scope, file)
  }

  async remove(scope: string): Promise<void> {
    if (await this.exists(scope)) await this.fs.remove(ledgerPath(scope))
  }
}
