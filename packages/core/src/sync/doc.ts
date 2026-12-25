import * as Y from 'yjs'
import { parseCanvas, serializeCanvas } from '../canvas'
import { TEXT_FILE } from '../vault/copy'
import { basename, dirname, join, type VaultEntry, type VaultFs } from '../vault/fs'
import type { LiveText } from './live'
import { withoutPeople } from '../authorship'
import { markImported } from './authors'
import { isPrivatePath, PRIVATE_PATHS } from './private'
import { joinKeyed, keyedFormat, splitKeyed, type KeyedEntry, type KeyedFormat } from './keyed'

/**
 * Cloud projects (spec section 12): the same files as a vault, held in a Yjs document so edits
 * made on two devices merge without conflict copies. Text files are `Y.Text`, so two people typing
 * in one scene merge character by character; binary files (images, PDFs) are stored by content
 * hash in a blob store, with only their hash in the document.
 */
export interface BlobStore {
  get(hash: string): Promise<Uint8Array>
  put(hash: string, data: Uint8Array): Promise<void>
  has(hash: string): Promise<boolean>
}

export class MemoryBlobStore implements BlobStore {
  readonly blobs = new Map<string, Uint8Array>()
  async get(hash: string) {
    const b = this.blobs.get(hash)
    if (!b) throw new Error(`Missing file data ${hash}`)
    return b
  }
  async put(hash: string, data: Uint8Array) {
    this.blobs.set(hash, data)
  }
  async has(hash: string) {
    return this.blobs.has(hash)
  }
}

export interface BlobRef {
  hash: string
  size: number
}

/** Device-only files: crash recovery copies never leave the device. */
const LOCAL = /^\.shiro\/cache(\/|$)/
/**
 * JSON Canvas files are kept card by card, not as one text: two people moving different cards
 * both keep their move, where character merges of the JSON could break it.
 */
const CANVAS = /\.canvas$/i
/** Joins a canvas's path and a card's id into one key of the flat canvas maps. */
const SEP = '\u0000'
/** The property of a keyed entry that holds its place in its array. */
const Z = '\u0001'

export async function sha256(data: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data as BufferSource)
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Replaces the text of a `Y.Text` with the smallest single edit, so a save that changed one
 * sentence touches only that sentence and merges with someone else's edit elsewhere.
 */
export function setText(t: Y.Text, next: string) {
  const prev = t.toString()
  if (prev === next) return
  let start = 0
  const max = Math.min(prev.length, next.length)
  while (start < max && prev.charCodeAt(start) === next.charCodeAt(start)) start++
  // Never split a surrogate pair.
  if (start > 0 && /[\uD800-\uDBFF]/.test(prev[start - 1]!)) start--
  let end = 0
  while (
    end < max - start &&
    prev.charCodeAt(prev.length - 1 - end) === next.charCodeAt(next.length - 1 - end)
  )
    end++
  if (end > 0 && /[\uDC00-\uDFFF]/.test(prev[prev.length - end]!)) end--
  const removed = prev.length - start - end
  const inserted = next.slice(start, next.length - end)
  t.doc!.transact(() => {
    if (removed) t.delete(start, removed)
    if (inserted) t.insert(start, inserted)
  })
}

/** The parts of a project document. */
export function projectMaps(doc: Y.Doc) {
  return {
    /**
     * Each text file's `Y.Text`, by its key: a name of its own (`newKey`), or, for a text made
     * before texts had keys, the path it was first written at. Where a text is now is `textsOf`'s
     * to say: read a file by its path there, never from this map.
     */
    files: doc.getMap<Y.Text>('files'),
    /** A text's key in `files` to the path it is at now (docs/sync/formats.md). */
    places: doc.getMap<string>('places'),
    blobs: doc.getMap<BlobRef>('blobs'),
    dirs: doc.getMap<true>('dirs'),
    mtimes: doc.getMap<number>('mtimes'),
    /** Per canvas file: the JSON of everything but its cards and arrows. */
    canvases: doc.getMap<string>('canvases'),
    /** `<path>\0<id>` to the JSON of one card or arrow, with its place in the file's order. */
    canvasNodes: doc.getMap<string>('canvasNodes'),
    canvasEdges: doc.getMap<string>('canvasEdges'),
    /**
     * Keyed files (sync/keyed.ts: the ledger, findings, views, boards, relation vocabularies):
     * the paths held this way, then `<path>\0<property>` to the JSON of one top-level property,
     * and `<path>\0<collection>\0<key>\0<property>` to the JSON of one property of one entry.
     * Two devices adding different entries both keep them; two changes to one entry merge
     * property by property.
     */
    keyed: doc.getMap<number>('keyed'),
    keyedMeta: doc.getMap<string>('keyedMeta'),
    keyedItems: doc.getMap<string>('keyedItems'),
  }
}

/** The maps whose keys start with a file's path and a NUL. */
const KEYED_PARTS = ['canvasNodes', 'canvasEdges', 'keyedMeta', 'keyedItems'] as const

/** The maps whose keys are a file's path, or start with one (`KEYED_PARTS`). */
const FILE_MAPS = ['files', 'blobs', 'canvases', 'keyed', ...KEYED_PARTS] as const

/** Paths a project document holds, keyed and canvas files included. */
export function docPaths(doc: Y.Doc): string[] {
  const m = projectMaps(doc)
  return [...textsOf(doc).paths(), ...m.blobs.keys(), ...m.canvases.keys(), ...m.keyed.keys()]
}

