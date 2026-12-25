// What the Hacker nook knows about the writing, the way heronActor.ts knows for the heron: how hot
// the typing runs, the letters just typed, a sentence's end, a goal reached, and a long pause. The
// terminal painter reads it each frame and every scene answers in its own way. Nothing here draws.

/** A key the writer pressed, kept a moment so the scene can show it. */
export interface TypedKey {
  t: number
  ch: string
}

/** A beat in the writing: a sentence ended (`sentence`) or a goal or sprint was reached (`goal`). */
export interface Beat {
  t: number
  kind: 'sentence' | 'goal'
}

/** How long a burst of typing takes to cool by about two thirds, in seconds. */
const COOL = 5
/** Seconds without a key before the scene starts to idle. */
export const IDLE_AFTER = 25
/** How long a goal's celebration lasts. */
export const GOAL_SECONDS = 9

export class TerminalActor {
  private heatAt = 0
  private heatV = 0
  private lastKey = -1e9
  /** The letters typed lately, newest last, for scenes that show the writer's own letters. */
  readonly recent: TypedKey[] = []
  /** Keys typed since the painter last took them. */
  private fresh: TypedKey[] = []
  private beats: Beat[] = []

  /** A key went down. Letters keep their character; anything else counts toward the heat. */
  typed(t: number, ch = '') {
    this.heatV = this.heat(t)
    this.heatAt = t
    // Each key warms the scene a little; a steady 5 keys a second holds it near 0.8.
    this.heatV += (1 - this.heatV) * 0.16
    this.lastKey = t
    const key = { t, ch: ch.length === 1 && ch !== ' ' ? ch : '' }
    this.fresh.push(key)
    if (key.ch) {
      this.recent.push(key)
      if (this.recent.length > 160) this.recent.splice(0, this.recent.length - 160)
    }
    if (this.fresh.length > 64) this.fresh.splice(0, this.fresh.length - 64)
  }

  /** A sentence ended. */
  sentence(t: number) {
    this.typed(t)
    this.beats.push({ t, kind: 'sentence' })
  }

  /** A goal reached or a sprint finished. */
  celebrate(t: number) {
    this.beats.push({ t, kind: 'goal' })
  }

  /** How hot the typing runs, 0 (cold) to 1 (flat out), cooling while the writer stops. */
  heat(t: number): number {
    return this.heatV * Math.exp(-Math.max(0, t - this.heatAt) / COOL)
  }

  /** 0 while the writer types, rising to 1 over a few seconds once they have stopped a while. */
  idle(t: number): number {
    const quiet = t - this.lastKey - IDLE_AFTER
    return quiet <= 0 ? 0 : Math.min(1, quiet / 6)
  }

  /** The keys typed since the last call, oldest first. */
  take(): TypedKey[] {
    const f = this.fresh
    this.fresh = []
    return f
  }

  /** The newest beat of a kind still under way at `t`, and how far through it is (0 to 1). */
  beat(t: number, kind: Beat['kind'], seconds: number): { b: Beat; u: number } | null {
    this.beats = this.beats.filter((b) => t - b.t < GOAL_SECONDS + 1)
    for (let i = this.beats.length - 1; i >= 0; i--) {
      const b = this.beats[i]!
      if (b.kind !== kind) continue
      const u = (t - b.t) / seconds
      if (u >= 0 && u < 1) return { b, u }
    }
    return null
  }

  /** Beats that began since `since`, for scenes that start something once per beat. */
  beatsSince(since: number, t: number): Beat[] {
    return this.beats.filter((b) => b.t > since && b.t <= t)
  }

  /** The last `n` letters typed, as a string; Shiro's own glyphs stand in until there are some. */
  letters(n: number, fallback: string): string {
    const s = this.recent
      .slice(-n)
      .map((k) => k.ch)
      .join('')
    return s.length >= 8 ? s : fallback
  }
}
