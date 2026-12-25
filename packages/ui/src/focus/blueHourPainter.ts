import type { PaintOptions } from './pond'
import { HeronActor } from './heronActor'
import { HERON_HEIGHT, LAYERS as BIRD_LAYERS, drawHeron, type Heron } from './heronRig'
import {
  ART,
  BLUE_HOUR_LIGHTS,
  CAR_AWAY,
  CAR_EVERY,
  DRIFT,
  DRIFT_NAMES,
  GRASS_ENDS,
  GRASS_FEET,
  HEADLAMP,
  HERON,
  HORIZON,
  LAMP,
  LAYERS,
  LAYER_NAMES,
  MACHINE,
  MOON,
  PLATFORM,
  SALOON,
  SUN,
  TOWER,
  TUBE,
  carAt,
  lightAt,
  pictureName,
  viewOf,
  type BlueHourLight,
  type BlueHourScene,
  type DriftName,
  type LayerName,
  type Light,
} from './blueHour'

// The Blue hour nook's painter (docs/focus/README.md). The nook's pictures are layers of one
// painting in five lights; none ships with the app. This file lays them over a sky it draws itself,
// passes from one light to the next over a session, and keeps the evening alive: stars that
// twinkle and fall, clouds of several kinds drifting at their own pace, heat lightning inside the tower, a lamp
// with its moths, wind in the grass, fireflies, the heron, and a railcar that leaves and comes back.
// What takes work (the layers in the hour's light, at the screen's size) is baked when the light
// has moved a step or the size has changed; a frame only lays the bakes down and moves what moves.

export type BlueHourEvent = 'horn' | 'bell'

type Rgb = [number, number, number]
type Ctx = CanvasRenderingContext2D
type Pics = Record<LayerName, ImageBitmap>