// ---------------------------------------------------------------- places

/**
 * On the server, as it loads a document: takes out the places of texts that were removed. A
 * rename and a removal of one text that cross leave such a place (the removal wins), and no
 * device may take it out (roles.ts refuses a place for no text). Only a place whose text this
 * document saw removed goes: a key that never held a text here may be one whose text has not
 * come yet, and its place is left. A removed text does not come back under its key: a key is
 * never used twice. Returns how many it took out; nothing is written when there are none.
 */
export function sweepPlaces(doc: Y.Doc): number {
  const { files, places } = projectMaps(doc)
  // The last write of each key, removals included (a removed entry stays in the map as such).
  const last = (files as unknown as { _map: Map<string, { deleted: boolean }> })._map
  const gone = [...places.keys()].filter((key) => last.get(key)?.deleted === true)
  if (gone.length) doc.transact(() => gone.forEach((key) => places.delete(key)))
  return gone.length
}

// ---------------------------------------------------------------- texts by path

/**
 * The text files of a document, by path: what `places` says for a text's key, or the key itself
 * for a text made before texts had keys of their own and never moved since. Renaming a file
 * never touches its text: two devices that rename one file agree on the last name, and a text
 * someone was writing in while it was renamed keeps every word.
 *
 * Two texts may claim one path (each device made a "3" in the same chapter while apart; one was
 * renamed onto the other's name). Both are kept: the first keeps the name and the others show
 * beside it as "name (2)", the same on every device, until someone renames them.
 */
export interface Texts {
  readonly size: number
  get(path: string): Y.Text | undefined
  has(path: string): boolean
  /** The key in `files` of the text at a path. */
  keyAt(path: string): string | undefined
  /** Where the text with this key is; undefined when it has no place, or is no text. */
  pathOf(key: string): string | undefined
  paths(): IterableIterator<string>
  /** Path and text of every file. */
  entries(): IterableIterator<[string, Y.Text]>
  /** Path and key of every file. */
  keys(): IterableIterator<[string, string]>
}

/** "Chapter/3.md" to "Chapter/3 (2).md": the name a second text at one path shows under. */
function numbered(path: string, n: number): string {
  const name = basename(path)
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  return join(dirname(path), `${stem} (${n})${ext}`)
}

/** A key of its own for a new text: by when it was made, then at random. */
function newKey(now: number): string {
  const r = crypto.getRandomValues(new Uint32Array(3))
  const rand = [...r].map((n) => n.toString(36).padStart(7, '0')).join('')
  return `${SEP}${Math.max(0, Math.floor(now)).toString(36).padStart(9, '0')}${rand}`
}

class TextIndex implements Texts {
  private readonly files: Y.Map<Y.Text>
  private readonly places: Y.Map<string>
  /** The path each text asks for, by key. */
  private readonly want = new Map<string, string>()
  /** The path each text has, by key: its own unless another text had it first. */
  private readonly byKey = new Map<string, string>()
  private readonly byPath = new Map<string, string>()
  private stale = true
  /** Some path is asked for by more than one text: only `build` places those. */
  private contested = false

  constructor(doc: Y.Doc) {
    const m = projectMaps(doc)
    this.files = m.files
    this.places = m.places
    // Before any observer runs, so whatever reads a path while handling a change reads it as it
    // is after the change.
    doc.on('beforeObserverCalls', (tx: Y.Transaction) => {
      const f = tx.changed.get(m.files as never)
      const p = tx.changed.get(m.places as never)
      if (f) this.changed(f)
      if (p) this.changed(p)
    })
  }

  /** The path a text asks for; undefined for a key that holds no text, or has no place. */
  private wanted(key: string): string | undefined {
    if (!this.files.has(key)) return undefined
    const p = this.places.get(key)
    if (typeof p === 'string' && p && !p.includes(SEP)) return p
    // A key of its own is no path: without a place, the text is not a file.
    return key.startsWith(SEP) ? undefined : key
  }

  /**
   * Keys of `files` or `places` that changed: the index follows, one key at a time. Whoever
   * changes those maps inside a transaction and reads a path before it ends says so here.
   */
  changed(keys: Iterable<string | null>) {
    if (this.stale) return
    for (const key of keys) {
      if (key === null) continue
      const was = this.want.get(key)
      const now = this.wanted(key)
      if (was === now) continue
      // Texts sharing a path are placed together, by `build`.
      if (this.contested || (now !== undefined && this.byPath.has(now))) {
        this.stale = true
        return
      }
      if (was !== undefined) {
        this.want.delete(key)
        this.byKey.delete(key)
        this.byPath.delete(was)
      }
      if (now !== undefined) {
        this.want.set(key, now)
        this.byKey.set(key, now)
        this.byPath.set(now, key)
      }
    }
  }

