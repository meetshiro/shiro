import type { PaintOptions } from './pond'
import type { TerminalPalette, TerminalScene } from './hacker'
import { GOAL_SECONDS, TerminalActor } from './terminalActor'

// The Hacker nook's painter: six night scenes at the terminal, drawn on a canvas each frame and
// lit through a cheap bloom (the frame shrunk twice and laid back over itself), with scanlines and
// a vignette like an old screen. Every scene answers the writing through a TerminalActor: the
// typing's heat drives its speed and light, each key shows somewhere (often the letter itself),
// a sentence's end sends a pulse through it, a goal or a sprint's end sets off its big moment,
// and a long pause lets it idle down. Colours come from the scene's palettes (hacker.ts).

export type Rgb = [number, number, number]
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Surface = HTMLCanvasElement | OffscreenCanvas

export const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb
export const mixc = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
export const rgb = (c: Rgb, a = 1) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
export const smooth = (t: number) => t * t * (3 - 2 * t)
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
/** Rises over the first `a` of a span and falls over its last `b`, 0 to 1. */
export const envelope = (u: number, a: number, b: number) =>
  u <= 0 || u >= 1 ? 0 : Math.min(1, u / a, (1 - u) / b)
export const TAU = Math.PI * 2

export function rng(seed: number) {
  let s = (seed * 9301 + 49297) % 233280 || 1
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

export function surface(w: number, h: number): Surface {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export const ctxOf = (c: Surface) => c.getContext('2d') as Ctx

/** A palette worked out to numbers. */
export interface Lights {
  bg: [Rgb, Rgb]
  ink: Rgb
  hot: Rgb
  dim: Rgb
  accent: Rgb
}
const toLights = (p: TerminalPalette): Lights => ({
  bg: [hex(p.bg[0]), hex(p.bg[1])],
  ink: hex(p.ink),
  hot: hex(p.hot),
  dim: hex(p.dim),
  accent: hex(p.accent),
})

/** The scene's lights `drift` (0 to 1) of the way through a session, turning through each palette. */
export function lightsAt(scene: TerminalScene, drift: number): Lights {
  const list = scene.palettes.map(toLights)
  const n = list.length
  const p = (((drift % 1) + 1) % 1) * n
  const i = Math.floor(p)
  const a = list[i % n]!
  const b = list[(i + 1) % n]!
  const f = smooth(p - i)
  return {
    bg: [mixc(a.bg[0], b.bg[0], f), mixc(a.bg[1], b.bg[1], f)],
    ink: mixc(a.ink, b.ink, f),
    hot: mixc(a.hot, b.hot, f),
    dim: mixc(a.dim, b.dim, f),
    accent: mixc(a.accent, b.accent, f),
  }
}

/** Shiro's glyphs for the rain until the writer has typed some of their own. */
const GLYPHS = '0123456789ABCDEF<>=+*/\\|[]{}:;~^-_.∴∵⊕⊗◇◆□▪▫░▒▓┼╳╱╲⌁⌇⏚λΣΔΩπ'
const pick = (s: string, r: () => number) => s[Math.floor(r() * s.length)]!

/** A short id for a line, from what it holds: the same sentence always gets the same one. */
function hash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 7)
}

export const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace'

// ------------------------------------------------------------------ scene state
interface Drop {
  col: number
  y: number
  v: number
  len: number
  chars: string[]
  far: boolean
  /** Typed by the writer: its head is their letter, its trail their last letters. */
  own: boolean
  born: number
}
interface LogLine {
  text: string
  tone: 'ink' | 'dim' | 'hot'
  at: number
}
interface Led {
  side: -1 | 1
  z: number
  y: number
  ph: number
  rate: number
  tone: number
}
interface Window {
  x: number
  y: number
  w: number
  h: number
  tower: number
}
interface Tower {
  x: number
  w: number
  top: number
  depth: number
  sign: number
}
interface Lit {
  i: number
  t0: number
  life: number
}
interface Streak {
  x: number
  y: number
  v: number
  len: number
  w: number
}
interface Node3 {
  lat: number
  lon: number
}
interface Arc {
  a: number
  b: number
  t0: number
  life: number
  keep: boolean
}
export class TerminalPainter {
  private ctx: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private actor = new TerminalActor()
  private lights: Lights | null = null
  private lightsAt = -1
  private last = -1
  /** The scene's own clock: runs faster as the writing heats up, slower when it idles. */
  private clock = 0
  private seenBeat = -1
  private r: () => number
  private bloomA: Surface | null = null
  private bloomB: Surface | null = null
  private scan: CanvasPattern | null = null
  private grain: CanvasPattern | null = null
  private glitchUntil = -1

  // glyph rain
  private drops: Drop[] = []
  private cell = 16
  private cols = 0
  // phosphor
  private log: LogLine[] = []
  private hexBuf = ''
  private hexAddr = 0x3a00
  private sentenceBuf = ''
  private nextSys = 0
  private keys = 0
  // server aisle
  private leds: Led[] = []
  private packets: { t0: number; lane: number }[] = []
  // neon city
  private backdrop: Surface | null = null
  private backdropKey = ''
  private towers: Tower[] = []
  private windows: Window[] = []
  private lit: Lit[] = []
  private beads: { x: number; y: number; r: number }[] = []
  private streaks: Streak[] = []
  private train = -1
  // mesh
  private dots: [number, number, number][] = []
  private nodes: Node3[] = []
  private arcs: Arc[] = []
  private spin = 0
  private lastArc = -1
  // signal
  private trace: Surface | null = null
  private blips: number[] = []

  constructor(
    private el: HTMLCanvasElement,
    private scene: TerminalScene,
  ) {
    this.ctx = el.getContext('2d')!
    this.r = rng(scene.seed)
  }

  resize(scale: number) {
    const r = this.el.getBoundingClientRect()
    this.el.width = this.W = Math.max(2, Math.round(r.width * scale))
    this.el.height = this.H = Math.max(2, Math.round(r.height * scale))
    const { W, H } = this
    this.bloomA = surface(Math.max(1, Math.round(W / 4)), Math.max(1, Math.round(H / 4)))
    this.bloomB = surface(Math.max(1, Math.round(W / 10)), Math.max(1, Math.round(H / 10)))
    this.scan = this.scanlines()
    this.grain = this.grainTile()
    this.backdrop = null
    this.backdropKey = ''
    this.trace = null
    this.r = rng(this.scene.seed)
    switch (this.scene.kind) {
      case 'rain':
        return this.setupRain()
      case 'phosphor':
        return this.setupPhosphor()
      case 'aisle':
        return this.setupAisle()
      case 'neon':
        return this.setupNeon()
      case 'mesh':
        return this.setupMesh()
      case 'signal':
        return this.setupSignal()
    }
  }

  /** A sentence ended: a pulse goes through the scene. */
  ripple(t: number) {
    this.actor.sentence(t)
  }

  /** A key went down; `key` is the character, when it is one, for scenes that show it. */
  typed(t: number, key = '') {
    this.actor.typed(t, key)
  }

  /** A goal reached or a sprint done: the scene's big moment. */
  celebrate(t: number) {
    this.actor.celebrate(t)
  }

