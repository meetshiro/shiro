import { readAlternative, saveAlternative, type Vault } from '@shiro/core'
import { onBeforeUnmount, ref } from 'vue'
import { emergency } from './emergency'
import { registerSaver } from './saving'
import { autoSnapshots, guardedSave, type SaveState, type SessionOptions } from './useSceneSession'

/**
 * Autosave and crash recovery for several scenes edited as one text (Write's continuous view).
 * Each scene saves to its own file, on the same rhythm as a single scene: about a second after
 * typing stops, at least every five seconds, with a recovery copy of every keystroke in between.
 */
export function useScenesSession(
  getVault: () => Vault | null,
  opts: SessionOptions & {
    /**
     * The alternative open for a scene, if one that isn't in the book is (docs/alternatives): its
     * section shows and saves that alternative's text, never the scene's.
     */
    alternativeOf?: (scene: string) => string | null
  } = {},
) {
  const idle = opts.idleMs ?? 1000
  const max = opts.maxMs ?? 5000
  const recoveryEvery = opts.recoveryMs ?? 250
  const state = ref<SaveState>('saved')
  const error = ref<string | null>(null)

  const pending = new Map<string, string>()
  /** Each scene's text as the editor holds it saved: what the writer's changes are measured from. */
  const bases = new Map<string, string>()
  const snapped = new Set<string>()
  let failures = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  const names = () => ({
    day: 'First change of the day',
    writing: 'After half an hour of writing',
    shrink: 'Before a large cut',
    theirs: 'Other version',
    recovered: 'Before recovered text',
    ...opts.names?.(),
  })
  const auto = autoSnapshots(names)
  /** Scenes saved for the first time get an id; edits to the old one go to the new one. */
  const renamed = new Map<string, string>()
  const idOf = (id: string) => renamed.get(id) ?? id
  /** The alternative each scene's section was loaded with: what it shows, and where it saves. */
  const shown = new Map<string, string>()
  /** The alternative a waiting text was typed in, so a switch meanwhile never sends it astray. */
  const pendingAlt = new Map<string, string | null>()
  /** The save under way holds text no live document holds (a scene not live, an alternative). */
  let unkeptInFlight = false
  /** A scene's text as its section shows it: the alternative it was loaded with, else the file. */
  async function readShown(v: Vault, id: string): Promise<string> {
    const alt = shown.get(id)
    return alt ? readAlternative(v, id, alt) : (await v.readScene(id)).body
  }
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let maxTimer: ReturnType<typeof setTimeout> | undefined
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> = Promise.resolve()
  /** The project the scenes were loaded from: their text is only ever saved there. */
  let owner: Vault | null = null

  /** The loads asked for, one after another: the newest is the last to give its texts. */
  let loading: Promise<unknown> = Promise.resolve()
  /** Each load under way: the scenes typed in since it began, with their text as last typed. */
  const typedSince = new Set<Map<string, string>>()

  /** Loads scenes in order, preferring text left by a crash over the file. */
  function load(ids: string[]): Promise<{ bodies: Map<string, string>; recovered: string[] }> {
    const next = loading.catch(() => undefined).then(() => loadNow(ids))
    loading = next
    return next
  }

  async function loadNow(
    ids: string[],
  ): Promise<{ bodies: Map<string, string>; recovered: string[] }> {
    await flush()
    const v = getVault()
    if (!v) throw new Error('No project open')
    // The files are read before anything of the session changes: while they are read, the
    // editor on screen is still the one before, and its saves go on with the texts they are
    // measured from. What is typed in it meanwhile is noted, scene by scene.
    const typed = new Map<string, string>()
    typedSince.add(typed)
    const read = new Map<string, string>()
    const bodies = new Map<string, string>()
    const recovered: string[] = []
    const alts = new Map<string, string>()
    try {
      for (const id of ids) {
        const alt = opts.alternativeOf?.(id) ?? null
        if (alt) {
          // An alternative has no recovery copy of its own here: a scene's copy is the book's.
          const text = await readAlternative(v, id, alt).catch(() => null)
          if (text !== null) {
            alts.set(id, alt)
            read.set(id, text)
            bodies.set(id, text)
            continue
          }
        }
        const doc = await v.readScene(id)
        const live = !!opts.live?.has(id)
        const recovery = live
          ? null
          : (emergency.read(v, id) ?? (await v.readRecovery(id).catch(() => null)))
        if (live) {
          emergency.clear(v, id)
          await v.clearRecovery(id).catch(() => {})
        }
        read.set(id, doc.body)
        if (recovery !== null && recovery !== doc.body) {
          // The file may have changed since (another app, another device): it is kept first.
          if (doc.body.trim())
            await v.addSnapshot(id, doc.body, new Date(), names().recovered).catch(() => {})
          bodies.set(id, recovery)
          recovered.push(id)
        } else {
          bodies.set(id, doc.body)
          if (recovery !== null) {
            emergency.clear(v, id)
            await v.clearRecovery(id).catch(() => {})
          }
        }
      }
    } finally {
      typedSince.delete(typed)
    }
    // From here on nothing waits: the session turns to the texts read in one go.
    owner = v
    snapped.clear()
    shown.clear()
    for (const [id, alt] of alts) shown.set(id, alt)
    let waiting = false
    for (const id of ids) {
      const now = idOf(id)
      const text = typed.get(now)
      if (text === undefined) {
        bases.delete(now)
        bases.set(id, read.get(id)!)
        continue
      }
      // Typed while the files were read (the editor on screen was still the one before): that
      // text is the scene's, whether it still waits or its save ran meanwhile. Built from the
      // file as read, the new editor would be without it, and the next keystroke would save
      // the file without those words. It stays measured from the text it was typed in: a
      // change made to the file elsewhere is merged at its save, not written over.
      bodies.set(id, text)
      const base = bases.get(now) ?? read.get(id)!
      bases.delete(now)
      bases.set(id, base)
      if (pending.has(now)) waiting = true
    }
    renamed.clear()
    // Scenes no longer in the view keep theirs only while their text waits to be saved.
    for (const id of [...bases.keys()]) if (!ids.includes(id) && !pending.has(id)) bases.delete(id)
    if (!waiting && !pending.size) state.value = 'saved'
    for (const id of recovered) change(id, bodies.get(id)!)
    return { bodies, recovered }
  }

  function change(id: string, body: string) {
    const v = owner ?? getVault()
    if (v?.node(idOf(id))) void auto(v, idOf(id))
    pending.set(idOf(id), body)
    pendingAlt.set(idOf(id), shown.get(idOf(id)) ?? null)
    for (const typed of typedSince) typed.set(idOf(id), body)
    state.value = 'dirty'
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => void flush(), idle)
    maxTimer ??= setTimeout(() => void flush(), max)
    if (!opts.live?.has(idOf(id)) && !shown.has(idOf(id)))
      recoveryTimer ??= setTimeout(writeRecovery, recoveryEvery)
  }

  function writeRecovery() {
    recoveryTimer = undefined
    const v = owner ?? getVault()
    if (v)
      for (const [id, body] of pending)
        if (!pendingAlt.get(id))
          void v.writeRecovery(id, body).then(
            () => emergency.clear(v, id),
            () => emergency.save(v, id, body),
          )
  }

  /** Saves every scene waiting. Safe to call at any time. */
  async function flush(): Promise<void> {
    clearTimeout(idleTimer)
    clearTimeout(maxTimer)
    clearTimeout(retryTimer)
    idleTimer = maxTimer = retryTimer = undefined
    if (recoveryTimer) {
      clearTimeout(recoveryTimer)
      writeRecovery()
    }
    await saving
    const v = owner ?? getVault()
    if (!v || !pending.size) {
      // Another call took the text while this one waited, and its save is under way: this call
      // ends with it. A caller that reads the files next finds what was typed in them.
      await settle()
      return
    }
    const batch = [...pending].map(([id, body]) => [id, body, pendingAlt.get(id) ?? null] as const)
    pending.clear()
    pendingAlt.clear()
    state.value = 'saving'
    unkeptInFlight = batch.some(([id, , alt]) => !!alt || !opts.live?.has(id))
    saving = (async () => {
      let failed: unknown = null
      for (const [id, typed, alt] of batch) {
        if (alt) {
          // Typed in an alternative: its own file, merged from the text it was typed from.
          try {
            const r = await saveAlternative(v, id, alt, typed, {
              base: bases.get(id),
              typing: true,
            })
            bases.set(id, r.body)
            opts.onSaved?.(id)
          } catch (e) {
            if (!pending.has(id)) {
              pending.set(id, typed)
              pendingAlt.set(id, alt)
            }
            failed ??= e
          }
          continue
        }
        // Live: the shared document's text is the scene's, other writers' changes included.
        const live = opts.live?.body(id) ?? null
        const body = live ?? typed
        const bound = live === null ? null : opts.live?.text?.(id)
        try {
          // Live, the file's text is kept as it is; else merged from the last save's text: see
          // useSceneSession's flush.
          const r = await guardedSave(v, id, body, bases.get(id), names(), snapped, bound)
          const node = r.node
          bases.delete(id)
          bases.set(node.id, r.theirs === null ? r.body : body)
          emergency.clear(v, id)
          if (node.id !== id) renamed.set(id, node.id)
          // The save cleared this scene's recovery copy; text typed in it meanwhile needs one.
          const newer = pending.get(node.id)
          if (newer !== undefined && !opts.live?.has(node.id))
            void v.writeRecovery(node.id, newer).catch(() => {})
          if (r.theirs !== null) opts.onMerged?.(node.id, r)
          opts.onSaved?.(node.id)
        } catch (e) {
          // Keep this scene's text, retried shortly with its recovery copy holding it meanwhile.
          // The scenes after it are still saved: one that cannot be never holds up the rest.
          if (!pending.has(id)) {
            pending.set(id, body)
            pendingAlt.set(id, null)
          }
          failed ??= e
        }
      }
      if (failed !== null) {
        error.value = String(failed)
        state.value = 'error'
        const wait = [2000, 4000, 8000, 16000, 30000, 60000][Math.min(failures++, 5)]!
        retryTimer = setTimeout(() => void flush(), wait)
        return
      }
      failures = 0
      error.value = null
      state.value = pending.size ? 'dirty' : 'saved'
    })().finally(() => (unkeptInFlight = false))
    await saving
  }

  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush()
  }
  // A live scene's text is in the shared document as typed (see useSceneSession): only text
  // typed elsewhere (a scene not live, an alternative) is worth holding the page for.
  const onUnload = (e: BeforeUnloadEvent) => {
    const held = [...pending].some(([id]) => !!pendingAlt.get(id) || !opts.live?.has(id))
    void flush()
    if (held || unkeptInFlight) {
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
    unsaved: () => pending.size > 0 || state.value === 'saving',
  })
  onBeforeUnmount(() => {
    void flush().finally(() => {
      if (!pending.size) unregister()
    })
    clearTimeout(retryTimer)
    window.removeEventListener('beforeunload', onUnload)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onHide)
  })

  /** Waits for the save under way, and for one started while waiting. */
  async function settle() {
    for (let s: Promise<void> | undefined; s !== saving;) {
      s = saving
      await s
    }
  }

  /**
   * A scene's text in its file, once the file holds everything the writer typed in it: what to
   * put in its section after something else wrote the scene (Shiro, an agent). What waits is
   * saved first, merged with what the file took meanwhile; see `useSceneSession`'s `settled`.
   * Null when the file cannot be told to hold it all: the section keeps the writer's text.
   */
  async function settled(id: string): Promise<string | null> {
    for (let tries = 0; tries < 3; tries++) {
      await flush()
      const v = owner ?? getVault()
      const scene = idOf(id)
      if (!v || !v.node(scene)) return null
      const text = await readShown(v, scene)
      if (!pending.has(idOf(id)) && state.value !== 'saving') return text
    }
    return null
  }

  /** A scene's text was put in the editor from its file: changes are measured from it. */
  function rebase(id: string, body: string) {
    bases.set(idOf(id), body)
  }
  /** The text last loaded or saved for a scene: its file holding it is not an outside change. */
  function base(id: string): string | undefined {
    return bases.get(idOf(id))
  }

  return {
    state,
    error,
    load,
    change,
    flush,
    idOf,
    rebase,
    base,
    settled,
    /** The alternative a scene's section shows, if any. */
    shownAlt: (id: string) => shown.get(idOf(id)) ?? null,
    /** A scene's text as its section shows it. */
    readShown: (id: string) => {
      const v = owner ?? getVault()
      return v ? readShown(v, idOf(id)) : Promise.resolve('')
    },
    pending: () => pending,
  }
}