  private build() {
    this.want.clear()
    this.byKey.clear()
    this.byPath.clear()
    const asked = new Map<string, string[]>()
    for (const key of this.files.keys()) {
      const path = this.wanted(key)
      if (path === undefined) continue
      this.want.set(key, path)
      const list = asked.get(path)
      if (list) list.push(key)
      else asked.set(path, [key])
    }
    // The text whose key is the path first (it was written there and never left), then the
    // oldest key: what holds a name keeps it when another text arrives.
    const order = (path: string) => (a: string, b: string) =>
      a === path ? -1 : b === path ? 1 : a < b ? -1 : a > b ? 1 : 0
    const beside: [string, string][] = []
    for (const [path, keys] of asked) {
      if (keys.length > 1) {
        keys.sort(order(path))
        for (const k of keys.slice(1)) beside.push([path, k])
      }
      this.byPath.set(path, keys[0]!)
      this.byKey.set(keys[0]!, path)
    }
    this.contested = beside.length > 0
    // In one order on every device, so each of them gives the same text the same name.
    beside.sort((a, b) =>
      a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0,
    )
    for (const [path, key] of beside) {
      let at = path
      for (let n = 2; this.byPath.has(at) || asked.has(at); n++) at = numbered(path, n)
      this.byPath.set(at, key)
      this.byKey.set(key, at)
    }
    this.stale = false
  }

  private fresh() {
    if (this.stale) this.build()
  }

  get size() {
    this.fresh()
    return this.byPath.size
  }
  get(path: string) {
    this.fresh()
    const key = this.byPath.get(path)
    return key === undefined ? undefined : this.files.get(key)
  }
  has(path: string) {
    this.fresh()
    return this.byPath.has(path)
  }
  keyAt(path: string) {
    this.fresh()
    return this.byPath.get(path)
  }
  pathOf(key: string) {
    this.fresh()
    return this.byKey.get(key)
  }
  paths() {
    this.fresh()
    return this.byPath.keys()
  }
  keys() {
    this.fresh()
    return this.byPath.entries()
  }
  *entries(): IterableIterator<[string, Y.Text]> {
    this.fresh()
    for (const [path, key] of this.byPath) {
      const t = this.files.get(key)
      if (t) yield [path, t]
    }
  }
}

const INDEXES = new WeakMap<Y.Doc, TextIndex>()

function indexOf(doc: Y.Doc): TextIndex {
  let x = INDEXES.get(doc)
  if (!x) INDEXES.set(doc, (x = new TextIndex(doc)))
  return x
}

/** The text files of a document by path, kept up to date as the document changes. */
export function textsOf(doc: Y.Doc): Texts {
  return indexOf(doc)
}

/**
 * One entry of a keyed file as a document holds it, with every property it has there; null when
 * it has none. For roles (roles.ts), which decide per reading.
 */
export function keyedEntryIn(
  doc: Y.Doc,
  path: string,
  coll: number,
  key: string,
): Record<string, unknown> | null {
  const items = projectMaps(doc).keyedItems
  const prefix = `${path}${SEP}${coll}${SEP}${key}${SEP}`
  const out: Record<string, unknown> = {}
  let any = false
  for (const [k, json] of items.entries()) {
    if (!k.startsWith(prefix)) continue
    const prop = k.slice(prefix.length)
    if (prop === Z) continue
    try {
      out[prop] = JSON.parse(json)
      any = true
    } catch {
      // A property that does not parse is left out.
    }
  }
  return any ? out : null
}

/** Splits a key of the keyed entries map into its file, collection, entry key and property. */
export function parseKeyedItemKey(
  k: string,
): { path: string; coll: number; key: string; prop: string } | null {
  const parts = k.split(SEP)
  if (parts.length !== 4) return null
  const coll = Number(parts[1])
  return Number.isInteger(coll) ? { path: parts[0]!, coll, key: parts[2]!, prop: parts[3]! } : null
}

/**
 * Where a device keeps its own files of a cloud project (crash recovery copies), so they outlive
 * a reload, a killed tab or a phone's web view evicted from memory. Synchronous on purpose: the
 * copy must be down before the page can go.
 */
export interface DeviceStore {
  load(): Record<string, string>
  save(path: string, text: string | null): void
}

/** A cloud project seen as a vault: the rest of Shiro reads and writes it like files on disk. */
export class YDocFs implements VaultFs {
  private readonly m: ReturnType<typeof projectMaps>
  /** The document's text files by path (`textsOf`). */
  private readonly texts: TextIndex
  private readonly local = new Map<string, string>()

  constructor(
    readonly doc: Y.Doc,
    readonly store: BlobStore,
    private readonly now: () => number = () => Date.now(),
    private readonly device?: DeviceStore,
  ) {
    this.m = projectMaps(doc)
    this.texts = indexOf(doc)
    try {
      for (const [k, v] of Object.entries(device?.load() ?? {})) this.local.set(k, v)
    } catch {
      // A device store that cannot be read starts empty.
    }
  }

  private has(path: string) {
    return (
      this.texts.has(path) ||
      this.m.blobs.has(path) ||
      this.m.canvases.has(path) ||
      this.m.keyed.has(path)
    )
  }

  // ---------------------------------------------------------------- text files

  /**
   * Makes the text file at a path, empty, under a key of its own: two devices that each make a
   * file of one name while apart both keep theirs (`Texts`), where one key for the path would
   * keep the last one only.
   */
  private newText(path: string): Y.Text {
    const t = new Y.Text()
    const key = newKey(this.now())
    this.m.files.set(key, t)
    this.m.places.set(key, path)
    this.texts.changed([key])
    return t
  }

  /** Takes a text out of the document, with its place. */
  private dropKey(key: string) {
    this.m.files.delete(key)
    if (this.m.places.has(key)) this.m.places.delete(key)
    this.texts.changed([key])
  }

  /** Takes out the text file at a path, when there is one. */
  private dropText(path: string) {
    const key = this.texts.keyAt(path)
    if (key !== undefined) this.dropKey(key)
  }