const hex = (s: string): Rgb => {
  const n = parseInt(s.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const css = (c: Rgb, a = 1) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
const WHITE: Rgb = [255, 255, 255]
const clamp = (x: number, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x)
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
/** A number from 0 to 1 that is always the same for the same `n`. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** A light's colours as numbers. */
interface Tones {
  sky: Rgb[]
  glow: Rgb
  star: Rgb
  stars: number
  lamp: Rgb
  window: Rgb
  cold: Rgb
  ink: Rgb
  heron: Rgb[]
  fly: Rgb
  flash: Rgb
}
const tonesOf = (l: BlueHourLight): Tones => ({
  sky: l.sky.map(hex),
  glow: hex(l.glow),
  star: hex(l.star),
  stars: l.stars,
  lamp: hex(l.lamp),
  window: hex(l.window),
  cold: hex(l.cold),
  ink: hex(l.ink),
  heron: l.heron.map(hex),
  fly: hex(l.fly),
  flash: hex(l.flash),
})
const mixTones = (a: Tones, b: Tones, t: number): Tones => ({
  sky: a.sky.map((c, i) => mix(c, b.sky[i]!, t)),
  glow: mix(a.glow, b.glow, t),
  star: mix(a.star, b.star, t),
  stars: a.stars + (b.stars - a.stars) * t,
  lamp: mix(a.lamp, b.lamp, t),
  window: mix(a.window, b.window, t),
  cold: mix(a.cold, b.cold, t),
  ink: mix(a.ink, b.ink, t),
  heron: a.heron.map((c, i) => mix(c, b.heron[i]!, t)),
  fly: mix(a.fly, b.fly, t),
  flash: mix(a.flash, b.flash, t),
})

/** Where the sky's six colours sit, from the frame's top to the horizon. */
const SKY_STOPS = [0, 0.2, 0.42, 0.63, 0.82, 1]

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return [c, c.getContext('2d')!]
}

interface Star {
  x: number
  y: number
  r: number
  a: number
  pace: number
  phase: number
}
interface Falling {
  t0: number
  x: number
  y: number
  dx: number
  dy: number
  life: number
}
interface Firefly {
  x: number
  y: number
  phase: number
  /** When it last woke, and for how long it glows. */
  woke: number
  life: number
}
interface Flash {
  t0: number
  at: number
  power: number
}
interface Gust {
  t0: number
  power: number
}

/** A picture at the screen's size that only covers some of its rows, from `y` down. */
interface Band {
  c: HTMLCanvasElement
  y: number
}

/** The layers in the hour's light, at the screen's size: a frame only lays them down. */
interface Baked {
  sky: HTMLCanvasElement
  clouds: Band
  /** The drifting layers of cloud, each one turn of it wide. */
  strips: Record<DriftName, HTMLCanvasElement>
  /** The land, the railcar standing at the platform and the halt, as one. */
  ground: Band
  railcar: HTMLCanvasElement
  /** The grass, row by row, a little wider than the screen so a row can lean. */
  grass: { c: HTMLCanvasElement; y: number; feet: number }[]
  /** While the railcar is away from its place: the land behind it and the halt in front of it. */
  apart: { land: Band; halt: Band } | null
  /** What it was mixed from, for baking `apart` when the railcar moves. */
  from: { a: Pics; b: Pics | null; t: number }
  /** The lamp's light, on a sheet of its own: a frame lays it on brighter or dimmer. */
  lamp: { c: HTMLCanvasElement; x: number; y: number }
  /** The screen it was baked for. */
  size: string
}

/**
 * The sky and all that is in it, on one sheet. Its clouds move a pixel or two a second, so the
 * sheet is drawn again a part at a time, five times a second, and a frame only lays it down.
 */
interface Far {
  shown: [HTMLCanvasElement, Ctx]
  next: [HTMLCanvasElement, Ctx]
  /** Which part of the next sheet is due, and the moment that sheet shows. */
  stage: number
  t: number
  m: number
}

const FIREFLIES = 40
const STARS = 440
/** How fast a gust crosses the grass, in units a second, and how wide it is. */
const GUST_SPEED = 820
const GUST_WIDTH = 300
/** How wide a piece of a grass row is, and the room a row has to lean past the screen's edge. */
const GRASS_PIECE = 90
const GRASS_MARGIN = 40
/** The parts the sky's sheet is drawn in, one a frame. */
const SKY_PARTS = 3
const SKY_REST = 3

export class BlueHourPainter {
  private ctx: Ctx
  private W = 0
  private H = 0
  private view = { s: 1, x: 0, y: 0 }
  private tones: Record<Light, Tones>
  private pal: Tones
  private pics = new Map<Light, Pics>()
  private loading = new Map<Light, Promise<void>>()
  private baked: Baked | null = null
  /** A bake under way: its steps still to run, and the lights it draws from. */
  private job: (() => Baked | null)[] | null = null
  private jobLights: [Light, Light] = ['rose', 'rose']
  private far: Far | null = null
  /** The sheet the sky's parts are being drawn on. */
  private to: Ctx
  private key = ''
  private grain: HTMLCanvasElement | null = null
  private flashC: [HTMLCanvasElement, Ctx] | null = null
  private stars: Star[] = []
  private falling: Falling[] = []
  private flies: Firefly[] = []
  private flashes: Flash[] = []
  private gusts: Gust[] = []
  private actor: HeronActor
  private rand: () => number
  private nextFall = 50
  private nextFlash = 35
  private nextGust = 9
  private lastWake = -1
  private lastFlash = -1e9
  private lastCycle = 0
  private lastPhase = 0
  private lit = 1
  private gone = false
  private settle!: () => void
  /** Resolves when the pictures of the light first asked for are in (or cannot be had). */
  ready: Promise<void>
  /** The railcar's horn as it leaves, and the next one's bell as it comes in. */
  onEvent: ((e: BlueHourEvent) => void) | null = null

  constructor(
    private el: HTMLCanvasElement,
    private scene: BlueHourScene,
    /** The installed nook's files, by name (blueHour.ts): none of them ship with the app. */
    private files: Record<string, string> = {},
  ) {
    this.ctx = this.to = el.getContext('2d')!
    this.tones = Object.fromEntries(
      Object.entries(BLUE_HOUR_LIGHTS).map(([k, v]) => [k, tonesOf(v)]),
    ) as Record<Light, Tones>
    this.pal = this.tones[scene.day[0]!]
    this.rand = rng(scene.seed * 97)
    this.actor = new HeronActor('stand', {}, scene.seed)
    this.ready = new Promise((done) => (this.settle = done))
    this.scatter()
  }

  /** Lets go of the pictures. */
  dispose() {
    this.gone = true
    for (const p of this.pics.values()) for (const b of Object.values(p)) b.close()
    this.pics.clear()
    this.baked = null
    this.job = null
    this.far = null
  }

  resize(scale: number) {
    const r = this.el.getBoundingClientRect()
    this.el.width = this.W = Math.max(2, Math.round(r.width * scale))
    this.el.height = this.H = Math.max(2, Math.round(r.height * scale))
    this.view = viewOf(this.W, this.H)
    this.key = ''
    this.makeGrain()
  }

  private makeGrain() {
    const s = 160
    const [tile, x] = canvas(s, s)
    const img = x.createImageData(s, s)
    const r = rng(this.scene.seed * 7)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = r() * 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 5 + r() * 9
    }
    x.putImageData(img, 0, 0)
    this.grain = tile
  }

  /** Where the stars and the fireflies are: the same every time, in the frame's units. */
  private scatter() {
    const r = rng(this.scene.seed)
    for (let i = 0; i < STARS; i++) {
      // Thick at the top, thinning to nothing well above the horizon; one in four above the
      // frame, for a tall screen.
      const y = i % 4 === 3 ? -r() * 700 : r() ** 1.6 * 480
      this.stars.push({
        x: r() * ART.w,
        y,
        r: 0.5 + r() ** 3 * 1.5,
        a: (y > 0 ? (1 - y / 512) ** 1.4 : 1) * (0.25 + r() * 0.75),
        pace: 0.5 + r() * 2.2,
        phase: r() * 6.28,
      })
    }
    for (let i = 0; i < FIREFLIES; i++) {
      // Most over the tall grass, a few out over the fields.
      const far = r() < 0.3
      this.flies.push({
        x: r() * ART.w,
        y: far ? HORIZON + 14 + r() * 40 : PLATFORM + 14 + r() * 120,
        phase: r() * 6.28,
        woke: -1e9,
        life: 0,
      })
    }
  }

  // ---------------------------------------------------------------- the pictures
  /** Asks for a light's pictures, once. */
  private load(light: Light): Promise<void> {
    let p = this.loading.get(light)
    if (!p) {
      p = (async () => {
        const got = await Promise.all(
          LAYER_NAMES.map(async (layer) => {
            const url = this.files[pictureName(layer, light)]
            if (!url) return null
            const res = await fetch(url)
            return res.ok ? await createImageBitmap(await res.blob()) : null
          }),
        )
        if (this.gone || got.some((b) => !b)) {
          for (const b of got) b?.close()
          return
        }
        this.pics.set(light, Object.fromEntries(LAYER_NAMES.map((n, i) => [n, got[i]!])) as Pics)
        this.key = ''
      })()
        .catch(() => {
          // Forgotten, so the next frame asks again.
          this.loading.delete(light)
        })
        .finally(() => this.settle())
      this.loading.set(light, p)
    }
    return p
  }

  /** Keeps the two lights in use and lets the others go. */
  private keep(a: Light, b: Light) {
    for (const [light, p] of this.pics) {
      if (light === a || light === b) continue
      for (const bm of Object.values(p)) bm.close()
      this.pics.delete(light)
      this.loading.delete(light)
    }
  }

  private X(u: number) {
    return (u - this.view.x) * this.view.s
  }
  private Y(u: number) {
    return this.view.y + u * this.view.s
  }

  /** A band of the screen from unit row `y0` to `y1`, drawn on in the screen's own pixels. */
  private band(y0: number, y1: number): [Band, Ctx] {
    const top = Math.max(0, Math.floor(this.Y(y0)))
    const foot = Math.min(this.H, Math.ceil(this.Y(y1)))
    const [c, x] = canvas(this.W, Math.max(1, foot - top))
    x.translate(0, -top)
    x.imageSmoothingQuality = 'high'
    return [{ c, y: top }, x]
  }

  /** The frame's dark corners, laid on what a sheet already holds (or on all of it). */
  private corners(x: Ctx, atop: boolean) {
    const { W, H, pal } = this
    const v = x.createRadialGradient(
      W / 2,
      H * 0.46,
      H * 0.35,
      W / 2,
      H * 0.5,
      Math.hypot(W, H) / 1.7,
    )
    v.addColorStop(0, css(pal.ink, 0))
    v.addColorStop(1, css(pal.ink, 0.34))
    x.globalCompositeOperation = atop ? 'source-atop' : 'source-over'
    x.fillStyle = v
    x.fillRect(0, 0, W, H)
    x.globalCompositeOperation = 'source-over'
  }

  /** The paper's grain, on a part of a sheet that is painted all over. */
  private grainOn(x: Ctx, y0: number, y1: number) {
    const tile = this.grain
    if (!tile) return
    x.globalCompositeOperation = 'overlay'
    x.globalAlpha = 0.55
    x.fillStyle = x.createPattern(tile, 'repeat')!
    x.fillRect(0, y0, this.W, y1 - y0)
    x.globalAlpha = 1
    x.globalCompositeOperation = 'source-over'
  }

  /** A layer in the hour's light on a sheet: light `a`, with `b` over it `t` of the way. */
  private lay(x: Ctx, layer: LayerName, from: Baked['from']) {
    const s = this.view.s
    const r = LAYERS[layer]
    x.drawImage(from.a[layer], this.X(r.x), this.Y(r.y), r.w * s, r.h * s)
    if (from.b && from.t > 0) {
      x.globalAlpha = from.t
      x.drawImage(from.b[layer], this.X(r.x), this.Y(r.y), r.w * s, r.h * s)
      x.globalAlpha = 1
    }
  }

  /**
   * The layers of light `a`, with `b` laid over them `t` of the way, at the screen's size: as steps,
   * each small enough for one frame, the last of which gives the bake.
   */
  private plan(a: Pics, b: Pics | null, t: number): (() => Baked | null)[] {
    const { W, H } = this
    const s = this.view.s
    const from = { a, b, t }
    const own = (layer: 'railcar' | DriftName) => {
      const [c, x] = canvas(LAYERS[layer].w * s, LAYERS[layer].h * s)
      x.imageSmoothingQuality = 'high'
      x.drawImage(a[layer], 0, 0, c.width, c.height)
      if (b && t > 0) {
        x.globalAlpha = t
        x.drawImage(b[layer], 0, 0, c.width, c.height)
      }
      return c
    }
    // The grass: each row on its own sheet, with room either side for it to lean into.
    const r = LAYERS.grass
    const margin = Math.ceil(GRASS_MARGIN * s)
    const rowPx = a.grass.height / GRASS_FEET.length
    const grass: Baked['grass'] = []
    const row = (i: number) => {
      const top = Math.floor(this.Y(r.y))
      const end = Math.min(r.y + r.h, GRASS_ENDS[i]!)
      const [c, x] = canvas(W + margin * 2, Math.max(1, Math.ceil(this.Y(end)) - top))
      x.translate(margin, -top)
      x.imageSmoothingQuality = 'high'
      const put = (pic: ImageBitmap) =>
        x.drawImage(pic, 0, i * rowPx, pic.width, rowPx, this.X(r.x), this.Y(r.y), r.w * s, r.h * s)
      put(a.grass)
      if (b && t > 0) {
        x.globalAlpha = t
        put(b.grass)
        x.globalAlpha = 1
      }
      this.corners(x, true)
      grass[i] = { c, y: top, feet: this.Y(GRASS_FEET[i]!) }
    }
    let clouds!: Band
    let ground!: Band
    let railcar!: HTMLCanvasElement
    let sky!: HTMLCanvasElement
    let lamp!: Baked['lamp']
    const strips = {} as Baked['strips']
    const wait = (work: () => void) => () => {
      work()
      return null
    }
    return [
      wait(() => {
        let cx: Ctx
        ;[clouds, cx] = this.band(LAYERS.clouds.y, LAYERS.clouds.y + LAYERS.clouds.h)
        this.lay(cx, 'clouds', from)
        this.corners(cx, true)
      }),
      wait(() => {
        let gx: Ctx
        railcar = own('railcar')
        ;[ground, gx] = this.band(LAYERS.land.y, ART.h)
        this.lay(gx, 'land', from)
        gx.drawImage(railcar, this.X(LAYERS.railcar.x), this.Y(LAYERS.railcar.y))
        this.lay(gx, 'halt', from)
        // The lights that hold still are baked in: the tube, the machine, the standing railcar's.
        this.to = gx
        this.paintFixedLights()
        this.paintCarLights(0)
        this.to = this.ctx
        this.corners(gx, true)
        this.grainOn(gx, this.Y(HORIZON + 2), H)
      }),
      ...GRASS_FEET.map((_, i) => wait(() => row(i))),
      wait(() => {
        let sx: Ctx
        ;[sky, sx] = canvas(W, H)
        this.paintSky(sx)
        lamp = this.lampSheet()
      }),
      ...DRIFT_NAMES.map((n) => wait(() => (strips[n] = own(n)))),
      () => ({
        sky,
        clouds,
        strips,
        ground,
        railcar,
        grass,
        apart: null,
        from,
        lamp,
        size: `${W}x${H}`,
      }),
    ]
  }

  /** The land and the halt on their own sheets, for while the railcar is between them. */
  private bakeApart(k: Baked) {
    const [land, lx] = this.band(LAYERS.land.y, LAYERS.land.y + LAYERS.land.h)
    this.lay(lx, 'land', k.from)
    this.corners(lx, true)
    const [halt, hx] = this.band(LAYERS.halt.y, ART.h)
    this.lay(hx, 'halt', k.from)
    this.to = hx
    this.paintFixedLights()
    this.to = this.ctx
    this.corners(hx, true)
    k.apart = { land, halt }
  }

  /** The sky itself: its six colours, the last light on the horizon, the moon. */
  private paintSky(x: Ctx) {
    const { W, H, pal } = this
    const s = this.view.s
    const hz = this.Y(HORIZON)
    const g = x.createLinearGradient(0, this.Y(0), 0, hz)
    SKY_STOPS.forEach((stop, i) => g.addColorStop(stop, css(pal.sky[i]!)))
    x.fillStyle = g
    x.fillRect(0, 0, W, H)
    const sx = this.X(SUN.x)
    x.save()
    x.translate(sx, hz)
    x.scale(1, 0.42)
    const reach = 900 * s
    const glow = x.createRadialGradient(0, 0, 0, 0, 0, reach)
    glow.addColorStop(0, css(pal.glow, 0.85))
    glow.addColorStop(0.3, css(pal.glow, 0.4))
    glow.addColorStop(0.65, css(pal.sky[5]!, 0.14))
    glow.addColorStop(1, css(pal.sky[5]!, 0))
    x.fillStyle = glow
    x.fillRect(-sx, -reach, W, reach)
    x.restore()
    // A young moon, its lit edge turned to where the sun went.
    const mx = this.X(MOON.x)
    const my = this.Y(MOON.y)
    const mr = MOON.r * s
    const halo = x.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 7)
    halo.addColorStop(0, css(pal.star, 0.2))
    halo.addColorStop(1, css(pal.star, 0))
    x.fillStyle = halo
    x.fillRect(mx - mr * 7, my - mr * 7, mr * 14, mr * 14)
    x.fillStyle = css(pal.star, 0.1)
    x.beginPath()
    x.arc(mx, my, mr, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = css(mix(pal.star, pal.glow, 0.12))
    x.beginPath()
    x.arc(mx, my, mr, -0.35, Math.PI - 0.35, false)
    x.ellipse(mx, my, mr, mr * 0.56, -0.35, Math.PI, 0, true)
    x.fill()
    this.corners(x, false)
    this.grainOn(x, 0, H)
  }

  // ---------------------------------------------------------------- a frame
  frame(t: number, o: PaintOptions) {
    const { W, H, ctx } = this
    if (!W) return
    const at = lightAt(this.scene, o.drift, o.dark)
    this.pal = mixTones(this.tones[at.a], this.tones[at.b], at.t)
    if (o.lit !== undefined) this.lit = clamp(o.lit)
    void this.load(at.a)
    if (at.t > 0) void this.load(at.b)
    // The next light's pictures are fetched ahead of the turn.
    else if (at.a !== at.b) void this.load(at.b)
    const a = this.pics.get(at.a)
    const b = at.t > 0 ? this.pics.get(at.b) : undefined
    const size = `${W}x${H}`
    const key = `${size}:${at.a}:${at.b}:${at.t}:${a ? 1 : 0}${b ? 1 : 0}`
    if (key !== this.key) {
      this.key = key
      this.job = a && (at.t === 0 || b) ? this.plan(a, b ?? null, at.t) : null
      this.jobLights = [at.a, at.b]
    }
    if (this.baked && this.baked.size !== size) {
      this.baked = null
      this.far = null
    }
    // A bake is spread over a few frames, one step each, while the one before it still shows;
    // with nothing to show, it is done at once.
    while (this.job) {
      const done = this.job.shift()!()
      if (done) {
        this.baked = done
        this.job = null
        this.keep(...this.jobLights)
      }
      if (this.baked) break
    }
    const still = o.still
    // With reduced motion the evening holds at one moment; only the light still turns.
    const m = still ? 36 : t
    const k = this.baked
    if (!k) {
      // Until the pictures are in: the sky and its stars.
      this.paintSky(ctx)
      this.paintStars(m, true, false)
      return
    }
    if (still) this.falling.length = this.flashes.length = this.gusts.length = 0
    else this.weather(t)
    // The sky's sheet is painted all over: it is laid down as it is, with nothing to blend.
    const sky = this.skyOf(k, t, m, still)
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(sky, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    this.falling = this.falling.filter((f) => m - f.t0 < f.life)
    const car = still ? 0 : this.carNow(t)
    if (car === 0) {
      k.apart = null
      ctx.drawImage(k.ground.c, 0, k.ground.y)
    } else {
      if (!k.apart) this.bakeApart(k)
      ctx.drawImage(k.apart!.land.c, 0, k.apart!.land.y)
      if (car !== null)
        ctx.drawImage(k.railcar, this.X(LAYERS.railcar.x + car), this.Y(LAYERS.railcar.y))
      ctx.drawImage(k.apart!.halt.c, 0, k.apart!.halt.y)
      if (car !== null) this.paintCarLights(car)
    }
    this.paintLamp(m, still, k)
    this.paintHeron(t, still)
    this.paintGrass(t, m, k, still)
    this.paintFlies(t, m, still)
  }

  /** The sky's sheet as it should show now, with one more part of the next one drawn. */
  private skyOf(k: Baked, t: number, m: number, still: boolean): HTMLCanvasElement {
    const { W } = this
    let f = this.far
    const fresh = !f
    if (!f) {
      const h = Math.min(this.H, Math.ceil(this.Y(LAYERS.clouds.y + LAYERS.clouds.h)))
      f = this.far = { shown: canvas(W, h), next: canvas(W, h), stage: 0, t, m }
    }
    // A falling star or lightning in the tower is quick: while one lasts, every frame is whole.
    const quick =
      !still &&
      (this.flashes.length > 0 || this.falling.some((s) => m >= s.t0 && m <= s.t0 + s.life))
    if (fresh || quick) {
      for (let part = 0; part < SKY_PARTS; part++)
        this.skyPart(f.shown[1], k, part, t, m, still, quick)
      f.stage = 0
      return f.shown[0]
    }
    if (f.stage === 0) {
      f.t = t
      f.m = m
    }
    if (f.stage < SKY_PARTS) this.skyPart(f.next[1], k, f.stage, f.t, f.m, still, false)
    if (f.stage === SKY_PARTS - 1) [f.shown, f.next] = [f.next, f.shown]
    // Then it rests a few frames: nothing up there moves half a pixel in that time.
    f.stage = (f.stage + 1) % (SKY_PARTS + SKY_REST)
    return f.shown[0]
  }

  /** One part of the sky's sheet: back to front, the tower in front of all that drifts but the bars. */
  private skyPart(
    x: Ctx,
    k: Baked,
    part: number,
    t: number,
    m: number,
    still: boolean,
    quick: boolean,
  ) {
    this.to = x
    if (part === 0) {
      x.drawImage(k.sky, 0, 0)
      this.paintStars(m, still, quick)
      this.paintStrip('wisps', m, k)
    } else if (part === 1) {
      this.paintStrip('bank', m, k)
      this.paintStrip('puffs', m, k)
    } else {
      // The tower itself leans a hair one way, then the other, over a minute or so.
      x.drawImage(k.clouds.c, Math.sin(m / 43) * 3 * this.view.s, k.clouds.y)
      if (quick) this.paintFlashes(t, k)
      this.paintStrip('streaks', m, k)
    }
    this.to = this.ctx
  }

  /** What happens by itself: a falling star, lightning far inside the tower, a breath of wind. */
  private weather(t: number) {
    if (t > this.nextFall) {
      this.nextFall = t + 80 + this.rand() * 170
      this.fall(t)
    }
    if (t > this.nextFlash) {
      this.nextFlash = t + 30 + this.rand() * 70
      this.flash(t, 0.55 + this.rand() * 0.35)
    }
    if (t > this.nextGust) {
      this.nextGust = t + 13 + this.rand() * 20
      this.gusts.push({ t0: t, power: 0.5 + this.rand() * 0.4 })
    }
  }

  private fall(t: number, later = 0) {
    const r = this.rand
    // Over the part of the frame the screen shows, high up, falling away from the sun.
    const across = this.W / this.view.s
    this.falling.push({
      t0: t + later,
      x: this.view.x + (0.08 + r() * 0.8) * across,
      y: 30 + r() * 250,
      dx: -(190 + r() * 150),
      dy: 60 + r() * 70,
      life: 0.7 + r() * 0.5,
    })
  }

  private flash(t: number, power: number) {
    this.lastFlash = t
    this.flashes.push({ t0: t, at: Math.floor(this.rand() * TOWER.length), power })
  }

  // ---------------------------------------------------------------- the sky
  private paintStars(m: number, still: boolean, falling: boolean) {
    const { to: ctx, pal, W, H } = this
    const s = this.view.s
    // The day's words bring the stars out: all of them once the goal is reached.
    const out = STARS * pal.stars * (0.45 + 0.55 * this.lit)
    const size = Math.max(0.7, s)
    for (let i = 0; i < this.stars.length && i < out; i++) {
      const st = this.stars[i]!
      const x = this.X(st.x)
      const y = this.Y(st.y)
      if (x < -4 || x > W + 4 || y < -4 || y > H) continue
      // The last ones to come out are still faint.
      const fresh = clamp(out - i)
      const a = st.a * fresh * (0.72 + 0.28 * Math.sin(m * st.pace + st.phase))
      const r = st.r * size
      ctx.fillStyle = css(pal.star, a)
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      if (st.r > 1.45) {
        const h = ctx.createRadialGradient(x, y, 0, x, y, r * 5)
        h.addColorStop(0, css(pal.star, a * 0.35))
        h.addColorStop(1, css(pal.star, 0))
        ctx.fillStyle = h
        ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10)
      }
    }
    if (still || !falling) return
    ctx.lineCap = 'round'
    for (const f of this.falling) {
      const u = (m - f.t0) / f.life
      if (u < 0 || u > 1) continue
      const hx = f.x + f.dx * u
      const hy = f.y + f.dy * u
      const tail = 0.22 * Math.min(1, u * 4)
      const g = ctx.createLinearGradient(
        this.X(hx),
        this.Y(hy),
        this.X(hx - f.dx * tail),
        this.Y(hy - f.dy * tail),
      )
      const a = Math.sin(u * Math.PI) ** 0.6
      g.addColorStop(0, css(pal.star, a))
      g.addColorStop(1, css(pal.star, 0))
      ctx.strokeStyle = g
      ctx.lineWidth = Math.max(1, 1.6 * s)
      ctx.beginPath()
      ctx.moveTo(this.X(hx), this.Y(hy))
      ctx.lineTo(this.X(hx - f.dx * tail), this.Y(hy - f.dy * tail))
      ctx.stroke()
    }
  }

  /** Heat lightning: a part of the tower lit from within for a moment, twice. */
  private paintFlashes(t: number, k: Baked) {
    if (!this.flashes.length) return
    const { to: ctx, W, H, pal } = this
    const s = this.view.s
    this.flashes = this.flashes.filter((f) => t - f.t0 < 0.9)
    for (const f of this.flashes) {
      const u = t - f.t0
      // A first flicker, a dark beat, then the stroke itself dying away.
      const e =
        u < 0.07 ? u / 0.07 : u < 0.16 ? 0.25 : u < 0.22 ? 1 : Math.max(0, 1 - (u - 0.22) / 0.6)
      if (e <= 0) continue
      this.flashC ??= canvas(W / 3, H / 3)
      const [fc, fx] = this.flashC
      if (fc.width !== Math.round(W / 3)) {
        fc.width = Math.round(W / 3)
        fc.height = Math.round(H / 3)
      }
      // The light is cut to the cloud's own shape, so it never spills on the sky.
      fx.globalCompositeOperation = 'source-over'
      fx.clearRect(0, 0, fc.width, fc.height)
      fx.drawImage(k.clouds.c, 0, k.clouds.y / 3, fc.width, k.clouds.c.height / 3)
      fx.globalCompositeOperation = 'source-in'
      const p = TOWER[f.at]!
      const cx = this.X(p.x) / 3
      const cy = this.Y(p.y) / 3
      const g = fx.createRadialGradient(cx, cy, 0, cx, cy, (p.r * s) / 3)
      g.addColorStop(0, css(pal.flash, 0.95))
      g.addColorStop(0.45, css(pal.flash, 0.4))
      g.addColorStop(1, css(pal.flash, 0))
      fx.fillStyle = g
      fx.fillRect(0, 0, fc.width, fc.height)
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = e * f.power
      ctx.drawImage(fc, 0, 0, W, H)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  /** A layer of cloud sliding to the left at its own pace, coming round again as it leaves. */
  private paintStrip(name: DriftName, m: number, k: Baked) {
    const { to: ctx, W } = this
    const s = this.view.s
    const strip = k.strips[name]
    const turn = strip.width
    // Each starts where the picture was painted, and holds there with reduced motion.
    const off = ((((m - 36) * DRIFT[name] * s) % turn) + turn) % turn
    const y = this.Y(LAYERS[name].y)
    for (let x = this.X(0) - off; x < W; x += turn) {
      if (x + turn < 0) continue
      ctx.drawImage(strip, x, y)
    }
  }

  // ---------------------------------------------------------------- the halt
  /** Where the railcar is, sounding its horn as it goes and its bell as the next comes in. */
  private carNow(t: number): number | null {
    const cycle = Math.floor(t / CAR_EVERY)
    const since = t - cycle * CAR_EVERY
    const phase = cycle < 1 ? 0 : since < CAR_AWAY - 2 ? 1 : 2
    if (cycle !== this.lastCycle || phase !== this.lastPhase) {
      // Only a turn the painter saw begin is announced, not one it woke up in the middle of.
      if (cycle >= 1 && phase === 1 && since < 2) this.onEvent?.('horn')
      if (cycle >= 1 && phase === 2 && since < CAR_AWAY) this.onEvent?.('bell')
      this.lastCycle = cycle
      this.lastPhase = phase
    }
    return carAt(t)
  }

  /** What the railcar throws into the evening, wherever it is. */
  private paintCarLights(off: number) {
    const { to: ctx, pal } = this
    const s = this.view.s
    // What its windows throw into the evening, and on the platform's top.
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.translate(this.X(SALOON.x + off), this.Y(SALOON.y))
    ctx.scale(1, 0.2)
    const reach = SALOON.r * s
    const spill = ctx.createRadialGradient(0, 0, 0, 0, 0, reach)
    spill.addColorStop(0, css(pal.window, 0.34))
    spill.addColorStop(0.6, css(pal.window, 0.16))
    spill.addColorStop(1, css(pal.window, 0))
    ctx.fillStyle = spill
    ctx.fillRect(-reach, -reach, reach * 2, reach * 2)
    ctx.restore()
    this.halo(this.X(HEADLAMP.x + off), this.Y(HEADLAMP.y), 46 * s, pal.lamp, 0.55)
    // The headlamp's beam, lying along the platform ahead of it.
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.translate(this.X(HEADLAMP.x + off), this.Y(PLATFORM - 6))
    ctx.scale(1, 0.09)
    const beam = ctx.createRadialGradient(0, 0, 0, 0, 0, 190 * s)
    beam.addColorStop(0, css(pal.lamp, 0.4))
    beam.addColorStop(1, css(pal.lamp, 0))
    ctx.fillStyle = beam
    ctx.fillRect(-190 * s, -190 * s, 190 * s, 380 * s)
    ctx.restore()
    // The saloon's light on the platform's top.
    const cx = this.X(SALOON.x + off)
    const half = 420 * s
    const lg = ctx.createLinearGradient(cx - half, 0, cx + half, 0)
    lg.addColorStop(0, css(pal.lamp, 0))
    lg.addColorStop(0.5, css(pal.lamp, 0.3))
    lg.addColorStop(1, css(pal.lamp, 0))
    ctx.fillStyle = lg
    ctx.fillRect(cx - half, this.Y(PLATFORM - 9), half * 2, 9 * s)
  }

  /** A soft round light, added to what is under it. */
  private halo(x: number, y: number, radius: number, color: Rgb, a: number) {
    const ctx = this.to
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
    g.addColorStop(0, css(color, a))
    g.addColorStop(0.3, css(color, a * 0.42))
    g.addColorStop(1, css(color, 0))
    ctx.fillStyle = g
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    ctx.restore()
  }

  /** The lights that never change: the tube under the roof, the drinks machine's cold glow. */
  private paintFixedLights() {
    const { pal } = this
    const s = this.view.s
    this.halo(this.X(TUBE.x), this.Y(TUBE.y), 150 * s, pal.lamp, 0.42)
    this.halo(this.X(MACHINE.x), this.Y(MACHINE.y), 92 * s, pal.cold, 0.47)
  }

  /** The lamp's light at its full: its halo, the cone it throws to the platform, the bulb. */
  private lampSheet(): Baked['lamp'] {
    const { pal } = this
    const s = this.view.s
    const lx = this.X(LAMP.x)
    const ly = this.Y(LAMP.y)
    const foot = this.Y(PLATFORM - 4)
    const reach = 190 * s
    const x0 = Math.floor(lx - reach)
    const y0 = Math.floor(ly - reach)
    const [c, x] = canvas(reach * 2 + 2, Math.max(reach * 2, foot - y0) + 2)
    x.translate(-x0, -y0)
    this.to = x
    this.halo(lx, ly, reach, pal.lamp, 0.5)
    const cone = x.createLinearGradient(0, ly, 0, foot)
    cone.addColorStop(0, css(pal.lamp, 0.2))
    cone.addColorStop(1, css(pal.lamp, 0.03))
    x.fillStyle = cone
    x.beginPath()
    x.moveTo(lx - 9 * s, ly)
    x.lineTo(lx + 9 * s, ly)
    x.lineTo(lx + 118 * s, foot)
    x.lineTo(lx - 118 * s, foot)
    x.closePath()
    x.fill()
    this.halo(lx, ly + s, 40 * s, mix(pal.lamp, WHITE, 0.5), 0.9)
    this.to = this.ctx
    return { c, x: x0, y: y0 }
  }

  /** The lamp, which breathes and now and then stutters, and its moths. */
  private paintLamp(m: number, still: boolean, k: Baked) {
    const { ctx, pal } = this
    const s = this.view.s
    const turn = Math.floor(m / 47)
    const since = m - turn * 47 - hash(turn) * 40
    const stutter =
      !still && since > 0 && since < 0.34 ? (Math.floor(since * 22) % 2 ? 0.45 : 1) : 1
    const lamp = (0.94 + 0.06 * Math.sin(m * 1.3)) * stutter
    ctx.globalCompositeOperation = 'screen'
    ctx.globalAlpha = lamp
    ctx.drawImage(k.lamp.c, k.lamp.x, k.lamp.y)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    // Moths, each on its own crooked round of the bulb.
    const lx = this.X(LAMP.x)
    const ly = this.Y(LAMP.y)
    for (let i = 0; i < 5; i++) {
      const p = i * 2.4
      const mx = Math.cos(m * (1.9 + i * 0.37) + p) * 20 + Math.cos(m * 4.3 + p * 2) * 6
      const my = Math.sin(m * (2.3 + i * 0.29) + p) * 12 + Math.sin(m * 5.1 + p) * 4 + 10
      const near = 1 - clamp(Math.hypot(mx, my - 10) / 34)
      ctx.fillStyle = css(mix(pal.lamp, WHITE, 0.6), (0.45 + 0.5 * near) * lamp)
      ctx.beginPath()
      ctx.arc(lx + mx * s, ly + my * s, Math.max(0.7, 1.15 * s), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /** Shiro's heron, waiting at the platform's end: pale against the fields. */
  private paintHeron(t: number, still: boolean) {
    const { ctx, pal } = this
    const s = (HERON.h / HERON_HEIGHT) * this.view.s
    const fx = this.X(HERON.x)
    const fy = this.Y(HERON.y)
    // It is drawn turned round (it looks down the line, to the left), so its right is our left.
    this.actor.setBounds({ left: -(this.W - fx) / s, right: fx / s, top: fy / s })
    const pose = this.actor.at(t, still)
    this.actor.events.length = 0
    const bird = drawHeron(pose, { wobble: 0.45 })
    const [grey, wing, black] = pal.heron as [Rgb, Rgb, Rgb]
    const tones: Partial<Record<keyof Heron, Rgb>> = {
      farWing: mix(grey, black, 0.35),
      farLeg: mix(black, pal.sky[3]!, 0.3),
      base: grey,
      wing,
      accents: black,
      nearLeg: mix(black, pal.sky[3]!, 0.45),
      eye: pal.lamp,
    }
    ctx.save()
    ctx.translate(fx - pose.x * s, fy - pose.y * s)
    ctx.scale(-s * pose.k * pose.flip, s * pose.k)
    for (const layer of BIRD_LAYERS) {
      const tone = tones[layer]
      if (!tone) continue
      ctx.fillStyle = css(tone)
      ctx.beginPath()
      for (const poly of bird[layer]) {
        poly.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
        ctx.closePath()
      }
      ctx.fill()
    }
    ctx.restore()
  }

  // ---------------------------------------------------------------- the grass
  private paintFlies(t: number, m: number, still: boolean) {
    const { ctx, pal, W } = this
    const s = this.view.s
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (let i = 0; i < this.flies.length; i++) {
      const f = this.flies[i]!
      // A few glow by themselves, in turn; the others wait for the writing.
      let glow = 0
      if (i % 9 === 0) {
        const own = (m * 0.05 + f.phase) % 1
        glow = Math.sin(clamp(own * 2.2) * Math.PI) ** 2
      }
      if (!still) {
        const u = (t - f.woke) / f.life
        if (u >= 0 && u < 1) glow = Math.max(glow, Math.min(1, u * 9) * (1 - u) ** 0.7)
      }
      if (glow <= 0.01) continue
      // It wanders, and its light pulses the way a firefly's does.
      const x = this.X(
        f.x + Math.sin(m * 0.31 + f.phase) * 26 + Math.sin(m * 0.83 + f.phase * 3) * 8,
      )
      const y = this.Y(f.y + Math.sin(m * 0.47 + f.phase * 2) * 12)
      if (x < -30 || x > W + 30) continue
      const pulse = glow * (0.55 + 0.45 * Math.sin(m * 2.6 + f.phase * 5) ** 2)
      const r = 9 * s
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, css(pal.fly, 0.9 * pulse))
      g.addColorStop(0.25, css(pal.fly, 0.32 * pulse))
      g.addColorStop(1, css(pal.fly, 0))
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    ctx.restore()
  }

  /** How far the grass at `x` leans just now, as a slope: the breeze, and any gust passing. */
  private lean(x: number, row: number, t: number, m: number): number {
    let a =
      0.02 * Math.sin(m * 0.62 + x / 430 + row * 0.9) +
      0.011 * Math.sin(m * 1.7 + x / 140 + row * 2.1)
    for (const g of this.gusts) {
      // A gust comes in from the right and runs down the line; the near rows bend most.
      const front = ART.w + GUST_WIDTH - (t - g.t0) * GUST_SPEED + row * 40
      const d = (x - front) / GUST_WIDTH
      a += g.power * 0.085 * Math.exp(-d * d) * (0.75 + row * 0.1)
    }
    return a
  }

  private paintGrass(t: number, m: number, k: Baked, still: boolean) {
    const { ctx, W } = this
    const { s, x: left } = this.view
    const margin = Math.ceil(GRASS_MARGIN * s)
    // Pieces of a row, each sheared about the row's feet; a hair of overlap hides the joins.
    const piece = Math.max(24, Math.round(GRASS_PIECE * s))
    if (!still)
      this.gusts = this.gusts.filter((g) => (t - g.t0) * GUST_SPEED < ART.w + GUST_WIDTH * 5)
    k.grass.forEach((row, i) => {
      for (let x0 = -margin; x0 < W + margin; x0 += piece) {
        const lean = still ? 0 : this.lean(left + (x0 + piece / 2) / s, i, t, m)
        ctx.setTransform(1, 0, lean, 1, -lean * row.feet, 0)
        ctx.drawImage(
          row.c,
          x0 + margin,
          0,
          piece + 2,
          row.c.height,
          x0,
          row.y,
          piece + 2,
          row.c.height,
        )
      }
    })
    ctx.setTransform(1, 0, 0, 1, 0, 0)
  }

  // ---------------------------------------------------------------- the writing
  /** A sentence's end: a gust runs through the grass, and often the tower flickers. */
  ripple(t: number) {
    this.actor.typed(t)
    if (this.gusts.length < 3) this.gusts.push({ t0: t, power: 1 })
    if (t - this.lastFlash > 5 && this.rand() < 0.6) this.flash(t, 0.7 + this.rand() * 0.3)
  }

  /** A key: a firefly wakes somewhere on the screen. */
  typed(t: number, _key?: string) {
    this.actor.typed(t)
    if (t - this.lastWake < 0.22) return
    this.lastWake = t
    const left = this.view.x
    const right = left + this.W / this.view.s
    const asleep = this.flies.filter((f) => t - f.woke > f.life && f.x > left && f.x < right)
    const f = asleep[Math.floor(this.rand() * asleep.length)]
    if (!f) return
    f.woke = t
    f.life = 5 + this.rand() * 6
  }

  /** A goal or a sprint's end: the heron takes a turn of the sky, stars fall, every firefly wakes. */
  celebrate(t: number) {
    this.actor.celebrate(t)
    for (let i = 0; i < 7; i++) this.fall(t, 0.4 + i * 1.1 + this.rand() * 0.8)
    for (const f of this.flies) {
      f.woke = t + this.rand() * 2.5
      f.life = 9 + this.rand() * 8
    }
    this.flash(t + 0.2, 1)
  }
}
