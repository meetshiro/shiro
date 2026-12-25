import { FLY_DOWN, FLY_UP, LAYERS, blend, drawHeron, type Poly } from './heronRig'
import {
  COMPARTMENT,
  LANDS,
  LAND_W,
  MIDNIGHT_TRAIN,
  TRAIN_CRUISE,
  TRAIN_STANDING,
  TUNNEL_EVERY,
  WINDOW,
  heronAt,
  kmOf,
  placeCompartment,
  trainSpeed,
  tunnelAt,
  type TrainScene,
} from './midnightTrain'
import { rng } from './afterHours'
import type { PaintOptions } from './pond'

// The Midnight train nook's painter (docs/focus/README.md). The window's view is drawn first, the
// compartment over it, so the illustration's own edges frame the view. What takes work to compose
// (the compartment under the hour's light, recoloured layers, the town, the platform) is baked when
// the size changes; a frame only moves it. The train runs on the writing: heat is speed, the end of
// a sentence is a rail joint that jolts the compartment and rattles the spoon, a goal sends the
// heron past the window and blows the whistle. Every ten minutes the train goes through a tunnel.

export type TrainEvent = 'clink' | 'whistle' | 'tunnel'

const pictures = new Map<string, Promise<ImageBitmap | null>>()

/** A picture that ships in the app, decoded once and kept for the session. */
function picture(url: string): Promise<ImageBitmap | null> {
  let p = pictures.get(url)
  if (!p) {
    p = (async () => {
      const res = await fetch(url)
      if (!res.ok) return null
      return await createImageBitmap(await res.blob())
    })().catch(() => null)
    // A failure is forgotten, so the next showing tries again.
    void p.then((b) => {
      if (!b) pictures.delete(url)
    })
    pictures.set(url, p)
  }
  return p
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return [c, c.getContext('2d')!]
}

function mod(v: number, m: number) {
  return ((v % m) + m) % m
}

interface Baked {
  /** The window's view, one tile of it wide, in pixels. */
  tile: number
  sky: HTMLCanvasElement
  layers: { c: HTMLCanvasElement; y: number; speed: number; index: number }[]
  compartment: HTMLCanvasElement
  lamp: HTMLCanvasElement
  glass: HTMLCanvasElement
  town: HTMLCanvasElement | null
  windows: { x: number; y: number; w: number; h: number; at: number; c: string }[]
  station: HTMLCanvasElement | null
}

interface Pics {
  compartment: ImageBitmap
  sky: ImageBitmap
  layers: (ImageBitmap | null)[]
}

// The page takes the window's left: what the platform has to show stands right of the middle.
const STATION_LAMPS = [800, 1520]
const CLOCK = { x: 1790, y: 214, r: 50 }
/** How far up the glass the compartment's reflection sits, in the illustration's pixels. */
const REFLECTION_LIFT = 330
const SIGN = { x: 1060, y: 150, w: 200, h: 56 }

export class MidnightTrainPainter {
  private ctx: CanvasRenderingContext2D
  private scene: TrainScene
  private W = 0
  private H = 0
  private bleed = 0
  private place = { s: 1, x: 0, y: 0 }
  private pics: Pics | null = null
  private baked: Baked | null = null
  private heatV = 0
  private heatAt = -1e9
  private jolt = -1e9
  private flyFrom = -1e9
  private lastT = 0
  private speed = TRAIN_CRUISE
  private dist = 7
  private lastTunnel = -1
  /** The tunnel a standing train did not go through. */
  private skipped = -1
  private glints: { x: number; y: number; c: string }[] = []
  /** How fast the train is going now, weight and all: the rails follow it. */
  get speedNow() {
    return this.speed
  }
  /** Resolves when the pictures are in and the scene can be drawn. */
  ready: Promise<void>
  onEvent: ((e: TrainEvent) => void) | null = null

  constructor(
    private el: HTMLCanvasElement,
    id: string,
    /** The installed nook's files, by name (midnightTrain.ts): none of them ship with the app. */
    files: Record<string, string> = {},
  ) {
    this.ctx = el.getContext('2d')!
    this.scene = MIDNIGHT_TRAIN.find((s) => s.id === id) ?? MIDNIGHT_TRAIN[0]!
    const land = LANDS[this.scene.land]
    const pic = (name: string) => (files[name] ? picture(files[name]) : Promise.resolve(null))
    this.ready = Promise.all([
      pic(COMPARTMENT.file),
      pic(land.sky),
      Promise.all(land.layers.map((l) => pic(l.file))),
    ]).then(([compartment, sky, layers]) => {
      if (!compartment || !sky) return
      this.pics = { compartment, sky, layers }
      this.bake()
    })
  }

