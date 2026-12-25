import type { PaintOptions } from './pond'
import type { MistPalette, MistScene } from './mist'

// The mist painter: a still place in fog. The land (sky, ridges, trees, shores and their
// reflections) is painted once into a layer and painted again only when the palette has moved;
// each frame lays that layer down, then what moves over it: two or three banks of fog drifting
// at their own pace, the boats rocking, snow, a bird now and then, a glint on the water. The end
// of a sentence may send a bird across; a goal or a sprint's end lifts the fog for a while.

type Rgb = [number, number, number]
type Ctx = CanvasRenderingContext2D

interface Pal {
  sky: [Rgb, Rgb, Rgb]
  fog: Rgb
  far: Rgb
  near: Rgb
  ground: [Rgb, Rgb]
  ink: Rgb
  glow: Rgb
}

const hex = (s: string): Rgb => {
  const n = parseInt(s.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
  [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Rgb
const css = (c: Rgb, a = 1) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
const toPal = (p: MistPalette): Pal => ({
  sky: [hex(p.sky[0]), hex(p.sky[1]), hex(p.sky[2])],
  fog: hex(p.fog),
  far: hex(p.far),
  near: hex(p.near),
  ground: [hex(p.ground[0]), hex(p.ground[1])],
  ink: hex(p.ink),
  glow: hex(p.glow),
})
const mixPal = (a: Pal, b: Pal, t: number): Pal => ({
  sky: [mix(a.sky[0], b.sky[0], t), mix(a.sky[1], b.sky[1], t), mix(a.sky[2], b.sky[2], t)],
  fog: mix(a.fog, b.fog, t),
  far: mix(a.far, b.far, t),
  near: mix(a.near, b.near, t),
  ground: [mix(a.ground[0], b.ground[0], t), mix(a.ground[1], b.ground[1], t)],
  ink: mix(a.ink, b.ink, t),
  glow: mix(a.glow, b.glow, t),
})

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Smooth 1D noise, 0 to 1, from a seed; `period` makes it wrap. */
function noise1(seed: number, period = 0) {
  const r = rng(seed)
  const n = period || 256
  const v = Array.from({ length: n }, () => r())
  return (x: number) => {
    const i = Math.floor(x)
    const f = x - i
    const a = v[((i % n) + n) % n]!
    const b = v[(((i + 1) % n) + n) % n]!
    const s = f * f * (3 - 2 * f)
    return a + (b - a) * s
  }
}
/** Several octaves of noise1, 0 to 1. */
function fbm(seed: number, octaves = 5) {
  const ns = Array.from({ length: octaves }, (_, i) => noise1(seed * 31 + i * 7))
  return (x: number) => {
    let sum = 0
    let amp = 1
    let tot = 0
    let f = 1
    for (const n of ns) {
      sum += n(x * f) * amp
      tot += amp
      amp *= 0.5
      f *= 2
    }
    return sum / tot
  }
}

interface Boat {
  x: number
  y: number
  len: number
  /** Distance, 0 near to 1 far: how much fog lies over it. */
  far: number
  kind: 'row' | 'cabin'
  phase: number
  flip: boolean
}
interface Bird {
  x: number
  y: number
  vx: number
  size: number
  phase: number
}
interface Flake {
  x: number
  y: number
  r: number
  v: number
  sway: number
}

export class MistPainter {
  private ctx: Ctx
  private W = 0
  private H = 0
  /** The land, painted once per palette. */
  private land: HTMLCanvasElement
  /** A bank of fog that wraps sideways, tinted with the palette. */
  private fogTex: HTMLCanvasElement
  private fogAlpha: Float32Array | null = null
  private grain: CanvasPattern | null = null
  private key = ''
  private pal: Pal | null = null
  private boats: Boat[] = []
  private birds: Bird[] = []
  private flakes: Flake[] = []
  private nextBird = 40
  private liftFrom = -1e9
  private glintSeed = 0

  constructor(
    private el: HTMLCanvasElement,
    private scene: MistScene,
  ) {
    this.ctx = el.getContext('2d')!
    this.land = document.createElement('canvas')
    this.fogTex = document.createElement('canvas')
  }

  resize(scale: number) {
    const r = this.el.getBoundingClientRect()
    this.el.width = this.W = Math.max(2, Math.round(r.width * scale))
    this.el.height = this.H = Math.max(2, Math.round(r.height * scale))
    this.land.width = this.W
    this.land.height = this.H
    this.key = ''
    this.makeFog()
    this.makeGrain()
    this.place()
  }

  // ---------------------------------------------------------------- setup
  private makeFog() {
    const w = 384
    const h = 96
    this.fogTex.width = w
    this.fogTex.height = h
    const a = new Float32Array(w * h)
    const P = 12
    const ns = [0, 1, 2, 3].map((i) => noise1(this.scene.seed * 17 + i, P * 2 ** i))
    const rows = [0, 1, 2, 3].map((i) => noise1(this.scene.seed * 13 + i * 5))
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1)
      // Thick in the middle of the bank, feathered to nothing at its top and foot.
      const env = Math.sin(Math.PI * v) ** 1.6
      for (let x = 0; x < w; x++) {
        const u = (x / w) * P
        let s = 0
        let amp = 1
        let tot = 0
        ns.forEach((n, i) => {
          s += n(u * 2 ** i + rows[i]!(v * 3 * 2 ** i) * 2) * amp
          tot += amp
          amp *= 0.55
        })
        s /= tot
        a[y * w + x] = env * Math.min(1, Math.max(0, (s - 0.28) * 1.9))
      }
    }
    this.fogAlpha = a
  }

  private tintFog(c: Rgb) {
    const a = this.fogAlpha
    if (!a) return
    const { width: w, height: h } = this.fogTex
    const x = this.fogTex.getContext('2d')!
    const img = x.createImageData(w, h)
    for (let i = 0; i < a.length; i++) {
      img.data[i * 4] = c[0]
      img.data[i * 4 + 1] = c[1]
      img.data[i * 4 + 2] = c[2]
      img.data[i * 4 + 3] = a[i]! * 255
    }
    x.putImageData(img, 0, 0)
  }

  private makeGrain() {
    const s = 160
    const tile = document.createElement('canvas')
    tile.width = tile.height = s
    const x = tile.getContext('2d')!
    const img = x.createImageData(s, s)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 6 + Math.random() * 10
    }
    x.putImageData(img, 0, 0)
    this.grain = this.ctx.createPattern(tile, 'repeat')
  }

  /** Where the boats ride and the snow starts. */
  private place() {
    const { W, H, scene } = this
    const hz = scene.horizon * H
    const r = rng(scene.seed * 101)
    this.boats = []
    if (scene.land === 'harbour') {
      this.boats.push({
        x: 0.23 * W,
        y: hz + 0.025 * H,
        len: 0.062 * W,
        far: 0.25,
        kind: 'cabin',
        phase: 0,
        flip: false,
      })
      this.boats.push({
        x: 0.8 * W,
        y: hz + 0.07 * H,
        len: 0.066 * W,
        far: 0,
        kind: 'row',
        phase: 2,
        flip: true,
      })
      this.boats.push({
        x: 0.5 * W,
        y: hz + 0.006 * H,
        len: 0.03 * W,
        far: 0.7,
        kind: 'cabin',
        phase: 4,
        flip: true,
      })
    }
    this.flakes = []
    if (scene.snow) {
      const n = Math.round((W * H) / 14000)
      for (let i = 0; i < n; i++)
        this.flakes.push({
          x: r() * W,
          y: r() * H,
          r: (0.5 + r() * r() * 1.8) * (H / 900),
          v: 0.012 + r() * 0.02,
          sway: r() * 6.28,
        })
    }
  }

  // ---------------------------------------------------------------- palette
  private palette(o: PaintOptions): { pal: Pal; key: string } {
    const set = (o.dark ? this.scene.night : this.scene.day).map(toPal)
    const p = (((o.drift % 1) + 1) % 1) * set.length
    const i = Math.floor(p)
    const f = p - i
    const a = set[i % set.length]!
    const b = set[(i + 1) % set.length]!
    // The land is painted again each time the colours have moved a hundredth of the way.
    const step = Math.round(f * 100) / 100
    return { pal: mixPal(a, b, step), key: `${o.dark}:${i}:${step}` }
  }

  // ---------------------------------------------------------------- the land
  private paintLand(pal: Pal) {
    const c = this.land.getContext('2d')!
    const { W, H, scene } = this
    const hz = scene.horizon * H
    c.clearRect(0, 0, W, H)
    // Sky.
    const sky = c.createLinearGradient(0, 0, 0, Math.max(hz, H * 0.6))
    sky.addColorStop(0, css(pal.sky[0]))
    sky.addColorStop(0.55, css(pal.sky[1]))
    sky.addColorStop(1, css(pal.sky[2]))
    c.fillStyle = sky
    c.fillRect(0, 0, W, H)
    // The light behind the fog.
    const [sx, sy] = scene.sun
    const g = c.createRadialGradient(sx * W, sy * H, 0, sx * W, sy * H, W * 0.45)
    g.addColorStop(0, css(pal.glow, 0.55))
    g.addColorStop(0.35, css(pal.glow, 0.18))
    g.addColorStop(1, css(pal.glow, 0))
    c.fillStyle = g
    c.fillRect(0, 0, W, H)
    // A disc, barely there.
    c.fillStyle = css(mix(pal.glow, pal.sky[1], 0.25), 0.22)
    c.beginPath()
    c.arc(sx * W, sy * H, H * 0.035, 0, Math.PI * 2)
    c.fill()

    const r = rng(scene.seed)
    switch (scene.land) {
      case 'snowfield':
        this.snowfield(c, pal, hz, r)
        break
      case 'ridges':
        this.ridges(c, pal, r)
        break
      case 'harbour':
        this.harbour(c, pal, hz, r)
        break
      case 'pines':
        this.pines(c, pal, hz, r)
        break
      case 'dunes':
        this.dunes(c, pal, r)
        break
      case 'islands':
        this.islands(c, pal, hz, r)
        break
      case 'birches':
        this.birchwood(c, pal, hz, r)
        break
      case 'peaks':
        this.peaks(c, pal, hz, r)
        break
    }
  }

  /** A haze over everything from `top` down to `foot`, thickest at `foot`. */
  private haze(c: Ctx, fog: Rgb, top: number, foot: number, alpha: number) {
    const g = c.createLinearGradient(0, top, 0, foot)
    g.addColorStop(0, css(fog, 0))
    g.addColorStop(1, css(fog, alpha))
    c.fillStyle = g
    c.fillRect(0, top, this.W, foot - top)
  }

  /** A band of fog lying on a line: clear above and below, thick at `y`. */
  private band(c: Ctx, fog: Rgb, y: number, half: number, alpha: number) {
    const g = c.createLinearGradient(0, y - half, 0, y + half)
    g.addColorStop(0, css(fog, 0))
    g.addColorStop(0.5, css(fog, alpha))
    g.addColorStop(1, css(fog, 0))
    c.fillStyle = g
    c.fillRect(0, y - half, this.W, half * 2)
  }

  /** A ridge line: its height at each x. */
  private ridgeLine(seed: number, base: number, amp: number, scale: number, sharp = false) {
    const n = fbm(seed, 6)
    return (x: number) => {
      let v = n((x / this.W) * scale)
      if (sharp) v = 1 - Math.abs(v * 2 - 1)
      return base - amp * v
    }
  }

  private fillRidge(c: Ctx, line: (x: number) => number, foot: number, color: string) {
    const step = Math.max(2, this.W / 400)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(0, foot)
    for (let x = 0; x <= this.W + step; x += step) c.lineTo(x, line(x))
    c.lineTo(this.W, foot)
    c.closePath()
    c.fill()
  }

  private snowfield(c: Ctx, pal: Pal, hz: number, r: () => number) {
    const { W, H } = this
    // A ghost of a far tree line, nearly gone in the fog.
    const ghost = this.ridgeLine(this.scene.seed + 9, hz, H * 0.018, 18)
    this.fillRidge(c, ghost, hz + 2, css(mix(pal.fog, pal.far, 0.35)))
    this.haze(c, pal.fog, hz - H * 0.04, hz, 0.5)
    // Snow.
    const g = c.createLinearGradient(0, hz, 0, H)
    g.addColorStop(0, css(pal.ground[0]))
    g.addColorStop(1, css(pal.ground[1]))
    c.fillStyle = g
    c.fillRect(0, hz, W, H - hz)
    // A row of young trees along the field's far edge, in clumps, some lost in the fog.
    const clumps = [0.08, 0.14, 0.33, 0.4, 0.46, 0.54, 0.69, 0.71, 0.89]
    for (const cx of clumps) {
      const n = 1 + Math.floor(r() * 3)
      for (let i = 0; i < n; i++) {
        const far = r()
        const h = H * (0.03 + (1 - far) * 0.06) * (i === 0 ? 1 : 0.55 + r() * 0.3)
        const x = (cx + (r() - 0.5) * 0.035) * W
        const y = hz + H * 0.004 + (1 - far) * H * 0.012
        const tone = mix(pal.ink, pal.fog, 0.25 + far * 0.55)
        this.bareTree(c, x, y, h, r, css(tone), true, pal.ground[0])
      }
    }
    // Wind lines in the snow.
    c.strokeStyle = css(pal.far, 0.18)
    c.lineWidth = Math.max(1, H / 900)
    for (let i = 0; i < 9; i++) {
      const y = hz + (H - hz) * (0.15 + r() * 0.8)
      const x = r() * W
      const len = W * (0.05 + r() * 0.2)
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x + len / 2, y - H * 0.003, x + len, y + H * 0.002)
      c.stroke()
    }
  }

  private ridges(c: Ctx, pal: Pal, _r: () => number) {
    const { W, H } = this
    const layers = 6
    for (let i = 0; i < layers; i++) {
      const d = i / (layers - 1)
      const base = H * (0.6 + d * 0.32)
      const amp = H * (0.12 + d * 0.16)
      const line = this.ridgeLine(this.scene.seed * 7 + i * 13, base, amp, 2.2 + i * 0.6, i < 2)
      // Far ridges take the fog's colour; near ones keep their own, a little.
      const tone = mix(mix(pal.far, pal.near, d), pal.fog, 0.08 + (1 - d) * 0.25)
      this.fillRidge(c, line, H, css(tone))
      let top = H
      for (let x = 0; x < W; x += 8) top = Math.min(top, line(x))
      // Each valley fills with fog.
      this.haze(c, pal.fog, top + (base - top) * 0.2, base + H * 0.06, 0.78 - d * 0.18)
    }
    // A warm haze at the foot.
    this.haze(c, mix(pal.fog, pal.glow, 0.3), H * 0.7, H, 0.4)
  }

  private water(c: Ctx, pal: Pal, hz: number) {
    const { W, H } = this
    // The sky and the shore in the water, softened, then the water's own colour over it.
    c.save()
    c.globalAlpha = 0.5
    c.translate(0, hz * 2)
    c.scale(1, -1)
    c.drawImage(this.land, 0, 0, W, hz, 0, 0, W, hz)
    c.restore()
    const g = c.createLinearGradient(0, hz, 0, H)
    g.addColorStop(0, css(pal.ground[0], 0.55))
    g.addColorStop(0.45, css(mix(pal.ground[0], pal.ground[1], 0.45), 0.8))
    g.addColorStop(1, css(pal.ground[1], 0.95))
    c.fillStyle = g
    c.fillRect(0, hz, W, H - hz)
    // The water's line is soft, never ruled.
    this.band(c, pal.fog, hz, H * 0.025, 0.85)
  }

  private harbour(c: Ctx, pal: Pal, hz: number, r: () => number) {
    const { W, H } = this
    // Far off, a harbour wall and masts, more fog than thing.
    const far = css(mix(pal.fog, pal.far, 0.55))
    c.fillStyle = far
    c.fillRect(0, hz - H * 0.006, W * 0.34, H * 0.008)
    for (let i = 0; i < 9; i++) {
      const x = W * (0.02 + r() * 0.32)
      const h = H * (0.02 + r() * 0.08)
      c.fillStyle = css(mix(pal.fog, pal.far, 0.25 + r() * 0.3))
      c.fillRect(x, hz - h, Math.max(1, H / 900), h)
      c.fillRect(x - W * 0.008, hz - H * 0.008, W * 0.016, H * 0.004)
    }
    this.haze(c, pal.fog, hz - H * 0.12, hz, 0.6)
    this.water(c, pal, hz)
    // A post with a gull on it.
    const px = W * 0.27
    const pt = hz - H * 0.015
    const pb = hz + H * 0.03
    c.fillStyle = css(mix(pal.ink, pal.fog, 0.3))
    c.fillRect(px, pt, Math.max(2, W * 0.002), pb - pt)
    c.beginPath()
    c.ellipse(px + W * 0.001, pt - H * 0.004, W * 0.0025, H * 0.004, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = css(mix(pal.ink, pal.ground[1], 0.6), 0.4)
    c.fillRect(px, pb, Math.max(2, W * 0.002), H * 0.02)
  }

  private pines(c: Ctx, pal: Pal, hz: number, r: () => number) {
    const { W, H } = this
    const layers = 5
    for (let i = 0; i < layers; i++) {
      const d = i / (layers - 1)
      const base = H * (0.42 + d * 0.45)
      const line = this.ridgeLine(this.scene.seed * 5 + i * 3, base, H * (0.1 + d * 0.06), 1.6)
      const tone = mix(mix(pal.far, pal.near, d ** 1.4), pal.fog, (1 - d) * 0.35)
      const col = css(tone)
      this.fillRidge(c, (x) => line(x) + H * 0.012, H, col)
      // Pines along the line, close together, of every height.
      const size = H * (0.03 + d * 0.07)
      let x = -size
      while (x < W + size) {
        const h = size * (0.6 + r() * 0.8)
        this.pine(c, x, line(x) + H * 0.014, h, r, col)
        x += size * (0.14 + r() * 0.22)
      }
      let top = H
      for (let x2 = 0; x2 < W; x2 += 8) top = Math.min(top, line(x2) - size * 1.4)
      this.haze(c, pal.fog, top + (base - top) * 0.45, base + H * 0.03, 0.85 - d * 0.1)
    }
    // Snow on the near ground.
    c.fillStyle = css(pal.ground[0])
    const g = c.createLinearGradient(0, hz, 0, H)
    g.addColorStop(0, css(pal.ground[0], 0.9))
    g.addColorStop(1, css(pal.ground[1]))
    c.fillStyle = g
    c.fillRect(0, hz, W, H - hz)
    this.band(c, pal.fog, hz, H * 0.02, 0.9)
  }

  private dunes(c: Ctx, pal: Pal, r: () => number) {
    const { W, H } = this
    const layers = 6
    for (let i = 0; i < layers; i++) {
      const d = i / (layers - 1)
      const base = H * (0.62 + d * 0.3)
      const amp = H * (0.05 + d * 0.06)
      const ph = r() * 6.28
      const f1 = 1.2 + r() * 1.4
      const n = noise1(this.scene.seed * 3 + i)
      const line = (x: number) => {
        const u = x / W
        // Dunes lean one way: a long windward slope, a short steep lee.
        const s = Math.sin(u * f1 * 6.28 + ph)
        const lean = s > 0 ? s ** 0.7 : -((-s) ** 1.6)
        return base - amp * (0.5 + 0.5 * lean) - n(u * 6) * amp * 0.25
      }
      const tone = mix(mix(pal.far, pal.near, d), pal.fog, (1 - d) * 0.3)
      this.fillRidge(c, line, H, css(tone))
      // The shaded side: a soft shade under each crest.
      c.save()
      c.beginPath()
      c.moveTo(0, H)
      for (let x = 0; x <= W; x += 4) c.lineTo(x, line(x))
      c.lineTo(W, H)
      c.closePath()
      c.clip()
      const sh = c.createLinearGradient(0, base - amp, 0, base + H * 0.06)
      sh.addColorStop(0, css(mix(pal.near, pal.ink, 0.25), 0.0))
      sh.addColorStop(0.5, css(mix(pal.near, pal.ink, 0.3), 0.12 + d * 0.1))
      sh.addColorStop(1, css(pal.fog, 0.2))
      c.fillStyle = sh
      c.fillRect(0, base - amp * 1.2, W, H)
      c.restore()
      // A light edge along the crest.
      c.strokeStyle = css(mix(tone, pal.glow, 0.6), 0.5)
      c.lineWidth = Math.max(1, H / 700)
      c.beginPath()
      for (let x = 0; x <= W; x += 4) (x ? c.lineTo : c.moveTo).call(c, x, line(x) + 0.5)
      c.stroke()
      this.haze(c, pal.fog, base - amp * 0.4, base + H * 0.05, 0.6 - d * 0.25)
    }
  }

  private islands(c: Ctx, pal: Pal, hz: number, r: () => number) {
    const { W, H } = this
    // Islands first, then the water mirrors them.
    const isles = [
      { x: 0.12, w: 0.16, h: 0.05, far: 0.75 },
      { x: 0.36, w: 0.07, h: 0.03, far: 0.5 },
      { x: 0.58, w: 0.22, h: 0.075, far: 0.3 },
      { x: 0.86, w: 0.09, h: 0.035, far: 0.6 },
    ]
    for (const is of isles) {
      const tone = css(mix(mix(pal.far, pal.near, 1 - is.far), pal.fog, is.far * 0.4))
      const cx = is.x * W
      const w = is.w * W
      const h = is.h * H
      const n = noise1(Math.floor(is.x * 1000))
      const line = (x: number) => {
        const u = (x - cx) / (w / 2)
        if (Math.abs(u) >= 1) return hz
        return hz - h * Math.sqrt(1 - u * u) * (0.7 + n((x / W) * 40) * 0.3)
      }
      c.fillStyle = tone
      c.beginPath()
      c.moveTo(cx - w / 2, hz)
      for (let x = cx - w / 2; x <= cx + w / 2; x += 2) c.lineTo(x, line(x))
      c.closePath()
      c.fill()
      // Pines along the top.
      const size = h * 0.55
      for (let x = cx - w * 0.38; x < cx + w * 0.38; x += size * (0.2 + r() * 0.3)) {
        this.pine(c, x, line(x) + 2, size * (0.5 + r() * 0.7), r, tone)
      }
    }
    this.haze(c, pal.fog, hz - H * 0.1, hz, 0.35)
    this.water(c, pal, hz)
  }

  private birchwood(c: Ctx, pal: Pal, hz: number, r: () => number) {
    const { W, H } = this
    // Snow underfoot.
    const g = c.createLinearGradient(0, hz, 0, H)
    g.addColorStop(0, css(pal.ground[0]))
    g.addColorStop(1, css(pal.ground[1]))
    c.fillStyle = g
    c.fillRect(0, hz, W, H - hz)
    // Rows of trunks, the far ones grey in the fog, the near ones white with dark marks.
    const rows = 4
    for (let i = 0; i < rows; i++) {
      const d = i / (rows - 1)
      const n = Math.round(14 - d * 8)
      const foot = hz + H * (0.005 + d * 0.06)
      for (let k = 0; k < n; k++) {
        const x = ((k + r() * 0.8) / n) * W
        const w = W * (0.003 + d * 0.012) * (0.7 + r() * 0.6)
        if (i === rows - 1 && x > W * 0.3 && x < W * 0.7) continue
        const top = -H * 0.05
        const trunk =
          d < 0.5 ? mix(pal.fog, pal.far, 0.4 + d) : mix(pal.near, pal.fog, 0.15 - d * 0.1)
        c.fillStyle = css(trunk)
        c.beginPath()
        c.moveTo(x - w / 2, foot)
        c.lineTo(x - w * 0.35, top)
        c.lineTo(x + w * 0.35, top)
        c.lineTo(x + w / 2, foot)
        c.closePath()
        c.fill()
        // The birch's marks: dark lenticels, scattered and uneven, thicker toward the foot.
        const ink = mix(pal.ink, pal.fog, 0.2 + (1 - d) * 0.6)
        c.fillStyle = css(ink, 0.35 + d * 0.45)
        let y = foot - H * 0.01
        while (y > top) {
          const low = (y - top) / (foot - top)
          const mw = w * (0.15 + r() * 0.45) * (0.8 + low * 0.5)
          const mx = x - w * 0.45 + r() * (w * 0.9 - mw)
          const mh = Math.max(1, H * 0.0022 * (0.4 + r() * 1.2) * (0.7 + low))
          // Each mark is a sliver, a little thicker in its middle.
          c.beginPath()
          c.moveTo(mx, y)
          c.quadraticCurveTo(mx + mw / 2, y - mh, mx + mw, y)
          c.quadraticCurveTo(mx + mw / 2, y + mh, mx, y)
          c.fill()
          y -= H * (0.025 + r() * 0.09) * (0.6 + (1 - low) * 0.8)
        }
        // The dark bark at the foot of the near trees.
        if (d > 0.5) {
          const bg = c.createLinearGradient(0, foot - H * 0.12, 0, foot)
          bg.addColorStop(0, css(ink, 0))
          bg.addColorStop(1, css(ink, 0.35))
          c.fillStyle = bg
          c.fillRect(x - w / 2, foot - H * 0.12, w, H * 0.12)
        }
        // A few thin branches leaving the trunk, rising, their tips bending out.
        if (d > 0.3) {
          c.strokeStyle = css(ink, 0.3)
          c.lineCap = 'round'
          const n = 1 + Math.floor(r() * 2)
          for (let t = 0; t < n; t++) {
            const y0 = H * (0.04 + r() * 0.3)
            const dir = r() < 0.5 ? -1 : 1
            const len = W * (0.025 + r() * 0.035) * (0.6 + d * 0.6)
            const x0 = x + (dir * w) / 2.4
            c.lineWidth = Math.max(0.6, w * 0.1)
            c.beginPath()
            c.moveTo(x0, y0)
            c.bezierCurveTo(
              x0 + dir * len * 0.15,
              y0 - H * 0.03,
              x0 + dir * len * 0.6,
              y0 - H * 0.06,
              x0 + dir * len,
              y0 - H * 0.065,
            )
            c.stroke()
          }
        }
        // Snow piled at the foot.
        c.fillStyle = css(pal.ground[0])
        c.beginPath()
        c.ellipse(x, foot, w * 1.2, H * 0.004 * (1 + d * 2), 0, Math.PI, 0)
        c.fill()
      }
      if (i < rows - 1) this.haze(c, pal.fog, -H * 0.1, foot + H * 0.02, 0.55 - d * 0.15)
    }
    this.band(c, pal.fog, hz + H * 0.01, H * 0.05, 0.4)
  }

  private peaks(c: Ctx, pal: Pal, hz: number, _r: () => number) {
    const { W, H } = this
    const layers = 3
    for (let i = 0; i < layers; i++) {
      const d = i / (layers - 1)
      const base = hz + H * 0.04
      const amp = H * (0.42 - d * 0.14)
      const line = this.ridgeLine(this.scene.seed * 11 + i * 17, base, amp, 2.4 + i, true)
      const tone = mix(mix(pal.far, pal.near, d), pal.fog, (1 - d) * 0.3)
      this.fillRidge(c, line, H, css(tone))
      // Snow on the high faces: lit on the side of the light.
      c.save()
      c.beginPath()
      c.moveTo(0, H)
      for (let x = 0; x <= W; x += 3) c.lineTo(x, line(x))
      c.lineTo(W, H)
      c.closePath()
      c.clip()
      const snowLine = base - amp * 0.55
      const sg = c.createLinearGradient(0, base - amp, 0, snowLine)
      sg.addColorStop(0, css(mix(pal.fog, pal.glow, 0.4), 0.85))
      sg.addColorStop(1, css(pal.fog, 0))
      c.fillStyle = sg
      c.fillRect(0, base - amp, W, snowLine - (base - amp))
      c.restore()
      this.haze(c, pal.fog, base - amp * 0.4, base, 0.75 - d * 0.1)
    }
    // A sea of cloud.
    const g = c.createLinearGradient(0, hz, 0, H)
    g.addColorStop(0, css(pal.ground[0], 0.92))
    g.addColorStop(1, css(pal.ground[1]))
    c.fillStyle = g
    c.fillRect(0, hz, W, H - hz)
    this.band(c, pal.ground[0], hz, H * 0.05, 1)
  }

  // ---------------------------------------------------------------- things
  private bareTree(
    c: Ctx,
    x: number,
    y: number,
    h: number,
    r: () => number,
    color: string,
    frost: boolean,
    frostColor: Rgb | null,
    lean = 0,
  ) {
    c.strokeStyle = color
    c.lineCap = 'round'
    const unit = h / 80
    const branch = (x0: number, y0: number, len: number, ang: number, w: number, depth: number) => {
      const bend = (r() - 0.5) * 0.25
      const x1 = x0 + Math.sin(ang + bend) * len
      const y1 = y0 - Math.cos(ang + bend) * len
      c.lineWidth = Math.max(0.5, w)
      c.beginPath()
      c.moveTo(x0, y0)
      c.quadraticCurveTo(
        x0 + Math.sin(ang) * len * 0.5 + (r() - 0.5) * len * 0.15,
        y0 - Math.cos(ang) * len * 0.5,
        x1,
        y1,
      )
      c.stroke()
      if (depth === 0 || len < unit * 1.5) return
      const n = depth > 4 ? 2 : 2 + (r() < 0.45 ? 1 : 0)
      for (let k = 0; k < n; k++) {
        const spread = (k - (n - 1) / 2) * (0.38 + r() * 0.25)
        // Branches reach up, and lean with the wind when there is one.
        const a = ang * 0.55 + spread + (r() - 0.5) * 0.3 + lean * 0.4
        branch(x1, y1, len * (0.64 + r() * 0.16), a, w * 0.66, depth - 1)
      }
    }
    branch(x, y, h * 0.34, lean * 0.6 + (r() - 0.5) * 0.06, Math.max(0.8, h * 0.032), 7)
    if (frost && frostColor) {
      // A little snow caught in the crown.
      c.fillStyle = css(frostColor, 0.5)
      for (let i = 0; i < 6; i++) {
        c.beginPath()
        c.arc(
          x + (r() - 0.5) * h * 0.4,
          y - h * (0.5 + r() * 0.35),
          Math.max(0.6, h * 0.012),
          0,
          Math.PI * 2,
        )
        c.fill()
      }
    }
  }

  private pine(c: Ctx, x: number, y: number, h: number, r: () => number, color: string) {
    const tiers = 6 + Math.floor(r() * 4)
    const w = h * (0.28 + r() * 0.1)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(x, y - h)
    // Down the left side: each tier's tip droops out, then steps back in.
    for (let i = 1; i <= tiers; i++) {
      const t = i / tiers
      const ty = y - h + h * 0.92 * t
      const tw = (w / 2) * t * (0.85 + r() * 0.3)
      c.lineTo(x - tw, ty + h * 0.02)
      c.lineTo(x - tw * 0.45, ty - h * 0.015)
    }
    c.lineTo(x - w * 0.05, y)
    c.lineTo(x + w * 0.05, y)
    for (let i = tiers; i >= 1; i--) {
      const t = i / tiers
      const ty = y - h + h * 0.92 * t
      const tw = (w / 2) * t * (0.85 + r() * 0.3)
      c.lineTo(x + tw * 0.45, ty - h * 0.015)
      c.lineTo(x + tw, ty + h * 0.02)
    }
    c.closePath()
    c.fill()
  }

  private boat(c: Ctx, b: Boat, pal: Pal, t: number, still: boolean) {
    const { H } = this
    const bob = still ? 0 : Math.sin(t * 0.7 + b.phase) * H * 0.0012
    const tilt = still ? 0 : Math.sin(t * 0.5 + b.phase) * 0.012
    const ink = mix(pal.ink, pal.fog, b.far * 0.8)
    const draw = (mirror: boolean) => {
      c.save()
      c.translate(b.x, b.y + (mirror ? -bob : bob))
      if (mirror) c.scale(1, -0.9)
      c.rotate(tilt)
      if (b.flip) c.scale(-1, 1)
      const L = b.len
      const h = L * 0.16
      // The hull: a raised bow on the right.
      c.fillStyle = css(ink)
      c.beginPath()
      c.moveTo(-L / 2, -h * 0.7)
      c.lineTo(L / 2 + L * 0.04, -h * 1.15)
      c.quadraticCurveTo(L * 0.42, h * 0.1, L * 0.3, h * 0.25)
      c.lineTo(-L * 0.42, h * 0.25)
      c.quadraticCurveTo(-L * 0.5, 0, -L / 2, -h * 0.7)
      c.fill()
      // A pale strake along the top.
      c.strokeStyle = css(mix(ink, pal.fog, 0.55))
      c.lineWidth = Math.max(1, h * 0.12)
      c.beginPath()
      c.moveTo(-L / 2, -h * 0.62)
      c.lineTo(L / 2 + L * 0.03, -h * 1.05)
      c.stroke()
      if (b.kind === 'cabin') {
        c.fillStyle = css(mix(ink, pal.fog, 0.1))
        c.fillRect(-L * 0.28, -h * 1.7, L * 0.24, h * 1.1)
        c.fillRect(L * 0.12, -h * 3.6, Math.max(1, L * 0.012), h * 3)
      } else {
        // An outboard at the stern, a pole leaning at the bow.
        c.fillRect(-L * 0.47, -h * 1.3, L * 0.05, h * 0.7)
        c.strokeStyle = css(ink)
        c.lineWidth = Math.max(1, L * 0.012)
        c.beginPath()
        c.moveTo(L * 0.44, h * 0.6)
        c.lineTo(L * 0.5, -h * 2.4)
        c.stroke()
      }
      c.restore()
    }
    c.save()
    c.globalAlpha = 0.28
    draw(true)
    c.restore()
    draw(false)
    // A thin line where it meets the water.
    c.fillStyle = css(pal.ground[0], 0.5)
    c.fillRect(b.x - b.len * 0.5, b.y + bob + b.len * 0.035, b.len, Math.max(1, H * 0.0012))
  }

  // ---------------------------------------------------------------- a frame
  frame(t: number, o: PaintOptions) {
    const { W, H, ctx } = this
    if (!W) return
    const { pal, key } = this.palette(o)
    if (key !== this.key) {
      this.key = key
      this.pal = pal
      this.paintLand(pal)
      this.tintFog(pal.fog)
    }
    const P = this.pal!
    ctx.drawImage(this.land, 0, 0)
    const hz = this.scene.horizon * H
    const still = o.still

    // The fog lifts after a goal, and settles again over half a minute.
    const since = t - this.liftFrom
    const lift =
      since < 0 || since > 40 ? 0 : since < 4 ? since / 4 : since < 18 ? 1 : 1 - (since - 18) / 22
    const thick = 1 - 0.75 * lift * lift * (3 - 2 * lift)

    // Light on the water.
    if (this.scene.horizon < 1 && ['harbour', 'islands'].includes(this.scene.land)) {
      const r = rng(++this.glintSeed > 1e6 ? (this.glintSeed = 1) : 7)
      ctx.fillStyle = css(P.glow, 0.35)
      for (let i = 0; i < 26; i++) {
        const y = hz + (H - hz) * (0.04 + r() ** 2 * 0.5)
        const x = this.scene.sun[0] * W + (r() - 0.5) * W * 0.3 * (1 + (y - hz) / (H - hz))
        const a = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * (0.6 + r()) + i)
        ctx.globalAlpha = a * 0.6
        ctx.fillRect(x, y, W * (0.01 + r() * 0.03), Math.max(1, H * 0.0012))
      }
      ctx.globalAlpha = 1
    }

    for (const b of this.boats) this.boat(ctx, b, P, t, still)

    // Banks of fog, each at its own height and pace.
    const banks = this.banks(hz)
    for (const k of banks) {
      const bw = W * 1.6
      const bh = H * k.h
      const off = still ? k.x * bw : ((((t * k.v + k.x) * bw) % bw) + bw) % bw
      ctx.globalAlpha = k.a * thick
      for (let x = -off; x < W; x += bw) ctx.drawImage(this.fogTex, x, k.y * H - bh / 2, bw, bh)
    }
    ctx.globalAlpha = 1

    // Snow.
    if (this.flakes.length) {
      ctx.fillStyle = css(o.dark ? mix(P.glow, P.fog, 0.4) : [255, 255, 255], 0.85)
      for (const f of this.flakes) {
        if (!still) {
          f.y += f.v * H * 0.033
          f.x += Math.sin(t * 0.4 + f.sway) * 0.15
          if (f.y > H) {
            f.y = -4
            f.x = Math.random() * W
          }
        }
        ctx.globalAlpha = 0.35 + f.r / (H / 900) / 3
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    // Birds: one now and then, and one for some sentences.
    if (!still && t > this.nextBird) {
      this.nextBird = t + 70 + Math.random() * 90
      this.launch(1 + Math.floor(Math.random() * 2))
    }
    this.flyBirds(ctx, P, t)

    // The light breaks through while the fog is lifted.
    if (lift > 0) {
      const [sx, sy] = this.scene.sun
      const g = ctx.createRadialGradient(sx * W, sy * H, 0, sx * W, sy * H, W * 0.6)
      g.addColorStop(0, css(P.glow, 0.35 * lift))
      g.addColorStop(1, css(P.glow, 0))
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
    }

    if (this.grain) {
      ctx.globalCompositeOperation = o.dark ? 'screen' : 'multiply'
      ctx.globalAlpha = o.dark ? 0.35 : 0.6
      ctx.fillStyle = this.grain
      ctx.fillRect(0, 0, W, H)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  /** The fog banks: middle height, thickness (shares of H), opacity, pace and start. */
  private banks(hz: number): { y: number; h: number; a: number; v: number; x: number }[] {
    const z = hz / this.H
    switch (this.scene.land) {
      case 'ridges':
      case 'dunes':
        return [
          { y: 0.62, h: 0.22, a: 0.55, v: 0.0016, x: 0.1 },
          { y: 0.8, h: 0.26, a: 0.6, v: 0.0028, x: 0.6 },
          { y: 0.95, h: 0.2, a: 0.45, v: 0.004, x: 0.3 },
        ]
      case 'peaks':
        return [
          { y: z - 0.02, h: 0.14, a: 0.9, v: 0.002, x: 0.2 },
          { y: z + 0.08, h: 0.2, a: 0.8, v: 0.0035, x: 0.7 },
          { y: 0.45, h: 0.12, a: 0.3, v: 0.0012, x: 0.4 },
        ]
      case 'birches':
        return [
          { y: 0.55, h: 0.5, a: 0.35, v: 0.0012, x: 0.3 },
          { y: z, h: 0.18, a: 0.55, v: 0.0024, x: 0.8 },
        ]
      default:
        return [
          { y: z - 0.06, h: 0.16, a: 0.5, v: 0.0015, x: 0.1 },
          { y: z + 0.03, h: 0.14, a: 0.6, v: 0.0026, x: 0.55 },
          { y: 0.35, h: 0.18, a: 0.22, v: 0.001, x: 0.8 },
        ]
    }
  }

  private launch(n: number) {
    const { W, H } = this
    const left = Math.random() < 0.5
    const y = H * (0.15 + Math.random() * 0.3)
    for (let i = 0; i < n; i++)
      this.birds.push({
        x: left ? -20 - i * W * 0.02 : W + 20 + i * W * 0.02,
        y: y + (Math.random() - 0.5) * H * 0.03,
        vx: (left ? 1 : -1) * W * (0.025 + Math.random() * 0.01),
        size: H * (0.006 + Math.random() * 0.004),
        phase: Math.random() * 6.28,
      })
  }

  private lastT = 0
  private flyBirds(c: Ctx, pal: Pal, t: number) {
    const dt = Math.min(0.1, Math.max(0, t - this.lastT))
    this.lastT = t
    if (!this.birds.length) return
    c.strokeStyle = css(mix(pal.ink, pal.fog, 0.35))
    c.lineWidth = Math.max(1, this.H / 700)
    c.lineCap = 'round'
    for (const b of this.birds) {
      b.x += b.vx * dt
      b.y += Math.sin(t * 0.8 + b.phase) * 0.1
      const flap = Math.sin(t * 7 + b.phase)
      const s = b.size
      c.beginPath()
      c.moveTo(b.x - s, b.y - s * 0.5 * flap)
      c.quadraticCurveTo(b.x - s * 0.4, b.y - s * 0.3, b.x, b.y)
      c.quadraticCurveTo(b.x + s * 0.4, b.y - s * 0.3, b.x + s, b.y - s * 0.5 * flap)
      c.stroke()
    }
    this.birds = this.birds.filter((b) => b.x > -60 && b.x < this.W + 60)
  }

  /** A sentence's end: now and then, a bird crosses. */
  ripple(_t?: number) {
    if (Math.random() < 0.35 && this.birds.length < 4) this.launch(1)
  }
  typed(_t?: number, _key?: string) {}
  /** A goal or a sprint's end: the fog lifts for a while. */
  celebrate(t: number) {
    this.liftFrom = t
    this.launch(3)
  }
}
