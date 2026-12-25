import { countWords, type SaveOptions } from '@shiro/core'
import { onBeforeUnmount, ref } from 'vue'
import { emergency } from './emergency'
import { registerSaver } from './saving'

/**
 * `paused`: the file changed elsewhere while text waits here, and the writer has not chosen yet.
 * `blocked`: the editor could not load the whole file; nothing is saved over it.
 */
export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'paused' | 'blocked'

/**
 * Where the text of what the editor holds lives: a book's scenes and notes (the `Vault` is one),
 * or a Carnet's pages (`pageStore`, docs/specs/2026-12-06-carnet.md, "Editing pages").
 */
export interface SceneStore {
  project: { id: string }
  node(id: string): { id: string; words?: number } | undefined
  readScene(id: string): Promise<{ body: string }>
  saveSceneMerged(
    id: string,
    body: string,
    patch: Record<string, unknown>,
    opts: SaveOptions,
  ): Promise<StoreSave>
  takeSnapshot(id: string, name?: string, now?: Date, opts?: { auto?: boolean }): Promise<unknown>
  addSnapshot(id: string, body: string, at: Date, name?: string): Promise<unknown>
  listSnapshots(id: string): Promise<{ at: string }[]>
  readRecovery(id: string): Promise<string | null>
  writeRecovery(id: string, body: string): Promise<void>
  clearRecovery(id: string): Promise<void>
}

/** What a save did: the item (with its id, given at its first save), the text and the merge. */
export interface StoreSave {
  node: { id: string }
  body: string
  conflicts: number
  theirs: string | null
}

export interface SessionOptions {
  /** Autosave this long after typing stops. */
  idleMs?: number
  /** Save at least this often while typing goes on. */
  maxMs?: number
  /** Recovery copies are written at most this often. */
  recoveryMs?: number
  onSaved?: (id: string) => void
  /**
   * A save merged changes made elsewhere (a co-author, another device, an outside app) into the
   * writer's text. `conflicts` passages both changed; the other version is kept as a snapshot.
   */
  onMerged?: (id: string, result: StoreSave) => void
  /** Snapshot names, in the writer's language. */
  names?: () => Partial<SnapshotNames>
  /**
   * Live editing (docs/coediting/README.md): the scene's text is already in the shared document,
   * keystroke by keystroke. `has`: the scene is bound (no recovery copies: the document is kept on
   * the device). `body`: its text there now, which a save keeps as it is while it does the rest
   * (word counts, snapshots, details); null while the editor is not bound yet. `text`: the shared
   * text the scene's editor is bound to, which tells the vault the file holds the editor's text
   * already (its `SaveOptions.live`).
   */
  live?: {
    has(id: string): boolean
    body(id: string): string | null
    text?(id: string): unknown
  }
}

export interface SnapshotNames {
  /** Taken before the first change of the day to a scene. */
  day: string
  /** Taken after a long stretch of writing in one scene. */
  writing: string
  /** Taken before a save that removes most of a scene's words. */
  shrink: string
  /** The other version, kept when a merge had to choose the writer's words over it. */
  theirs: string
  /** The file as it was, before text recovered from a crash goes over it. */
  recovered: string
}

const NAMES: SnapshotNames = {
  day: 'First change of the day',
  writing: 'After half an hour of writing',
  shrink: 'Before a large cut',
  theirs: 'Other version',
  recovered: 'Before recovered text',
}

/** Text of a scene left while its save was failing. */
interface Left {
  id: string
  body: string
  /** The text its editor started from. */
  base: string | undefined
  vault: SceneStore
}
const leftKey = (v: SceneStore, id: string) => `${v.project.id}\u0000${id}`

/** Writing time in one scene, pauses over a minute not counted, before an automatic snapshot. */
const WRITING_MS = 30 * 60 * 1000

/**
 * Automatic snapshots as a scene is written: before its first change of the day, and after each
 * half hour of writing in it. Old automatic ones are thinned by the vault.
 */