  resize(scale: number) {
    const r = this.el.getBoundingClientRect()
    this.el.width = this.W = Math.max(2, Math.round(r.width * scale))
    this.el.height = this.H = Math.max(2, Math.round(r.height * scale))
    this.bake()
  }

  private bake() {
    const { W, H, pics, scene } = this
    if (!W || !pics) return
    // The compartment sways, as it did in the game: a little more than the screen is drawn.
    this.bleed = Math.ceil(Math.max(W, H) * 0.008)
    const place = (this.place = placeCompartment(W, H, this.bleed))
    const tile = Math.max(32, Math.round(Math.min(1600, WINDOW.w * 1.06 * place.s)))
    const land = LANDS[scene.land]
    const u = tile / LAND_W

    const [sky, sx] = canvas(tile, tile / 2)
    sx.drawImage(pics.sky, 0, 0, sky.width, sky.height)
    for (const w of scene.wash ?? []) {
      sx.save()
      sx.globalCompositeOperation = w.op
      sx.globalAlpha = w.a ?? 1
      sx.fillStyle = w.colour
      sx.fillRect(0, 0, sky.width, sky.height)
      sx.restore()
    }
    if (scene.overcast) {
      const g = sx.createLinearGradient(0, 0, 0, sky.height)
      scene.overcast.forEach((c, i) => g.addColorStop(i / (scene.overcast!.length - 1), c))
      sx.fillStyle = g
      sx.fillRect(0, 0, sky.width, sky.height)
    }

    const layers: Baked['layers'] = []
    land.layers.forEach((l, i) => {
      const pic = pics.layers[i]
      if (!pic || scene.omit?.includes(i)) return
      const h = (pic.height / pic.width) * tile
      const [c, x] = canvas(tile, h)
      x.drawImage(pic, 0, 0, c.width, c.height)
      const colour = scene.colours?.[i]
      if (colour) {
        x.save()
        x.globalCompositeOperation = 'source-atop'
        x.globalAlpha = scene.strength ?? 1
        x.fillStyle = colour
        x.fillRect(0, 0, c.width, c.height)
        x.restore()
      }
      if (scene.snowcaps?.includes(i)) this.snowcap(c, x, pic, Math.max(1, 5 * u))
      layers.push({ c, y: l.top * u, speed: l.speed * u, index: i })
    })

    const [compartment, cx] = canvas(W + 2 * this.bleed, H + 2 * this.bleed)
    cx.imageSmoothingQuality = 'high'
    const paint = () =>
      cx.drawImage(
        pics.compartment,
        place.x + this.bleed,
        place.y + this.bleed,
        COMPARTMENT.w * place.s,
        COMPARTMENT.h * place.s,
      )
    paint()
    cx.globalCompositeOperation = 'multiply'
    cx.fillStyle = scene.grade
    cx.fillRect(0, 0, compartment.width, compartment.height)
    const shade = cx.createRadialGradient(
      compartment.width * 0.62,
      compartment.height * 0.5,
      compartment.height * 0.3,
      compartment.width * 0.62,
      compartment.height * 0.5,
      compartment.width * 0.75,
    )
    shade.addColorStop(0, '#ffffff')
    shade.addColorStop(1, '#6d6578')
    cx.fillStyle = shade
    cx.fillRect(0, 0, compartment.width, compartment.height)
    // Multiplying filled the window too: the picture's own shape takes it back out.
    cx.globalCompositeOperation = 'destination-in'
    paint()

    // The reading lamp's pool of light, on its own small layer so it can flicker.
    const [lamp, lx] = canvas(compartment.width / 6, compartment.height / 6)
    const at = (v: number, o: number) => (v * place.s + o + this.bleed) / 6
    const pool = lx.createRadialGradient(
      at(1230, place.x),
      at(1210, place.y),
      0,
      at(1230, place.x),
      at(1210, place.y),
      (900 * place.s) / 6,
    )
    pool.addColorStop(0, 'rgba(255,178,104,0.95)')
    pool.addColorStop(0.45, 'rgba(255,160,90,0.42)')
    pool.addColorStop(1, 'rgba(255,160,90,0)')
    lx.fillStyle = pool
    lx.fillRect(0, 0, lamp.width, lamp.height)
    lx.globalCompositeOperation = 'destination-in'
    lx.drawImage(
      pics.compartment,
      at(0, place.x),
      at(0, place.y),
      (COMPARTMENT.w * place.s) / 6,
      (COMPARTMENT.h * place.s) / 6,
    )

    this.baked = {
      tile,
      sky,
      layers,
      compartment,
      lamp,
      glass: this.glass(tile),
      ...(scene.town === undefined ? { town: null, windows: [] } : this.town(tile, u)),
      station: scene.station ? this.platform(tile, u) : null,
    }
  }