  frame(t: number, o: PaintOptions) {
    const { W } = this
    if (!W) return
    if (!this.lights || Math.abs(t - this.lightsAt) > 0.5) {
      this.lights = lightsAt(this.scene, o.drift)
      this.lightsAt = t
    }
    const L = this.lights
    const dt = o.still || this.last < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.last))
    this.last = t
    const heat = this.actor.heat(t)
    const idle = this.actor.idle(t)
    this.clock += dt * (0.55 + heat * 1.1) * (1 - idle * 0.65)
    const keys = this.actor.take()
    for (const b of this.actor.beatsSince(this.seenBeat, t)) {
      this.seenBeat = b.t
      if (b.kind === 'sentence') this.onSentence(t)
      else this.onGoal(t)
    }
    const ctx = this.ctx
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    const s = { t, dt, heat, idle, keys, L, still: o.still }
    switch (this.scene.kind) {
      case 'rain':
        this.paintRain(s)
        break
      case 'phosphor':
        this.paintPhosphor(s)
        break
      case 'aisle':
        this.paintAisle(s)
        break
      case 'neon':
        this.paintNeon(s)
        break
      case 'mesh':
        this.paintMesh(s)
        break
      case 'signal':
        this.paintSignal(s)
        break
    }
    this.post(s)
  }

  // ---------------------------------------------------------------- shared finish
  private onSentence(t: number) {
    const k = this.scene.kind
    if (k === 'rain' || k === 'phosphor' || k === 'neon') this.glitchUntil = t + 0.14
    if (k === 'phosphor') {
      const id = hash(this.sentenceBuf || String(t))
      this.sentenceBuf = ''
      this.push(`▸ ✓ ${id}  +${this.keys}`, 'hot', t)
    }
    if (k === 'neon' && this.train < 0) this.train = t
    if (k === 'aisle') this.packets.push({ t0: t, lane: this.packets.length % 3 })
    if (k === 'mesh' && this.nodes.length > 1) {
      const a = Math.floor(Math.random() * this.nodes.length)
      let b = Math.floor(Math.random() * this.nodes.length)
      if (b === a) b = (a + 1) % this.nodes.length
      this.arcs.push({ a, b, t0: t, life: 2.4, keep: true })
      const kept = this.arcs.filter((x) => x.keep)
      if (kept.length > 22) this.arcs.splice(this.arcs.indexOf(kept[0]!), 1)
    }
  }

  private onGoal(t: number) {
    if (this.scene.kind === 'phosphor') this.push('▸ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ 100%', 'hot', t)
    this.glitchUntil = t + 0.25
  }

  private post(s: Step) {
    const { W, H, ctx } = this
    // Glitch: a few slices of the frame slid sideways, for a blink, at a sentence's end.
    if (s.t < this.glitchUntil && !s.still) {
      const n = 4
      for (let i = 0; i < n; i++) {
        const y = Math.random() * H
        const h = H * (0.01 + Math.random() * 0.05)
        const dx = (Math.random() - 0.5) * W * 0.03
        ctx.drawImage(this.el, 0, y, W, h, dx, y, W, h)
      }
    }
    // Bloom: the frame shrunk twice and laid back over itself, so every light glows.
    const a = this.bloomA
    const b = this.bloomB
    if (a && b) {
      const ax = ctxOf(a)
      const bx = ctxOf(b)
      ax.globalCompositeOperation = 'copy'
      ax.drawImage(this.el, 0, 0, a.width, a.height)
      bx.globalCompositeOperation = 'copy'
      bx.drawImage(a as CanvasImageSource, 0, 0, b.width, b.height)
      ctx.globalCompositeOperation = 'lighter'
      ctx.imageSmoothingEnabled = true
      ctx.globalAlpha = 0.55
      ctx.drawImage(a as CanvasImageSource, 0, 0, W, H)
      ctx.globalAlpha = 0.7 + s.heat * 0.25
      ctx.drawImage(b as CanvasImageSource, 0, 0, W, H)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    // An old screen: fine scanlines, a slow bright band rolling down, grain, dark corners.
    if (this.scan) {
      ctx.globalAlpha = 0.5
      ctx.fillStyle = this.scan
      ctx.fillRect(0, 0, W, H)
      ctx.globalAlpha = 1
    }
    if (!s.still) {
      const y = ((s.t / 9) % 1) * (H * 1.4) - H * 0.2
      const band = ctx.createLinearGradient(0, y - H * 0.08, 0, y + H * 0.08)
      band.addColorStop(0, rgb(s.L.ink, 0))
      band.addColorStop(0.5, rgb(s.L.ink, 0.025))
      band.addColorStop(1, rgb(s.L.ink, 0))
      ctx.fillStyle = band
      ctx.fillRect(0, y - H * 0.08, W, H * 0.16)
    }
    if (this.grain) {
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = 0.25
      ctx.fillStyle = this.grain
      ctx.save()
      // The grain shifts every frame, so it lives like a screen's noise instead of a texture.
      if (!s.still) ctx.translate(Math.random() * 64, Math.random() * 64)
      ctx.fillRect(-64, -64, W + 64, H + 64)
      ctx.restore()
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    const v = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.35,
      W / 2,
      H / 2,
      Math.hypot(W, H) * 0.6,
    )
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(0,0,0,0.62)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, W, H)
  }

  private scanlines(): CanvasPattern | null {
    const step = Math.max(2, Math.round(this.H / 360))
    const c = surface(4, step * 2)
    const x = ctxOf(c)
    x.fillStyle = 'rgba(0,0,0,0.38)'
    x.fillRect(0, step, 4, step)
    return this.ctx.createPattern(c as CanvasImageSource, 'repeat')
  }

  private grainTile(): CanvasPattern | null {
    const s = 128
    const c = surface(s, s)
    const x = ctxOf(c)
    const img = x.createImageData(s, s)
    const r = rng(this.scene.seed + 5)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = r() * 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = r() < 0.5 ? 0 : 10 + r() * 20
    }
    x.putImageData(img, 0, 0)
    return this.ctx.createPattern(c as CanvasImageSource, 'repeat')
  }

  private ground(L: Lights) {
    const { W, H, ctx } = this
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, rgb(L.bg[0]))
    g.addColorStop(1, rgb(L.bg[1]))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }

  /** Where a scene puts its subject: right of the middle, clear of the page (page.x is 0.4). */
  private get focusX() {
    return this.W / this.H > 1.2 ? this.W * 0.75 : this.W * 0.64
  }

  // ---------------------------------------------------------------- glyph rain
  private setupRain() {
    const { W, H } = this
    this.cell = Math.max(10, Math.round(H / 44))
    this.cols = Math.ceil(W / this.cell)
    const rows = H / this.cell
    this.drops = []
    // Far rain first, finer and dimmer; then the near rain. Both already falling, so a thumbnail
    // and the first frame look like the middle of the night, not its start.
    for (let c = 0; c < Math.ceil(this.cols * 1.6); c++)
      this.drops.push(this.newDrop(true, this.r() * rows * 1.3))
    for (let c = 0; c < this.cols; c++)
      if (this.r() < 0.72) this.drops.push(this.newDrop(false, this.r() * rows * 1.3))
  }

  private newDrop(far: boolean, y = -this.r() * 12, own = false, col?: number): Drop {
    const cols = far ? Math.ceil(this.cols * 1.6) : this.cols
    const len = Math.round((far ? 6 : 9) + this.r() * (far ? 14 : 22))
    return {
      col: col ?? Math.floor(this.r() * cols),
      y,
      v: (far ? 4 : 7) + this.r() * (far ? 5 : 9),
      len,
      chars: Array.from({ length: len }, () => pick(GLYPHS, this.r)),
      far,
      own,
      born: -1,
    }
  }

  private paintRain(s: Step) {
    const { W, H, ctx, cell } = this
    const { L, t } = s
    this.ground(L)
    const rows = H / cell
    // The writer's keys: each starts a near drop headed by the very letter, trailing their last
    // letters, so their words fall through the rain.
    for (const k of s.keys) {
      if (this.drops.filter((d) => d.own).length > 70) break
      const d = this.newDrop(false, -1 - Math.random() * 4, true)
      const mine = this.actor.letters(d.len, '')
      if (k.ch) d.chars[0] = k.ch
      for (let i = 1; i < d.len && mine.length; i++)
        d.chars[i] = mine[mine.length - i] ?? d.chars[i]!
      d.v *= 1.25
      d.born = t
      this.drops.push(d)
    }
    const speed = (0.35 + s.heat * 1.4) * (1 - s.idle * 0.7)
    const scanBeat = this.actor.beat(t, 'sentence', 1.6)
    const scanY = scanBeat ? smooth(scanBeat.u) * H * 1.2 - H * 0.1 : -1e9
    const goal = this.actor.beat(t, 'goal', GOAL_SECONDS)
    const flash = goal ? envelope(goal.u, 0.05, 0.6) : 0
    // The ensō of a goal: glyphs gathered round a ring that draws itself, then lets go.
    const ring = goal ? this.ensoRing(goal.u) : null
    const keep: Drop[] = []
    const near = Math.round(cell * 0.92)
    const far = Math.round(cell * 0.62)
    for (const d of this.drops) {
      d.y += d.v * s.dt * speed * (d.far ? 0.7 : 1)
      if (d.y - d.len > rows + 1) {
        // Fresh rain; the writer's own drops just end.
        if (!d.own) keep.push(this.newDrop(d.far))
        continue
      }
      keep.push(d)
      // Glyphs change under the head, faster when the writing runs hot.
      if (!s.still && Math.random() < 0.08 + s.heat * 0.2) {
        const i = 1 + Math.floor(Math.random() * (d.len - 1))
        if (!d.own) d.chars[i] = pick(GLYPHS, Math.random)
      }
    }
    this.drops = keep
    if (
      !s.still &&
      this.drops.filter((d) => !d.own && !d.far).length < this.cols * 0.72 * (1 - s.idle * 0.5)
    )
      this.drops.push(this.newDrop(false))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const pass of [true, false] as const) {
      const size = pass ? far : near
      const pitch = pass ? cell * 0.625 : cell
      ctx.font = `${size}px ${MONO}`
      for (const d of this.drops) {
        if (d.far !== pass) continue
        const x = (d.col + 0.5) * pitch
        if (x > W + cell) continue
        const head = Math.floor(d.y)
        for (let i = 0; i < d.len; i++) {
          const row = head - i
          if (row < 0 || row > rows + 1) continue
          const y = (row + 0.5) * (pass ? cell * 0.8 : cell)
          let a = (1 - i / d.len) ** 1.6 * (pass ? 0.32 : 0.85)
          let c = d.own ? mixc(L.ink, L.hot, 0.35) : L.ink
          if (i === 0) {
            c = L.hot
            a = pass ? 0.5 : 1
          }
          // The sentence's scan line lights what it passes.
          const sd = Math.abs(y - scanY)
          if (sd < cell * 3) {
            const k = 1 - sd / (cell * 3)
            a = Math.min(1, a + k * 0.8)
            c = mixc(c, L.hot, k * 0.7)
          }
          if (flash) c = mixc(c, L.accent, flash * 0.6)
          if (ring) {
            const k = ring.near(x, y)
            if (k) {
              a = Math.min(1, a + k)
              c = mixc(c, L.accent, k)
            }
          }
          ctx.globalAlpha = a
          ctx.fillStyle = rgb(c)
          ctx.fillText(d.chars[i]!, x, y)
        }
      }
    }
    ctx.globalAlpha = 1
    if (ring) this.paintEnsoGlyphs(ring, L, near)
    if (scanBeat) {
      const g = ctx.createLinearGradient(0, scanY - cell, 0, scanY + cell)
      g.addColorStop(0, rgb(L.hot, 0))
      g.addColorStop(0.5, rgb(L.hot, 0.18 * (1 - scanBeat.u)))
      g.addColorStop(1, rgb(L.hot, 0))
      ctx.fillStyle = g
      ctx.fillRect(0, scanY - cell, W, cell * 2)
    }
  }

  /** The goal's ensō for glyph scenes: how far drawn it is, and how near a point is to its stroke. */
  private ensoRing(u: number) {
    const cx = this.focusX
    const cy = this.H * 0.48
    const R = this.H * 0.26
    const drawn = smooth(clamp01(u / 0.3))
    const fade = 1 - smooth(clamp01((u - 0.72) / 0.28))
    const start = -Math.PI * 0.62
    const sweep = TAU * 0.9 * drawn
    const width = this.cell * 2.2
    return {
      cx,
      cy,
      R,
      start,
      sweep,
      fade,
      near: (x: number, y: number) => {
        const d = Math.hypot(x - cx, y - cy)
        const off = Math.abs(d - R)
        if (off > width) return 0
        let ang = Math.atan2(y - cy, x - cx) - start
        ang = ((ang % TAU) + TAU) % TAU
        if (ang > sweep) return 0
        // The brush thins toward the end of the stroke.
        const taper = 1 - (ang / (TAU * 0.9)) * 0.55
        return (1 - off / (width * taper)) * fade > 0 ? (1 - off / (width * taper)) * fade : 0
      },
    }
  }

  private paintEnsoGlyphs(ring: ReturnType<TerminalPainter['ensoRing']>, L: Lights, size: number) {
    const { ctx } = this
    const steps = Math.round((ring.sweep * ring.R) / (size * 0.9))
    ctx.font = `bold ${size}px ${MONO}`
    for (let i = 0; i < steps; i++) {
      const a = ring.start + (i / Math.max(1, steps)) * ring.sweep
      const taper = 1 - (i / Math.max(1, steps)) * 0.5
      for (let k = -1; k <= 1; k++) {
        const rr = ring.R + k * size * 0.9 * taper
        ctx.globalAlpha = ring.fade * (k === 0 ? 1 : 0.5)
        ctx.fillStyle = rgb(k === 0 ? L.hot : L.accent)
        ctx.fillText(
          pick(GLYPHS, Math.random),
          ring.cx + Math.cos(a) * rr,
          ring.cy + Math.sin(a) * rr,
        )
      }
    }
    ctx.globalAlpha = 1
  }

  // ---------------------------------------------------------------- phosphor
  private setupPhosphor() {
    this.log = []
    this.hexBuf = ''
    for (let i = 0; i < 60; i++) this.push(this.sysLine(), this.r() < 0.25 ? 'dim' : 'ink', -100)
  }

  private push(text: string, tone: LogLine['tone'], at: number) {
    this.log.push({ text, tone, at })
    if (this.log.length > 120) this.log.splice(0, this.log.length - 120)
  }

  /** A line of the machine's own talk: addresses, timings and checks, nothing in any language. */
  private sysLine(): string {
    const r = this.r
    const ts = `[${(1000 + r() * 9000).toFixed(3).padStart(9, ' ')}]`
    const addr = `0x${Math.floor(r() * 0xffffffff)
      .toString(16)
      .padStart(8, '0')}`
    const bar = '▮'.repeat(1 + Math.floor(r() * 12)).padEnd(12, '▯')
    const forms = [
      () => `${ts} ${addr} ▸ ok`,
      () => `${ts} ⟨${Math.floor(r() * 64)}⟩ ${bar} ${Math.floor(r() * 100)}%`,
      () => `${ts} λ ${addr.slice(2, 6)}:${addr.slice(6)} → ${Math.floor(r() * 4096)}`,
      () =>
        `${ts} ∴ ${Array.from({ length: 6 }, () =>
          Math.floor(r() * 256)
            .toString(16)
            .padStart(2, '0'),
        ).join(' ')}`,
      () => `${ts} ◇ ${(r() * 99).toFixed(2)} ms  ⇅ ${Math.floor(r() * 900)}k`,
    ]
    return forms[Math.floor(r() * forms.length)]!()
  }

  private paintPhosphor(s: Step) {
    const { W, H, ctx } = this
    const { L, t } = s
    this.ground(L)
    // Keys: counted, and the letters gathered into a hex dump of the writer's own words.
    for (const k of s.keys) {
      this.keys++
      if (!k.ch) continue
      this.hexBuf += k.ch
      this.sentenceBuf += k.ch
      if (this.hexBuf.length >= 8) {
        const chunk = this.hexBuf.slice(0, 8)
        this.hexBuf = this.hexBuf.slice(8)
        const bytes = [...chunk]
          .map((c) => (c.charCodeAt(0) & 0xff).toString(16).padStart(2, '0'))
          .join(' ')
        this.push(`${this.hexAddr.toString(16).padStart(7, '0')}  ${bytes}  │${chunk}│`, 'ink', t)
        this.hexAddr += 8
      }
    }
    if (!s.still && t > this.nextSys) {
      this.push(this.sysLine(), Math.random() < 0.3 ? 'dim' : 'ink', t)
      this.nextSys = t + (0.5 + Math.random() * 2.4) / (0.4 + s.heat * 1.6) / (1 - s.idle * 0.8)
    }
    const size = Math.max(10, Math.round(H / 40))
    const lh = size * 1.42
    const left = W * 0.05
    const rows = Math.floor((H * 0.86) / lh)
    const top = H * 0.07
    ctx.font = `${size}px ${MONO}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const lines = this.log.slice(-rows)
    const sentence = this.actor.beat(t, 'sentence', 1.2)
    lines.forEach((l, i) => {
      const age = t - l.at
      // A new line types itself out, a little fast, the way a terminal prints.
      const shown = l.at < 0 || s.still ? l.text.length : Math.floor(age * 90)
      const text = l.text.slice(0, shown)
      const c = l.tone === 'hot' ? L.hot : l.tone === 'dim' ? mixc(L.dim, L.ink, 0.35) : L.ink
      const fresh = Math.max(0, 1 - age / 1.5)
      ctx.globalAlpha =
        (l.tone === 'dim' ? 0.55 : 0.82) * (0.55 + 0.45 * ((i + 1) / lines.length)) + fresh * 0.2
      ctx.fillStyle = rgb(mixc(c, L.hot, fresh * 0.5))
      // Now and then a line jitters, as on a tired tube.
      const jit = !s.still && Math.random() < 0.004 ? (Math.random() - 0.5) * size : 0
      ctx.fillText(text, left + jit, top + i * lh)
    })
    // The cursor: a block after the last line, blinking; solid while the writer types.
    const lastLine = lines[lines.length - 1]
    if (lastLine) {
      const w = ctx.measureText(lastLine.text).width
      const on = s.heat > 0.15 || Math.floor(t * 1.8) % 2 === 0
      ctx.globalAlpha = on ? 0.95 : 0
      ctx.fillStyle = rgb(L.hot)
      ctx.fillRect(left + w + size * 0.4, top + (lines.length - 1) * lh, size * 0.6, size * 1.05)
    }
    ctx.globalAlpha = 1
    if (sentence) {
      ctx.fillStyle = rgb(L.ink, 0.07 * (1 - sentence.u))
      ctx.fillRect(0, 0, W, H)
    }
    // A goal: an ensō of block characters, struck on the right of the screen.
    const goal = this.actor.beat(t, 'goal', GOAL_SECONDS)
    if (goal) this.blockEnso(goal.u, L, size)
    // The glass of the tube: a soft glare high on the left and a dark rim.
    const glare = ctx.createRadialGradient(W * 0.28, H * 0.2, 0, W * 0.28, H * 0.2, W * 0.5)
    glare.addColorStop(0, rgb(L.hot, 0.05))
    glare.addColorStop(1, rgb(L.hot, 0))
    ctx.fillStyle = glare
    ctx.fillRect(0, 0, W, H)
    this.tubeRim()
  }

  private blockEnso(u: number, L: Lights, size: number) {
    const { ctx } = this
    const ring = this.ensoRing(u)
    const step = size * 0.9
    const R = ring.R
    ctx.font = `${size}px ${MONO}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let y = ring.cy - R - step * 3; y < ring.cy + R + step * 3; y += step * 1.2) {
      for (let x = ring.cx - R - step * 3; x < ring.cx + R + step * 3; x += step * 0.75) {
        const k = ring.near(x, y)
        if (k <= 0) continue
        ctx.globalAlpha = Math.min(1, k * 1.4)
        ctx.fillStyle = rgb(mixc(L.accent, L.hot, k * 0.6))
        ctx.fillText(k > 0.75 ? '█' : k > 0.5 ? '▓' : k > 0.25 ? '▒' : '░', x, y)
      }
    }
    ctx.globalAlpha = 1
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
  }

  /** A rounded black rim, so the whole window reads as the face of a tube. */
  private tubeRim() {
    const { W, H, ctx } = this
    const r = Math.min(W, H) * 0.06
    const inset = Math.min(W, H) * 0.012
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, H)
    ctx.roundRect(inset, inset, W - inset * 2, H - inset * 2, r)
    ctx.fillStyle = 'rgba(0,0,0,0.9)'
    ctx.fill('evenodd')
    ctx.restore()
  }

  // ---------------------------------------------------------------- server aisle
  private setupAisle() {
    this.leds = []
    for (const side of [-1, 1] as const)
      for (let rack = 0; rack < 14; rack++)
        for (let u = 0; u < 16; u++)
          for (let k = 0; k < 3; k++) {
            if (this.r() < 0.3) continue
            this.leds.push({
              side,
              z: 1.4 + rack * 1.05 + 0.18 + k * 0.22 + this.r() * 0.05,
              y: -1.25 + u * 0.135,
              ph: this.r() * TAU,
              rate: 0.6 + this.r() * 5,
              tone: this.r(),
            })
          }
    this.packets = []
  }

  private paintAisle(s: Step) {
    const { W, H, ctx } = this
    const { L, t } = s
    this.ground(L)
    const vx = this.focusX - W * 0.06
    const vy = H * 0.45
    const F = H * 0.9
    const P = (x: number, y: number, z: number): [number, number] => [
      vx + (x * F) / z,
      vy + (y * F) / z,
    ]
    const HALF = 1.15
    const FLOOR = 1.05
    const CEIL = -1.5
    // The far wall's glow, where the aisle ends.
    const end = ctx.createRadialGradient(vx, vy, 0, vx, vy, H * 0.35)
    end.addColorStop(0, rgb(mixc(L.ink, L.hot, 0.2), 0.32))
    end.addColorStop(1, rgb(L.ink, 0))
    ctx.fillStyle = end
    ctx.fillRect(0, 0, W, H)
    // Floor tiles in perspective, with the ceiling's lights reflected in them.
    ctx.lineWidth = Math.max(1, H / 900)
    ctx.strokeStyle = rgb(L.dim, 0.9)
    ctx.beginPath()
    for (let x = -HALF; x <= HALF + 0.01; x += HALF / 3) {
      const [ax, ay] = P(x, FLOOR, 1)
      const [bx, by] = P(x, FLOOR, 18)
      ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
    }
    for (let z = 1; z < 18; z += 0.6) {
      const [ax, ay] = P(-HALF, FLOOR, z)
      const [bx, by] = P(HALF, FLOOR, z)
      ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
    }
    ctx.stroke()
    // Ceiling lights: panels down the middle, their reflection a streak on the floor.
    for (let z = 1.6; z < 16; z += 1.6) {
      const [ax, ay] = P(-0.25, CEIL, z)
      const [bx, by] = P(0.25, CEIL, z + 0.5)
      const a = 0.5 / (1 + z * 0.12)
      ctx.fillStyle = rgb(mixc(L.ink, L.hot, 0.6), a * (1 - s.idle * 0.5))
      ctx.fillRect(ax, ay, bx - ax, by - ay)
      const [fx, fy] = P(-0.18, FLOOR, z)
      const [gx, gy] = P(0.18, FLOOR, z + 0.5)
      ctx.fillStyle = rgb(L.ink, a * 0.25)
      ctx.fillRect(fx, gy, gx - fx, fy - gy)
    }
    // Racks: dark faces on both walls, front to back drawn back to front.
    for (let rack = 13; rack >= 0; rack--) {
      const z0 = 1.4 + rack * 1.05
      const z1 = z0 + 0.95
      for (const side of [-1, 1]) {
        const x = side * HALF
        const q = [P(x, CEIL + 0.2, z0), P(x, CEIL + 0.2, z1), P(x, FLOOR, z1), P(x, FLOOR, z0)]
        ctx.beginPath()
        q.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)))
        ctx.closePath()
        ctx.fillStyle = rgb(mixc(L.bg[1], L.dim, 0.35 + 0.3 / (1 + rack * 0.3)))
        ctx.fill()
        ctx.strokeStyle = rgb(L.dim, 0.9)
        ctx.stroke()
      }
    }
    // LEDs: blinking with the work; each key sends a wave of light down the aisle.
    const waves = this.actor.recent.slice(-10).map((k) => k.t)
    for (const k of s.keys) if (!k.ch) waves.push(k.t)
    const goal = this.actor.beat(t, 'goal', GOAL_SECONDS)
    const busy = 0.25 + s.heat * 0.7
    for (const l of this.leds) {
      const [x, y] = P(l.side * (HALF - 0.01), l.y, l.z)
      const blink = Math.sin(this.clock * l.rate * 3 + l.ph)
      let on = blink > 1 - busy * 1.6 ? 1 : 0.18
      if (s.idle) on = on * (1 - s.idle) + s.idle * (0.25 + 0.2 * Math.sin(t * 0.8 + l.z * 0.4))
      let c = l.tone < 0.7 ? L.ink : l.tone < 0.93 ? L.accent : L.hot
      for (const wt of waves) {
        const front = 1.4 + (t - wt) * 14
        const d = Math.abs(l.z - front)
        if (d < 0.7) on = Math.max(on, 1 - d / 0.7)
      }
      if (goal) {
        const front = 1.4 + (((t - goal.b.t) * 9) % 16)
        const d = Math.abs(l.z - front)
        const k = envelope(goal.u, 0.03, 0.4)
        c = mixc(c, L.accent, k)
        if (d < 1.2) on = Math.max(on, k)
      }
      const size = Math.max(1, (H * 0.012) / l.z)
      ctx.globalAlpha = Math.min(1, on) * Math.min(1, 3.2 / l.z + 0.25)
      ctx.fillStyle = rgb(c)
      ctx.fillRect(x - size / 2, y - size / 2, size, size)
    }
    ctx.globalAlpha = 1
    // Packets: a sentence sent along the cable tray overhead, into the far end.
    this.packets = this.packets.filter((p) => t - p.t0 < 1.8)
    for (const p of this.packets) {
      const u = (t - p.t0) / 1.8
      const z = 1.1 + u * u * 16
      const off = (p.lane - 1) * 0.12
      for (let k = 0; k < 10; k++) {
        const zz = Math.max(1.05, z - k * 0.35)
        const [x, y] = P(off, CEIL + 0.05, zz)
        const size = Math.max(1, (H * 0.03) / zz)
        ctx.globalAlpha = (1 - k / 10) * (1 - u * 0.6)
        ctx.fillStyle = rgb(k ? L.ink : L.hot)
        ctx.fillRect(x - size, y - size / 3, size * 2, size / 1.5)
      }
    }
    ctx.globalAlpha = 1
    // Cold air along the floor.
    const fog = ctx.createLinearGradient(0, vy + H * 0.12, 0, H)
    fog.addColorStop(0, rgb(L.ink, 0))
    fog.addColorStop(1, rgb(L.ink, 0.07 + 0.04 * Math.sin(t * 0.3)))
    ctx.fillStyle = fog
    ctx.fillRect(0, vy, W, H - vy)
  }

  // ---------------------------------------------------------------- neon city
  private setupNeon() {
    const { W, H } = this
    const r = this.r
    this.towers = []
    this.windows = []
    // Three rows of towers, far to near; a few near ones carry a sign.
    for (const depth of [0, 1, 2]) {
      let x = -W * 0.02
      while (x < W * 1.02) {
        const w = W * (0.035 + r() * (0.04 + depth * 0.03))
        const top = H * (0.12 + r() * 0.3 + (2 - depth) * 0.05)
        this.towers.push({
          x,
          w,
          top,
          depth,
          sign: depth === 2 && r() < 0.4 ? Math.floor(r() * 1000) : -1,
        })
        x += w + W * r() * 0.012
      }
    }
    this.towers.forEach((tw, ti) => {
      if (tw.depth === 0) return
      const cw = Math.max(1.5, W * 0.0019 * (tw.depth + 1))
      const ch = cw * 1.6
      for (let y = tw.top + ch * 2; y < H * 0.86; y += ch * 2.1)
        for (let x = tw.x + cw * 1.5; x < tw.x + tw.w - cw * 1.5; x += cw * 2.2)
          if (r() < 0.92) this.windows.push({ x, y, w: cw, h: ch, tower: ti })
    })
    this.lit = []
    this.beads = Array.from({ length: Math.round((W * H) / 9000) }, () => ({
      x: r() * W,
      y: r() * H,
      r: 0.6 + r() * 2.2,
    }))
    this.streaks = Array.from({ length: 26 }, () => this.newStreak(true))
  }

  private newStreak(anywhere = false): Streak {
    const { W, H } = this
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : -H * 0.1,
      v: H * (0.03 + Math.random() * 0.12),
      len: H * (0.02 + Math.random() * 0.06),
      w: 1 + Math.random() * 2.5,
    }
  }

  private paintNeonBackdrop(L: Lights) {
    const { W, H } = this
    if (!this.backdrop || this.backdrop.width !== W || this.backdrop.height !== H)
      this.backdrop = surface(W, H)
    const c = ctxOf(this.backdrop)
    const sky = c.createLinearGradient(0, 0, 0, H)
    sky.addColorStop(0, rgb(L.bg[0]))
    sky.addColorStop(0.7, rgb(mixc(L.bg[0], L.ink, 0.16)))
    sky.addColorStop(1, rgb(L.bg[1]))
    c.fillStyle = sky
    c.fillRect(0, 0, W, H)
    // City glow under the clouds.
    const haze = c.createRadialGradient(W * 0.6, H * 0.75, 0, W * 0.6, H * 0.75, W * 0.7)
    haze.addColorStop(0, rgb(L.ink, 0.22))
    haze.addColorStop(1, rgb(L.ink, 0))
    c.fillStyle = haze
    c.fillRect(0, 0, W, H)
    for (const tw of this.towers) {
      const k = [0.25, 0.5, 0.8][tw.depth]!
      c.fillStyle = rgb(mixc(L.bg[0], [0, 0, 0], k))
      c.fillRect(tw.x, tw.top, tw.w, H - tw.top)
      // A rim of the sign light on the tower's edge.
      c.fillStyle = rgb(L.dim, 0.5 - tw.depth * 0.12)
      c.fillRect(tw.x, tw.top, Math.max(1, tw.w * 0.03), H - tw.top)
    }
    const r = rng(this.scene.seed + 3)
    for (const wn of this.windows) {
      const v = r()
      if (v < 0.62) continue
      c.fillStyle = rgb(
        v > 0.96 ? L.accent : mixc(L.dim, L.hot, v > 0.88 ? 0.4 : 0.14),
        v > 0.88 ? 0.85 : 0.6,
      )
      c.fillRect(wn.x, wn.y, wn.w, wn.h)
    }
    // The elevated line: a dark beam on pillars.
    const ty = H * 0.74
    c.fillStyle = rgb([0, 0, 0], 0.9)
    c.fillRect(0, ty, W, H * 0.018)
    for (let x = W * 0.04; x < W; x += W * 0.11) c.fillRect(x, ty, W * 0.008, H - ty)
    c.fillStyle = rgb([0, 0, 0], 0.95)
    c.fillRect(0, H * 0.86, W, H * 0.14)
  }

  private paintNeon(s: Step) {
    const { W, H, ctx } = this
    const { L, t } = s
    const key = Math.round(L.ink[0]) + '|' + Math.round(L.ink[1]) + '|' + Math.round(L.ink[2])
    if (key !== this.backdropKey) {
      this.paintNeonBackdrop(L)
      this.backdropKey = key
    }
    ctx.drawImage(this.backdrop as CanvasImageSource, 0, 0)
    // Each key lights a window somewhere in the city, which then slowly goes out.
    for (let i = 0; i < s.keys.length; i++) {
      if (!this.windows.length) break
      this.lit.push({
        i: Math.floor(Math.random() * this.windows.length),
        t0: t,
        life: 6 + Math.random() * 10,
      })
    }
    if (!s.still && Math.random() < 0.03)
      this.lit.push({ i: Math.floor(Math.random() * this.windows.length), t0: t, life: 8 })
    this.lit = this.lit.filter((l) => t - l.t0 < l.life).slice(-260)
    for (const l of this.lit) {
      const wn = this.windows[l.i]
      if (!wn) continue
      const u = (t - l.t0) / l.life
      ctx.globalAlpha = Math.min(1, u * 20) * (1 - u)
      ctx.fillStyle = rgb(u < 0.05 ? L.hot : mixc(L.ink, L.hot, 0.45))
      ctx.fillRect(wn.x - 0.5, wn.y - 0.5, wn.w + 1, wn.h + 1)
    }
    ctx.globalAlpha = 1
    // Signs: tall neon bars of glyphs, flickering, brighter while the writer is at it.
    const goal = this.actor.beat(t, 'goal', GOAL_SECONDS)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const tw of this.towers) {
      if (tw.sign < 0) continue
      const sx = tw.x + tw.w * 0.5
      const sw = Math.max(8, tw.w * 0.36)
      const sy = Math.max(tw.top + H * 0.04, H * 0.2)
      const sh = H * 0.24
      const flick = s.still
        ? 1
        : Math.sin(t * 23 + tw.sign) > -0.96 || Math.random() > 0.3
          ? 1
          : 0.2
      const c = tw.sign % 3 === 0 ? L.accent : L.ink
      ctx.strokeStyle = rgb(c, 0.9 * flick)
      ctx.lineWidth = Math.max(1.5, H / 500)
      ctx.strokeRect(sx - sw / 2, sy, sw, sh)
      ctx.font = `bold ${Math.round(sw * 0.62)}px ${MONO}`
      ctx.fillStyle = rgb(mixc(c, L.hot, 0.4 + s.heat * 0.4), flick)
      const r = rng(tw.sign + 1)
      for (let i = 0; i < 4; i++)
        ctx.fillText(pick(GLYPHS.slice(0, 16) + 'ΣΔΩλ', r), sx, sy + sh * (0.14 + i * 0.24))
    }
    // The goal: a neon ensō switched on over the tallest near tower, and its windows lit in a sweep.
    if (goal) this.neonEnso(goal.u, L, t)
    // The train, at a sentence's end: lit carriages crossing the line right to left.
    if (this.train >= 0) {
      const u = (t - this.train) / 4.5
      if (u > 1) this.train = -1
      else {
        const ty = H * 0.74 - H * 0.03
        const cw = W * 0.09
        const head = W * 1.05 - u * W * 1.9
        for (let k = 0; k < 6; k++) {
          const x = head + k * cw * 1.06
          if (x > W || x + cw < 0) continue
          ctx.fillStyle = 'rgba(0,0,0,0.95)'
          ctx.fillRect(x, ty, cw, H * 0.03)
          ctx.fillStyle = rgb(mixc(L.hot, L.ink, 0.3), 0.9)
          for (let j = 0; j < 7; j++)
            ctx.fillRect(x + cw * (0.06 + j * 0.13), ty + H * 0.007, cw * 0.08, H * 0.011)
        }
        // Its light thrown on the beam.
        ctx.fillStyle = rgb(L.ink, 0.25)
        ctx.fillRect(Math.max(0, head), ty + H * 0.03, cw * 6.4, H * 0.006)
      }
    }
    this.paintGlassRain(s)
  }

  private neonEnso(u: number, L: Lights, t: number) {
    const { ctx, H } = this
    const near = this.towers.filter((tw) => tw.depth === 2 && tw.x > this.W * 0.5)
    const tw = near.reduce<Tower | null>((m, x) => (!m || x.top < m.top ? x : m), null)
    if (!tw) return
    const cx = tw.x + tw.w / 2
    const R = H * 0.075
    const cy = Math.max(tw.top - H * 0.1, R * 1.8)
    const on = envelope(u, 0.02, 0.25) * (u < 0.08 && Math.random() < 0.4 ? 0.2 : 1)
    const sweep = TAU * 0.88
    ctx.lineCap = 'round'
    for (const [w, a] of [
      [H / 60, 0.25],
      [H / 160, 1],
    ] as const) {
      ctx.lineWidth = w
      ctx.strokeStyle = rgb(a === 1 ? L.hot : L.accent, a * on)
      ctx.beginPath()
      ctx.arc(cx, cy, R, -Math.PI * 0.6, -Math.PI * 0.6 + sweep)
      ctx.stroke()
    }
    // Its tower's windows light up from the street to the top.
    const ti = this.towers.indexOf(tw)
    const front = H - smooth(clamp01(u / 0.4)) * (H - tw.top)
    ctx.fillStyle = rgb(L.accent, 0.85 * on)
    for (const wn of this.windows)
      if (wn.tower === ti && wn.y > front) ctx.fillRect(wn.x, wn.y, wn.w, wn.h)
    void t
  }

  /** Rain on the window: still beads, and drops that slide and leave a clear trail. */
  private paintGlassRain(s: Step) {
    const { W, H, ctx } = this
    const { L } = s
    ctx.fillStyle = rgb(mixc(L.hot, L.ink, 0.5), 0.18)
    for (const b of this.beads) {
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r, 0, TAU)
      ctx.fill()
    }
    for (const st of this.streaks) {
      st.y += st.v * s.dt * (1 + s.heat * 0.5)
      if (st.y - st.len > H) Object.assign(st, this.newStreak())
      const g = ctx.createLinearGradient(0, st.y - st.len, 0, st.y)
      g.addColorStop(0, rgb(L.hot, 0))
      g.addColorStop(1, rgb(mixc(L.hot, L.ink, 0.3), 0.35))
      ctx.fillStyle = g
      ctx.fillRect(st.x, st.y - st.len, st.w, st.len)
      ctx.fillStyle = rgb(L.hot, 0.45)
      ctx.beginPath()
      ctx.arc(st.x + st.w / 2, st.y, st.w * 1.1, 0, TAU)
      ctx.fill()
    }
    // Falling rain outside, fine and slanted.
    if (!s.still) {
      ctx.strokeStyle = rgb(L.hot, 0.08)
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let i = 0; i < 140; i++) {
        const x = Math.random() * W
        const y = Math.random() * H
        ctx.moveTo(x, y)
        ctx.lineTo(x - H * 0.006, y + H * 0.03)
      }
      ctx.stroke()
    }
  }

  // ---------------------------------------------------------------- mesh (globe)
  private setupMesh() {
    // A globe of dots on a Fibonacci sphere, and the nodes the links run between.
    const n = 1400
    this.dots = []
    const g = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2
      const rr = Math.sqrt(1 - y * y)
      const th = g * i
      this.dots.push([Math.cos(th) * rr, y, Math.sin(th) * rr])
    }
    this.nodes = Array.from({ length: 30 }, () => ({
      lat: (this.r() - 0.5) * Math.PI * 0.8,
      lon: this.r() * TAU,
    }))
    this.arcs = []
    for (let i = 0; i < 9; i++)
      this.arcs.push({ a: i * 3, b: (i * 7 + 5) % 30, t0: -100, life: 1, keep: true })
  }

  private paintMesh(s: Step) {
    const { W, H, ctx } = this
    const { L, t } = s
    this.ground(L)
    const cx = this.focusX
    const cy = H * 0.5
    const R = H * 0.31
    this.spin += s.dt * (0.06 + s.heat * 0.22) * (1 - s.idle * 0.7)
    const tilt = 0.38
    const ct = Math.cos(tilt)
    const st = Math.sin(tilt)
    const rot = (x: number, y: number, z: number): [number, number, number] => {
      const c = Math.cos(this.spin)
      const sn = Math.sin(this.spin)
      const x1 = x * c + z * sn
      const z1 = -x * sn + z * c
      return [x1, y * ct - z1 * st, y * st + z1 * ct]
    }
    const fromLatLon = (lat: number, lon: number): [number, number, number] => [
      Math.cos(lat) * Math.cos(lon),
      -Math.sin(lat),
      Math.cos(lat) * Math.sin(lon),
    ]
    // Stars behind.
    const sr = rng(this.scene.seed + 9)
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = rgb(L.dim, 0.5 + sr() * 0.5)
      const sz = sr() * 1.6 + 0.4
      ctx.fillRect(sr() * W, sr() * H, sz, sz)
    }
    // Atmosphere.
    const atm = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.35)
    atm.addColorStop(0, rgb(L.ink, 0.03))
    atm.addColorStop(0.7, rgb(L.ink, 0.05))
    atm.addColorStop(0.75, rgb(L.ink, 0.14))
    atm.addColorStop(1, rgb(L.ink, 0))
    ctx.fillStyle = atm
    ctx.fillRect(0, 0, W, H)
    const goal = this.actor.beat(t, 'goal', GOAL_SECONDS)
    const gk = goal ? envelope(goal.u, 0.05, 0.4) : 0
    // The dots: brighter on the near side, and on a goal a band of light sweeps pole to pole.
    for (const d of this.dots) {
      const [x, y, z] = rot(d[0], d[1], d[2])
      if (z < -0.15) continue
      const a = 0.2 + Math.max(0, z) * 0.75
      let c = L.ink
      let aa = a
      if (goal) {
        const band = Math.abs(d[1] - (1 - (((t - goal.b.t) * 0.7) % 2.2)))
        if (band < 0.12) {
          c = mixc(L.ink, L.accent, gk)
          aa = Math.min(1, a + gk * (1 - band / 0.12))
        }
      }
      ctx.fillStyle = rgb(c, aa * (1 - s.idle * 0.4))
      const sz = Math.max(1, (H / 520) * (0.6 + z * 0.6))
      ctx.fillRect(cx + x * R - sz / 2, cy + y * R - sz / 2, sz, sz)
    }
    // Rings round the globe: a slow turning scale, like an instrument.
    ctx.strokeStyle = rgb(L.ink, 0.35)
    ctx.lineWidth = Math.max(1, H / 1000)
    ctx.beginPath()
    ctx.arc(cx, cy, R * 1.2, 0, TAU)
    ctx.stroke()
    ctx.beginPath()
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * TAU + t * 0.02
      const l = i % 10 === 0 ? 0.05 : 0.02
      ctx.moveTo(cx + Math.cos(a) * R * 1.2, cy + Math.sin(a) * R * 1.2)
      ctx.lineTo(cx + Math.cos(a) * R * (1.2 + l), cy + Math.sin(a) * R * (1.2 + l))
    }
    ctx.stroke()
    // Keys send packets between the nodes; a sentence leaves a link that stays.
    for (let i = 0; i < s.keys.length; i++) {
      if (t - this.lastArc < 0.08 || this.arcs.length > 60) continue
      this.lastArc = t
      const a = Math.floor(Math.random() * this.nodes.length)
      const b = (a + 1 + Math.floor(Math.random() * (this.nodes.length - 1))) % this.nodes.length
      this.arcs.push({ a, b, t0: t, life: 1.1 + Math.random() * 0.8, keep: false })
    }
    this.arcs = this.arcs.filter((ar) => ar.keep || t - ar.t0 < ar.life)
    ctx.lineCap = 'round'
    for (const ar of this.arcs) {
      const A = this.nodes[ar.a]!
      const B = this.nodes[ar.b]!
      const pa = fromLatLon(A.lat, A.lon)
      const pb = fromLatLon(B.lat, B.lon)
      const u = ar.keep ? Math.min(1, (t - ar.t0) / ar.life) : (t - ar.t0) / ar.life
      const head = ar.keep ? smooth(u) : clamp01(u * 1.4)
      const tail = ar.keep ? 0 : clamp01(u * 1.4 - 0.4)
      const N = 32
      const pts: [number, number, number][] = []
      for (let i = 0; i <= N; i++) {
        const f = i / N
        // Along the great circle, lifted off the surface in the middle.
        const om = Math.acos(
          Math.max(-1, Math.min(1, pa[0] * pb[0] + pa[1] * pb[1] + pa[2] * pb[2])),
        )
        const so = Math.sin(om) || 1
        const ka = Math.sin((1 - f) * om) / so
        const kb = Math.sin(f * om) / so
        const lift = 1 + Math.sin(Math.PI * f) * (0.12 + om * 0.1)
        pts.push(
          rot(
            (pa[0] * ka + pb[0] * kb) * lift,
            (pa[1] * ka + pb[1] * kb) * lift,
            (pa[2] * ka + pb[2] * kb) * lift,
          ),
        )
      }
      ctx.lineWidth = Math.max(1, H / (ar.keep ? 900 : 600))
      ctx.beginPath()
      let started = false
      for (let i = 0; i <= N; i++) {
        const f = i / N
        if (f < tail || f > head) continue
        const p = pts[i]!
        const [x, y] = [cx + p[0] * R, cy + p[1] * R]
        // Behind the globe the link is hidden by it (outside the disc it shows again).
        if (p[2] < 0 && Math.hypot(p[0], p[1]) < 1) {
          started = false
          continue
        }
        if (!started) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
        started = true
      }
      const hp = pts[Math.round(head * N)]!
      const back = hp[2] < 0 && Math.hypot(hp[0], hp[1]) < 1
      ctx.strokeStyle = rgb(ar.keep ? L.ink : mixc(L.ink, L.hot, 0.4), ar.keep ? 0.45 : 0.85)
      ctx.stroke()
      if (!ar.keep || u < 1) {
        if (!back) {
          ctx.fillStyle = rgb(L.hot)
          const sz = H / 260
          ctx.fillRect(cx + hp[0] * R - sz / 2, cy + hp[1] * R - sz / 2, sz, sz)
        }
      }
    }
    // Nodes, and a ring that opens on one at a sentence's end.
    const sentence = this.actor.beat(t, 'sentence', 1.8)
    this.nodes.forEach((nd, i) => {
      const [x, y, z] = rot(...fromLatLon(nd.lat, nd.lon))
      if (z < 0) return
      const px = cx + x * R
      const py = cy + y * R
      ctx.fillStyle = rgb(gk ? L.accent : L.hot, 0.5 + z * 0.5)
      const sz = H / 300
      ctx.fillRect(px - sz, py - sz, sz * 2, sz * 2)
      if (sentence && i === Math.floor(sentence.b.t * 7) % this.nodes.length) {
        ctx.strokeStyle = rgb(L.hot, 1 - sentence.u)
        ctx.lineWidth = Math.max(1, H / 700)
        ctx.beginPath()
        ctx.arc(px, py, sentence.u * R * 0.35, 0, TAU)
        ctx.stroke()
      }
    })
    // A goal: two orbits drawn round the globe, each with its satellite.
    if (goal) {
      for (const [k, inc] of [
        [0, 0.5],
        [1, -0.9],
      ] as const) {
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(inc)
        ctx.strokeStyle = rgb(L.accent, 0.6 * gk)
        ctx.lineWidth = Math.max(1, H / 800)
        ctx.beginPath()
        ctx.ellipse(0, 0, R * 1.45, R * 0.32, 0, 0, TAU * smooth(clamp01(goal.u / 0.25)))
        ctx.stroke()
        const a = t * (1.2 + k * 0.5)
        ctx.fillStyle = rgb(L.hot, gk)
        ctx.fillRect(Math.cos(a) * R * 1.45 - 3, Math.sin(a) * R * 0.32 - 3, 6, 6)
        ctx.restore()
      }
    }
    // Readouts at the globe's foot: where it faces, how fast the links run.
    ctx.font = `${Math.round(H / 70)}px ${MONO}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillStyle = rgb(L.ink, 0.6)
    const lon = ((((this.spin * 180) / Math.PI) % 360) + 360) % 360
    ctx.fillText(
      `${lon.toFixed(2).padStart(6, '0')}°  ·  ${this.arcs
        .filter((a) => !a.keep)
        .length.toString()
        .padStart(2, '0')} ⇄  ·  ${Math.round(s.heat * 100)}%`,
      cx,
      cy + R * 1.32,
    )
  }

  // ---------------------------------------------------------------- signal (oscilloscope)
  private setupSignal() {
    this.trace = null
    this.blips = []
  }

  private paintSignal(s: Step) {
    const { W, H, ctx } = this
    const { L, t } = s
    if (!this.trace || this.trace.width !== W || this.trace.height !== H) this.trace = surface(W, H)
    const tr = ctxOf(this.trace)
    // Persistence: the old trace fades, the new one is drawn bright over it.
    tr.globalCompositeOperation = 'destination-out'
    tr.fillStyle = `rgba(0,0,0,${s.still ? 1 : 0.22})`
    tr.fillRect(0, 0, W, H)
    tr.globalCompositeOperation = 'lighter'
    for (const k of s.keys) this.blips.push(k.t)
    this.blips = this.blips.filter((b) => t - b < 2.5).slice(-40)
    const cy = H * 0.5
    const amp = H * (0.025 + s.heat * 0.13) * (1 - s.idle * 0.85)
    const sentence = this.actor.beat(t, 'sentence', 4)
    const goal = this.actor.beat(t, 'goal', GOAL_SECONDS)
    // How far the trace has turned from time to an XY figure: a Lissajous for a sentence, an ensō
    // for a goal.
    const xy = goal ? envelope(goal.u, 0.12, 0.2) : sentence ? envelope(sentence.u, 0.2, 0.35) : 0
    const N = 520
    const c = this.clock
    const fx = this.focusX
    const R = H * 0.22
    tr.lineJoin = 'round'
    for (const [w, a, col] of [
      [H / 120, 0.12, L.ink],
      [H / 400, 0.9, mixc(L.ink, L.hot, 0.4)],
    ] as const) {
      tr.lineWidth = w
      tr.strokeStyle = rgb(goal ? mixc(col, L.accent, xy) : col, a)
      tr.beginPath()
      for (let i = 0; i <= N; i++) {
        const f = i / N
        // Time: a wave that runs with the writing, a heartbeat while idle, a blip per key.
        const x0 = f * W
        let y0 =
          cy +
          amp *
            (Math.sin(f * 14 - c * 6) +
              0.45 * Math.sin(f * 37 + c * 9) +
              0.2 * Math.sin(f * 91 - c * 17))
        if (s.idle) {
          const beat = ((t * 0.35) % 1) * W * 1.6 - W * 0.3
          const d = (x0 - beat) / (H * 0.02)
          y0 -= s.idle * H * 0.09 * Math.exp(-d * d) * Math.sin(d * 2.4)
        }
        for (const b of this.blips) {
          const bx = W - (t - b) * W * 0.5
          const d = (x0 - bx) / (H * 0.012)
          y0 += H * 0.06 * Math.exp(-d * d) * Math.cos(d * 3) * (1 - (t - b) / 2.5)
        }
        // XY: the figure, centred right of the page.
        let x1 = x0
        let y1 = y0
        if (xy) {
          const th = f * TAU
          if (goal) {
            const sweep = 0.9 * smooth(clamp01(goal.u / 0.3))
            const a = -Math.PI * 0.6 + th * sweep
            const rr = R * (1 + 0.04 * Math.sin(th * 5 + t * 3))
            x1 = fx + Math.cos(a) * rr
            y1 = cy + Math.sin(a) * rr
          } else {
            x1 = fx + Math.sin(3 * th + c) * R
            y1 = cy + Math.sin(2 * th) * R
          }
        }
        const x = x0 + (x1 - x0) * xy
        const y = y0 + (y1 - y0) * xy
        if (i) tr.lineTo(x, y)
        else tr.moveTo(x, y)
      }
      tr.stroke()
    }
    // The screen: ground, graticule, the trace, the readouts.
    this.ground(L)
    const div = H / 8
    ctx.strokeStyle = rgb(L.dim, 0.75)
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = (W / 2) % div; x < W; x += div) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, H)
    }
    for (let y = (H / 2) % div; y < H; y += div) {
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
    }
    ctx.stroke()
    ctx.strokeStyle = rgb(L.dim, 1)
    ctx.beginPath()
    for (let x = (W / 2) % (div / 5); x < W; x += div / 5) {
      ctx.moveTo(x, cy - div * 0.06)
      ctx.lineTo(x, cy + div * 0.06)
    }
    ctx.stroke()
    ctx.drawImage(this.trace as CanvasImageSource, 0, 0)
    ctx.font = `${Math.round(H / 62)}px ${MONO}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = rgb(L.ink, 0.7)
    const mv = Math.round(50 + s.heat * 450)
    ctx.fillText(
      `CH1  ${mv} mV   ${xy ? 'X–Y' : '5 ms'}   ▲ ${(s.heat * 9.99).toFixed(2)}`,
      W * 0.04,
      H * 0.04,
    )
    ctx.textAlign = 'right'
    ctx.fillText(`${this.blips.length.toString().padStart(2, '0')} ⌁`, W * 0.96, H * 0.04)
  }
}

/** What each scene's frame gets: the time, the step, the writing's state and the colours. */
interface Step {
  t: number
  dt: number
  heat: number
  idle: number
  keys: { t: number; ch: string }[]
  L: Lights
  still: boolean
}