export function autoSnapshots(names: () => SnapshotNames) {
  const checkedToday = new Set<string>()
  let active = 0
  let last = 0
  return async (v: SceneStore, id: string) => {
    const now = Date.now()
    active += Math.min(now - (last || now), 60_000)
    last = now
    const today = new Date().toDateString()
    if (!checkedToday.has(`${id}|${today}`)) {
      checkedToday.add(`${id}|${today}`)
      const list = await v.listSnapshots(id).catch(() => [])
      if (!list.some((x) => new Date(x.at).toDateString() === today))
        await v.takeSnapshot(id, names().day, new Date(), { auto: true }).catch(() => {})
    }
    if (active >= WRITING_MS) {
      active = 0
      await v.takeSnapshot(id, names().writing, new Date(), { auto: true }).catch(() => {})
    }
  }
}

/** A save that leaves less than this share of a scene's words takes a snapshot first. */
const SHRINK = 0.5
/** ... once the scene has at least this many words. */
const SHRINK_MIN = 20
/** Retries after a failed save wait this long, doubling up to the last. */
const RETRY_MS = [2000, 4000, 8000, 16000, 30000, 60000]

/**
 * What a save needs whatever the view: the text the editor started from (to merge with changes
 * made elsewhere), a snapshot before a save that cuts most of a scene, and one of the other
 * version when a merge kept the writer's words over it.
 */
export async function guardedSave(
  v: SceneStore,
  id: string,
  body: string,
  base: string | undefined,
  names: SnapshotNames,
  snapped: Set<string>,
  /** Live editing: the shared text the editor is bound to (`SaveOptions.live`). */
  live?: unknown,
): Promise<StoreSave> {
  const before = v.node(id)?.words ?? 0
  if (before >= SHRINK_MIN && countWords(body) < before * SHRINK && !snapped.has(id)) {
    snapped.add(id)
    await v.takeSnapshot(id, names.shrink).catch(() => {})
  }
  const r = await v.saveSceneMerged(
    id,
    body,
    {},
    {
      typing: true,
      ...(base === undefined ? {} : { base }),
      ...(live == null ? {} : { live }),
    },
  )
  if (r.conflicts && r.theirs !== null)
    await v.addSnapshot(r.node.id, r.theirs, new Date(), names.theirs).catch(() => {})
  return r
}

/**
 * Autosave and crash recovery for one open scene. Text is saved about a second after typing
 * stops; between saves a recovery copy keeps every keystroke safe if the app is killed. A failed
 * save is tried again on a timer and when the device comes back online.
 */