  /** White along a layer's top edge: the layer in white, less itself moved down a little. */
  private snowcap(c: HTMLCanvasElement, x: CanvasRenderingContext2D, pic: ImageBitmap, d: number) {
    const [cap, k] = canvas(c.width, c.height)
    k.drawImage(pic, 0, 0, c.width, c.height)
    k.globalCompositeOperation = 'source-in'
    k.fillStyle = '#e9f0f7'
    k.fillRect(0, 0, c.width, c.height)
    k.globalCompositeOperation = 'destination-out'
    k.drawImage(pic, 0, d, c.width, c.height)
    x.drawImage(cap, 0, 0)
  }

  /** What is on the glass itself: its dark edge, then the scene's frost or beads of rain. */
  private glass(tile: number): HTMLCanvasElement {
    const { scene } = this
    const h = tile / 2
    const [c, x] = canvas(tile, h)
    const edge = x.createRadialGradient(tile / 2, h / 2, h * 0.5, tile / 2, h / 2, tile * 0.56)
    edge.addColorStop(0, 'rgba(8,5,14,0)')
    edge.addColorStop(1, 'rgba(8,5,14,0.46)')
    x.fillStyle = edge
    x.fillRect(0, 0, tile, h)
    const r = rng(35)
    if (scene.weather === 'rain') {
      for (let i = 0; i < 260; i++) {
        const size = (0.5 + r() * r() * 2.6) * (tile / 1200)
        x.fillStyle = `rgba(205,220,245,${0.08 + r() * 0.22})`
        x.beginPath()
        x.arc(r() * tile, r() * h, size, 0, 7)
        x.fill()
      }
    }
    if (scene.weather === 'snow') {
      for (const [fx, fy] of [
        [0.02, 0.05],
        [0.98, 0.05],
        [0.02, 0.95],
        [0.98, 0.95],
      ] as const) {
        const g = x.createRadialGradient(fx * tile, fy * h, 0, fx * tile, fy * h, h * 0.3)
        g.addColorStop(0, 'rgba(226,237,248,0.42)')
        g.addColorStop(0.45, 'rgba(226,237,248,0.14)')
        g.addColorStop(1, 'rgba(226,237,248,0)')
        x.fillStyle = g
        x.fillRect(0, 0, tile, h)
      }
    }
    return c
  }

  /** The town: a strip of roofs that wraps, and every window it has, each lit at its own share. */
  private town(tile: number, u: number): Pick<Baked, 'town' | 'windows'> {
    const [c, x] = canvas(tile, tile / 2)
    const r = rng(1935)
    const windows: Baked['windows'] = []
    const warm = ['#ffd98a', '#ffc46b', '#ffe9b8', '#f7ad5e']
    x.scale(u, u)
    let at = 0
    while (at < LAND_W) {
      const w = Math.min(LAND_W - at, 56 + r() * 110)
      const h = 70 + r() * r() * 210
      const top = 660 - h
      x.fillStyle = ['#150a26', '#1a0d2e', '#120820'][Math.floor(r() * 3)]!
      x.fillRect(at, top, w, h + 60)
      // A pitched roof on some, a chimney on others, one spire in the town.
      if (r() < 0.45) {
        x.beginPath()
        x.moveTo(at - 3, top)
        x.lineTo(at + w / 2, top - 12 - r() * 26)
        x.lineTo(at + w + 3, top)
        x.fill()
      } else if (r() < 0.5) x.fillRect(at + w * 0.7, top - 16, 9, 16)
      if (at > 1000 && at < 1160) {
        x.beginPath()
        x.moveTo(at + w / 2 - 12, top)
        x.lineTo(at + w / 2, top - 96)
        x.lineTo(at + w / 2 + 12, top)
        x.fill()
      }
      for (let wy = top + 12; wy < 640; wy += 20)
        for (let wx = at + 9; wx < at + w - 12; wx += 16)
          if (r() < 0.62)
            windows.push({
              x: wx * u,
              y: wy * u,
              w: 7 * u,
              h: 10 * u,
              at: r(),
              c: warm[Math.floor(r() * warm.length)]!,
            })
      at += w
    }
    return { town: c, windows }
  }

