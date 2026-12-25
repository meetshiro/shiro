import type { Attachment, AttachmentKind } from '@shiro/ai'
import {
  nextTick,
  onScopeDispose,
  reactive,
  ref,
  toRaw,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue'
import type { Pending } from './useAttachments'

/**
 * What the writer gives Spark before Read it (docs/start-with-ai, "Spark"): the text and the files.
 * It belongs to the page, not to the box: going back to the doors and coming again, closing New project, a reload or a crash give it back as it was.
 */
export interface SparkDraft {
  /** The book's title, on New project: the box's page holds it. */
  title: string
  text: string
  files: Pending[]
}

export function emptySpark(text = ''): SparkDraft {
  return { title: '', text, files: [] }
}

/** Nothing worth keeping: a title alone is not notes. */
export function sparkIsEmpty(d: SparkDraft): boolean {
  return !d.text.trim() && d.files.length === 0
}

/** A draft no one came back to in 30 days is let go. */
export const DRAFT_DAYS = 30
/** Files waiting for a book that is not made yet are kept on the device up to this much in all. */
export const DRAFT_FILE_BYTES = 40 * 1024 * 1024

/**
 * A file as kept: saved already (`att`), or, while it waits for the book, its bytes, kept once
 * under a key of their own (`bytes`) so a change to the words never reads or writes them again.
 * A draft kept before (`v: 1`) held the bytes in the record itself (`data`): it still loads.
 */
interface KeptFile {
  id: number
  name: string
  kind: AttachmentKind
  att?: Pending['att']
  bytes?: string
  data?: Uint8Array
}
/** A draft as kept on the device. */
export interface KeptDraft {
  v: 2
  /** When it last changed (ms). */
  at: number
  title: string
  text: string
  files: KeptFile[]
  /** Files too large to keep on the device: named, to add again. */
  left: string[]
}

/**
 * The draft as kept, its waiting files named by the key their bytes are kept under (`bytesOf`),
 * up to `DRAFT_FILE_BYTES` in all; the others are named in `left`, to add again.
 */
export function keptOf(d: SparkDraft, at: number, bytesOf: (f: File) => string): KeptDraft {
  const files: KeptFile[] = []
  const left: string[] = []
  let bytes = 0
  for (const p of d.files) {
    if (p.att) {
      files.push({ id: p.id, name: p.name, kind: p.kind, att: JSON.parse(JSON.stringify(p.att)) })
      continue
    }
    if (!p.file) continue
    if (bytes + p.file.size > DRAFT_FILE_BYTES) {
      left.push(p.name)
      continue
    }
    bytes += p.file.size
    files.push({ id: p.id, name: p.name, kind: p.kind, bytes: bytesOf(p.file) })
  }
  return { v: 2, at, title: d.title, text: d.text, files, left }
}

/**
 * The draft from what was kept, the waiting files' bytes read already into `data`; null when it is
 * too old or not one. A file with neither its saved copy nor its bytes is left out: no one is
 * saving it any more, and its chip would say "saving" for good.
 */
export function draftOf(
  k: unknown,
  now: number,
): { draft: SparkDraft; at: number; left: string[] } | null {
  const kept = k as Partial<Omit<KeptDraft, 'v'>> & { v?: unknown }
  if (!kept || (kept.v !== 1 && kept.v !== 2) || typeof kept.at !== 'number') return null
  if (now - kept.at > DRAFT_DAYS * 86_400_000) return null
  const list = Array.isArray(kept.files) ? kept.files : []
  const draft: SparkDraft = {
    title: typeof kept.title === 'string' ? kept.title : '',
    text: typeof kept.text === 'string' ? kept.text : '',
    files: list.flatMap((f): Pending[] =>
      !f || typeof f !== 'object'
        ? []
        : f.att
          ? [{ id: f.id, name: f.name, kind: f.kind, att: f.att }]
          : f.data instanceof Uint8Array
            ? [
                {
                  id: f.id,
                  name: f.name,
                  kind: f.kind,
                  file: new File([f.data as BlobPart], f.name),
                },
              ]
            : [],
    ),
  }
  const left = Array.isArray(kept.left) ? kept.left.filter((x) => typeof x === 'string') : []
  return sparkIsEmpty(draft) ? null : { draft, at: kept.at, left }
}

// ---------------------------------------------------------------- where drafts are kept

const DB = 'shiro-drafts'
const STORE = 'spark'

/**
 * The live drafts of this session, by key: what the page shows comes back as it was, files and all,
 * even where the device keeps nothing (a private window, an encrypted book).
 */
const live = new Map<string, { draft: SparkDraft; at: number; left: string[]; sealed?: boolean }>()
/** Each draft's waiting files whose bytes are on the device, by the key they are kept under. */
const keptBytes = new Map<string, Map<File, string>>()
/** How many times each draft was let go of: a keep asked for before that writes nothing. */
const forgotten = new Map<string, number>()
/** Each draft's writes, one after another: forgetting waits for the one in flight. */
const writes = new Map<string, Promise<void>>()
/** The boxes open, to take a file saved after the box that took it moved on. */
const boxes = new Set<{
  key: () => string | null
  take: (id: number, name: string, att: Attachment | null) => void
}>()

let db: Promise<IDBDatabase | null> | null = null
function open(): Promise<IDBDatabase | null> {
  return (db ??= new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null)
    try {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(STORE)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  }))
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) {
  const d = await open()
  if (!d) return undefined
  return new Promise<T | undefined>((resolve) => {
    try {
      const r = f(d.transaction(STORE, mode).objectStore(STORE))
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
}
/** Runs a write of a draft's after the ones before it. */
function writing(key: string, f: () => Promise<void>): Promise<void> {
  const p = (writes.get(key) ?? Promise.resolve()).then(f).catch(() => {})
  writes.set(key, p)
  void p.then(() => writes.get(key) === p && writes.delete(key))
  return p
}
let made = 0
const bytesKey = (key: string) => `${key}\u0000${Date.now().toString(36)}.${(made++).toString(36)}`

/**
 * Writes a draft: the bytes of the files not on the device yet, then the record, then lets go of
 * the bytes of files no longer in it.
 */
async function store(key: string, d: SparkDraft, at: number): Promise<KeptDraft> {
  const known = keptBytes.get(key) ?? new Map<File, string>()
  keptBytes.set(key, known)
  const fresh = new Map<File, string>()
  const kept = keptOf(d, at, (file) => {
    // The file itself, never the draft's proxy of it: the same file is found again.
    const f = toRaw(file)
    const k = known.get(f) ?? fresh.get(f) ?? bytesKey(key)
    if (!known.has(f)) fresh.set(f, k)
    return k
  })
  for (const [f, k] of fresh) {
    const bytes = new Uint8Array(await f.arrayBuffer())
    await run('readwrite', (s) => s.put(bytes, k))
    known.set(f, k)
  }
  await run('readwrite', (s) => s.put(kept, key))
  const used = new Set(kept.files.map((f) => f.bytes))
  for (const [f, k] of [...known])
    if (!used.has(k)) {
      known.delete(f)
      await run('readwrite', (s) => s.delete(k))
    }
  return kept
}
/** Takes a draft and its files' bytes off the device. */
function erase(key: string): Promise<void> {
  return writing(key, async () => {
    const was = await run<unknown>('readonly', (s) => s.get(key))
    const files = (was as Partial<KeptDraft> | undefined)?.files
    const keys = new Set([
      ...(keptBytes.get(key)?.values() ?? []),
      ...(Array.isArray(files)
        ? files.flatMap((f) => (typeof f?.bytes === 'string' ? [f.bytes] : []))
        : []),
    ])
    keptBytes.delete(key)
    for (const k of keys) await run('readwrite', (s) => s.delete(k))
    await run('readwrite', (s) => s.delete(key))
  })
}
/** A draft as the device keeps it, its waiting files' bytes read back; null when there is none. */
async function readKept(key: string, now: number) {
  const k = await run<unknown>('readonly', (s) => s.get(key))
  const rec = k as Partial<KeptDraft> | undefined
  if (!rec || typeof rec !== 'object' || !Array.isArray(rec.files)) return draftOf(k, now)
  const files = await Promise.all(
    rec.files.map(async (f) => {
      if (!f || typeof f !== 'object' || typeof f.bytes !== 'string') return f
      const data = await run<unknown>('readonly', (s) => s.get(f.bytes!))
      return data instanceof Uint8Array ? { ...f, data } : { ...f, bytes: undefined }
    }),
  )
  const got = draftOf({ ...rec, files }, now)
  if (!got) return null
  // The files given back are those already on the device: never written a second time.
  const known = new Map<File, string>()
  for (const p of got.draft.files) {
    const b = files.find((f) => f?.id === p.id)?.bytes
    if (p.file && b) known.set(p.file, b)
  }
  keptBytes.set(key, known)
  return got
}

/** Lets go of a draft, here and on the device, once a write of it in flight is done. */
export async function forgetSparkDraft(key: string): Promise<void> {
  live.delete(key)
  forgotten.set(key, (forgotten.get(key) ?? 0) + 1)
  await erase(key)
}

/** The key a book's draft is kept under (From an idea, in the book). */
export const bookDraftKey = (id: string) => `book:${id}`

/**
 * A file saved after the box that took it closed or moved on: its saved copy goes into the draft
 * kept for `key` and into any box open on it; one that could not be saved leaves both.
 */
function settled(key: string, id: number, name: string, att: Attachment | null) {
  for (const b of boxes) if (b.key() === key) b.take(id, name, att)
  const here = live.get(key)
  if (!here) return
  here.draft = { ...here.draft, files: swapIn(here.draft.files, id, name, att) }
  if (!here.sealed) void writing(key, () => store(key, here.draft, here.at).then(() => {}))
}
/** The files with one being saved given its saved copy, or taken out when it could not be. */
function swapIn(files: Pending[], id: number, name: string, att: Attachment | null): Pending[] {
  const i = files.findIndex((f) => f.id === id && f.name === name && !f.att)
  if (!att) return i < 0 ? files : files.filter((_, j) => j !== i)
  const saved = { name: att.name, kind: att.kind, att }
  if (i >= 0) return files.map((f, j) => (j === i ? { id, ...saved } : f))
  return [...files, { id: files.reduce((n, f) => Math.max(n, f.id + 1), 0), ...saved }]
}

/**
 * The Spark draft kept under `key` (`new-book:<account>`, `book:<id>`): loaded once, then kept a
 * moment after each change. An encrypted book's (`sealed`) lives only in memory, and a copy already
 * on the device is erased: its words never sit on the disk in the clear.
 */
export function useSparkDraft(o: {
  key: MaybeRefOrGetter<string | null>
  sealed?: MaybeRefOrGetter<boolean>
  /** Where there is no draft: what the box starts with (an earlier Spark's words). */
  initial?: () => Partial<Pick<SparkDraft, 'text' | 'files'>>
}) {
  const draft = reactive<SparkDraft>(emptySpark())
  /** When the draft given back was last changed, on an earlier visit; null when it is new. */
  const restored = ref<number | null>(null)
  /** Files the device could not keep, to add again. */
  const left = ref<string[]>([])
  /** What Start over cleared, to bring back until the writer types again. */
  const cleared = ref<SparkDraft | null>(null)
  const loaded = ref(false)
  let quiet = false
  let timer: ReturnType<typeof setTimeout> | null = null
  /** The key the draft on screen was loaded under: a change of key keeps it there first. */
  let current: string | null = null

  function fill(d: SparkDraft) {
    quiet = true
    draft.title = d.title
    draft.text = d.text
    draft.files = [...d.files]
    // After the watcher has seen the change: filling is not the writer's typing.
    void nextTick(() => (quiet = false))
  }

  async function load() {
    loaded.value = false
    restored.value = null
    left.value = []
    cleared.value = null
    const key = toValue(o.key)
    current = key
    const start = startOf()
    startedWith = null
    if (!key) {
      fill(start)
      loaded.value = true
      return
    }
    const here = live.get(key)
    const kept = here ?? (toValue(o.sealed) ? null : await readKept(key, Date.now()))
    // Another key came while this one was read: its own load fills the box.
    if (current !== key) return
    if (kept) {
      // A file still being saved when its box closed: its save lands in the draft by itself
      // (`settled`); until then it is not shown as saving, for no one may be saving it.
      fill({ ...kept.draft, files: kept.draft.files.filter((f) => f.att || f.file) })
      restored.value = kept.at
      left.value = kept.left
      if (!here) live.set(key, kept)
    } else {
      fill(start)
      startedWith = sameAs(start)
    }
    loaded.value = true
  }

  /** What the box starts with where there is no draft. */
  const startOf = (): SparkDraft => ({
    ...emptySpark(o.initial?.().text ?? ''),
    files: o.initial?.().files ?? [],
  })
  /** A draft's words and files, to compare. */
  const sameAs = (d: SparkDraft) =>
    JSON.stringify([d.text, d.files.map((f) => [f.name, f.att?.path ?? ''])])
  /** What the box was filled with from `initial`, while the writer has not changed it. */
  let startedWith: string | null = null
  // What the box starts with can come later than the box (the book's notes and files still being
  // read as it opens): the box takes it, as long as the writer has not changed what it held.
  watch(
    () => (o.initial ? sameAs(startOf()) : null),
    (now) => {
      if (!now || startedWith === null || now === startedWith || !loaded.value) return
      if (sameAs(draft) !== startedWith) return void (startedWith = null)
      const title = draft.title
      fill({ ...startOf(), title })
      startedWith = now
    },
  )

  const snapshot = (): SparkDraft => ({
    ...draft,
    files: [...draft.files],
  })
  /** How many times the draft had been let go of when the change to keep was made. */
  let since = 0
  const lettings = () => (current ? (forgotten.get(current) ?? 0) : 0)
  async function keep() {
    timer = null
    const key = current
    // Let go of since the change (Start pressed, the setting up left): nothing comes back.
    if (!key || since !== lettings()) return
    const d = snapshot()
    if (sparkIsEmpty(d)) return void forgetSparkDraft(key)
    const at = Date.now()
    const sealed = !!toValue(o.sealed)
    live.set(key, { draft: d, at, left: left.value, sealed })
    if (sealed) return void erase(key)
    await writing(key, async () => {
      const kept = await store(key, d, at)
      if (current === key) left.value = kept.left
    })
  }
  function flush() {
    if (!timer) return
    clearTimeout(timer)
    void keep()
  }

  watch(
    draft,
    () => {
      if (quiet || !loaded.value) return
      if (cleared.value && !sparkIsEmpty(draft)) cleared.value = null
      if (timer) clearTimeout(timer)
      since = lettings()
      timer = setTimeout(() => void keep(), 400)
    },
    { deep: true },
  )
  // An encrypted book's words leave the disk as soon as the place says so.
  watch(
    () => toValue(o.sealed),
    (sealed) => {
      const key = current
      if (!key || !loaded.value) return
      since = lettings()
      if (sealed) void erase(key)
      else if (!sparkIsEmpty(draft)) void keep()
    },
  )
  watch(
    () => toValue(o.key),
    () => {
      flush()
      void load()
    },
    { immediate: true },
  )

  const onHide = () => flush()
  globalThis.addEventListener?.('pagehide', onHide)
  // The box closing (its page, or the scope it lives in) keeps what waited to be kept.
  onScopeDispose(() => {
    globalThis.removeEventListener?.('pagehide', onHide)
    flush()
  })

  /** A file saved late, into this box: as `settled` puts it in the draft kept. */
  function take(id: number, name: string, att: Attachment | null) {
    draft.files = swapIn(draft.files, id, name, att)
  }
  const box = { key: () => (loaded.value ? current : null), take }
  boxes.add(box)
  onScopeDispose(() => boxes.delete(box))
  /**
   * Where a file added now goes once saved (in a book, where files are saved as they are added):
   * this box's draft, as it is kept, even when the box has closed or moved on by then.
   */
  function settler() {
    const key = current
    return (id: number, name: string, att: Attachment | null) =>
      key ? settled(key, id, name, att) : take(id, name, att)
  }

  /** Start over: the box empties, and the draft can come back until the writer types again. */
  function startOver() {
    startedWith = null
    if (timer) clearTimeout(timer)
    timer = null
    cleared.value = snapshot()
    fill({ ...emptySpark(), title: draft.title })
    restored.value = null
    left.value = []
    if (current) void forgetSparkDraft(current)
  }
  function bringBack() {
    if (!cleared.value) return
    const d = cleared.value
    cleared.value = null
    draft.title = d.title
    draft.text = d.text
    draft.files = [...d.files]
  }
  /**
   * The book is made: the draft has done its work and leaves the device. What is on screen stays
   * while the page closes over it; `reset` empties the box once it is gone.
   */
  async function done() {
    startedWith = null
    if (timer) clearTimeout(timer)
    timer = null
    restored.value = null
    cleared.value = null
    left.value = []
    const key = current
    loaded.value = false
    if (key) await forgetSparkDraft(key)
  }
  function reset() {
    fill(emptySpark())
    loaded.value = true
  }

  return {
    draft,
    restored,
    left,
    cleared,
    loaded,
    startOver,
    bringBack,
    done,
    reset,
    flush,
    settler,
  }
}

export type SparkKeeper = ReturnType<typeof useSparkDraft>
