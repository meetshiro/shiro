/**
 * The change pipeline (docs/analysis section 10). Every change, from any source (the editor, a
 * co-author, a file changed on disk, sync, Shiro's tools, an MCP client, a plugin, an import),
 * becomes one event on one bus, so nothing goes stale because it was changed outside the editor.
 */
export type ChangeOrigin =
  'writer' | 'co-author' | 'shiro' | `plugin:${string}` | 'external' | 'sync' | 'import'

export interface StoryChange {
  /** Scenes whose text or fields changed, by id. */
  scenes: string[]
  /** World or Research entries that changed, by id. */
  entries: string[]
  /** Any other file under the project, its series or its World, by path. */
  files: string[]
  origin: ChangeOrigin
  /** A scene's text changed, not only its fields. */
  text: boolean
}

export type ChangeListener = (c: StoryChange) => void

const uniq = (xs: string[]) => [...new Set(xs)]

/** A change with every list present and no repeats. */
export function storyChange(c: Partial<StoryChange> & { origin: ChangeOrigin }): StoryChange {
  return {
    scenes: uniq(c.scenes ?? []),
    entries: uniq(c.entries ?? []),
    files: uniq(c.files ?? []),
    origin: c.origin,
    text: !!c.text,
  }
}

/** Two changes as one: used where a burst of events is reported once. Same origin only. */
export function mergeChanges(a: StoryChange, b: StoryChange): StoryChange {
  return storyChange({
    scenes: [...a.scenes, ...b.scenes],
    entries: [...a.entries, ...b.entries],
    files: [...a.files, ...b.files],
    origin: a.origin === b.origin ? a.origin : b.origin,
    text: a.text || b.text,
  })
}

export const isEmptyChange = (c: StoryChange) =>
  !c.scenes.length && !c.entries.length && !c.files.length

/**
 * One bus per open project (`core/src/story/changes.ts` of the spec). Listeners are called in
 * the order they subscribed; one that throws never stops the others.
 */
export class ChangeBus {
  private listeners = new Set<ChangeListener>()
  /** Set while `quiet` runs: what would have been sent, sent once at the end. */
  private held: StoryChange | null = null
  private depth = 0

  on(cb: ChangeListener): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  emit(c: Partial<StoryChange> & { origin: ChangeOrigin }): void {
    const change = storyChange(c)
    if (isEmptyChange(change)) return
    if (this.depth) {
      this.held = this.held ? mergeChanges(this.held, change) : change
      return
    }
    for (const cb of [...this.listeners])
      try {
        cb(change)
      } catch {
        // A listener's failure is its own.
      }
  }

  /**
   * Runs `fn` and sends what it changed as one event at the end: an import, a restore or a split
   * is one change, not one per file.
   */
  async together<T>(fn: () => Promise<T>): Promise<T> {
    this.depth++
    try {
      return await fn()
    } finally {
      this.depth--
      if (!this.depth && this.held) {
        const h = this.held
        this.held = null
        this.emit(h)
      }
    }
  }
}

// ---------------------------------------------------------------- settling (section 10.2)

/** How long a scene must stay the same before it settles, by where its last change came from. */
export const SETTLE_MS: Record<'typing' | 'co-author' | 'file', number> = {
  typing: 30_000,
  'co-author': 30_000,
  file: 5_000,
}

/** The delay that applies to a change of this origin. */
export function settleDelay(origin: ChangeOrigin, typingDelay = SETTLE_MS.typing): number {
  if (origin === 'writer') return typingDelay
  if (origin === 'co-author') return SETTLE_MS['co-author']
  return SETTLE_MS.file
}

export interface SettlerClock {
  now(): number
  set(fn: () => void, ms: number): unknown
  clear(handle: unknown): void
}

const realClock: SettlerClock = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}

/**
 * Settling: a scene is dirty when its text changed, and settles when it has stayed the same for
 * the delay of its last change's origin. The scene the writer is typing in never settles while
 * they type (`busy`).
 */
export class Settler {
  private timers = new Map<string, { handle: unknown; origin: ChangeOrigin; at: number }>()
  private listeners = new Set<(scene: string, origin: ChangeOrigin) => void>()

  constructor(
    private readonly clock: SettlerClock = realClock,
    /** True while the writer types in this scene: settling waits. */
    private readonly busy: (scene: string) => boolean = () => false,
    /** The typing delay (30 s, or an analyzer's `delay`). */
    public typingDelay = SETTLE_MS.typing,
  ) {}

  onSettle(cb: (scene: string, origin: ChangeOrigin) => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  /** Feeds a change from the bus: every scene whose text changed becomes dirty. */
  change(c: StoryChange): void {
    if (!c.text) return
    for (const s of c.scenes) this.dirty(s, c.origin)
  }

  dirty(scene: string, origin: ChangeOrigin): void {
    const was = this.timers.get(scene)
    if (was) this.clock.clear(was.handle)
    const delay = settleDelay(origin, this.typingDelay)
    const at = this.clock.now()
    const handle = this.clock.set(() => this.fire(scene), delay)
    this.timers.set(scene, { handle, origin, at })
  }

  private fire(scene: string) {
    const t = this.timers.get(scene)
    if (!t) return
    if (this.busy(scene)) {
      // Still being typed in: look again after the typing delay.
      this.timers.set(scene, {
        ...t,
        handle: this.clock.set(() => this.fire(scene), this.typingDelay),
      })
      return
    }
    this.timers.delete(scene)
    for (const cb of [...this.listeners])
      try {
        cb(scene, t.origin)
      } catch {
        // As for the bus.
      }
  }

  /** Scenes waiting to settle. */
  pending(): string[] {
    return [...this.timers.keys()]
  }

  /** A scene that went away (deleted, or the project closed) stops waiting. */
  forget(scene?: string): void {
    for (const [id, t] of this.timers)
      if (scene === undefined || id === scene) {
        this.clock.clear(t.handle)
        this.timers.delete(id)
      }
  }
}