  /** The platform, in land units, seen from a stopped train: all that stays still. */
  private platform(tile: number, u: number): HTMLCanvasElement {
    const [c, x] = canvas(tile, tile / 2)
    x.scale(u, u)
    // The lamps' light on the platform.
    for (const lx of STATION_LAMPS) {
      const g = x.createLinearGradient(0, 170, 0, 770)
      g.addColorStop(0, 'rgba(255,214,150,0.15)')
      g.addColorStop(1, 'rgba(255,214,150,0.03)')
      x.fillStyle = g
      x.beginPath()
      x.moveTo(lx - 26, 170)
      x.lineTo(lx + 26, 170)
      x.lineTo(lx + 240, 780)
      x.lineTo(lx - 240, 780)
      x.fill()
    }
    // The platform and its yellow line.
    x.fillStyle = '#1b1029'
    x.fillRect(0, 770, LAND_W, 230)
    x.fillStyle = '#7f6a3f'
    x.fillRect(0, 782, LAND_W, 7)
    x.fillStyle = '#120a1e'
    x.fillRect(0, 900, LAND_W, 100)
    for (const lx of STATION_LAMPS) {
      const g = x.createRadialGradient(lx, 800, 0, lx, 800, 300)
      g.addColorStop(0, 'rgba(255,205,140,0.3)')
      g.addColorStop(1, 'rgba(255,205,140,0)')
      x.fillStyle = g
      x.fillRect(lx - 300, 770, 600, 130)
    }
    // The canopy and its posts.
    x.fillStyle = '#100818'
    x.fillRect(0, 0, LAND_W, 92)
    x.fillStyle = '#1a0f2a'
    x.fillRect(0, 92, LAND_W, 14)
    for (const px of [320, 1160, 1920]) {
      x.fillStyle = '#150b22'
      x.fillRect(px - 11, 100, 22, 672)
      x.beginPath()
      x.moveTo(px - 11, 180)
      x.lineTo(px - 90, 106)
      x.lineTo(px + 90, 106)
      x.lineTo(px + 11, 180)
      x.fill()
    }
    // The lamps on their cords.
    for (const lx of STATION_LAMPS) {
      x.fillStyle = '#0c0614'
      x.fillRect(lx - 2, 100, 4, 44)
      x.beginPath()
      x.moveTo(lx - 12, 142)
      x.lineTo(lx + 12, 142)
      x.lineTo(lx + 32, 170)
      x.lineTo(lx - 32, 170)
      x.fill()
      x.fillStyle = '#ffe2ae'
      x.fillRect(lx - 16, 170, 32, 5)
    }
    // A bench and someone's suitcase, nobody with it.
    x.fillStyle = '#0d0716'
    x.fillRect(1230, 690, 220, 12)
    x.fillRect(1230, 656, 220, 10)
    x.fillRect(1250, 656, 10, 116)
    x.fillRect(1420, 656, 10, 116)
    x.fillStyle = '#3f2433'
    x.fillRect(1490, 716, 92, 58)
    x.fillStyle = '#0d0716'
    x.fillRect(1524, 704, 24, 12)
    x.fillRect(1508, 716, 6, 58)
    x.fillRect(1558, 716, 6, 58)
    // The sign's cords and the clock's arm.
    x.fillStyle = '#0c0614'
    x.fillRect(SIGN.x + 26, 100, 4, SIGN.y - 100)
    x.fillRect(SIGN.x + SIGN.w - 30, 100, 4, SIGN.y - 100)
    x.fillRect(CLOCK.x - 2, 100, 5, CLOCK.y - CLOCK.r - 100)
    x.fillStyle = '#d6cfba'
    x.fillRect(SIGN.x, SIGN.y, SIGN.w, SIGN.h)
    x.fillStyle = '#10081a'
    x.fillRect(SIGN.x + 5, SIGN.y + 5, SIGN.w - 10, 2)
    x.fillRect(SIGN.x + 5, SIGN.y + SIGN.h - 7, SIGN.w - 10, 2)
    x.fillStyle = '#0c0614'
    x.beginPath()
    x.arc(CLOCK.x, CLOCK.y, CLOCK.r + 6, 0, 7)
    x.fill()
    x.fillStyle = '#e9e2cd'
    x.beginPath()
    x.arc(CLOCK.x, CLOCK.y, CLOCK.r, 0, 7)
    x.fill()
    x.fillStyle = '#26183a'
    for (let h = 0; h < 12; h++) {
      const a = (h / 12) * Math.PI * 2
      x.beginPath()
      x.arc(
        CLOCK.x + Math.sin(a) * (CLOCK.r - 8),
        CLOCK.y - Math.cos(a) * (CLOCK.r - 8),
        h % 3 ? 1.6 : 3,
        0,
        7,
      )
      x.fill()
    }
    return c
  }

