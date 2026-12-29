import type { DriveOptions } from './drive'
import { HeronActor } from './heronActor'
import { heronIn, heronTones, paintHeron } from './heronPaint'
import {
  FLY_DOWN,
  FLY_UP,
  HERON_HEIGHT,
  LAYERS,
  billTip,
  blend,
  drawHeron,
  type Heron,
} from './heronRig'

// Still Water's painter: a pond in ink wash, drawn on a canvas a layer at a time. What hardly
// changes (the sky, the hills, the far shore) is painted into a backdrop every few seconds; what
// moves (mist, the water's reflection, rain, snow, reeds, the heron) is painted each frame over it.
// Colours turn slowly through a scene's palettes over a session, too slowly to see them move.

export type Rgb = [number, number, number]

export interface Palette {
  /** Top of the sky, middle, at the horizon. */
  sky: [string, string, string]
  /** The far hills. */
  far: string
  /** Water near the shore, then deep at the bottom of the screen. */
  water: [string, string]
  /** The heron, reeds and anything in silhouette. */
  ink: string
  /** Sun, moon and highlights on the water. */
  glow: string
}

export type Layer =
  | 'mist'
  | 'sun'
  | 'reeds'
  | 'rain'
  | 'lotus'
  | 'snow'
  | 'pines'
  | 'moon'
  | 'stars'
  | 'fireflies'
  | 'flock'
  | 'clouds'
  | 'koi'

export interface PondScene {
  id: string
  /** The heron's clip and how it moves: standing, fishing, or asleep with its head tucked in. */
  heron: 'stand' | 'hunt' | 'rest'
  palettes: Palette[]
  layers: Layer[]
  /** A night scene: light text over it, whatever the app's theme. */
  night?: boolean
  /** The pond without its heron: no bird, no reflection, no rings at its legs. */
  empty?: boolean
  /** Hill shapes differ per scene. */
  seed: number
}

const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb
const mixc = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const rgb = (c: Rgb, a = 1) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
const smooth = (t: number) => t * t * (3 - 2 * t)
export const luminance = (c: Rgb) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255

interface Mixed {
  sky: [Rgb, Rgb, Rgb]
  far: Rgb
  water: [Rgb, Rgb]
  ink: Rgb
  glow: Rgb
}

function toMixed(p: Palette): Mixed {
  return {
    sky: p.sky.map(hex) as [Rgb, Rgb, Rgb],
    far: hex(p.far),
    water: p.water.map(hex) as [Rgb, Rgb],
    ink: hex(p.ink),
    glow: hex(p.glow),
  }
}

function lerpMixed(a: Mixed, b: Mixed, t: number): Mixed {
  return {
    sky: [0, 1, 2].map((i) => mixc(a.sky[i]!, b.sky[i]!, t)) as [Rgb, Rgb, Rgb],
    far: mixc(a.far, b.far, t),
    water: [mixc(a.water[0], b.water[0], t), mixc(a.water[1], b.water[1], t)],
    ink: mixc(a.ink, b.ink, t),
    glow: mixc(a.glow, b.glow, t),
  }
}

const NIGHT: Rgb = [10, 13, 21]
/** The same scene after dark, for the Ink theme: deep, cool, the light kept. */
function nightOf(m: Mixed): Mixed {
  const n = (c: Rgb, k: number) => mixc(c, NIGHT, k)
  return {
    sky: [n(m.sky[0], 0.8), n(m.sky[1], 0.74), n(m.sky[2], 0.66)],
    far: n(m.far, 0.78),
    water: [n(m.water[0], 0.74), n(m.water[1], 0.84)],
    ink: n(m.ink, 0.7),
    glow: mixc(m.glow, [236, 230, 210], 0.4),
  }
}

/** The palette `drift` (0 to 1) of the way through a session: it turns through every palette and back. */
export function paletteAt(scene: PondScene, drift: number, dark: boolean): Mixed {
  const list = scene.palettes.map(toMixed)
  const n = list.length
  const p = (((drift % 1) + 1) % 1) * n
  const i = Math.floor(p)
  const m = lerpMixed(list[i % n]!, list[(i + 1) % n]!, smooth(p - i))
  return dark && !scene.night ? nightOf(m) : m
}

/** Whether text over the scene should be light. */
export function wantsLightText(scene: PondScene, dark: boolean): boolean {
  if (scene.night || dark) return true
  return luminance(toMixed(scene.palettes[0]!).sky[1]) < 0.45
}

function rng(seed: number) {
  let s = (seed * 9301 + 49297) % 233280 || 1
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

/** The quiet sun's centre as it rises: `rise` 1 is where it rests, at `rest`; 0 is down behind the
 * nearer hills, its top just showing over them. */
export function sunLift(rest: number, r: number, rise: number): number {
  const k = Math.min(1, Math.max(0, rise))
  return rest + r * (1 - smooth(k))
}

/** Smooth 1D noise from a seeded lattice, -1..1. */
function noise1(seed: number) {
  const r = rng(seed)
  const lattice = Array.from({ length: 256 }, () => r() * 2 - 1)
  return (x: number) => {
    const i = Math.floor(x)
    const f = x - i
    const a = lattice[((i % 256) + 256) % 256]!
    const b = lattice[(((i + 1) % 256) + 256) % 256]!
    return a + (b - a) * smooth(f)
  }
}

function fbm(n: (x: number) => number, x: number, oct = 4) {
  let v = 0
  let amp = 0.5
  let f = 1
  for (let i = 0; i < oct; i++) {
    v += amp * n(x * f)
    amp *= 0.5
    f *= 2.03
  }
  return v
}

/** A tapered blade from a wide foot to a fine tip along a quadratic curve. */
function blade(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  w: number,
) {
  // The normal at the foot, so the blade has width across its own direction.
  const dx = cx - x0
  const dy = cy - y0
  const l = Math.hypot(dx, dy) || 1
  const nx = (-dy / l) * w
  const ny = (dx / l) * w
  ctx.beginPath()
  ctx.moveTo(x0 - nx, y0 - ny)
  ctx.quadraticCurveTo(cx - nx * 0.6, cy - ny * 0.6, x1, y1)
  ctx.quadraticCurveTo(cx + nx * 0.6, cy + ny * 0.6, x0 + nx, y0 + ny)
  ctx.closePath()
  ctx.fill()
}

/** A reed's leaf along a quadratic curve: narrow where it leaves the stem, fullest a third of the
 * way along, then a long fine point. */
function leaf(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  w: number,
) {
  const n = 18
  const left: [number, number][] = []
  const right: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1
    const y = u * u * y0 + 2 * u * t * cy + t * t * y1
    const dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx)
    const dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy)
    const l = Math.hypot(dx, dy) || 1
    const ww = w * (0.22 * u + Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6)), 0.9))
    left.push([x - (dy / l) * ww, y + (dx / l) * ww])
    right.push([x + (dy / l) * ww, y - (dx / l) * ww])
  }
  ctx.beginPath()
  left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  for (let i = n; i >= 0; i--) ctx.lineTo(right[i]![0], right[i]![1])
  ctx.closePath()
  ctx.fill()
}

function canvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Surface = HTMLCanvasElement | OffscreenCanvas
const ctxOf = (c: Surface) => c.getContext('2d') as Ctx

/** A soft round spot, to stamp mist, glows and bokeh without canvas filters (WebKit has none). */
function softSprite(size: number): Surface {
  const c = canvas(size, size)
  const x = ctxOf(c)
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.4, 'rgba(255,255,255,.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, size, size)
  return c
}

/** Washi grain: a tile of faint fibres and specks laid over everything. */
function grainTile(seed: number): Surface {
  const s = 256
  const c = canvas(s, s)
  const x = ctxOf(c)
  const img = x.createImageData(s, s)
  const r = rng(seed)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = r() * 255
    img.data[i] = v
    img.data[i + 1] = v
    img.data[i + 2] = v
    img.data[i + 3] = 18 + r() * 22
  }
  x.putImageData(img, 0, 0)
  x.strokeStyle = 'rgba(120,110,100,.10)'
  for (let i = 0; i < 40; i++) {
    const x0 = r() * s
    const y0 = r() * s
    x.lineWidth = 0.5 + r()
    x.beginPath()
    x.moveTo(x0, y0)
    x.quadraticCurveTo(
      x0 + r() * 20 - 10,
      y0 + r() * 20 - 10,
      x0 + r() * 40 - 20,
      y0 + r() * 40 - 20,
    )
    x.stroke()
  }
  return c
}

/** A drifting band of mist: soft stamps along a noisy line, painted once in white. */
function mistBand(w: number, h: number, seed: number, sprite: Surface, tone: string): Surface {
  const c = canvas(w, h)
  const x = ctxOf(c)
  const r = rng(seed)
  const n = noise1(seed)
  const count = Math.round(w / (h * 0.35))
  for (let i = 0; i < count; i++) {
    const px = (i / count) * w + r() * h * 0.3
    const py = h * 0.5 + n(i * 0.31) * h * 0.18
    const s = h * (0.6 + r() * 0.7)
    x.globalAlpha = 0.18 + r() * 0.22
    x.drawImage(sprite as CanvasImageSource, px - s * 1.4, py - s * 0.3, s * 2.8, s * 0.6)
  }
  x.globalAlpha = 1
  x.globalCompositeOperation = 'source-in'
  x.fillStyle = tone
  x.fillRect(0, 0, w, h)
  return c
}

interface Ripple {
  x: number
  y: number
  t0: number
  size: number
  life: number
}

interface Flake {
  x: number
  y: number
  z: number
  ph: number
}

interface Reed {
  x: number
  h: number
  lean: number
  ph: number
  w: number
  head: boolean
  z: number
  /** Leaves from the foot: their length (share of the reed), how far they arc, which side. */
  leaves: { len: number; bend: number; side: number }[]
  tone: number
  /** Quiet only: how far out on the water it stands (0 the far shore, 1 the near edge), and its
   * length as a share of the heron's height. */
  y?: number
  len?: number
}

interface Pad {
  x: number
  y: number
  r: number
  rot: number
  notch: number
  ph: number
  flower: number
}

interface Bird {
  x: number
  y: number
  s: number
  ph: number
}

export interface PaintOptions {
  /** The app's dark theme: the scene after dark. */
  dark: boolean
  /** Hold every movement but the colours (prefers-reduced-motion). */
  still: boolean
  /** How far through the session's colour drift we are, 0 to 1. */
  drift: number
  /** Quiet: how far the sun has risen, from 0 (half hidden behind the hills) to 1 (where it rests,
   * the default). The website's dawn lifts it as the reader scrolls. */
  rise?: number
  /** The Synthwave drive's choices and the day's words (drive.ts). */
  drive?: DriveOptions
  /**
   * The share of the day's goal written: it lights After hours' town (afterHours.ts) and brings
   * out Blue hour's stars (blueHour.ts).
   */
  lit?: number
  /** Monet: today's words over the day's goal, which set the hour's light (monetPainter.ts). */
  day?: number
  /**
   * The parts of the picture that show, in canvas pixels, when the rest is cut away (Home's pond,
   * an L of water round the glass): what lies wholly outside them is not drawn.
   */
  view?: { x: number; y: number; w: number; h: number }[]
  /** Midnight train: the day's words, which it shows as distance (midnightTrain.ts). */
  words?: number
  /** Midnight train: the speed the writer set, whether the writing pushes it, and the sway. */
  train?: { speed: number; follows: boolean; sway: boolean }
}