  // ---------------------------------------------------------------- keyed files

  /** Keys of the keyed maps by file, built when first asked and dropped on any change. */
  private keyIndex: Map<string, { meta: string[]; items: string[] }> | null = null
  private indexed = false
  private keysOf(path: string) {
    if (!this.indexed) {
      this.indexed = true
      const drop = () => {
        this.keyIndex = null
      }
      this.m.keyedMeta.observe(drop)
      this.m.keyedItems.observe(drop)
    }
    if (!this.keyIndex) {
      const idx = new Map<string, { meta: string[]; items: string[] }>()
      const slot = (p: string) => {
        let x = idx.get(p)
        if (!x) idx.set(p, (x = { meta: [], items: [] }))
        return x
      }
      for (const k of this.m.keyedMeta.keys()) slot(k.slice(0, k.indexOf(SEP))).meta.push(k)
      for (const k of this.m.keyedItems.keys()) slot(k.slice(0, k.indexOf(SEP))).items.push(k)
      this.keyIndex = idx
    }
    return this.keyIndex.get(path) ?? { meta: [], items: [] }
  }

  /** The entries of a keyed file as the document holds them, by collection and key. */
  private keyedEntries(path: string): Map<string, KeyedEntry> {
    const out = new Map<string, KeyedEntry>()
    for (const k of this.keysOf(path).items) {
      const p = parseKeyedItemKey(k)
      if (!p) continue
      const id = `${p.coll}${SEP}${p.key}`
      let e = out.get(id)
      if (!e) out.set(id, (e = { coll: p.coll, key: p.key, z: Infinity, value: {} }))
      try {
        const v = JSON.parse(this.m.keyedItems.get(k)!) as unknown
        if (p.prop === Z) e.z = typeof v === 'number' ? v : Infinity
        else e.value[p.prop] = v
      } catch {
        // As in keyedEntryIn.
      }
    }
    return out
  }

  private readKeyed(path: string, f: KeyedFormat): string {
    const meta: Record<string, unknown> = {}
    for (const k of this.keysOf(path).meta) {
      try {
        meta[k.slice(path.length + 1)] = JSON.parse(this.m.keyedMeta.get(k)!)
      } catch {
        // As above.
      }
    }
    return joinKeyed(f, { meta, entries: [...this.keyedEntries(path).values()] })
  }

  /**
   * Writes only the properties that changed, so the rest merges with other people's changes. An
   * entry that is new, or whose meaning changed (`whole`), is written whole: removed at the same
   * time on another device, it comes back complete rather than in part.
   */
  private writeKeyed(path: string, f: KeyedFormat, text: string): boolean {
    const parts = splitKeyed(f, text)
    if (!parts) return false
    this.dropText(path)
    this.m.blobs.delete(path)
    this.m.canvases.delete(path)
    if (this.m.keyed.get(path) !== 1) this.m.keyed.set(path, 1)
    // Top-level properties.
    const metaKeys = new Set<string>()
    for (const [prop, v] of Object.entries(parts.meta)) {
      const k = `${path}${SEP}${prop}`
      metaKeys.add(k)
      const json = JSON.stringify(v)
      if (this.m.keyedMeta.get(k) !== json) this.m.keyedMeta.set(k, json)
    }
    for (const k of this.keysOf(path).meta) if (!metaKeys.has(k)) this.m.keyedMeta.delete(k)
    // Entries.
    const before = this.keyedEntries(path)
    const keep = new Set<string>()
    for (const e of parts.entries) {
      const id = `${e.coll}${SEP}${e.key}`
      const base = `${path}${SEP}${e.coll}${SEP}${e.key}${SEP}`
      const was = before.get(id)
      const whole = !was || (f.whole?.(e.coll, was.value, e.value) ?? false)
      const set = (prop: string, v: unknown) => {
        const k = `${base}${prop}`
        keep.add(k)
        const json = JSON.stringify(v)
        if (whole || this.m.keyedItems.get(k) !== json) this.m.keyedItems.set(k, json)
      }
      set(Z, e.z)
      for (const [prop, v] of Object.entries(e.value)) if (v !== undefined) set(prop, v)
    }
    for (const k of this.keysOf(path).items) if (!keep.has(k)) this.m.keyedItems.delete(k)
    return true
  }

  // ---------------------------------------------------------------- canvases