  private heat(t: number) {
    return this.heatV * Math.exp(-Math.max(0, t - this.heatAt) / 5)
  }

  frame(t: number, o: PaintOptions) {
    const { W, H, ctx, baked, scene } = this
    if (!W) return
    if (!baked) {
      // The pictures are on their way: the dark of the compartment holds their place.
      ctx.fillStyle = '#17121f'
      ctx.fillRect(0, 0, W, H)
      return
    }
    const tt = o.still ? 30 : t
    const dt = Math.min(0.25, Math.max(0, t - this.lastT))
    this.lastT = t
    // The train: it answers the writer with the weight of a train.
    if (!scene.station) {
      const want = trainSpeed(this.heat(t), o.train?.speed, o.train?.follows)
      const tau = want > this.speed ? 2.5 : 7
      this.speed += (want - this.speed) * (1 - Math.exp(-dt / tau))
      if (want < TRAIN_STANDING && this.speed < 0.005) this.speed = 0
      if (!o.still) this.dist += this.speed * dt
    }
    const v = o.still ? 0 : scene.station ? 0.04 : this.speed
    // A train standing when a tunnel comes round stays out of that one.
    let tunnel = o.still || scene.station ? -1 : tunnelAt(t)
    const round = Math.floor(t / TUNNEL_EVERY)
    if (tunnel >= 0 && this.lastTunnel < 0 && this.speed < TRAIN_STANDING) this.skipped = round
    if (round === this.skipped) tunnel = -1
    if (tunnel >= 0 && this.lastTunnel < 0) this.onEvent?.('tunnel')
    this.lastTunnel = tunnel

    // The sway and the rail joints.
    const since = t - this.jolt
    // With the sway off the compartment holds still; the view goes on moving behind it.
    const held = o.still || o.train?.sway === false
    const kick = held || since > 1 ? 0 : Math.exp(-since * 5) * Math.sin(since * 34)
    const dx = held ? 0 : Math.sin(tt * 1.3) * W * 0.003 * Math.min(1, v * 1.4)
    const dy =
      (held ? 0 : Math.sin(tt * 7.3) * H * 0.0009 * Math.min(1, v * 1.5)) + kick * H * 0.003
    const s = this.place.s
    const rx = this.place.x + WINDOW.x * s + dx
    const ry = this.place.y + WINDOW.y * s + dy
    const rw = WINDOW.w * s
    const rh = WINDOW.h * s
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#0d0a12'
    ctx.fillRect(0, 0, W, H)

    // The view, cut to the window.
    ctx.save()
    ctx.beginPath()
    ctx.rect(rx - 2, ry - 2, rw + 4, rh + 4)
    ctx.clip()
    const k = (rw * 1.06) / baked.tile
    ctx.translate(rx - rw * 0.03, ry + (rh - (rw * 1.06) / 2) / 2)
    ctx.scale(k, k)
    this.view(baked, tt, v, tunnel, t, o)
    ctx.restore()

    // The glass shows the compartment back, more in the dark of a tunnel.
    const reflect = scene.reflection + (tunnel >= 0 ? 0.42 * tunnelDark(tunnel) : 0)
    const bx = -this.bleed + dx
    const by = -this.bleed + dy
    if (reflect > 0.01) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(rx - 2, ry - 2, rw + 4, rh + 4)
      ctx.clip()
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = reflect
      // Raised, or the mirrored picture's own window would fall on the glass: the table shows instead.
      ctx.translate(rx * 2 + rw, -REFLECTION_LIFT * s)
      ctx.scale(-1, 1)
      ctx.drawImage(baked.compartment, bx, by)
      ctx.restore()
    }

