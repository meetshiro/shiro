import { AFTER_HOURS, PX_H, PX_W, type AfterHoursStop } from './afterHours'
import type { PaintOptions } from './pond'

// The After hours nook's painter: each stop is drawn at 320×180 into a small canvas, then scaled up
// with no smoothing to cover the screen, so the pixels stay crisp. The town lights up with the day's
// words (PaintOptions.lit), the rain and the middle washer follow the typing, a tram passes every ten
// minutes (onEvent rings its bell), and a goal sends the heron across the canal.

/** Seconds between two trams, and how long one takes to pass. */
export const TRAM_EVERY = 600
const TRAM_PASS = 10

export type AfterHoursEvent = 'tram'

/** Where a tram is at session time `t`: 0 to 1 while one passes, else -1. */
export function tramAt(t: number): number {
  if (t < TRAM_EVERY) return -1
  const phase = t % TRAM_EVERY
  return phase < TRAM_PASS ? phase / TRAM_PASS : -1
}

/** The heron's flight `since` seconds after a goal: across in ten seconds, back on its post after forty. */
export function heronAt(since: number): number {
  if (since < 0 || since >= 40) return -1
  return since < 10 ? since / 10 : 2
}

export class AfterHoursPainter {
  private ctx: CanvasRenderingContext2D
  private buf: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private still: HTMLCanvasElement
  private stop: AfterHoursStop
  private W = 0
  private H = 0
  private heatV = 0
  private heatAt = 0
  private flyFrom = -1e9
  private lastTram = -1
  onEvent: ((e: AfterHoursEvent) => void) | null = null

  constructor(
    private el: HTMLCanvasElement,
    id: string,
  ) {
    this.ctx = el.getContext('2d')!
    this.stop = AFTER_HOURS.find((s) => s.id === id) ?? AFTER_HOURS[0]!
    this.buf = document.createElement('canvas')
    this.buf.width = PX_W
    this.buf.height = PX_H
    this.g = this.buf.getContext('2d', { willReadFrequently: true })!
    this.still = document.createElement('canvas')
    this.still.width = PX_W
    this.still.height = PX_H
    const s = this.still.getContext('2d', { willReadFrequently: true })!
    this.stop.bg(s)
  }

  resize(scale: number) {
    const r = this.el.getBoundingClientRect()
    this.el.width = this.W = Math.max(2, Math.round(r.width * scale))
    this.el.height = this.H = Math.max(2, Math.round(r.height * scale))
  }

  private heat(t: number) {
    return this.heatV * Math.exp(-Math.max(0, t - this.heatAt) / 4)
  }

  frame(t: number, o: PaintOptions) {
    const { W, H, ctx, g } = this
    if (!W) return
    const tt = o.still ? 30 : t
    const tram = o.still ? -1 : tramAt(t)
    if (tram >= 0 && this.lastTram < 0) this.onEvent?.('tram')
    this.lastTram = tram
    g.drawImage(this.still, 0, 0)
    this.stop.fg(g, tt, {
      lit: Math.max(0, Math.min(1, o.lit ?? 0.3)),
      heat: this.heat(t),
      fly: heronAt(t - this.flyFrom),
      tram,
      still: o.still,
    })
    // Cover the screen, centred, like a picture would.
    const s = Math.max(W / PX_W, H / PX_H)
    const w = PX_W * s
    const h = PX_H * s
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.buf, (W - w) / 2, (H - h) / 2, w, h)
  }

  typed(t: number, _key?: string) {
    this.heatV = this.heat(t) + (1 - this.heat(t)) * 0.08
    this.heatAt = t
  }

  ripple(t: number) {
    this.typed(t)
  }

  celebrate(t: number) {
    this.flyFrom = t
  }
}