export function useSceneSession(getVault: () => SceneStore | null, opts: SessionOptions = {}) {
  const idle = opts.idleMs ?? 1000
  const max = opts.maxMs ?? 5000
  const recoveryEvery = opts.recoveryMs ?? 250
  const state = ref<SaveState>('saved')
  const error = ref<string | null>(null)

  let id: string | null = null
  let pending: string | null = null
  /** The text the editor holds as saved: what the writer's changes are measured from. */
  let base: string | undefined
  let paused = false
  let blocked = false
  let failures = 0
  const snapped = new Set<string>()
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let maxTimer: ReturnType<typeof setTimeout> | undefined
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> = Promise.resolve()
  /** The text a save under way is writing, and the text the last save left in the file. */
  let inFlight: string | null = null
  let written: string | undefined
  /**
   * Text of scenes left while their save was failing, with the text each editor started from.
   * Kept here and tried again with every save, so moving to another scene never drops it.
   */
  const left = new Map<string, Left>()
  /** The project the open scene was loaded from: its text is only ever saved there. */
  let owner: SceneStore | null = null
  const names = () => ({ ...NAMES, ...opts.names?.() })
  const auto = autoSnapshots(names)

  /** The loads asked for, one after another. */
  let loading: Promise<unknown> = Promise.resolve()

  /**
   * Loads a scene, preferring text left by a crash over the file. Loads run one at a time, in the
   * order asked: a second scene opened while the first is still being read (keys held down, a
   * slow disk) would otherwise share its id, base and unsaved text with it, and one scene's text
   * could be saved into the other's file.
   */
  function load(sceneId: string): Promise<{ body: string; recovered: boolean }> {
    const next = loading.catch(() => undefined).then(() => loadNow(sceneId))
    loading = next
    return next
  }

  async function loadNow(sceneId: string): Promise<{ body: string; recovered: boolean }> {
    await flush()
    const v = getVault()
    if (!v) throw new Error('No project open')
    // Everything is read before the session turns to the scene. While its file is read, the
    // editor on screen is still the one of the scene being left, and a key typed there is that
    // scene's text. With the session already turned to the next scene, that text was taken for
    // the next scene's and saved into its file.
    const doc = await v.readScene(sceneId)
    // A live scene is in the shared document as typed: an older recovery copy must not win.
    // Otherwise a copy kept in the app's storage, when the disk took nothing, is the latest text.
    const live = !!opts.live?.has(sceneId)
    const recovery = live
      ? null
      : (emergency.read(v, sceneId) ?? (await v.readRecovery(sceneId).catch(() => null)))
    if (live) {
      emergency.clear(v, sceneId)
      await v.clearRecovery(sceneId).catch(() => {})
    }
    const recovered = recovery !== null && recovery !== doc.body
    // Text of this scene left here unsaved comes before a recovery copy.
    const kept = left.get(leftKey(v, sceneId))
    if (recovered && !(kept && kept.body !== doc.body)) {
      // The file may have changed since (another app, another device): it is kept first.
      if (doc.body.trim())
        await v.addSnapshot(sceneId, doc.body, new Date(), names().recovered).catch(() => {})
    } else if (recovery !== null && !recovered) {
      emergency.clear(v, sceneId)
      await v.clearRecovery(sceneId).catch(() => {})
    }
    // From here on nothing waits: the session turns to the scene in one go.
    // A recovery copy of the scene being left that still waits goes out as that scene's.
    if (recoveryTimer) {
      clearTimeout(recoveryTimer)
      writeRecovery()
    }
    // The scene being left could not be saved (or its saving was paused, or a key was typed in
    // it while this one was read): its text stays here, tried again with each save, and never
    // goes into the scene opened next, nor into another project than its own.
    if (id && pending !== null) keepLeft(owner ?? v, id, pending, base)
    pending = null
    owner = v
    recoveryTimer = undefined
    id = sceneId
    paused = blocked = false
    failures = 0
    clearTimeout(retryTimer)
    retryTimer = undefined
    snapped.clear()
    base = doc.body
    written = doc.body
    state.value = 'saved'
    error.value = null
    const mine = left.get(leftKey(v, sceneId))
    if (mine) {
      left.delete(leftKey(v, sceneId))
      if (mine.base !== undefined) base = mine.base
      if (mine.body !== doc.body) {
        change(mine.body)
        return { body: mine.body, recovered: true }
      }
    }
    if (recovered) {
      change(recovery)
      return { body: recovery, recovered: true }
    }
    // Text left for another scene is saved shortly, whatever the writer does next.
    if (left.size) retry()
    return { body: doc.body, recovered: false }
  }

  function change(body: string) {
    if (blocked) return
    const v = owner ?? getVault()
    if (v && id && v.node(id)) void auto(v, id)
    pending = body
    if (!paused) state.value = 'dirty'
    clearTimeout(idleTimer)
    if (!(id && opts.live?.has(id))) recoveryTimer ??= setTimeout(writeRecovery, recoveryEvery)
    if (paused) return
    idleTimer = setTimeout(() => void flush(), idle)
    maxTimer ??= setTimeout(() => void flush(), max)
  }

  function writeRecovery() {
    recoveryTimer = undefined
    const v = owner ?? getVault()
    const sceneId = id
    const text = pending
    if (!v || !sceneId || text === null) return
    void v.writeRecovery(sceneId, text).then(
      () => emergency.clear(v, sceneId),
      () => emergency.save(v, sceneId, text),
    )
  }

  /** Saves now if anything is waiting. Safe to call at any time. */
  async function flush(): Promise<void> {
    clearTimeout(idleTimer)
    clearTimeout(maxTimer)
    clearTimeout(retryTimer)
    idleTimer = maxTimer = retryTimer = undefined
    // A recovery copy still waiting goes out now: it is what survives if the save cannot.
    if (recoveryTimer) {
      clearTimeout(recoveryTimer)
      writeRecovery()
    }
    await saving
    const v = owner ?? getVault()
    if (left.size) saving = saveLeft()
    await saving
    if (!v || !id || pending === null || paused || blocked) {
      if (left.size && !retryTimer) retry()
      // Another call took the text while this one waited, and its save is under way: this call
      // ends with it. A caller that reads the file next finds what was typed in it.
      await settle()
      return
    }
    // Live: what is in the shared document now, other writers' changes included, is the text.
    const live = opts.live?.body(id) ?? null
    const body = live ?? pending
    const bound = live === null ? null : opts.live?.text?.(id)
    const sceneId = id
    pending = null
    inFlight = body
    state.value = 'saving'
    // Live, the file holds this text already, and whatever was typed since: the vault keeps the
    // file's text as it is (`bound`) and merges nothing. But when the file does not hold it (the
    // scene's file was renamed or renumbered, so the editor is bound to a shared text that is no
    // longer the file's), the text is merged from the last save's, as for a scene that is not
    // live: the writer's words since then must count as theirs. Measured from the text itself,
    // they would be no change at all and the file's older text would replace them.
    saving = guardedSave(v, sceneId, body, base, names(), snapped, bound)
      .then((r) => {
        inFlight = null
        if (id === sceneId) {
          written = r.body
          id = r.node.id
          // What the file took: the text as asked, or (live) what the file held by then. After a
          // merge the editor still holds the writer's own text until it is shown the merged one.
          base = r.theirs === null ? r.body : body
        }
        emergency.clear(v, sceneId)
        // The save cleared the recovery copy; text typed meanwhile needs its own again now.
        if (pending !== null && id === r.node.id && !opts.live?.has(id)) writeRecovery()
        failures = 0
        error.value = null
        state.value = pending === null ? 'saved' : paused ? 'paused' : 'dirty'
        if (r.theirs !== null) opts.onMerged?.(r.node.id, r)
        opts.onSaved?.(r.node.id)
        if (left.size) retry()
      })
      .catch((e) => {
        inFlight = null
        // Keep the text: the recovery copy holds it, and the save is tried again shortly.
        if (pending === null && id === sceneId) pending = body
        else if (id !== sceneId) keepLeft(v, sceneId, body, base)
        error.value = String(e)
        state.value = 'error'
        retry()
      })
    await saving
  }

  /** Waits for the save under way, and for one started while waiting. */
  async function settle() {
    for (let s: Promise<void> | undefined; s !== saving;) {
      s = saving
      await s
    }
  }

  /**
   * The scene's text in its file, once the file holds everything the writer typed: what to put
   * in the editor after something else wrote the scene (Shiro, an agent, a detail set from a
   * panel). Text typed and not saved yet is not in the file: shown the file as it is, the editor
   * lost those words, and got them back at the next reload once the autosave had written them (a
   * letter typed left the page for a second and came back), or lost them for good when the writer
   * typed on. So what waits is saved first, merged with what the file took meanwhile (from the
   * text of the last save), and the file is read after.
   *
   * Null when the file cannot be told to hold it all: saving is paused, blocked or failing, or
   * the writer types faster than saves land. The editor then keeps the writer's text, and the
   * next save merges the file's in (`onMerged`).
   */
  async function settled(): Promise<string | null> {
    for (let tries = 0; tries < 3; tries++) {
      await flush()
      const v = owner ?? getVault()
      const sceneId = id
      if (!v || !sceneId || !v.node(sceneId) || blocked) return null
      const text = (await v.readScene(sceneId)).body
      if (id !== sceneId) return null
      if (pending === null && state.value === 'saved') return text
    }
    return null
  }

  /**
   * Whether a text read from the scene's file is this session's own doing: the text it started
   * from, the one a save under way is writing, or what its last save left there (the writer's
   * text with changes made elsewhere merged in). Not a change from outside.
   */
  function own(text: string): boolean {
    return text === base || text === inFlight || text === written
  }

  function keepLeft(vault: SceneStore, sceneId: string, body: string, b: string | undefined) {
    // Newer text wins; the base stays the oldest, what the writer's changes are measured from.
    const key = leftKey(vault, sceneId)
    left.set(key, { id: sceneId, body, base: left.get(key)?.base ?? b, vault })
  }

  function retry() {
    clearTimeout(retryTimer)
    const wait = RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]!
    retryTimer = setTimeout(() => {
      retryTimer = undefined
      void flush()
    }, wait)
  }

  /** Scenes left with text not saved: each tried once; those that fail wait for the next try. */
  async function saveLeft() {
    for (const [key, l] of [...left]) {
      try {
        const r = await guardedSave(l.vault, l.id, l.body, l.base, names(), snapped)
        left.delete(key)
        emergency.clear(l.vault, l.id)
        if (r.theirs !== null) opts.onMerged?.(r.node.id, r)
        opts.onSaved?.(r.node.id)
      } catch {
        // Kept, with its recovery copy on disk.
      }
    }
  }

  /**
   * Stops saving until `resume`: the file changed elsewhere and the writer chooses what to keep.
   * Recovery copies go on.
   */
  function pause() {
    paused = true
    clearTimeout(idleTimer)
    clearTimeout(maxTimer)
    idleTimer = maxTimer = undefined
    if (state.value !== 'saving') state.value = 'paused'
  }
  /**
   * Saving again. `keepMine`: the text waiting here is saved over the file; with `base` (the
   * file as it is now), it is merged with the file instead.
   */
  async function resume(opt: { base?: string } = {}) {
    paused = false
    if (opt.base !== undefined) base = opt.base
    if (pending !== null) {
      state.value = 'dirty'
      await flush()
    } else state.value = 'saved'
  }
  /** Drops the text waiting to be saved, as when the writer takes the version on disk. */
  async function discard(nextBase?: string) {
    pending = null
    paused = false
    clearTimeout(idleTimer)
    clearTimeout(maxTimer)
    clearTimeout(recoveryTimer)
    idleTimer = maxTimer = recoveryTimer = undefined
    if (nextBase !== undefined) base = nextBase
    state.value = 'saved'
    const v = owner ?? getVault()
    if (v && id) {
      emergency.clear(v, id)
      await v.clearRecovery(id).catch(() => {})
    }
  }
  /** The editor could not hold all of the file: nothing will be saved over it. */
  function block(reason: string) {
    blocked = true
    pending = null
    clearTimeout(idleTimer)
    clearTimeout(maxTimer)
    clearTimeout(recoveryTimer)
    idleTimer = maxTimer = recoveryTimer = undefined
    error.value = reason
    state.value = 'blocked'
  }
  /** The text the editor holds now counts as saved (it was put there from the file). */
  function rebase(body: string) {
    base = body
    written = body
  }

  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush()
  }
  // Leaving with text not yet saved: save, and ask the browser to hold the page a moment. A live
  // scene's text is in the shared document as typed, and so in its device copy: its save adds
  // nothing to keep, so nothing is asked for it (cloud.ts asks when that copy cannot be kept).
  const onUnload = (e: BeforeUnloadEvent) => {
    const live = !!id && !!opts.live?.has(id)
    void flush()
    const waits = pending !== null || state.value === 'saving' || state.value === 'error'
    if (left.size || (waits && !live)) {
      e.preventDefault()
      e.returnValue = ''
    }
  }
  const onOnline = () => {
    if (state.value === 'error') void flush()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', onUnload)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onHide)
  }
  const unregister = registerSaver({
    flush,
    unsaved: () => pending !== null || left.size > 0 || state.value === 'saving',
  })
  onBeforeUnmount(() => {
    void flush().finally(() => {
      // Still not saved (a failing disk): it stays with the savers the window saves on closing.
      if (pending === null && !left.size) unregister()
    })
    clearTimeout(retryTimer)
    window.removeEventListener('beforeunload', onUnload)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onHide)
  })

  return {
    state,
    error,
    load,
    change,
    flush,
    pause,
    resume,
    discard,
    block,
    rebase,
    settled,
    own,
    /** Text typed and not yet saved, if any. */
    pending: () => pending,
    /** Whether any text, in this scene or one left, waits to be saved. */
    unsaved: () => pending !== null || left.size > 0 || state.value === 'saving',
    base: () => base,
    currentId: () => id,
  }
}