    ctx.drawImage(baked.compartment, bx, by)
    // The lamp dips on a rail joint, and breathes a little with the current.
    if (scene.lamp > 0.01) {
      const dip = o.still
        ? 0
        : (since < 0.5 ? 0.3 * (1 - since / 0.5) : 0) - 0.04 * Math.sin(tt * 2.1)
      ctx.save()
      // Overlay, so the pool warms the drawing without washing its lines out.
      ctx.globalCompositeOperation = 'overlay'
      ctx.globalAlpha = Math.max(0, scene.lamp * (1 - dip))
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(baked.lamp, bx, by, baked.compartment.width, baked.compartment.height)
      ctx.restore()
    }
    this.steam(tt, dx, dy, o.still)
    // At the station the sign on the platform says it.
    if (!scene.station) this.plate(o.words ?? 0, dx, dy)
  }

  /** The window's view, in pixels of the land's tile. */
  private view(b: Baked, t: number, v: number, tunnel: number, now: number, o: PaintOptions) {
    const { ctx, scene } = this
    const tile = b.tile
    const h = tile / 2
    const u = tile / LAND_W
    ctx.drawImage(b.sky, 0, 0)
    if (scene.stars && !o.still) {
      const r = rng(7)
      ctx.fillStyle = '#f4e4ff'
      for (let i = 0; i < 26; i++) {
        const x = r() * tile
        const y = (0.1 + r() * 0.2) * h
        const phase = r() * 6.28
        ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * (0.5 + r()) + phase))
        ctx.fillRect(x, y, Math.max(1, 2 * u), Math.max(1, 2 * u))
      }
      ctx.globalAlpha = 1
    }
    for (const l of b.layers) {
      if (b.town && l.index === scene.town) this.townAt(b, u, o)
      const off = mod(-this.dist * l.speed, tile)
      ctx.drawImage(l.c, off - tile, l.y)
      ctx.drawImage(l.c, off, l.y)
    }
    if (b.town) this.waterGlints(u, t)
    if (b.station) this.stationNow(b, u, t, o)
    const fly = heronAt(now - this.flyFrom)
    if (fly >= 0) this.heron(fly, tile, u, now)
    if (scene.weather === 'rain') this.rain(tile, h, t, v)
    if (scene.weather === 'snow') this.snow(tile, h, t, v)
    if (tunnel >= 0) this.tunnel(tile, h, t, tunnel)
    ctx.drawImage(b.glass, 0, 0)
  }

  private townAt(b: Baked, u: number, o: PaintOptions) {
    const { ctx } = this
    const speed = 110 * u
    const off = mod(-this.dist * speed, b.tile)
    ctx.drawImage(b.town!, off - b.tile, 0)
    ctx.drawImage(b.town!, off, 0)
    // A town is never quite dark; the day's words light the rest of it.
    const lit = 0.22 + 0.78 * Math.max(0, Math.min(1, o.lit ?? 0.3))
    for (const w of b.windows) {
      if (w.at > lit) continue
      ctx.fillStyle = w.c
      const x = mod(w.x + off, b.tile)
      ctx.fillRect(x, w.y, w.w, w.h)
    }
    // The nearest of them shake in the water, under the grass.
    this.glints = b.windows
      .filter((w, i) => i % 6 === 0 && w.at <= lit)
      .map((w) => ({ x: mod(w.x + off, b.tile), c: w.c, y: w.y }))
  }

  private waterGlints(u: number, t: number) {
    const { ctx } = this
    ctx.save()
    ctx.globalAlpha = 0.34
    this.glints.forEach((g, i) => {
      ctx.fillStyle = g.c
      const shake = Math.sin(t * 3 + i * 1.9) * 3 * u
      ctx.fillRect(g.x + shake, (930 + ((g.y / u) % 50)) * u, 7 * u, (8 + (i % 14)) * u)
    })
    ctx.restore()
  }

  private stationNow(b: Baked, u: number, t: number, o: PaintOptions) {
    const { ctx } = this
    ctx.drawImage(b.station!, 0, 0)
    const hum = o.still ? 1 : 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 0.7)
    // Halos, and the moths that come to them.
    ctx.save()
    ctx.scale(u, u)
    ctx.globalCompositeOperation = 'screen'
    for (const lx of STATION_LAMPS) {
      const g = ctx.createRadialGradient(lx, 176, 0, lx, 176, 190)
      g.addColorStop(0, `rgba(255,219,160,${0.55 * hum})`)
      g.addColorStop(1, 'rgba(255,219,160,0)')
      ctx.fillStyle = g
      ctx.fillRect(lx - 190, 0, 380, 380)
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#ffeec9'
    for (let i = 0; i < 8; i++) {
      const lx = STATION_LAMPS[i % 2]!
      const a = t * (0.9 + i * 0.13) + i * 2.4
      ctx.fillRect(
        lx + Math.cos(a) * (46 + i * 7) + Math.sin(a * 2.3) * 12,
        196 + Math.sin(a * 1.4) * (20 + i * 3),
        3,
        3,
      )
    }
    // The clock keeps the writer's own time.
    const d = new Date()
    const min = d.getMinutes() + d.getSeconds() / 60
    const hand = (a: number, len: number, w: number) => {
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(CLOCK.x, CLOCK.y)
      ctx.lineTo(CLOCK.x + Math.sin(a) * len, CLOCK.y - Math.cos(a) * len)
      ctx.stroke()
    }
    ctx.strokeStyle = '#1d1130'
    ctx.lineCap = 'round'
    hand((((d.getHours() % 12) + min / 60) / 12) * Math.PI * 2, 26, 5)
    hand((min / 60) * Math.PI * 2, 39, 3)
    // The sign counts the day's kilometres.
    ctx.fillStyle = '#1d1130'
    ctx.font = `600 34px ui-monospace, Menlo, Consolas, monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${kmOf(o.words ?? 0)} km`, SIGN.x + SIGN.w / 2, SIGN.y + SIGN.h / 2 + 1)
    // The engine lets off steam now and then, along the platform.
    for (let i = 0; i < 6; i++) {
      const x = mod(i * 380 + t * (14 + i * 2), LAND_W + 500) - 250
      const y = 650 + Math.sin(t * 0.3 + i * 1.7) * 32
      const r = 150 + (i % 3) * 50
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, 'rgba(226,218,236,0.1)')
      g.addColorStop(1, 'rgba(226,218,236,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    ctx.restore()
  }

  private heron(fly: number, tile: number, u: number, t: number) {
    const { ctx, scene } = this
    const bird = drawHeron(blend(FLY_DOWN, FLY_UP, 0.5 + 0.5 * Math.sin(t * 6)))
    const size = 0.95 * u
    ctx.save()
    ctx.translate(-260 * u + (tile + 520 * u) * fly, (470 - 70 * Math.sin(fly * 3.14)) * u)
    ctx.scale(size, size)
    ctx.fillStyle = scene.ink
    for (const l of LAYERS) {
      if (l === 'eye') continue
      ctx.beginPath()
      for (const p of bird[l] as Poly[])
        p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.fill()
    }
    ctx.restore()
  }

  /** Drops run back along the glass, flatter the faster the train goes. */
  private rain(tile: number, h: number, t: number, v: number) {
    const { ctx } = this
    const r = rng(11)
    const k = tile / 1200
    const slant = 0.25 + v * 2.2
    ctx.strokeStyle = 'rgba(205,222,250,0.2)'
    ctx.lineWidth = Math.max(1, k)
    ctx.beginPath()
    for (let i = 0; i < 110; i++) {
      const x0 = r() * tile
      const y0 = r() * h
      const rate = (130 + r() * 170) * k
      const len = (12 + r() * 26) * k
      const y = mod(y0 + t * rate, h)
      const x = mod(x0 - y * slant, tile)
      ctx.moveTo(x, y)
      ctx.lineTo(x + len * slant * 0.8, y - len)
    }
    ctx.stroke()
  }

  /** Snow blown past by the train: the near flakes fast and large, the far ones slow and small. */
  private snow(tile: number, h: number, t: number, v: number) {
    const { ctx } = this
    const r = rng(23)
    const k = tile / 1200
    ctx.fillStyle = 'rgba(238,244,251,0.82)'
    ctx.beginPath()
    for (let i = 0; i < 170; i++) {
      const depth = 0.15 + r() * r() * 0.85
      const x0 = r() * tile
      const y0 = r() * h
      const wob = r() * 6.28
      const x = mod(x0 - this.dist * 700 * depth * k - t * 18 * depth * k, tile)
      const y = mod(y0 + t * 34 * depth * k + Math.sin(t * 0.8 + wob) * 8 * k, h)
      const size = (0.5 + depth * 2.2) * k
      ctx.moveTo(x + size, y)
      ctx.arc(x, y, size, 0, 7)
    }
    ctx.fill()
    // At speed the flakes smear into a little wind.
    if (v > 0.5) {
      ctx.fillStyle = `rgba(238,244,251,${(v - 0.5) * 0.08})`
      ctx.fillRect(0, 0, tile, h)
    }
  }

  private tunnel(tile: number, h: number, t: number, p: number) {
    const { ctx } = this
    const inFrom = Math.max(0, 1 - p / 0.06) * tile
    const inTo = Math.min(1, (1 - p) / 0.06) * tile
    ctx.fillStyle = '#07050c'
    ctx.fillRect(inFrom, 0, inTo - inFrom, h)
    ctx.save()
    ctx.beginPath()
    ctx.rect(inFrom, 0, inTo - inFrom, h)
    ctx.clip()
    // Lamps on the wall go by.
    for (let k = 0; k < 4; k++) {
      const x = mod(k * (tile / 3) - t * tile * 0.9, tile + tile / 3) - tile / 6
      // Each one a short streak, the way it looks from a moving train.
      const g = ctx.createLinearGradient(x - tile * 0.1, 0, x + tile * 0.1, 0)
      g.addColorStop(0, 'rgba(255,184,110,0)')
      g.addColorStop(0.75, 'rgba(255,196,128,0.75)')
      g.addColorStop(1, 'rgba(255,184,110,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - tile * 0.1, h * 0.28, tile * 0.2, h * 0.012)
    }
    ctx.restore()
  }

  /** A little steam off the tea. */
  private steam(t: number, dx: number, dy: number, still: boolean) {
    if (still) return
    const { ctx } = this
    const s = this.place.s
    const x = this.place.x + 1030 * s + dx
    const y = this.place.y + 1118 * s + dy
    ctx.save()
    const fade = ctx.createLinearGradient(0, y, 0, y - 150 * s)
    fade.addColorStop(0, 'rgba(240,236,232,0.07)')
    fade.addColorStop(1, 'rgba(240,236,232,0)')
    ctx.strokeStyle = fade
    ctx.lineCap = 'round'
    ctx.lineWidth = 15 * s
    for (let i = 0; i < 3; i++) {
      const a = t * 0.7 + i * 2.1
      const off = (i - 1) * 14 * s
      ctx.beginPath()
      ctx.moveTo(x + off, y)
      ctx.bezierCurveTo(
        x + off + Math.sin(a) * 22 * s,
        y - 50 * s,
        x + off - Math.sin(a * 1.3) * 26 * s,
        y - 95 * s,
        x + off + Math.sin(a * 0.8) * 16 * s,
        y - 140 * s,
      )
      ctx.stroke()
    }
    ctx.restore()
  }

  /** An enamel plate on the wall, like the berth's own: the day's words as kilometres. */
  private plate(words: number, dx: number, dy: number) {
    const { ctx, scene } = this
    const s = this.place.s
    const x = this.place.x + 1566 * s + dx
    const y = this.place.y + 1176 * s + dy
    const w = 98 * s
    const h = 34 * s
    ctx.save()
    ctx.fillStyle = '#c8c7bd'
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = '#26221f'
    ctx.font = `600 ${19 * s}px ui-monospace, Menlo, Consolas, monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${kmOf(words)} km`, x + w / 2, y + h / 2 + s)
    for (const [px, py] of [
      [x + 4 * s, y + 5 * s],
      [x + w - 4 * s, y + 5 * s],
      [x + 4 * s, y + h - 5 * s],
      [x + w - 4 * s, y + h - 5 * s],
    ] as const) {
      ctx.beginPath()
      ctx.arc(px, py, 1.6 * s, 0, 7)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = scene.grade
    ctx.fillRect(x, y, w, h)
    ctx.restore()
  }

  typed(t: number, _key?: string) {
    this.heatV = this.heat(t) + (1 - this.heat(t)) * 0.09
    this.heatAt = t
  }

  /** The end of a sentence: a rail joint under the compartment, and the spoon in the glass. */
  ripple(t: number) {
    this.typed(t)
    if (this.speed < TRAIN_STANDING) return
    this.jolt = t
    this.onEvent?.('clink')
  }

  celebrate(t: number) {
    this.flyFrom = t
    this.onEvent?.('whistle')
  }
}

/** How dark the tunnel has the window: the edges ease in and out. */
function tunnelDark(p: number) {
  return Math.min(1, p / 0.06, (1 - p) / 0.06)
}