/** Fills a layer's shapes as one path, so where they overlap it stays one tone. */
function fillLayer(c: Ctx, polys: Heron[keyof Heron]) {
  c.beginPath()
  for (const poly of polys) {
    poly.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
  }
  c.fill()
}

/** How much of a scene is painted. Focus paints all of it. 'quiet', the website's hero, is composed
 * round the bird and lets everything else recede, so the eye goes to it: the heron larger, at one
 * side and turned to look in across the water, soon off along the shore and walking more than it
 * stands, a pale sun low behind it (the mark's ring, with the heron in
 * it) and its light down the water, hills paling into mist, the reeds in stands on either side of
 * it, a trace of grain and no darkened corners. */
export type PondDetail = 'full' | 'quiet'

/** One scene painting into one canvas. */
export class PondPainter {
  private ctx: CanvasRenderingContext2D
  private quiet: boolean
  /** Quiet: which side of the picture the heron stands on, 1 the right, -1 the left. It faces in. */
  private side: 1 | -1
  private scale = 1
  private W = 0
  private H = 0
  private hz = 0
  private backdrop: Surface | null = null
  private backdropKey = ''
  private heronLayer: Surface | null = null
  private sprite = softSprite(128)
  private grain: CanvasPattern | null = null
  private mist: Surface[] = []
  private ripples: Ripple[] = []
  private rings: Ripple[] = []
  private flakes: Flake[] = []
  private view: PaintOptions['view'] = undefined
  private drops: Flake[] = []
  private reeds: Reed[] = []
  private pads: Pad[] = []
  private stars: { x: number; y: number; s: number; ph: number }[] = []
  private flies: Flake[] = []
  private flock: Bird[] = []
  private flockStart = 18
  private koi = { t0: 40, dir: 1, y: 0.8 }
  private lastLegRipple = -10
  private lastRing = 0
  /** Where the bill's tip is on screen, and whether the bird is down on the water. */
  private bill = { x: 0, y: 0, down: false, awake: true }
  /** The drop gathering at the bill's tip in the rain, and its fall. */
  private drip = { from: 1.5, fell: -1, x: 0, y: 0 }
  private nextRise = 9
  private nextBreath = 3
  private actor: HeronActor
  private crossing = -1
  private wind = noise1(77)
  private pal: Mixed | null = null
  private palAt = -1
  private palDrift = 0
  private rise = 1
  private has: Set<Layer>

  constructor(
    private el: HTMLCanvasElement,
    private scene: PondScene,
    detail: PondDetail = 'full',
    /** Quiet only: the side the heron stands on (the right unless said). */
    side: 'left' | 'right' = 'right',
  ) {
    this.ctx = el.getContext('2d')!
    this.quiet = detail === 'quiet'
    this.side = side === 'left' ? -1 : 1
    this.has = new Set(scene.layers)
    if (this.quiet) this.has.delete('sun')
    this.actor = new HeronActor(
      scene.heron,
      { rain: this.has.has('rain'), snow: this.has.has('snow') },
      scene.seed,
      this.quiet ? (-this.side as 1 | -1) : 1,
      this.quiet,
    )
  }

  /** Sizes the canvas to its box at `scale` device pixels per CSS pixel and lays the scene out. */
  resize(scale: number) {
    this.scale = scale
    const r = this.el.getBoundingClientRect()
    const W = Math.max(2, Math.round(r.width * scale))
    const H = Math.max(2, Math.round(r.height * scale))
    if (W === this.W && H === this.H) return
    this.el.width = this.W = W
    this.el.height = this.H = H
    // Quiet on a narrow screen: the water starts lower, clear of the words stacked above it.
    const low = this.quiet && W / H <= 1.25
    this.hz = Math.round(H * (this.has.has('lotus') ? 0.56 : low ? 0.63 : 0.6))
    this.backdropKey = ''
    this.layout()
  }

  private layout() {
    const { W, H } = this
    const r = rng(this.scene.seed * 3 + 1)
    const g = ctxOf(canvas(1, 1))
    const tile = grainTile(this.scene.seed)
    this.grain = (g as CanvasRenderingContext2D).createPattern(tile as CanvasImageSource, 'repeat')
    this.mist = []
    // How many flakes, drops and stars: by the picture's size on screen, as dense on a sharp
    // screen as at the sign-in page's 1.25 device pixels (more pixels are finer, not more snow).
    const area = (W * H) / (this.scale / 1.25) ** 2 / (1440 * 900)
    this.flakes = Array.from({ length: Math.round(160 * area) }, () => ({
      x: r(),
      y: r(),
      z: Math.pow(r(), 1.8),
      ph: r() * 6.28,
    }))
    this.drops = Array.from({ length: Math.round(430 * area) }, () => ({
      x: r(),
      y: r(),
      z: Math.pow(r(), 1.5),
      ph: r(),
    }))
    // Reeds: stands out on the water round the heron, and beds along the near edge that frame
    // the picture, growing in clumps, taller and darker than the stands.
    this.reeds = []
    this.layoutStands(r)
    const beds: [number, number, number, number][] = this.quiet
      ? [
          [0, 0.13, 11, 3],
          [0.94, 1.02, 6, 2],
        ]
      : this.has.has('reeds')
        ? [
            [-0.01, 0.3, 44, 5],
            [0.9, 1.02, 15, 2],
          ]
        : [
            [-0.01, 0.12, 13, 2],
            [0.9, 1.02, 9, 2],
          ]
    for (const [a, b, n, clumps] of beds) {
      const count = Math.round(n * Math.min(1.4, W / 1440 + 0.4))
      for (let i = 0; i < count; i++) {
        // Each stem belongs to a clump, thickest and tallest at its middle.
        const k = r() + r() - 1
        const inner = 1 - Math.abs(k)
        const c = (Math.floor(r() * clumps) + 0.5 + k * 0.62) / clumps
        this.reeds.push({
          x: a + c * (b - a),
          h: (0.1 + r() * 0.14 + inner * 0.1) * (this.quiet ? 0.55 : 1),
          lean: k * 0.1 + (r() - 0.5) * 0.08,
          ph: r() * 6.28,
          w: 0.5 + r() * 0.8,
          head: r() < (this.quiet ? 0.07 : 0.15) && inner > 0.25,
          z: 1,
          leaves: Array.from({ length: Math.floor(r() * (this.quiet ? 2 : 3.4)) }, () => ({
            len: 0.35 + r() * 0.45,
            bend: 0.15 + r() * 0.5,
            side: r() < 0.5 ? -1 : 1,
          })),
          tone: r(),
        })
      }
    }
    this.reeds.sort((p, q) => p.z - q.z || (p.y ?? 0) - (q.y ?? 0))
    this.pads = []
    if (this.has.has('lotus')) {
      const spots = [
        [0.08, 0.76, 1],
        [0.2, 0.9, 1.4],
        [0.3, 0.7, 0.7],
        [0.14, 0.64, 0.5],
        [0.4, 0.82, 1.1],
        [0.55, 0.95, 1.6],
        [0.62, 0.68, 0.6],
        [0.86, 0.88, 1.3],
        [0.95, 0.72, 0.7],
        [0.04, 0.95, 1.5],
        [0.72, 0.78, 0.8],
        [0.48, 0.66, 0.45],
      ] as const
      spots.forEach(([x, y, s], i) =>
        this.pads.push({
          x,
          y,
          r: s * 0.045,
          rot: r() * 6.28,
          notch: 0.18 + r() * 0.2,
          ph: r() * 6.28,
          flower: i === 1 ? 1 : i === 7 ? 0.8 : i === 4 ? 0.3 : 0,
        }),
      )
    }
    this.stars = Array.from({ length: Math.round(140 * area) }, () => ({
      x: r(),
      y: Math.pow(r(), 1.4) * 0.5,
      s: r() < 0.08 ? 1.6 : 0.6 + r() * 0.6,
      ph: r() * 6.28,
    }))
    this.flies = Array.from({ length: 14 }, () => ({
      x: r() * 0.4,
      y: 0.55 + r() * 0.2,
      z: r(),
      ph: r() * 6.28,
    }))
    this.flock = Array.from({ length: 5 }, (_, i) => ({
      x: -i * 0.05 - r() * 0.03,
      y: 0.16 + Math.abs(i - 1.5) * 0.028 + r() * 0.01,
      s: 0.85 + r() * 0.3,
      ph: r() * 6.28,
    }))
    this.heronLayer = null
  }

  /** The reeds out on the water grow in stands placed round the heron: a tall one behind its tail,
   * a low one ahead of its bill, a few stems at its feet, and small far ones that carry the eye
   * back across the pond. Each stand fans out from its middle. On the website the heron looks
   * left; in Focus it looks right, and only the scenes among the reeds have more than a tuft. */
  private layoutStands(r: () => number) {
    const f = this.heronFeet()
    const fx = f.x / this.W
    const u = f.h / this.W
    // [middle, half width] in heron heights from its feet (left is negative), stems, how far out
    // on the water it stands, how tall.
    const stands: [number, number, number, number, number][] = this.quiet
      ? [
          [0.74, 0.3, 11, 0.16, 0.74],
          [1.24, 0.16, 5, 0.1, 0.5],
          [0.14, 0.18, 4, 0.2, 0.28],
          [-1.36, 0.24, 7, 0.16, 0.27],
          [-2.9, 0.34, 8, 0.06, 0.2],
          [-4.6, 0.14, 4, 0.03, 0.13],
        ]
      : this.has.has('reeds')
        ? [
            [-0.8, 0.32, 12, 0.17, 0.72],
            [-1.42, 0.2, 6, 0.11, 0.46],
            [-0.08, 0.18, 4, 0.21, 0.27],
            [0.86, 0.22, 7, 0.19, 0.36],
            [-2.5, 0.3, 8, 0.07, 0.3],
            [-3.7, 0.24, 6, 0.04, 0.2],
          ]
        : [
            [-0.62, 0.2, 5, 0.2, 0.3],
            [0.78, 0.14, 3, 0.19, 0.2],
          ]
    for (const [mid, half, n, y, tall] of stands)
      for (let i = 0; i < n; i++) {
        // Thicker toward the middle of the stand, where the tallest stems are too.
        const k = (r() + r() + r()) / 1.5 - 1
        const x = fx + (mid + k * half) * u * (this.quiet ? this.side : 1)
        if (x < -0.05 || x > 1.05) continue
        const inner = 1 - Math.abs(k)
        this.reeds.push({
          x,
          h: 0,
          len: tall * (0.5 + 0.5 * inner) * (0.75 + r() * 0.5),
          lean: k * 0.16 + (r() - 0.5) * 0.06,
          ph: r() * 6.28,
          w: 0.55 + r() * 0.6,
          head: r() < 0.16 && inner > 0.3,
          z: 0.55,
          y: y + (r() - 0.5) * 0.03,
          leaves: Array.from({ length: 1 + Math.floor(r() * 2.4) }, () => ({
            len: 0.4 + r() * 0.5,
            bend: 0.2 + r() * 0.6,
            side: r() < 0.5 ? -1 : 1,
          })),
          tone: r(),
        })
      }
  }