  private readCanvas(path: string): string {
    const rest = JSON.parse(this.m.canvases.get(path) ?? '{}') as Record<string, unknown>
    const items = (map: Y.Map<string>) => {
      const out: { z: number; id: string; v: Record<string, unknown> }[] = []
      for (const [k, json] of map.entries()) {
        if (!k.startsWith(`${path}${SEP}`)) continue
        const { z, v } = JSON.parse(json) as { z: number; v: Record<string, unknown> }
        out.push({ z, id: k.slice(path.length + 1), v })
      }
      return out.sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1)).map((x) => x.v)
    }
    return serializeCanvas(
      parseCanvas(
        JSON.stringify({
          nodes: items(this.m.canvasNodes),
          edges: items(this.m.canvasEdges),
          ...rest,
        }),
      ),
    )
  }

  /** Writes only the cards and arrows that changed, so the rest merges with other people's edits. */
  private writeCanvas(path: string, text: string) {
    const { nodes, edges, ...rest } = parseCanvas(text)
    const sync = (map: Y.Map<string>, list: { id: string }[]) => {
      const keep = new Set<string>()
      list.forEach((v, z) => {
        const k = `${path}${SEP}${v.id}`
        keep.add(k)
        const json = JSON.stringify({ z, v })
        if (map.get(k) !== json) map.set(k, json)
      })
      for (const k of [...map.keys()])
        if (k.startsWith(`${path}${SEP}`) && !keep.has(k)) map.delete(k)
    }
    this.dropText(path)
    this.m.blobs.delete(path)
    const meta = JSON.stringify(rest)
    if (this.m.canvases.get(path) !== meta) this.m.canvases.set(path, meta)
    sync(this.m.canvasNodes, nodes)
    sync(this.m.canvasEdges, edges)
  }

  /** Keys of the maps held per file and NUL (cards, arrows, keyed parts) for paths inside. */
  private partKeys(inside: (p: string) => boolean) {
    return KEYED_PARTS.map((name) => {
      const map = this.m[name] as Y.Map<string>
      return { map, keys: [...map.keys()].filter((k) => inside(k.slice(0, k.indexOf(SEP)))) }
    })
  }

  private dropKeyed(inside: (p: string) => boolean) {
    for (const p of [...this.m.keyed.keys()].filter(inside)) this.m.keyed.delete(p)
    for (const { map, keys } of this.partKeys(inside))
      if (map === this.m.keyedMeta || map === this.m.keyedItems) keys.forEach((k) => map.delete(k))
  }

  /**
   * Calls `cb` when a file changes on another device or for another writer, not for this
   * device's own writes.
   */
  watchFile(path: string, cb: () => void): () => void {
    const key = `${path}${SEP}`
    // One call per change, however many of the maps it touched.
    let last: Y.Transaction | null = null
    const once = (tx: Y.Transaction) => {
      if (tx === last) return
      last = tx
      cb()
    }
    const onMap = (e: Y.YMapEvent<string>, tx: Y.Transaction) => {
      if (tx.local) return
      for (const k of e.keysChanged)
        if (k === path || k.startsWith(key)) {
          once(tx)
          return
        }
    }
    // The text at the path, to tell when another one takes its place or it moves away.
    let text = this.texts.get(path)
    const other = () => {
      const now = this.texts.get(path)
      const changed = now !== text
      text = now
      return changed
    }
    const onFiles = (events: Y.YEvent<Y.AbstractType<unknown>>[], tx: Y.Transaction) => {
      const moved = other()
      if (tx.local) return
      if (moved || (text && events.some((e) => e.target === text))) once(tx)
    }
    const onPlaces = (_e: Y.YMapEvent<string>, tx: Y.Transaction) => {
      if (other() && !tx.local) once(tx)
    }
    const maps = [
      this.m.canvases,
      this.m.canvasNodes,
      this.m.canvasEdges,
      this.m.keyedMeta,
      this.m.keyedItems,
    ] as Y.Map<string>[]
    maps.forEach((m) => m.observe(onMap))
    this.m.files.observeDeep(onFiles)
    this.m.places.observe(onPlaces)
    return () => {
      maps.forEach((m) => m.unobserve(onMap))
      this.m.files.unobserveDeep(onFiles)
      this.m.places.unobserve(onPlaces)
    }
  }

  /**
   * Calls `cb` with the files that changed in each change from another device or writer (the
   * change bus, docs/analysis section 10.1). `typed` are the text files changed by typing in them
   * (a co-author's live edits); the rest were written whole (sync, an outside client).
   */
  watchAll(cb: (c: { paths: string[]; typed: string[] }) => void): () => void {
    // Where each text was, to name both paths of a file that moved: a rename tells the place it
    // left as well as the one it took, and so does a text that gave its name to another.
    const was = new Map<string, string>()
    for (const [path, key] of this.texts.keys()) was.set(key, path)
    const moves = (out: Set<string>) => {
      const seen = new Set<string>()
      for (const [path, key] of this.texts.keys()) {
        seen.add(key)
        const old = was.get(key)
        if (old === path) continue
        if (old !== undefined) out.add(old)
        out.add(path)
        was.set(key, path)
      }
      for (const [key, old] of was)
        if (!seen.has(key)) {
          out.add(old)
          was.delete(key)
        }
    }
    const onTx = (tx: Y.Transaction) => {
      const files = tx.changed.get(this.m.files as never)
      const moved = new Set<string>()
      if (files || tx.changed.has(this.m.places as never)) {
        // A text set again under its key kept its path.
        for (const k of files ?? []) {
          const p = k === null ? undefined : (was.get(k) ?? this.texts.pathOf(k))
          if (p !== undefined) moved.add(p)
        }
        moves(moved)
      }
      if (tx.local) return
      const paths = new Set<string>(moved)
      const typed = new Set<string>()
      for (const [type, keys] of tx.changed) {
        const t = type as Y.AbstractType<unknown>
        if (t instanceof Y.Text) {
          const key = t._item?.parentSub
          const path =
            key && (t._item?.parent as unknown) === this.m.files ? this.texts.pathOf(key) : null
          if (path) {
            typed.add(path)
            paths.add(path)
          }
          continue
        }
        // Texts are told by path above: their keys are no paths.
        if (t === this.m.files) continue
        // Only the maps that hold files. The document has others (who wrote what, written by
        // Shiro Cloud at each session's first change; file times; folders): their keys are no
        // paths, and each one told as a file had the whole book read again.
        if (!FILE_MAPS.some((name) => this.m[name] === t)) continue
        for (const k of keys) {
          if (k === null) continue
          const i = k.indexOf(SEP)
          paths.add(i >= 0 ? k.slice(0, i) : k)
        }
      }
      for (const p of typed) paths.add(p)
      const list = [...paths].filter((p) => !LOCAL.test(p))
      if (list.length) cb({ paths: list, typed: [...typed].filter((p) => !LOCAL.test(p)) })
    }
    this.doc.on('afterTransaction', onTx)
    return () => this.doc.off('afterTransaction', onTx)
  }

  /** A scene's (or any text file's) `Y.Text`, for live editing. Canvases and binaries have none. */
  liveText(path: string): LiveText | null {
    if (LOCAL.test(path) || CANVAS.test(path) || this.m.keyed.has(path)) return null
    const text = this.texts.get(path)
    return text ? { text, doc: this.doc, can: () => 'edit' } : null
  }

  /** The stored file a path points to, if it is one (never lose a file, C4). */
  fileRef(path: string): BlobRef | null {
    const r = this.m.blobs.get(path)
    return r ? { hash: r.hash, size: r.size } : null
  }

  /**
   * Points a path at a file the server already holds, without uploading it: what a move does,
   * and how a restore brings an image back (restore-images.ts).
   */
  linkFile(path: string, ref: BlobRef) {
    this.doc.transact(() => {
      this.dropText(path)
      this.m.blobs.set(path, { hash: ref.hash, size: ref.size })
      this.m.mtimes.set(path, this.now())
      this.touchDirs(path)
    })
  }

  /** Whether a path is text in this document, a canvas included. */
  isText(path: string): boolean {
    return this.texts.has(path) || this.m.canvases.has(path) || this.m.keyed.has(path)
  }
  private isDir(path: string) {
    if (path === '' || this.m.dirs.has(path)) return true
    const prefix = `${path}/`
    for (const k of this.texts.paths()) if (k.startsWith(prefix)) return true
    for (const k of this.m.blobs.keys()) if (k.startsWith(prefix)) return true
    for (const k of this.m.canvases.keys()) if (k.startsWith(prefix)) return true
    for (const k of this.m.keyed.keys()) if (k.startsWith(prefix)) return true
    return false
  }
  private touchDirs(path: string) {
    for (let d = dirname(path); d && !this.m.dirs.has(d); d = dirname(d)) this.m.dirs.set(d, true)
  }

  async list(dir: string): Promise<VaultEntry[]> {
    const prefix = dir ? `${dir}/` : ''
    const out = new Map<string, VaultEntry>()
    const add = (p: string, file: boolean) => {
      if (!p.startsWith(prefix)) return
      const rest = p.slice(prefix.length)
      if (!rest) return
      const i = rest.indexOf('/')
      if (i < 0 && file) {
        const size = this.m.blobs.get(p)?.size ?? this.texts.get(p)?.length
        out.set(rest, {
          name: rest,
          kind: 'file',
          mtime: this.m.mtimes.get(p),
          ...(size !== undefined ? { size } : {}),
        })
      } else {
        const name = i < 0 ? rest : rest.slice(0, i)
        if (!out.has(name)) out.set(name, { name, kind: 'dir' })
      }
    }
    for (const k of this.m.dirs.keys()) add(k, false)
    for (const k of this.texts.paths()) add(k, true)
    for (const k of this.m.blobs.keys()) add(k, true)
    for (const k of this.m.canvases.keys()) add(k, true)
    for (const k of this.m.keyed.keys()) add(k, true)
    for (const k of this.local.keys()) add(k, true)
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  async read(path: string): Promise<string> {
    if (LOCAL.test(path)) {
      const t = this.local.get(path)
      if (t === undefined) throw new Error(`No such file: ${path}`)
      return t
    }
    if (this.m.canvases.has(path)) return this.readCanvas(path)
    if (this.m.keyed.has(path)) {
      const f = keyedFormat(path)
      if (f) return this.readKeyed(path, f)
    }
    const t = this.texts.get(path)
    if (t) return t.toString()
    const b = this.m.blobs.get(path)
    if (b) return new TextDecoder().decode(await this.store.get(b.hash))
    throw new Error(`No such file: ${path}`)
  }

  async write(path: string, text: string): Promise<void> {
    if (LOCAL.test(path)) {
      this.local.set(path, text)
      try {
        this.device?.save(path, text)
      } catch {
        // Full or refused: the copy in memory still holds the text.
      }
      return
    }
    if (CANVAS.test(path)) {
      this.doc.transact(() => {
        this.writeCanvas(path, text)
        this.m.mtimes.set(path, this.now())
        this.touchDirs(path)
      })
      return
    }
    const keyed = keyedFormat(path)
    if (keyed) {
      let done = false
      this.doc.transact(() => {
        done = this.writeKeyed(path, keyed, text)
        if (done) {
          this.m.mtimes.set(path, this.now())
          this.touchDirs(path)
        }
      })
      // Text that is not a JSON object is kept as text, so nothing the writer wrote is lost.
      if (done) return
      this.doc.transact(() => this.dropKeyed((p) => p === path))
    }
    this.doc.transact(() => {
      let t = this.texts.get(path)
      if (!t) {
        this.m.blobs.delete(path)
        t = this.newText(path)
      }
      setText(t, text)
      this.m.mtimes.set(path, this.now())
      this.touchDirs(path)
    })
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const b = this.m.blobs.get(path)
    if (b) return this.store.get(b.hash)
    return new TextEncoder().encode(await this.read(path))
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    const hash = await sha256(data)
    if (!(await this.store.has(hash))) await this.store.put(hash, data)
    if (CANVAS.test(path) || keyedFormat(path))
      return this.write(path, new TextDecoder().decode(data))
    this.doc.transact(() => {
      this.dropText(path)
      this.m.blobs.set(path, { hash, size: data.byteLength })
      this.m.mtimes.set(path, this.now())
      this.touchDirs(path)
    })
  }

  async exists(path: string): Promise<boolean> {
    return this.has(path) || this.isDir(path) || this.local.has(path)
  }

  async mkdir(path: string): Promise<void> {
    if (LOCAL.test(path)) return
    this.doc.transact(() => {
      for (let d = path; d && !this.m.dirs.has(d); d = dirname(d)) this.m.dirs.set(d, true)
    })
  }

  /**
   * Moves a file or folder. A text only changes its place: what another device wrote in it
   * meanwhile, sent or not, is in it after the move, and who wrote each word is still known.
   */
  async rename(from: string, to: string): Promise<void> {
    if (!this.has(from) && !this.isDir(from)) throw new Error(`No such path: ${from}`)
    const moved = (p: string) => (p === from ? to : `${to}${p.slice(from.length)}`)
    const inside = (p: string) => p === from || p.startsWith(`${from}/`)
    this.doc.transact(() => {
      const texts = [...this.texts.keys()].filter(([p]) => inside(p))
      const moving = new Set(texts.map(([, key]) => key))
      for (const [p, key] of texts) {
        const at = moved(p)
        // What holds the new name gives way, as a file does on a disk.
        const there = this.texts.keyAt(at)
        if (there !== undefined && !moving.has(there)) this.dropKey(there)
        this.m.places.set(key, at)
        this.texts.changed([key])
        this.m.mtimes.set(at, this.m.mtimes.get(p) ?? this.now())
        this.m.mtimes.delete(p)
      }
      for (const [p, b] of [...this.m.blobs.entries()].filter(([p]) => inside(p))) {
        this.m.blobs.delete(p)
        this.m.blobs.set(moved(p), b)
        this.m.mtimes.set(moved(p), this.m.mtimes.get(p) ?? this.now())
        this.m.mtimes.delete(p)
      }
      for (const p of [...this.m.dirs.keys()].filter(inside)) {
        this.m.dirs.delete(p)
        this.m.dirs.set(moved(p), true)
      }
      for (const [p, meta] of [...this.m.canvases.entries()].filter(([p]) => inside(p))) {
        this.m.canvases.delete(p)
        this.m.canvases.set(moved(p), meta)
        this.m.mtimes.set(moved(p), this.m.mtimes.get(p) ?? this.now())
        this.m.mtimes.delete(p)
      }
      for (const p of [...this.m.keyed.keys()].filter(inside)) {
        this.m.keyed.delete(p)
        this.m.keyed.set(moved(p), 1)
        this.m.mtimes.set(moved(p), this.m.mtimes.get(p) ?? this.now())
        this.m.mtimes.delete(p)
      }
      for (const { map, keys } of this.partKeys(inside))
        for (const k of keys) {
          const i = k.indexOf(SEP)
          const v = map.get(k)!
          map.delete(k)
          map.set(`${moved(k.slice(0, i))}${k.slice(i)}`, v)
        }
      this.touchDirs(to)
    })
  }

  async remove(path: string): Promise<void> {
    const inside = (p: string) => p === path || p.startsWith(`${path}/`)
    for (const p of [...this.local.keys()].filter(inside)) {
      this.local.delete(p)
      try {
        this.device?.save(p, null)
      } catch {
        // Left behind: it is read again only as a recovery copy older than the file.
      }
    }
    this.doc.transact(() => {
      for (const [, key] of [...this.texts.keys()].filter(([p]) => inside(p))) this.dropKey(key)
      for (const p of [...this.m.blobs.keys()].filter(inside)) this.m.blobs.delete(p)
      for (const p of [...this.m.mtimes.keys()].filter(inside)) this.m.mtimes.delete(p)
      for (const p of [...this.m.dirs.keys()].filter(inside)) this.m.dirs.delete(p)
      for (const p of [...this.m.canvases.keys()].filter(inside)) this.m.canvases.delete(p)
      for (const p of [...this.m.keyed.keys()].filter(inside)) this.m.keyed.delete(p)
      for (const { map, keys } of this.partKeys(inside)) keys.forEach((k) => map.delete(k))
    })
  }
}