  /** Quiet: the sun, low behind the heron's head and neck. */
  private sun() {
    const f = this.heronFeet()
    // On a narrow screen the words come down close to it: smaller there, and clear of the hills.
    const wide = this.W / this.H > 1.25
    const r = f.h * (wide ? 0.38 : 0.34)
    const rest = this.hz - r * (wide ? 0.86 : 0.95)
    return { x: f.x - this.side * f.h * 0.17, y: sunLift(rest, r, this.rise), r }
  }

  /** A sentence ended: a ring on the water at the heron's feet, and maybe it goes fishing. */
  ripple(t: number) {
    const f = this.heronFeet()
    if (!this.actor.flying) this.ripples.push({ x: f.x, y: f.y, t0: t, size: 1.4, life: 7 })
    this.actor.sentence(t)
  }

  /** A key went down: the heron knows the writer is at it (a long pause turns its head). */
  typed(t: number, _key?: string) {
    this.actor.typed(t)
  }

  /** Something calls it out of its rest: its head comes up for a look, and it settles again. */
  wake(t: number) {
    this.actor.wake(t)
  }

  /** A goal reached or a sprint done: the heron goes up for a turn of the sky. */
  celebrate(t: number, toward?: 1 | -1) {
    this.actor.celebrate(t, toward)
  }

  private heronFeet() {
    const { W, H, hz } = this
    const wide = W / H > 1.25
    // Quiet: a larger bird (never so large on a narrow window that its bill reaches the words),
    // further right as it looks left; on a narrow screen further in, so all of it stays in frame.
    if (this.quiet)
      return wide
        ? {
            x: W * (0.5 + this.side * 0.34),
            y: hz + (H - hz) * 0.24,
            h: Math.min(H * 0.36, W * 0.25),
          }
        : { x: W * (0.5 + this.side * 0.22), y: hz + (H - hz) * 0.28, h: H * 0.235 }
    return { x: W * (wide ? 0.8 : 0.76), y: hz + (H - hz) * 0.24, h: H * (wide ? 0.33 : 0.25) }
  }