/** Every file under a folder, device-only files left out. */
async function walk(fs: VaultFs, dir = ''): Promise<{ files: string[]; dirs: string[] }> {
  const files: string[] = []
  const dirs: string[] = []
  for (const e of await fs.list(dir)) {
    const p = join(dir, e.name)
    if (LOCAL.test(p)) continue
    if (e.kind === 'dir') {
      dirs.push(p)
      const sub = await walk(fs, p)
      files.push(...sub.files)
      dirs.push(...sub.dirs)
    } else files.push(p)
  }
  return { files, dirs }
}

/** Move to cloud: copies a vault into a project document. */
export async function vaultToDoc(
  from: VaultFs,
  to: YDocFs,
): Promise<{ files: number; bytes: number }> {
  const { files, dirs } = await walk(from)
  let bytes = 0
  // What goes in now is the book as it was: written before it was shared, never shown as a
  // co-author's recent edit (sync/authors.ts).
  markImported(to.doc)
  for (const d of dirs) await to.mkdir(d)
  for (const p of files) {
    if (TEXT_FILE.test(p)) {
      const t = await from.read(p)
      bytes += t.length
      await to.write(p, t)
    } else {
      const b = await from.readBytes(p)
      bytes += b.byteLength
      await to.writeBytes(p, b)
    }
  }
  return { files: files.length, bytes }
}