  // ---------------------------------------------------------------- backdrop
  private paintBackdrop(p: Mixed) {
    const { W, hz } = this
    const h = hz + 2
    if (!this.backdrop || this.backdrop.width !== W || this.backdrop.height !== h)
      this.backdrop = canvas(W, h)
    const x = ctxOf(this.backdrop)
    const sky = x.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, rgb(p.sky[0]))
    sky.addColorStop(0.62, rgb(p.sky[1]))
    sky.addColorStop(1, rgb(p.sky[2]))
    x.fillStyle = sky
    x.fillRect(0, 0, W, h)
    const has = this.has
    if (this.quiet) return this.paintQuietLand(x, p, h)
    if (has.has('mist')) {
      const tone = rgb(mixc(p.sky[2], [255, 255, 255], this.scene.night ? 0.04 : 0.4))
      this.mist = [0, 1, 2, 3].map((i) =>
        mistBand(
          Math.round(W * 1.6),
          // At least a pixel: a pond in a hidden box is 2px tall, and no height is endless strokes.
          Math.max(1, Math.round(this.H * (0.1 + i * 0.03))),
          this.scene.seed + i * 11,
          this.sprite,
          tone,
        ),
      )
    }
    // Light: a pale sun behind the mist, a low one at dusk, the moon at night.
    if (has.has('sun') || has.has('moon')) {
      const moon = has.has('moon')
      const dusk = has.has('clouds')
      const cx = W * (moon ? 0.3 : dusk ? 0.38 : 0.34)
      const cy = moon ? hz * 0.3 : dusk ? hz * 0.44 : hz * 0.48
      const r0 = hz * (moon ? 0.06 : dusk ? 0.085 : 0.08)
      const halo = x.createRadialGradient(cx, cy, 0, cx, cy, r0 * (moon ? 9 : 7))
      halo.addColorStop(0, rgb(p.glow, moon ? 0.34 : dusk ? 0.8 : 0.55))
      halo.addColorStop(0.35, rgb(p.glow, moon ? 0.1 : 0.2))
      halo.addColorStop(1, rgb(p.glow, 0))
      x.fillStyle = halo
      x.fillRect(0, 0, W, h)
      const disc = x.createRadialGradient(cx - r0 * 0.3, cy - r0 * 0.3, 0, cx, cy, r0)
      disc.addColorStop(0, rgb(mixc(p.glow, [255, 255, 255], 0.5), moon ? 0.98 : dusk ? 0.9 : 0.7))
      disc.addColorStop(1, rgb(p.glow, moon ? 0.92 : dusk ? 0.75 : 0.45))
      x.fillStyle = disc
      x.beginPath()
      x.arc(cx, cy, r0, 0, Math.PI * 2)
      x.fill()
      if (moon) {
        // Maria: a few soft grey patches on the moon's face.
        const rr = rng(5)
        for (let i = 0; i < 7; i++) {
          const a = rr() * 6.28
          const d = rr() * r0 * 0.6
          x.fillStyle = rgb(mixc(p.glow, p.far, 0.18), 0.07 + rr() * 0.06)
          x.beginPath()
          x.ellipse(
            cx + Math.cos(a) * d,
            cy + Math.sin(a) * d,
            r0 * (0.12 + rr() * 0.2),
            r0 * (0.1 + rr() * 0.15),
            a,
            0,
            6.28,
          )
          x.fill()
        }
      }
    }
    if (has.has('clouds')) {
      // Long lit streaks of cloud across the evening sky.
      const rr = rng(this.scene.seed + 5)
      for (let i = 0; i < 9; i++) {
        const cy = hz * (0.18 + rr() * 0.5)
        const cw = W * (0.25 + rr() * 0.45)
        const cx = rr() * W
        const lit = mixc(p.glow, p.sky[0], 0.3 + rr() * 0.3)
        const ch = hz * (0.008 + rr() * 0.016)
        x.save()
        x.translate(cx, cy)
        x.scale(cw / 2, ch)
        const g = x.createRadialGradient(0, 0, 0, 0, 0, 1)
        g.addColorStop(0, rgb(lit, 0.5 + rr() * 0.3))
        g.addColorStop(0.6, rgb(lit, 0.12))
        g.addColorStop(1, rgb(lit, 0))
        x.fillStyle = g
        x.fillRect(-1, -1, 2, 2)
        x.restore()
      }
    }
    // Hills: three ridges, the farthest palest, each fading into the haze at its foot.
    const ridges = has.has('pines') ? 2 : 3
    for (let i = 0; i < ridges; i++) {
      const n = noise1(this.scene.seed * 13 + i * 7)
      const depth = (i + 1) / ridges
      const top = this.quiet
        ? hz * (0.5 + i * 0.16)
        : hz * (0.42 + i * 0.13 + (has.has('reeds') ? 0.06 : 0))
      const amp = this.quiet ? hz * (0.15 - i * 0.03) : hz * (0.16 - i * 0.035)
      const base = mixc(p.sky[2], p.far, this.quiet ? 0.1 + depth * 0.22 : 0.28 + depth * 0.5)
      const g = x.createLinearGradient(0, top - amp, 0, hz)
      g.addColorStop(0, rgb(base, 0.85))
      g.addColorStop(0.75, rgb(mixc(base, p.sky[2], 0.55), 0.7))
      g.addColorStop(1, rgb(p.sky[2], 0.25))
      x.fillStyle = g
      x.beginPath()
      x.moveTo(0, hz)
      const steps = 160
      for (let k = 0; k <= steps; k++) {
        const u = k / steps
        const v = fbm(n, u * (3.2 + i * 1.6) + i * 9, this.quiet ? 2 : 5)
        const peak = Math.pow(Math.max(0, Math.sin(u * Math.PI * (1.1 + i * 0.4) + i * 1.7)), 2)
        x.lineTo(u * W, top + amp * (0.55 - v * 1.1 - peak * 0.5))
      }
      x.lineTo(W, hz)
      x.closePath()
      x.fill()
      if (this.quiet) continue
      // A brush-like highlight along the ridge for the ink-wash edge.
      x.strokeStyle = rgb(mixc(base, p.ink, 0.12), 0.18)
      x.lineWidth = Math.max(1, W / 1400)
      x.stroke()
    }
    // Far shore: a dark, low band of trees where the water meets the land.
    const shore = noise1(this.scene.seed + 99)
    x.fillStyle = rgb(mixc(p.far, p.ink, 0.35), this.quiet ? 0.28 : 0.55)
    x.beginPath()
    x.moveTo(0, hz + 2)
    for (let k = 0; k <= 200; k++) {
      const u = k / 200
      const v = this.quiet ? fbm(shore, u * 7, 1) : fbm(shore, u * 30, 3)
      const rise = this.quiet ? 0.006 + Math.max(0, v) * 0.012 : 0.012 + Math.max(0, v) * 0.035
      x.lineTo(u * W, hz - hz * rise)
    }
    x.lineTo(W, hz + 2)
    x.fill()
    if (has.has('pines')) this.paintPines(x, p)
    // The haze that sits on the water's edge.
    const haze = x.createLinearGradient(0, hz * 0.8, 0, hz)
    haze.addColorStop(0, rgb(p.sky[2], 0))
    haze.addColorStop(1, rgb(p.sky[2], has.has('mist') ? 0.7 : 0.35))
    x.fillStyle = haze
    x.fillRect(0, hz * 0.8, W, hz * 0.2 + 2)
  }

  /** Quiet: a pale sun low in a wide glow, three ranges of hills each paler than the one before
   * it and going into mist at its foot, a line of trees on the far shore, and mist on the water's
   * edge. */
  private paintQuietLand(x: Ctx, p: Mixed, h: number) {
    const { W, hz } = this
    const white: Rgb = [255, 255, 255]
    const sun = this.sun()
    const light = mixc(p.glow, white, 0.45)
    const rain = this.has.has('rain')
    const sunlight = () => {
      // The light spreads wide, then the disc: barely paler than the sky, edged softly.
      const glow = x.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, sun.r * 5.5)
      glow.addColorStop(0, rgb(light, rain ? 0.3 : 0.62))
      glow.addColorStop(0.3, rgb(light, rain ? 0.14 : 0.3))
      glow.addColorStop(1, rgb(light, 0))
      x.fillStyle = glow
      x.fillRect(0, 0, W, h)
      const disc = x.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, sun.r)
      disc.addColorStop(0, rgb(white, rain ? 0.34 : 0.92))
      disc.addColorStop(0.93, rgb(mixc(light, white, 0.5), rain ? 0.26 : 0.78))
      disc.addColorStop(1, rgb(light, 0))
      x.fillStyle = disc
      x.beginPath()
      x.arc(sun.x, sun.y, sun.r, 0, Math.PI * 2)
      x.fill()
    }
    const ranges = [
      { top: 0.81, amp: 0.085, tone: 0.12, reach: 2.1 },
      { top: 0.875, amp: 0.06, tone: 0.24, reach: 3.3 },
      { top: 0.94, amp: 0.036, tone: 0.36, reach: 5.2 },
    ]
    // A narrow screen is a tall one: the hills keep low there, under the sun.
    const low = W / this.H > 1.25 ? 1 : 0.62
    ranges.forEach((ridge, i) => {
      // The sun stands in front of the farthest range, whose ridge is lost in its glare, and
      // behind the nearer two.
      if (i === 1) sunlight()
      const n = noise1(this.scene.seed * 13 + i * 7)
      const base = mixc(p.sky[2], p.far, ridge.tone)
      const top = hz * (1 - (1 - ridge.top) * low)
      const amp = hz * ridge.amp * low
      const g = x.createLinearGradient(0, top - amp * 0.6, 0, hz)
      g.addColorStop(0, rgb(base, 0.9))
      g.addColorStop(0.7, rgb(mixc(base, p.sky[2], 0.6), 0.72))
      g.addColorStop(1, rgb(mixc(p.sky[2], white, luminance(p.sky[2]) > 0.5 ? 0.3 : 0.06), 0.3))
      x.fillStyle = g
      x.beginPath()
      x.moveTo(0, hz)
      const steps = 220
      for (let k = 0; k <= steps; k++) {
        const u = k / steps
        const v = fbm(n, u * ridge.reach + i * 9, 4)
        const peak = Math.pow(Math.max(0, Math.sin(u * Math.PI * (1.1 + i * 0.4) + i * 1.7)), 2)
        x.lineTo(u * W, top + amp * (0.5 - v * 1.25 - peak * 0.45))
      }
      x.lineTo(W, hz)
      x.closePath()
      x.fill()
    })
    // The far shore: a low line of trees, their crowns just told apart.
    const shore = noise1(this.scene.seed + 99)
    x.fillStyle = rgb(mixc(p.far, p.ink, 0.22), 0.3)
    x.beginPath()
    x.moveTo(0, hz + 2)
    for (let k = 0; k <= 360; k++) {
      const u = k / 360
      const stand = Math.max(0, fbm(shore, u * 6, 2) + 0.12)
      const crown = 0.5 + 0.5 * Math.abs(fbm(shore, u * 70 + 40, 2))
      x.lineTo(u * W, hz - hz * (0.004 + stand * crown * 0.05))
    }
    x.lineTo(W, hz + 2)
    x.fill()
    // Mist lying on the water's edge.
    // (After dark it is only a little paler than the air.)
    const lit = luminance(p.sky[2]) > 0.5 ? 1 : 0.22
    const mist = x.createLinearGradient(0, hz * 0.86, 0, hz)
    mist.addColorStop(0, rgb(p.sky[2], 0))
    mist.addColorStop(0.7, rgb(mixc(p.sky[2], white, 0.35 * lit), 0.5))
    mist.addColorStop(1, rgb(mixc(p.sky[2], white, 0.5 * lit), 0.72))
    x.fillStyle = mist
    x.fillRect(0, hz * 0.86, W, hz * 0.14 + 2)
  }

  private paintPines(x: Ctx, p: Mixed) {
    const { W, hz } = this
    const r = rng(this.scene.seed + 41)
    const snow = mixc(p.glow, p.sky[0], 0.15)
    // Two rows: a far, misty one and a near one, each tree a column of ragged boughs in ink with
    // snow lying on their upper side.
    const rows = [
      { n: Math.round(W / 60), spread: 0.5, h: 0.13, fade: 0.62 },
      { n: Math.round(W / 110), spread: 0.36, h: 0.24, fade: 0.25 },
    ]
    for (const row of rows) {
      const ink = mixc(mixc(p.far, p.ink, 0.6), p.sky[2], row.fade)
      for (let i = 0; i < row.n; i++) {
        const u = Math.pow(r(), 1.3) * row.spread
        const cx = u * W
        const th = hz * row.h * (0.6 + r() * 0.6) * (1 - u * 0.8)
        const base = hz + 1
        const tiers = 6 + Math.floor(r() * 4)
        for (let k = 0; k < tiers; k++) {
          const f = k / tiers
          const y = base - th * (0.08 + f * 0.86)
          const w = th * 0.26 * (1 - f * 0.85) * (0.8 + r() * 0.4)
          const droop = th * 0.04
          x.fillStyle = rgb(ink, 0.95)
          x.beginPath()
          x.moveTo(cx, y - th * 0.09)
          // Ragged bough: small zigzags along each side.
          for (let j = 0; j <= 5; j++) {
            const a = j / 5
            x.lineTo(cx - w * a, y - th * 0.09 * (1 - a) + droop * a * a + (j % 2 ? th * 0.012 : 0))
          }
          for (let j = 5; j >= 0; j--) {
            const a = j / 5
            x.lineTo(cx + w * a, y - th * 0.09 * (1 - a) + droop * a * a + (j % 2 ? th * 0.012 : 0))
          }
          x.closePath()
          x.fill()
          // Snow along the top of the bough, broken in places.
          x.fillStyle = rgb(snow, 0.9 - row.fade * 0.5)
          x.beginPath()
          x.moveTo(cx, y - th * 0.09)
          x.quadraticCurveTo(
            cx - w * 0.35,
            y - th * 0.06,
            cx - w * (0.7 + r() * 0.2),
            y - th * 0.02 + droop * 0.5,
          )
          x.quadraticCurveTo(cx - w * 0.3, y - th * 0.045, cx, y - th * 0.07)
          x.quadraticCurveTo(
            cx + w * 0.3,
            y - th * 0.045,
            cx + w * (0.6 + r() * 0.3),
            y - th * 0.02 + droop * 0.5,
          )
          x.quadraticCurveTo(cx + w * 0.35, y - th * 0.06, cx, y - th * 0.09)
          x.fill()
        }
        x.fillStyle = rgb(ink, 0.95)
        x.fillRect(cx - th * 0.008, base - th * 0.1, th * 0.016, th * 0.1)
      }
    }
    // The snowy bank under the pines, and a thin white edge along the far shore.
    const bank = x.createLinearGradient(0, hz - hz * 0.04, 0, hz + 2)
    bank.addColorStop(0, rgb(snow, 0.95))
    bank.addColorStop(1, rgb(mixc(snow, p.far, 0.25), 0.95))
    x.fillStyle = bank
    x.beginPath()
    x.moveTo(0, hz + 2)
    x.lineTo(0, hz - hz * 0.025)
    x.bezierCurveTo(W * 0.15, hz - hz * 0.04, W * 0.35, hz - hz * 0.012, W * 0.55, hz + 1)
    x.fill()
    x.fillStyle = rgb(snow, 0.55)
    x.fillRect(W * 0.55, hz - 1, W * 0.45, 1.5)
  }

  // ---------------------------------------------------------------- frame
  /** Paints the scene `t` seconds in. */
  /** Whether any of the box from (x0, y0) to (x1, y1) shows (PaintOptions.view). */
  private shows(x0: number, y0: number, x1: number, y1: number): boolean {
    const v = this.view
    if (!v) return true
    return v.some((r) => x1 >= r.x && x0 <= r.x + r.w && y1 >= r.y && y0 <= r.y + r.h)
  }

  /** The span of the rows from y0 to y1 that shows, left to right: null when none does. */
  private across(y0: number, y1: number): [number, number] | null {
    const v = this.view
    if (!v) return [0, this.W]
    let a = Infinity
    let b = -Infinity
    for (const r of v) {
      if (y1 < r.y || y0 > r.y + r.h) continue
      a = Math.min(a, r.x)
      b = Math.max(b, r.x + r.w)
    }
    return a < b ? [Math.max(0, a), Math.min(this.W, b)] : null
  }

  frame(t: number, o: PaintOptions) {
    const { W, H, hz } = this
    this.view = o.view
    if (!W) return
    const ctx = this.ctx
    // Colours: worked out at most twice a second, the backdrop repainted when they moved enough.
    // A drift or a sunrise set from outside (the website's scroll) is followed at once.
    const rise = this.quiet ? Math.min(1, Math.max(0, o.rise ?? 1)) : 1
    const moved = o.drift !== this.palDrift || rise !== this.rise
    if (!this.pal || moved || Math.abs(t - this.palAt) > 0.5) {
      this.rise = rise
      this.palDrift = o.drift
      this.pal = paletteAt(this.scene, o.drift, o.dark)
      this.palAt = t
      const key = `${o.dark}|${Math.round(o.drift * 600)}|${Math.round(rise * 200)}`
      if (key !== this.backdropKey) {
        this.paintBackdrop(this.pal)
        this.backdropKey = key
      }
    }
    const p = this.pal
    const tt = o.still ? 0 : t
    ctx.drawImage(this.backdrop as CanvasImageSource, 0, 0)
    if (this.has.has('stars')) this.paintStars(ctx, p, tt)
    if (this.has.has('flock')) this.paintFlock(ctx, p, tt, o.still)
    if (this.has.has('mist')) this.paintMist(ctx, p, tt, 0, 2, o.dark)

    // Water: its colour, then the sky and hills mirrored with a slow wave through them.
    const water = ctx.createLinearGradient(0, hz, 0, H)
    water.addColorStop(0, rgb(mixc(p.sky[2], p.water[0], 0.55)))
    water.addColorStop(0.35, rgb(p.water[0]))
    water.addColorStop(1, rgb(p.water[1]))
    ctx.fillStyle = water
    ctx.fillRect(0, hz, W, H - hz)
    const strip = Math.max(2, Math.round(H / 300))
    const calm = this.has.has('rain') ? 0.6 : 1
    ctx.globalAlpha = this.has.has('snow') ? 0.32 : this.scene.night || o.dark ? 0.55 : 0.42
    for (let y = hz; y < H; y += strip) {
      const d = (y - hz) / (H - hz)
      const sy = hz - (y - hz) * 1.25
      if (sy < 0) break
      const dx =
        Math.sin(y * 0.045 + tt * 0.9) * W * 0.0022 * (0.3 + d * 2) * calm +
        Math.sin(y * 0.013 - tt * 0.37) * W * 0.003 * d
      // Only the width of the row that shows (all of it, mostly).
      const span = this.across(y, y + strip)
      if (!span) continue
      const sx = Math.max(0, Math.floor(span[0] - dx - 2))
      const sw = Math.min(W, Math.ceil(span[1] - dx + 2)) - sx
      if (sw <= 0) continue
      ctx.drawImage(
        this.backdrop as CanvasImageSource,
        sx,
        sy,
        sw,
        strip * 1.25,
        sx + dx,
        y,
        sw,
        strip,
      )
    }
    ctx.globalAlpha = 1
    this.paintGlints(ctx, p, tt)
    this.paintWindLines(ctx, p, tt)
    if (this.has.has('koi')) this.paintKoi(ctx, tt)
    if (this.has.has('lotus')) this.paintPads(ctx, p, tt, true)
    if (this.has.has('mist')) this.paintMist(ctx, p, tt, 2, 3, o.dark)

    // Reeds behind the heron, then the heron with its reflection and the rings at its legs.
    this.paintReeds(ctx, p, tt, (r) => r.z < 1 && (r.y ?? 0) <= 0.24)
    if (!this.scene.empty) this.paintHeron(ctx, p, t, o.still)
    this.paintRipples(ctx, p, t, o.still)
    this.paintReeds(ctx, p, tt, (r) => r.z < 1 && (r.y ?? 0) > 0.24)
    if (this.has.has('lotus')) this.paintPads(ctx, p, tt, false)
    if (!o.still) this.life(ctx, p, t, o.dark)
    if (this.has.has('fireflies')) this.paintFireflies(ctx, p, tt)
    this.paintReeds(ctx, p, tt, (r) => r.z >= 1)
    if (this.has.has('rain')) this.paintRain(ctx, p, t, o.still)
    if (this.has.has('snow')) this.paintSnow(ctx, p, tt)
    if (this.has.has('mist')) this.paintMist(ctx, p, tt, 3, 4, o.dark)

    // Paper: grain over everything, and a soft darkening at the corners.
    if (this.grain) {
      ctx.globalAlpha = (this.scene.night || o.dark ? 0.3 : 0.4) * (this.quiet ? 0.3 : 1)
      ctx.globalCompositeOperation = this.scene.night || o.dark ? 'screen' : 'multiply'
      ctx.fillStyle = this.grain
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
    if (this.quiet) return
    const v = ctx.createRadialGradient(
      W / 2,
      H * 0.45,
      Math.min(W, H) * 0.35,
      W / 2,
      H * 0.45,
      Math.max(W, H) * 0.8,
    )
    v.addColorStop(0, rgb(p.ink, 0))
    v.addColorStop(1, rgb(p.ink, this.scene.night || o.dark ? 0.35 : 0.12))
    ctx.fillStyle = v
    ctx.fillRect(0, 0, W, H)
  }

  private paintMist(
    ctx: CanvasRenderingContext2D,
    p: Mixed,
    t: number,
    from: number,
    to: number,
    dark: boolean,
  ) {
    const { W, hz } = this
    for (let i = from; i < to; i++) {
      const band = this.mist[i]
      if (!band) continue
      const speed = W * (0.004 + i * 0.0025)
      const off = (((t * speed + i * W * 0.37) % band.width) + band.width) % band.width
      const y = hz - band.height * (0.85 - i * 0.32)
      ctx.globalAlpha = (0.5 + i * 0.12) * (this.scene.night ? 0.45 : dark ? 0.4 : 1)
      for (const x of [-off, band.width - off]) ctx.drawImage(band as CanvasImageSource, x, y)
      ctx.globalAlpha = 1
    }
    void p
  }

  private paintStars(ctx: CanvasRenderingContext2D, p: Mixed, t: number) {
    const { W, hz } = this
    for (const s of this.stars) {
      const a = 0.35 + 0.45 * Math.sin(t * (0.6 + s.ph * 0.1) + s.ph) ** 2
      ctx.fillStyle = rgb(p.glow, a * (s.y < 0.45 ? 1 : 0.4))
      ctx.fillRect(s.x * W, s.y * hz, s.s * (W / 1440), s.s * (W / 1440))
    }
  }

  /** Quiet: the sun's light down the water, in short strokes that come and go, widening toward
   * the near edge; and the mist off the far shore lying a little way out on the water. */
  private paintSunPath(
    ctx: CanvasRenderingContext2D,
    p: Mixed,
    t: number,
    sun: { x: number; r: number; k: number },
  ) {
    const { W, H, hz } = this
    const light = mixc(p.glow, [255, 255, 255], 0.6)
    const k = sun.k
    if (this.quiet) {
      const mist = ctx.createLinearGradient(0, hz, 0, hz + (H - hz) * 0.2)
      const lit = luminance(p.sky[2]) > 0.5 ? 0.5 : 0.1
      mist.addColorStop(0, rgb(mixc(p.sky[2], [255, 255, 255], lit), 0.62))
      mist.addColorStop(1, rgb(p.sky[2], 0))
      ctx.fillStyle = mist
      ctx.fillRect(0, hz, W, (H - hz) * 0.2)
    }
    const col = ctx.createLinearGradient(sun.x - sun.r * 1.5, 0, sun.x + sun.r * 1.5, 0)
    col.addColorStop(0, rgb(light, 0))
    col.addColorStop(0.5, rgb(light, 0.2 * k))
    col.addColorStop(1, rgb(light, 0))
    ctx.fillStyle = col
    ctx.fillRect(sun.x - sun.r * 1.5, hz, sun.r * 3, H - hz)
    const rows = 40
    const unit = Math.max(1, H / 720)
    for (let i = 0; i < rows; i++) {
      const d = i / rows
      const y = hz + 2 + Math.pow(d, 1.5) * (H - hz)
      const n = Math.sin(i * 12.9898 + Math.floor(t * 0.35 + i * 0.37) * 4.1)
      const x0 = sun.x + n * sun.r * (0.3 + d * 0.9)
      const len = sun.r * (0.18 + 0.5 * Math.abs(Math.sin(i * 1.3 + t * 0.4))) * (0.5 + d)
      const a = 0.62 * k * (1 - d * 0.55) * (0.45 + 0.55 * Math.sin(t * 1.1 + i * 2.3) ** 2)
      ctx.fillStyle = rgb(light, a)
      ctx.beginPath()
      ctx.ellipse(x0, y, len / 2, unit * (0.7 + d * 1.1), 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /** Where the scene's light stands over the water, how wide its path down it is and how bright:
   * the website's low sun, or Focus's sun or moon. None under rain or snow. */
  private lamp(): { x: number; r: number; k: number } | null {
    const has = this.has
    if (this.quiet) return { ...this.sun(), k: has.has('rain') ? 0.35 : 1 }
    const moon = has.has('moon')
    if (!moon && !has.has('sun')) return null
    const dusk = has.has('clouds')
    return {
      x: this.W * (moon ? 0.3 : dusk ? 0.38 : 0.34),
      r: this.hz * (moon ? 0.085 : dusk ? 0.12 : 0.11),
      k: moon ? 0.9 : dusk ? 0.9 : has.has('mist') ? 0.42 : 0.6,
    }
  }

  private paintGlints(ctx: CanvasRenderingContext2D, p: Mixed, t: number) {
    const lamp = this.lamp()
    if (lamp) return this.paintSunPath(ctx, p, t, lamp)
    // No sun, no moon: the grey light of the sky, glancing off the water here and there.
    const { W, H, hz } = this
    const rows = 40
    for (let i = 0; i < rows; i++) {
      const d = i / rows
      const y = hz + 3 + Math.pow(d, 1.6) * (H - hz)
      const n = Math.sin(i * 12.9898 + Math.floor(t * 0.5 + i) * 4.1)
      const x0 = W * (0.15 + ((i * 0.37) % 0.7)) + n * 0.3 * W * (0.4 + d * 1.6)
      const len = W * (0.006 + 0.022 * Math.abs(Math.sin(i * 1.3 + t * 0.5))) * (0.5 + d)
      const a = 0.2 * (1 - d * 0.6) * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 2.3))
      if (!this.shows(x0 - len / 2, y - 4, x0 + len / 2, y + 4)) continue
      ctx.fillStyle = rgb(p.glow, a)
      ctx.beginPath()
      ctx.ellipse(x0, y, len / 2, Math.max(0.6, H * 0.0011 * (0.6 + d)), 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  private paintWindLines(ctx: CanvasRenderingContext2D, p: Mixed, t: number) {
    const { W, H, hz } = this
    // Faint darker lines where a breath of wind roughens the water.
    for (let i = 0; i < (this.quiet ? 3 : 7); i++) {
      const y = hz + (H - hz) * (0.1 + i * 0.12) + Math.sin(t * 0.2 + i) * H * 0.004
      const x = ((t * W * 0.006 + i * W * 0.29) % (W * 1.4)) - W * 0.2
      const w = W * (0.18 + (i % 3) * 0.08)
      const g = ctx.createLinearGradient(x, 0, x + w, 0)
      g.addColorStop(0, rgb(p.water[1], 0))
      g.addColorStop(0.5, rgb(p.water[1], 0.22))
      g.addColorStop(1, rgb(p.water[1], 0))
      ctx.fillStyle = g
      ctx.fillRect(x, y, w, Math.max(1, H * 0.002))
    }
  }

  private paintHeron(ctx: CanvasRenderingContext2D, p: Mixed, t: number, still: boolean) {
    const f = this.heronFeet()
    const s = f.h / HERON_HEIGHT
    this.actor.setBounds({
      left: -f.x / s,
      right: (this.W - f.x) / s,
      top: f.y / s,
    })
    if (this.quiet) {
      // On the website it walks as far as the picture lets it: out to where its tail would near
      // the edge, in to where its bill would near the words in the middle of a wide page (on a
      // narrow one they are stacked above it, and the whole width is its own).
      const wide = this.W / this.H > 1.25
      const tail = 125 * s + 24 * this.scale
      const bill = 150 * s
      const edge = this.side > 0 ? this.W - f.x - tail : f.x - tail
      const toMiddle = Math.abs(f.x - this.W / 2)
      const inward = wide
        ? toMiddle - 250 * this.scale - bill
        : toMiddle + this.W / 2 - bill - 16 * this.scale
      const out = Math.max(0, edge) / s
      const into = Math.min(260, Math.max(0, inward) / s)
      if (this.side > 0) this.actor.setRoam(-into, out)
      else this.actor.setRoam(-out, into)
    }
    const pose = this.actor.at(t, still, this.wind(t * 0.15 + 0.8))
    for (const e of this.actor.events.splice(0)) {
      const x = f.x + e.at[0] * s
      const y = f.y + e.at[1] * s
      if (e.kind === 'splash')
        this.ripples.push({ x, y: Math.max(y, f.y), t0: t, size: 0.7, life: 4 })
      else if (e.kind === 'step') this.ripples.push({ x, y: f.y, t0: t, size: 0.5, life: 4 })
      else this.ripples.push({ x, y: f.y, t0: t, size: 1.6, life: 6 })
    }
    const tip = billTip(pose)
    this.bill = {
      x: f.x + (pose.x + pose.flip * pose.k * tip[0]) * s,
      y: f.y + (pose.k * tip[1] - pose.y) * s,
      down: pose.y < 1,
      awake: pose.eye > 0.5,
    }
    const bird = heronIn(pose, { wobble: 0.3 })
    const breathe = still ? 0 : Math.sin(t * 0.8) * 0.002
    // A heron in ink, in the scene's own colours: see heronPaint.ts.
    const night = this.scene.night || luminance(p.ink) > 0.5
    const air = mixc(p.sky[2], p.water[0], 0.5)
    ctx.save()
    ctx.translate(f.x + pose.x * s, f.y - pose.y * s)
    ctx.scale(s * pose.k * pose.flip, s * pose.k * (1 + breathe))
    // The light is low and to the left of it (on the website, behind its head): its edge on
    // that side catches it. Under an overcast sky only a trace, from above.
    const lit = this.quiet || this.has.has('sun') || this.has.has('moon')
    const away = lit ? [this.quiet ? -0.72 * this.side : -0.72, -0.7] : [0, -1]
    const reach = (this.quiet ? 1.5 : 1.7) / Math.max(0.6, s * pose.k)
    paintHeron(ctx, bird, heronTones(p.ink, air, p.glow, night), {
      tone: rgb(mixc(p.glow, [255, 255, 255], 0.3), lit ? (night ? 0.5 : 0.75) : 0.3),
      dx: away[0]! * reach * pose.flip,
      dy: away[1]! * reach,
    })
    ctx.restore()
    // Its reflection: the same bird in the water's colours, fading with depth, wavering, broken
    // by the ripples; fainter the higher it flies.
    const lift = Math.min(1, pose.y / 260)
    if (lift >= 1) return
    const w = Math.ceil(HERON_HEIGHT * 1.6 * s)
    const h = Math.ceil(f.h * 0.95 + pose.y * s * 0.85)
    if (!this.heronLayer || this.heronLayer.width < w || this.heronLayer.height < h)
      this.heronLayer = canvas(w, Math.max(h, Math.ceil(f.h * 1.2)))
    const L = this.heronLayer
    const lx = ctxOf(L)
    lx.clearRect(0, 0, L.width, L.height)
    lx.save()
    lx.translate(w * 0.5, 0)
    lx.scale(s * pose.k * pose.flip, -s * pose.k * 0.85)
    lx.translate(0, -pose.y / pose.k)
    paintHeron(
      lx,
      bird,
      heronTones(mixc(p.ink, p.water[0], 0.2), mixc(air, p.water[1], 0.5), p.water[0], true),
    )
    lx.restore()
    // Deeper is fainter: the far end of the reflection goes into the water.
    const fade = lx.createLinearGradient(0, 0, 0, h)
    fade.addColorStop(0, 'rgba(0,0,0,1)')
    fade.addColorStop(0.45, 'rgba(0,0,0,0.75)')
    fade.addColorStop(1, 'rgba(0,0,0,0.12)')
    lx.globalCompositeOperation = 'destination-in'
    lx.fillStyle = fade
    lx.fillRect(0, 0, L.width, L.height)
    lx.globalCompositeOperation = 'source-over'
    const strip = Math.max(1, Math.round(this.H / 540))
    const alpha = (this.scene.night ? 0.42 : 0.4) * (1 - lift)
    const x0 = f.x + pose.x * s - w * 0.5
    const wave = Math.max(1, this.H / 800)
    // Strips that would land within a fraction of a pixel of each other, as faint, go down as one:
    // the same picture, in fewer strokes.
    let runY = 0
    let runDx = 0
    let runA = -1
    const flush = (end: number) => {
      if (runA < 0 || end <= runY) return
      ctx.globalAlpha = runA
      ctx.drawImage(
        L as CanvasImageSource,
        0,
        runY,
        w,
        end - runY,
        x0 + runDx,
        f.y + 1 + runY,
        w,
        end - runY,
      )
    }
    for (let y = 0; y < h; y += strip) {
      const d = y / h
      // Two slow waves through it, wider the deeper it lies; where a crest passes, the water
      // shows through.
      const a = y / wave
      const dx = still
        ? 0
        : (Math.sin(a * 0.2 + t * 1.7) * (0.6 + d * 3.4) + Math.sin(a * 0.07 - t * 0.9) * d * 3) *
          wave
      const crest = Math.max(0, Math.sin(a * 0.23 - (still ? 0 : t) * 1.1)) ** 4
      const ga = alpha * (1 - 0.6 * crest * (0.3 + d))
      if (runA >= 0 && Math.abs(dx - runDx) < 0.2 * this.scale && Math.abs(ga - runA) < 0.004)
        continue
      flush(y)
      runY = y
      runDx = dx
      runA = ga
    }
    flush(Math.min(L.height, Math.ceil(h / strip) * strip))
    ctx.globalAlpha = 1
  }

  private paintRipples(ctx: CanvasRenderingContext2D, p: Mixed, t: number, still: boolean) {
    const f = this.heronFeet()
    if (
      !still &&
      !this.scene.empty &&
      !this.actor.flying &&
      t - this.lastLegRipple > 4.5 + (this.scene.heron === 'rest' ? 4 : 0)
    ) {
      this.ripples.push({
        x: f.x + this.actor.x * (f.h / HERON_HEIGHT),
        y: f.y,
        t0: t,
        size: 0.8,
        life: 6,
      })
      this.lastLegRipple = t
    }
    this.ripples = this.ripples.filter((r) => t - r.t0 < r.life)
    const light = this.scene.night || luminance(p.water[0]) < 0.4
    for (const r of this.ripples) {
      for (let k = 0; k < 3; k++) {
        const a = (t - r.t0 - k * 0.5) / r.life
        if (a <= 0 || a >= 1) continue
        const rad = f.h * (0.08 + a * 0.55 * r.size)
        const lw = Math.max(1, this.H / 700) * (1 - a * 0.5)
        const out = Math.sin(Math.PI * Math.min(1, a * 4)) ** 0.5 * (1 - a)
        ctx.lineWidth = lw
        // Each ring is a shallow trough with light on the slope behind it.
        ctx.strokeStyle = light ? rgb(p.glow, out * 0.3) : rgb(p.ink, out * 0.2)
        ctx.beginPath()
        ctx.ellipse(r.x, r.y, rad, rad * 0.16, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = rgb(p.glow, out * (light ? 0.12 : 0.45))
        ctx.beginPath()
        ctx.ellipse(r.x, r.y + lw * 1.4, rad, rad * 0.16, 0, Math.PI * 0.08, Math.PI * 0.92)
        ctx.stroke()
      }
    }
  }

  /** The reeds: stems and long arching leaves. The stands out on the water are paler the farther
   * off they are, each with its reflection lying under it; the beds on the near edge are the
   * darkest things after the heron in Focus, and never as dark as it on the website. */
  private paintReeds(
    ctx: CanvasRenderingContext2D,
    p: Mixed,
    t: number,
    which: (r: Reed) => boolean,
  ) {
    const { W, H, hz } = this
    const f = this.heronFeet()
    const green = mixc(p.far, p.ink, this.quiet ? 0.42 : 0.62)
    for (const r of this.reeds) {
      if (!which(r)) continue
      const near = r.z >= 1
      const depth = r.y ?? 1
      const bx = r.x * W
      const by = near ? H + 4 : hz + (H - hz) * depth
      const len = near ? r.h * H * 1.4 : (r.len ?? 0.3) * f.h
      const gust = this.wind(t * 0.15 + r.x * 3) * 0.5 + 0.5
      const sway = (Math.sin(t * 0.7 + r.ph) * 0.35 + gust * 0.8) * len * 0.045 + r.lean * len
      // Far stands go into the mist; the near edge keeps its own colour.
      const ink = near
        ? this.quiet
          ? mixc(green, p.water[0], 0.2)
          : mixc(mixc(p.ink, p.water[1], 0.14), p.sky[2], r.tone * 0.22)
        : mixc(
            green,
            p.water[0],
            (this.quiet ? 0.62 : 0.5) - Math.min(0.3, depth * 1.5) + r.tone * 0.08,
          )
      const alpha = near ? (this.quiet ? 0.78 : 0.92 - r.tone * 0.2) : 0.86
      const width = Math.max(0.7, r.w * (near ? W * 0.0024 : len * 0.014 + f.h * 0.0026))
      // A stand wholly where the picture is cut away (with its reflection) is left out.
      const reach = Math.abs(sway) + len * 0.6 + width * 4
      if (!this.shows(bx - reach, by - len * 1.1, bx + reach, by + (near ? 0 : len * 0.9) + 4))
        continue
      const draw = (flip: 1 | -1, a: number) => {
        // Upside down for the reflection: shorter, as the eye is above the water.
        const up = flip > 0 ? 1 : 0.8
        const wave = flip > 0 ? 0 : Math.sin(t * 1.3 + r.ph) * width * 1.2
        const Y = (k: number) => by - flip * len * up * k + (flip > 0 ? 0 : 1)
        ctx.fillStyle = rgb(ink, a)
        blade(ctx, bx, Y(0), bx + sway * 0.3, Y(0.55), bx + sway + wave, Y(1), width)
        for (const lf of r.leaves) {
          const ll = lf.len
          const out = lf.side * len * ll * lf.bend
          const ls = sway * ll * 1.2
          leaf(
            ctx,
            bx + lf.side * width * 0.5,
            Y(0.04),
            bx + out * 0.3 + ls * 0.4,
            Y(ll * 1.02),
            bx + out + ls + wave,
            Y(ll * (1 - lf.bend * 0.62)),
            width * 1.25,
          )
        }
        if (r.head) {
          ctx.strokeStyle = rgb(mixc(ink, [96, 74, 52], 0.34), a)
          ctx.lineCap = 'round'
          ctx.lineWidth = width * 2.6
          ctx.beginPath()
          ctx.moveTo(bx + sway * 0.76, Y(0.78))
          ctx.lineTo(bx + sway * 0.86, Y(0.9))
          ctx.stroke()
        }
      }
      if (!near) draw(-1, this.quiet ? 0.13 : 0.16)
      draw(1, alpha)
    }
  }

  private paintPads(ctx: CanvasRenderingContext2D, p: Mixed, t: number, under: boolean) {
    const { W, H, hz } = this
    for (const pad of this.pads) {
      const leaf = mixc(mixc([86, 122, 92], [120, 132, 80], pad.ph % 1), p.water[0], 0.35)
      const y = hz + ((pad.y - 0.56) / 0.44) * (H - hz)
      const persp = 0.25 + ((y - hz) / (H - hz)) * 0.25
      const r = pad.r * W * (0.6 + (y - hz) / (H - hz))
      const x = pad.x * W + Math.sin(t * 0.18 + pad.ph) * W * 0.002
      if (under) {
        ctx.fillStyle = rgb(p.ink, 0.08)
        ctx.beginPath()
        ctx.ellipse(
          x + r * 0.05,
          y + r * persp * 0.25,
          r * 1.02,
          r * persp * 1.05,
          0,
          0,
          Math.PI * 2,
        )
        ctx.fill()
        continue
      }
      // The pad: an ellipse with its notch, a light edge and veins.
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * persp * 0.4, r * 0.1, x, y, r)
      g.addColorStop(0, rgb(mixc(leaf, [200, 220, 170], 0.35)))
      g.addColorStop(1, rgb(mixc(leaf, p.ink, 0.25)))
      ctx.fillStyle = g
      ctx.beginPath()
      const a0 = pad.rot
      ctx.moveTo(x, y)
      ctx.ellipse(x, y, r, r * persp, 0, a0 + pad.notch * 0.5, a0 + Math.PI * 2 - pad.notch * 0.5)
      ctx.closePath()
      ctx.fill()
      // A lit rim on the far edge, where the pad curls up a little.
      ctx.strokeStyle = rgb(mixc(leaf, [255, 255, 240], 0.55), 0.4)
      ctx.lineWidth = Math.max(1, W / 1600)
      ctx.beginPath()
      ctx.ellipse(x, y, r * 0.98, r * persp * 0.96, 0, Math.PI * 1.08, Math.PI * 1.92)
      ctx.stroke()
      ctx.strokeStyle = rgb(mixc(leaf, p.ink, 0.3), 0.1)
      for (let k = 1; k < 7; k++) {
        const a = a0 + pad.notch * 0.5 + (k / 7) * (Math.PI * 2 - pad.notch)
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * persp * 0.7)
        ctx.stroke()
      }
      if (pad.flower) this.paintLotus(ctx, x, y - r * persp * 0.2, r * 0.75 * pad.flower, t, pad)
    }
  }

  private paintLotus(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    t: number,
    pad: Pad,
  ) {
    // Opens over a long while and closes again, as the drift goes round.
    const open = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t / 180 + pad.ph))
    // A petal from the heart out along `a`: pointed, fullest past its middle, pale at the heart
    // and pink at the tip. The flower is seen from a little above, so it is flatter than tall.
    const petal = (a: number, len: number, wide: number, tip: Rgb, heart: Rgb) => {
      const tx = x + Math.cos(a) * len
      const ty = y + Math.sin(a) * len * 0.78
      const mx = x + Math.cos(a) * len * 0.56
      const my = y + Math.sin(a) * len * 0.78 * 0.56
      const nx = -Math.sin(a) * wide
      const ny = Math.cos(a) * wide * 0.78
      const g = ctx.createLinearGradient(x, y, tx, ty)
      g.addColorStop(0, rgb(heart))
      g.addColorStop(0.55, rgb(mixc(heart, tip, 0.6)))
      g.addColorStop(1, rgb(tip))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(mx + nx, my + ny, tx, ty)
      ctx.quadraticCurveTo(mx - nx, my - ny, x, y)
      ctx.fill()
    }
    // Three rows, back to front: the outer petals lie open nearly on the water, the inner ones
    // stand, each row a deeper pink than the one outside it.
    const rows = [
      {
        n: 9,
        len: 1.05,
        wide: 0.3,
        fan: 1.52,
        tip: [232, 172, 190] as Rgb,
        heart: [252, 240, 240] as Rgb,
      },
      {
        n: 7,
        len: 0.9,
        wide: 0.27,
        fan: 1.05,
        tip: [226, 148, 172] as Rgb,
        heart: [250, 230, 232] as Rgb,
      },
      {
        n: 5,
        len: 0.74,
        wide: 0.23,
        fan: 0.6,
        tip: [214, 122, 152] as Rgb,
        heart: [246, 214, 220] as Rgb,
      },
    ]
    for (const row of rows)
      for (let k = 0; k < row.n; k++) {
        // The outermost first, so the ones in the middle lie over them.
        const j = k % 2 ? row.n - 1 - (k - 1) / 2 : k / 2
        const u = j / (row.n - 1) - 0.5
        const a = -Math.PI / 2 + u * 2 * row.fan * (0.72 + open * 0.4)
        const lift = 1 - Math.abs(u) * 0.3
        petal(a, s * row.len * (0.86 + open * 0.2) * lift, s * row.wide, row.tip, row.heart)
      }
    // The heart: a touch of gold between the inner petals.
    ctx.fillStyle = 'rgba(236,196,96,.95)'
    ctx.beginPath()
    ctx.ellipse(x, y - s * 0.2, s * 0.13 * (0.6 + open * 0.6), s * 0.07, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  private paintKoi(ctx: CanvasRenderingContext2D, t: number) {
    const { W, H, hz } = this
    const k = this.koi
    const dur = 30
    const a = (t - k.t0) / dur
    if (a > 1) {
      k.t0 = t + 24 + (Math.sin(t) * 0.5 + 0.5) * 40
      k.dir = -k.dir
      k.y = 0.72 + ((t * 7) % 1) * 0.2
      return
    }
    if (a < 0) return
    // Two of them, one after the other and a little apart: under the surface, so soft and pale,
    // coming up out of the green and going back into it.
    for (const [lag, off, size, patch] of [
      [0, 0, 1, 0],
      [0.09, 0.05, 0.78, 1],
    ] as const) {
      const b = a - lag
      if (b <= 0 || b >= 1) continue
      const x = k.dir > 0 ? -0.1 + b * 1.2 : 1.1 - b * 1.2
      const y =
        hz + ((H - hz) * (k.y + off - 0.56)) / 0.44 + Math.sin(b * 11 + lag * 20) * H * 0.008
      const s = W * 0.034 * size
      const wag = Math.sin(b * 46 + lag * 9)
      ctx.save()
      ctx.translate(x * W, y)
      ctx.scale(k.dir, 0.62)
      ctx.rotate(Math.cos(b * 11 + lag * 20) * 0.1)
      ctx.globalAlpha = 0.58 * Math.sin(b * Math.PI) ** 0.7
      const body = () => {
        ctx.beginPath()
        ctx.moveTo(s, 0)
        ctx.bezierCurveTo(
          s * 0.8,
          -s * 0.3,
          s * 0.05,
          -s * 0.3,
          -s * 0.72,
          -s * 0.05 + wag * s * 0.06,
        )
        ctx.lineTo(-s * 0.72, s * 0.05 + wag * s * 0.06)
        ctx.bezierCurveTo(s * 0.05, s * 0.3, s * 0.8, s * 0.3, s, 0)
      }
      // Fins first, thin as silk: the tail swinging, two at the shoulders.
      ctx.fillStyle = 'rgba(244,214,196,.55)'
      ctx.beginPath()
      ctx.moveTo(-s * 0.66, wag * s * 0.06)
      ctx.quadraticCurveTo(
        -s * 1.0,
        -s * 0.1 + wag * s * 0.2,
        -s * 1.42,
        -s * 0.34 + wag * s * 0.34,
      )
      ctx.quadraticCurveTo(-s * 1.12, wag * s * 0.3, -s * 1.38, s * 0.34 + wag * s * 0.34)
      ctx.quadraticCurveTo(-s * 1.0, s * 0.1 + wag * s * 0.2, -s * 0.66, wag * s * 0.06)
      ctx.fill()
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(s * 0.42, side * s * 0.2)
        ctx.quadraticCurveTo(s * 0.3, side * s * 0.5, s * 0.02, side * s * 0.5)
        ctx.quadraticCurveTo(s * 0.2, side * s * 0.3, s * 0.3, side * s * 0.2)
        ctx.fill()
      }
      // The body, white, with its patches of red laid on inside its outline.
      ctx.fillStyle = patch ? 'rgb(238,132,72)' : 'rgb(246,238,228)'
      body()
      ctx.fill()
      ctx.save()
      body()
      ctx.clip()
      ctx.fillStyle = patch ? 'rgb(248,240,230)' : 'rgb(232,112,58)'
      for (const [px, py, pr] of patch
        ? [
            [0.5, -0.05, 0.22],
            [-0.3, 0.08, 0.2],
          ]
        : [
            [0.62, 0, 0.3],
            [0.02, -0.1, 0.28],
            [-0.5, 0.06, 0.2],
          ]) {
        ctx.beginPath()
        ctx.ellipse(s * px!, s * py!, s * pr! * 1.3, s * pr!, 0.3, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private paintFireflies(ctx: CanvasRenderingContext2D, p: Mixed, t: number) {
    const { W, H } = this
    for (const f of this.flies) {
      const x = (f.x + Math.sin(t * 0.13 + f.ph) * 0.03) * W
      const y = (f.y + Math.sin(t * 0.21 + f.ph * 2) * 0.02) * H
      const blink = Math.max(0, Math.sin(t * (0.5 + f.z * 0.4) + f.ph * 3)) ** 3
      if (blink < 0.02) continue
      const s = H * 0.03 * (0.5 + f.z)
      ctx.globalAlpha = blink * 0.6
      ctx.drawImage(this.sprite as CanvasImageSource, x - s / 2, y - s / 2, s, s)
      ctx.globalAlpha = blink
      ctx.fillStyle = 'rgb(236,240,170)'
      ctx.fillRect(x - 1, y - 1, 2, 2)
    }
    ctx.globalAlpha = 1
    void p
  }

  private paintFlock(ctx: CanvasRenderingContext2D, p: Mixed, t: number, still: boolean) {
    const { W, hz } = this
    // A loose line of herons crosses every few minutes, slowly, wings beating out of step. The
    // pond's heron goes with them, and comes back after.
    const crossing = 110
    const every = 220
    const k = (((t - this.flockStart) % every) + every) % every
    const round = Math.floor((t - this.flockStart) / every)
    if (!still && k < crossing && round !== this.crossing && t > this.flockStart) {
      this.crossing = round
      this.actor.flyAway(t, crossing)
    }
    if (still || k > crossing) return
    const a = k / crossing
    const s = (hz * 0.07) / 150
    ctx.fillStyle = rgb(mixc(p.ink, p.sky[1], 0.35))
    for (const b of this.flock) {
      const u = (b.ph + t * 0.55) % 1
      const pose = blend(FLY_UP, FLY_DOWN, 0.5 - 0.5 * Math.cos(u * Math.PI * 2))
      const bird = drawHeron(pose)
      const x = (-0.15 + a * 1.35 + b.x) * W
      const y = hz * b.y + Math.sin(t * 0.5 + b.ph) * hz * 0.008 - a * hz * 0.06
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(s * b.s, s * b.s)
      ctx.translate(0, 160)
      for (const l of LAYERS) if (l !== 'eye') fillLayer(ctx, bird[l])
      ctx.restore()
    }
  }

  private paintRain(ctx: CanvasRenderingContext2D, p: Mixed, t: number, still: boolean) {
    const { W, H, hz } = this
    const tt = still ? 0 : t
    const unit = W / 1440
    // Rain at three distances: far off a fine grey veil of short strokes, nearer fewer, longer and
    // faster, all leaning the same way with the wind.
    ctx.lineCap = 'round'
    for (const d of this.drops) {
      const near = d.z * d.z
      const speed = 0.5 + near * 1.1
      const y = (((d.y + tt * speed + d.ph) % 1.1) - 0.05) * H
      const x = d.x * W * 1.08 - y * 0.07
      const len = H * (0.01 + near * 0.05)
      ctx.strokeStyle = rgb(mixc(p.ink, p.sky[1], 0.6 - near * 0.3), 0.17 + near * 0.22)
      ctx.lineWidth = Math.max(0.8, (0.6 + near * 0.9) * unit)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - len * 0.07, y + len)
      ctx.stroke()
    }
    if (!still && t - this.lastRing > 0.05) {
      this.lastRing = t
      const ry = Math.pow(Math.random(), 0.7)
      this.rings.push({
        x: Math.random() * W,
        y: hz + 4 + ry * (H - hz),
        t0: t,
        size: 0.4 + ry,
        life: 1.7,
      })
    }
    this.rings = this.rings.filter((r) => t - r.t0 < r.life)
    const light = this.scene.night || luminance(p.water[0]) < 0.4
    for (const r of this.rings) {
      const a = (t - r.t0) / r.life
      const rad = W * 0.012 * r.size * (0.15 + a)
      ctx.lineWidth = Math.max(1, W / 1800)
      ctx.strokeStyle = rgb(mixc(p.ink, p.water[0], 0.4), (1 - a) * 0.3)
      ctx.beginPath()
      ctx.ellipse(r.x, r.y, rad, rad * 0.22, 0, 0, Math.PI * 2)
      ctx.stroke()
      // The drop's own small crown, gone almost at once, and light on the ring's near side.
      if (a < 0.16) {
        const up = (1 - a / 0.16) * W * 0.004 * r.size
        ctx.strokeStyle = rgb(p.glow, light ? 0.35 : 0.6)
        ctx.beginPath()
        ctx.moveTo(r.x, r.y)
        ctx.lineTo(r.x, r.y - up)
        ctx.stroke()
      }
      ctx.strokeStyle = rgb(p.glow, (1 - a) * (light ? 0.14 : 0.34))
      ctx.beginPath()
      ctx.ellipse(r.x, r.y + 1, rad, rad * 0.22, 0, Math.PI * 0.1, Math.PI * 0.9)
      ctx.stroke()
    }
    // A veil of rain over the far side.
    const haze = ctx.createLinearGradient(0, 0, 0, hz)
    haze.addColorStop(0, rgb(p.sky[1], 0))
    haze.addColorStop(1, rgb(p.sky[2], 0.2))
    ctx.fillStyle = haze
    ctx.fillRect(0, 0, W, hz)
    if (!still && !this.scene.empty) this.paintDrip(ctx, p, t)
  }

  /** Rain runs down the heron's bill: a drop gathers at its tip, falls, and rings the water. */
  private paintDrip(ctx: CanvasRenderingContext2D, p: Mixed, t: number) {
    const f = this.heronFeet()
    const b = this.bill
    const d = this.drip
    const unit = Math.max(1, this.H / 720)
    ctx.fillStyle = rgb(mixc(p.glow, p.water[0], 0.25), 0.9)
    if (d.fell < 0) {
      if (!b.down) {
        d.from = t + 1
        return
      }
      const g = (t - d.from) / 2.6
      if (g <= 0) return
      if (g >= 1) {
        d.fell = t
        d.x = b.x
        d.y = b.y
        return
      }
      ctx.beginPath()
      ctx.ellipse(
        b.x,
        b.y + unit * (0.6 + g),
        unit * (0.5 + g * 0.7),
        unit * (0.6 + g * 1.1),
        0,
        0,
        6.3,
      )
      ctx.fill()
      return
    }
    // It falls as a thing its size would: the heron is about a metre tall.
    const dt = t - d.fell
    const y = d.y + 4.9 * f.h * dt * dt
    if (y >= f.y) {
      this.ripples.push({ x: d.x, y: f.y, t0: t, size: 0.32, life: 3 })
      d.fell = -1
      d.from = t + 1.2 + Math.random() * 3
      return
    }
    ctx.beginPath()
    ctx.ellipse(d.x, y, unit * 1.1, unit * (1.6 + dt * 6), 0, 0, 6.3)
    ctx.fill()
  }

  /** The pond's small lives, each in the scenes it belongs to: a fish rising somewhere out on the
   * water, a dragonfly over the reeds and the lotus by day, the heron's breath in the cold. */
  private life(ctx: CanvasRenderingContext2D, p: Mixed, t: number, dark: boolean) {
    const { W, H, hz } = this
    const has = this.has
    const f = this.heronFeet()
    if (!has.has('rain') && !has.has('snow') && t > this.nextRise) {
      // Away from the heron: nothing rises under a heron.
      const depth = 0.3 + Math.random() * 0.6
      this.ripples.push({
        x: W * (0.06 + Math.random() * 0.58),
        y: hz + (H - hz) * depth,
        t0: t,
        size: 0.28 + depth * 0.5,
        life: 5,
      })
      this.nextRise = t + 16 + Math.random() * 30
    }
    if (has.has('snow') && this.bill.down && this.bill.awake) {
      // A breath every few seconds: a soft puff off the bill that drifts up and thins.
      const every = 5.2
      const a = (t - this.nextBreath) / 2.4
      if (a > 1) this.nextBreath = t + every - 2.4
      else if (a > 0) {
        const size = f.h * (0.07 + a * 0.16)
        const dir = Math.sign(this.bill.x - f.x - this.actor.x * (f.h / HERON_HEIGHT)) || 1
        ctx.globalAlpha = 0.42 * Math.sin(Math.PI * Math.min(1, a * 1.15)) ** 1.5
        ctx.drawImage(
          this.sprite as CanvasImageSource,
          this.bill.x + dir * f.h * (0.02 + a * 0.07) - size / 2,
          this.bill.y - f.h * a * 0.05 - size / 2,
          size,
          size * 0.8,
        )
        ctx.globalAlpha = 1
      }
    }
    const day = !this.scene.night && !dark
    if (!this.quiet && day && (has.has('lotus') || (has.has('reeds') && !has.has('mist'))))
      this.paintDragonfly(ctx, p, t)
  }

  /** A dragonfly: it hangs in the air over the water, darts to somewhere else, hangs again. */
  private paintDragonfly(ctx: CanvasRenderingContext2D, p: Mixed, t: number) {
    const { W, H, hz } = this
    const hold = 4.6
    const at = (i: number): [number, number] => {
      const h = (k: number) => {
        const x = Math.sin(i * 127.1 + k * 311.7 + this.scene.seed) * 43758.5453
        return x - Math.floor(x)
      }
      return [W * (0.12 + h(1) * 0.56), hz + (H - hz) * (-0.16 + h(2) * 0.5)]
    }
    const i = Math.floor(t / hold)
    const u = t / hold - i
    const [x0, y0] = at(i)
    const [x1, y1] = at(i + 1)
    // Most of the time hanging where it is; then across in a blink.
    const go = smooth(Math.min(1, Math.max(0, (u - 0.82) / 0.18)))
    const x = x0 + (x1 - x0) * go + Math.sin(t * 9) * 1.2
    const y = y0 + (y1 - y0) * go + Math.sin(t * 7.3) * 1.5
    const heading = Math.atan2(y1 - y0, x1 - x0)
    const len = Math.max(10, H * 0.025)
    const body = mixc(p.ink, [52, 118, 132], 0.45)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(heading)
    // Two pairs of wings, a blur more than a shape.
    const beat = 0.5 + 0.5 * Math.sin(t * 60)
    ctx.fillStyle = rgb(mixc(p.glow, [255, 255, 255], 0.5), 0.3 + 0.2 * beat)
    for (const [wx, wl] of [
      [0.12, 0.62],
      [-0.06, 0.52],
    ] as const)
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.ellipse(len * wx, side * len * wl * 0.5, len * 0.1, len * wl * 0.5, side * 0.25, 0, 6.3)
        ctx.fill()
      }
    ctx.strokeStyle = rgb(body, 0.95)
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(1.2, len * 0.09)
    ctx.beginPath()
    ctx.moveTo(-len * 0.72, 0)
    ctx.lineTo(len * 0.1, 0)
    ctx.stroke()
    ctx.lineWidth = Math.max(2, len * 0.17)
    ctx.beginPath()
    ctx.moveTo(len * 0.06, 0)
    ctx.lineTo(len * 0.3, 0)
    ctx.stroke()
    ctx.restore()
  }

  private paintSnow(ctx: CanvasRenderingContext2D, p: Mixed, t: number) {
    const { W, H } = this
    const flake = mixc(p.glow, [255, 255, 255], 0.6)
    // The small flakes go down in a few strokes, one for each shade of white (a shade is
    // 0.55 to 0.95 opaque, in eight steps): a fill for every flake is a hundred strokes a frame.
    const shades: Path2D[] = []
    for (const f of this.flakes) {
      const speed = 0.012 + f.z * 0.05
      const y = (((f.y + t * speed) % 1.05) - 0.03) * H
      const x = (f.x + Math.sin(t * (0.2 + f.z * 0.3) + f.ph) * 0.012 * (1 + f.z)) * W
      const s = (0.8 + f.z * 3.2) * (W / 1440)
      if (!this.shows(x - s * 2, y - s * 2, x + s * 2, y + s * 2)) continue
      if (f.z > 0.75) {
        // Near flakes, out of focus.
        const b = s * 4
        ctx.globalAlpha = 0.35
        ctx.drawImage(this.sprite as CanvasImageSource, x - b / 2, y - b / 2, b, b)
        ctx.globalAlpha = 1
      } else {
        const k = Math.round(f.z * 8)
        const path = (shades[k] ??= new Path2D())
        path.moveTo(x + s, y)
        path.arc(x, y, s, 0, Math.PI * 2)
      }
    }
    shades.forEach((path, k) => {
      ctx.fillStyle = rgb(flake, 0.55 + (k / 8) * 0.4)
      ctx.fill(path)
    })
  }
}