/**
 * Download as vault: writes a project document out as plain files. Who wrote what stays with the
 * cloud book: the authors map is not a file, and authorship records lose their `people`.
 */
export async function docToVault(
  from: YDocFs,
  to: VaultFs,
): Promise<{ files: number; missing: string[]; renamed: { from: string; to: string }[] }> {
  const { files, dirs } = await walk(from)
  for (const d of dirs) await to.mkdir(d)
  const missing: string[] = []
  const renamed: { from: string; to: string }[] = []
  // Paths that differ only in case or Unicode form are one file on macOS and Windows.
  const taken = new Set<string>()
  const key = (p: string) => p.normalize('NFC').toLowerCase()
  let written = 0
  for (const p of files) {
    let data: string | Uint8Array
    try {
      data = from.isText(p) ? withoutPeople(p, await from.read(p)) : await from.readBytes(p)
    } catch {
      // Not reachable now (gone from Shiro Cloud, or offline): the rest still comes down.
      missing.push(p)
      continue
    }
    // Never over a file already there, nor over one written a moment ago under another case.
    let at = p
    for (let n = 2; taken.has(key(at)) || (await to.exists(at)); n++) {
      const name = basename(p)
      const dot = name.lastIndexOf('.')
      const stem = dot > 0 ? name.slice(0, dot) : name
      const ext = dot > 0 ? name.slice(dot) : ''
      at = join(dirname(p), `${stem} (${n})${ext}`)
    }
    if (at !== p) renamed.push({ from: p, to: at })
    taken.add(key(at))
    await to.mkdir(dirname(at))
    if (typeof data === 'string') await to.write(at, data)
    else await to.writeBytes(at, data)
    written++
  }
  return { files: written, missing, renamed }
}

export { Y }

/**
 * The cloud project's file system as each writer sees it (AI spec section 8): the private paths
 * (`PRIVATE_PATHS`) go to the writer's own document, the rest to the shared one, and the rest of
 * Shiro reads and writes it as one project.
 */
export class PrivateRoutedFs implements VaultFs {
  constructor(
    readonly shared: VaultFs,
    readonly mine: VaultFs,
  ) {}

  private pick(path: string) {
    return isPrivatePath(path) ? this.mine : this.shared
  }

  async list(dir: string): Promise<VaultEntry[]> {
    if (isPrivatePath(dir)) return this.mine.list(dir)
    const out = new Map<string, VaultEntry>()
    for (const e of await this.shared.list(dir)) {
      const p = dir ? `${dir}/${e.name}` : e.name
      if (!isPrivatePath(p)) out.set(e.name, e)
    }
    // `.shiro` holds private folders: they show from the writer's document.
    for (const e of await this.mine.list(dir)) {
      const p = dir ? `${dir}/${e.name}` : e.name
      if (
        isPrivatePath(p) ||
        (e.kind === 'dir' && PRIVATE_PATHS.some((x) => x.startsWith(`${p}/`)))
      )
        if (!out.has(e.name)) out.set(e.name, e)
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
  }
  read(path: string) {
    return this.pick(path).read(path)
  }
  watchFile(path: string, cb: () => void) {
    return this.pick(path).watchFile?.(path, cb) ?? (() => {})
  }
  liveText(path: string) {
    return this.pick(path).liveText?.(path) ?? null
  }
  write(path: string, text: string) {
    return this.pick(path).write(path, text)
  }
  exists(path: string) {
    return this.pick(path).exists(path)
  }
  mkdir(path: string) {
    return this.pick(path).mkdir(path)
  }
  async rename(from: string, to: string) {
    const a = this.pick(from)
    const b = this.pick(to)
    if (a === b) return a.rename(from, to)
    if (isTextIn(a, from)) await b.write(to, await a.read(from))
    else if (isPrivatePath(to))
      // Kept out of the writer's own document, whose files live in memory only (F11).
      throw new Error(`Files are not kept in private paths: ${to}`)
    else await b.writeBytes(to, await a.readBytes(from))
    await a.remove(from)
  }
  remove(path: string) {
    return this.pick(path).remove(path)
  }
  readBytes(path: string) {
    return this.pick(path).readBytes(path)
  }
  writeBytes(path: string, data: Uint8Array) {
    // The writer's own document keeps its files in memory only (cloud.ts): a file written there
    // would be gone at the next reload. No feature writes one; a new one must not start.
    if (isPrivatePath(path))
      return Promise.reject(new Error(`Files are not kept in private paths: ${path}`))
    return this.pick(path).writeBytes(path, data)
  }
}

/** Whether a path is text, asking the file system when it can tell (YDocFs). */
export function isTextIn(fs: VaultFs, path: string): boolean {
  const ask = (fs as { isText?: (p: string) => boolean }).isText
  if (typeof ask === 'function') return ask.call(fs, path)
  return /\.(md|markdown|txt|json|canvas|ya?ml|html?|css|csv|tsv|xml|svg)$/i.test(path)
}
