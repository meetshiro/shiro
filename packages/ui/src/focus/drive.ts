import type { PaintOptions } from './pond'
import type { DriveLand, DrivePalette, DriveScene, Driver, SkyHold } from './synthwave'
import { GOAL_SECONDS, TerminalActor } from './terminalActor'
import {
  MONO,
  TAU,
  clamp01,
  ctxOf,
  envelope,
  hex,
  mixc,
  rgb,
  rng,
  smooth,
  surface,
  type Rgb,
  type Surface,
} from './terminal'

// The Synthwave nook's painter: a drive through the night over a wire grid, toward one of seven
// destinations. The words are the distance. The typing's heat sets the speed; each key lights a
// tile beside the road; a sentence raises a neon gate ahead to pass through; a paragraph changes
// lanes and sends a shooting star over; mile markers count the day's words, billboards show the
// last word typed, and over the last tenth of the day's goal a city rises on the horizon. Reaching
// it flies over the skyline under fireworks of grid light, then the road opens again. Over a
// session the sky turns from dusk to night to dawn (or holds where the writer set it), the road is
// wet and mirrors it, and the whole frame goes through a VHS deck: bloom, colour bleed, tracking,
// a tape counter and a wobble at each sentence's end. Colours come from the scene's skies
// (synthwave.ts).

/** What the drive needs from the app besides the time: who drives, the sky, the day's words. */
export interface DriveOptions {
  driver: Driver
  hold: SkyHold
  /** Today's goal in words; 0 for none. */
  goal: number
  /** The writer's own words today. */
  today: number
  /** The HUD's and the signs' words, in the writer's language. */
  labels: { wpm: string; today: string; words: string; play: string }
}

/** Something on the road the sound answers. */
export type DriveEvent = 'gate' | 'milestone'

interface Sky {
  sky: [Rgb, Rgb, Rgb]
  sun: [Rgb, Rgb]
  grid: Rgb
  hot: Rgb
  ground: Rgb
  accent: Rgb
  tail: Rgb
}
const toSky = (p: DrivePalette): Sky => ({
  sky: [hex(p.sky[0]), hex(p.sky[1]), hex(p.sky[2])],
  sun: [hex(p.sun[0]), hex(p.sun[1])],
  grid: hex(p.grid),
  hot: hex(p.hot),
  ground: hex(p.ground),
  accent: hex(p.accent),
  tail: hex(p.tail),
})
const mixSky = (a: Sky, b: Sky, f: number): Sky => ({
  sky: [mixc(a.sky[0], b.sky[0], f), mixc(a.sky[1], b.sky[1], f), mixc(a.sky[2], b.sky[2], f)],
  sun: [mixc(a.sun[0], b.sun[0], f), mixc(a.sun[1], b.sun[1], f)],
  grid: mixc(a.grid, b.grid, f),
  hot: mixc(a.hot, b.hot, f),
  ground: mixc(a.ground, b.ground, f),
  accent: mixc(a.accent, b.accent, f),
  tail: mixc(a.tail, b.tail, f),
})

/** Where the night stands, 0 to 1: dusk, night from about a third, dawn in the last fifth. */
export function nightOf(hold: SkyHold, drift: number): number {
  if (hold === 'dusk') return 0.1
  if (hold === 'night') return 0.5
  return ((drift % 1) + 1) % 1
}

/** The sky at `c` of the night: its colours, the sun's and moon's height, how many stars. */
export function skyAt(scene: DriveScene, c: number) {
  const dusk = toSky(scene.dusk)
  const night = toSky(scene.night)
  const dawn = toSky(scene.dawn)
  const stops: [number, Sky][] = [
    [0, dusk],
    [0.3, night],
    [0.72, night],
    [0.9, dawn],
    [1, dusk],
  ]
  let L = dusk
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, A] = stops[i]!
    const [b, B] = stops[i + 1]!
    if (c >= a && c <= b) L = mixSky(A, B, smooth((c - a) / (b - a)))
  }
  // The sun's middle above the horizon, as a share of the height; under it, it is set.
  const sun = c < 0.3 ? 0.2 - (c / 0.3) * 0.36 : c > 0.78 ? -0.16 + ((c - 0.78) / 0.22) * 0.36 : -1
  const mu = (c - 0.3) / 0.5
  const moon = mu > 0 && mu < 1 ? -0.06 + Math.sin(Math.PI * mu) * 0.34 : -1
  const stars = smooth(clamp01((c - 0.18) / 0.14)) * smooth(clamp01((0.92 - c) / 0.14))
  return { L, sun, moon, moonX: mu > 0 && mu < 1 ? (0.5 - mu) * 0.22 : 0, stars }
}

/** The day's word counts the road marks with a sign. */
export const MILESTONES = [
  100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000,
]

/** The car's distance ahead of the camera, the lanes' spacing and the road's half width. */
const CAR_Z = 2.2
/** The light-bike rides a little further ahead, drawn a little larger than life. */
const BIKE_Z = 2.5
const BIKE_S = 1.45
const LANE = 1.3
const ROAD = 1.95
/** Depths the long lines of the road and the grid are drawn through, near to far. */
const DEPTHS = [0.4, 0.55, 0.75, 1, 1.4, 2, 3, 4.5, 7, 11, 18, 30, 50, 90]

// The car, as points (x right, y up, z forward from its rear) and the edges between them.
const CAR: [number, number, number][] = [
  [-0.46, 0.14, 0],
  [0.46, 0.14, 0],
  [0.46, 0.4, 0],
  [-0.46, 0.4, 0],
  [-0.42, 0.45, 0.32],
  [0.42, 0.45, 0.32],
  [-0.31, 0.7, 0.74],
  [0.31, 0.7, 0.74],
  [-0.31, 0.7, 1.06],
  [0.31, 0.7, 1.06],
  [-0.42, 0.47, 1.42],
  [0.42, 0.47, 1.42],
  [-0.44, 0.36, 2.05],
  [0.44, 0.36, 2.05],
  [-0.46, 0.14, 2.1],
  [0.46, 0.14, 2.1],
]
const CAR_FACES = [
  [0, 3, 4, 10, 12, 14],
  [1, 2, 5, 11, 13, 15],
  [10, 11, 13, 12],
  [8, 9, 11, 10],
  [6, 7, 9, 8],
  [3, 2, 5, 4],
  [0, 1, 2, 3],
]
const CAR_EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [3, 4],
  [2, 5],
  [4, 5],
  [4, 6],
  [5, 7],
  [6, 7],
  [6, 8],
  [7, 9],
  [8, 9],
  [8, 10],
  [9, 11],
  [10, 11],
  [10, 12],
  [11, 13],
  [12, 13],
  [12, 14],
  [13, 15],
  [14, 15],
  [0, 14],
  [1, 15],
  [4, 10],
  [5, 11],
]

interface Gate {
  zw: number
  tone: number
  passed: boolean
}
interface Sign {
  zw: number
  n: number
  passed: boolean
}
interface Board {
  zw: number
  word: string
  side: -1 | 1
  seed: number
}
interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  born: number
  col: Rgb
}
interface Burst {
  x: number
  y: number
  born: number
  col: Rgb
}
interface Tower {
  x: number
  w: number
  h: number
  seed: number
}

export class DrivePainter {
  private ctx: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private actor = new TerminalActor()
  private last = -1
  private seenBeat = -1
  private r: () => number
  private bloomA: Surface | null = null
  private bloomB: Surface | null = null
  private tintA: Surface | null = null
  private tintB: Surface | null = null
  private scan: CanvasPattern | null = null
  private grain: CanvasPattern | null = null

  // the road
  private travel = 0
  private speed = 0.8
  private lane = 0
  private laneFrom = 0
  private laneAt = -1e9
  private carX = 0
  private camX = 0
  private yaw = 0
  private trail: { x: number; zw: number }[] = []
  private embers: { x: number; y: number; zw: number; vx: number; vy: number; born: number }[] = []
  private tiles: { x: number; zw: number; t0: number }[] = []
  private gates: Gate[] = []
  private passedAt = -1e9
  private signs: Sign[] = []
  private nextSign = -1
  private boards: Board[] = []
  private nextBoard = 8
  private boardSide: -1 | 1 = 1
  private keyAt = -1e9
  // the writing
  private word = ''
  private lastWord = ''
  private words: number[] = []
  private firstWord = -1
  private wpm = 0
  private wobbleAt = -1e9
  // the sky
  private stars: [number, number, number, number][] = []
  private shooting: { t0: number; x: number; y: number }[] = []
  private bursts: number[] = []
  private sparks: Spark[] = []
  private rings: Burst[] = []
  private ridges: number[][] = []
  private mesas: { x: number; w: number; h: number; top: number }[] = []
  private skyline: Tower[] = []
  private city: Tower[] = []
  private glints: [number, number, number][] = []

  /** Called when the car passes through a gate or a mile marker, for its sound. */
  onEvent: ((e: DriveEvent) => void) | null = null

  constructor(
    private el: HTMLCanvasElement,
    private scene: DriveScene,
  ) {
    this.ctx = el.getContext('2d')!
    this.r = rng(scene.seed)
  }

  resize(scale: number) {
    const b = this.el.getBoundingClientRect()
    this.el.width = this.W = Math.max(2, Math.round(b.width * scale))
    this.el.height = this.H = Math.max(2, Math.round(b.height * scale))
    const { W, H } = this
    const qw = Math.max(1, Math.round(W / 4))
    const qh = Math.max(1, Math.round(H / 4))
    this.bloomA = surface(qw, qh)
    this.bloomB = surface(Math.max(1, Math.round(W / 10)), Math.max(1, Math.round(H / 10)))
    this.tintA = surface(qw, qh)
    this.tintB = surface(qw, qh)
    this.scan = this.scanlines()
    this.grain = this.grainTile()
    const r = (this.r = rng(this.scene.seed))
    this.stars = Array.from({ length: 170 }, () => [r(), r() * r(), r() * 1.6 + 0.4, r() * TAU])
    this.ridges = [0, 1].map(() => Array.from({ length: 36 }, () => r()))
    this.mesas = []
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 1 : -1
      this.mesas.push({
        x: side * (0.08 + r() * 0.6),
        w: 0.05 + r() * 0.11,
        h: 0.03 + r() * 0.07,
        top: 0.45 + r() * 0.35,
      })
    }
    this.skyline = []
    for (let x = -0.75; x < 0.75;) {
      const w = 0.01 + r() * 0.028
      this.skyline.push({ x, w, h: 0.02 + r() * r() * 0.12, seed: r() * 1000 })
      x += w + r() * 0.004
    }
    this.city = []
    for (let x = -0.5; x < 0.5;) {
      const w = 0.035 + r() * 0.05
      const mid = 1 - Math.abs(x + w / 2) * 1.5
      this.city.push({ x, w, h: 0.25 + mid * 0.55 + r() * 0.25, seed: r() * 1000 })
      x += w + r() * 0.01
    }
    this.glints = Array.from({ length: 70 }, () => [-(ROAD + 1.4 + r() * 30), r() * 60, r() * TAU])
  }

  /** A sentence ended: a gate rises ahead, and the tape wobbles. */
  ripple(t: number) {
    this.endWord(t)
    this.actor.sentence(t)
  }

  /** A key went down; `key` is the character, when it is one. */
  typed(t: number, key = '') {
    this.actor.typed(t, key)
    this.keyAt = t
    if (/^[\p{L}\p{M}\p{N}'’-]$/u.test(key)) this.word += key
    else if (key === '') this.word = this.word.slice(0, -1)
    else this.endWord(t)
  }

  /** A new paragraph: the car changes lanes and a star falls. */
  paragraph(t: number) {
    this.endWord(t)
    const others = [-1, 0, 1].filter((l) => l !== this.lane)
    // From a side lane it mostly comes back to the middle.
    const next =
      this.lane === 0 ? others[Math.random() < 0.5 ? 0 : 1]! : Math.random() < 0.7 ? 0 : -this.lane
    this.laneFrom = this.carX
    this.lane = next
    this.laneAt = t
    this.shooting.push({ t0: t, x: 0.55 + Math.random() * 0.4, y: 0.04 + Math.random() * 0.18 })
  }

  /** A goal reached or a sprint done: the flyover. */
  celebrate(t: number) {
    this.actor.celebrate(t)
  }

  private endWord(t: number) {
    if (!this.word) return
    this.words.push(t)
    if (this.firstWord < 0) this.firstWord = t
    if (this.words.length > 400) this.words.splice(0, 200)
    const letters = this.word.replace(/[^\p{L}]/gu, '')
    if (letters.length >= 3) this.lastWord = this.word
    this.word = ''
  }

  frame(t: number, o: PaintOptions) {
    const { W, H, ctx } = this
    if (!W) return
    const d = o.drive
    const driver: Driver = d?.driver ?? 'car'
    const night = nightOf(d?.hold ?? 'turn', o.drift)
    const sky = skyAt(this.scene, night)
    const L = sky.L
    const dt = o.still || this.last < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.last))
    this.last = t
    const heat = this.actor.heat(t)
    const idle = this.actor.idle(t)
    const goal = this.actor.beat(t, 'goal', GOAL_SECONDS)
    const gk = goal ? envelope(goal.u, 0.12, 0.3) : 0
    const keys = this.actor.take()
    for (const b of this.actor.beatsSince(this.seenBeat, t)) {
      this.seenBeat = b.t
      if (b.kind === 'sentence') this.onSentence(t)
      else this.onGoal(t)
    }
    // Speed: the heat, a burst on a goal, a crawl when the writer has stopped a while.
    const want = (0.8 + heat * 5.2 + gk * 7) * (1 - idle * 0.8)
    this.speed += (want - this.speed) * Math.min(1, dt * 1.5)
    this.travel += dt * this.speed
    // Words a minute, over the last minute (or since the first word, when that is sooner).
    const recent = this.words.filter((w) => t - w < 60).length
    const span = this.firstWord < 0 ? 60 : Math.max(10, Math.min(60, t - this.firstWord))
    this.wpm += ((recent / span) * 60 - this.wpm) * Math.min(1, dt * 1.2)

    // The car: its lane, a drift when the writer pauses, the camera following behind.
    const lu = clamp01((t - this.laneAt) / 0.9)
    const prevX = this.carX
    const sway = o.still ? 0 : Math.sin(t * 0.5) * 0.35 * idle
    this.carX = this.laneFrom + (this.lane * LANE - this.laneFrom) * smooth(lu) + sway
    const vxw = dt > 0 ? (this.carX - prevX) / dt : 0
    this.yaw += (Math.max(-0.3, Math.min(0.3, vxw * 0.12)) - this.yaw) * Math.min(1, dt * 6)
    // The bike is followed from behind and a little to its right, so it shows its side.
    const camWant =
      driver === 'none'
        ? o.still
          ? 0
          : Math.sin(t * 0.13) * 0.5
        : this.carX * 0.6 + (driver === 'bike' ? 1.35 : 0)
    if (dt === 0) this.camX = camWant
    else this.camX += (camWant - this.camX) * Math.min(1, dt * 2)
    const camH =
      (driver === 'none' ? 0.72 : driver === 'bike' ? 0.82 : 1) +
      gk * 2.4 +
      (driver === 'none' && !o.still ? Math.sin(t * 0.3) * 0.05 : 0)

    // Projection: the road bends gently, so its vanishing point wanders over the horizon.
    const hz = H * 0.55
    const F = (H - hz) * 0.95
    // With the bike the camera sits to its right; the picture moves right with it, so the bike
    // stays where the car would be, clear of the page.
    const vx =
      (W / H > 1.2 ? W * 0.74 : W * 0.64) +
      (driver === 'bike' ? ((this.camX - this.carX * 0.6) * F * 0.7) / BIKE_Z : 0)
    const bend = o.still
      ? 0
      : Math.sin(this.travel * 0.011) * 0.2 + Math.sin(this.travel * 0.027 + 1) * 0.08
    const off = (z: number) => (bend * z * z) / (z + 14)
    const X = (x: number, z: number) => vx + ((x + off(z) - this.camX) * F) / z
    const Y = (y: number, z: number) => hz + ((camH - y) * F) / z
    const hx = vx + bend * F
    const v: View = { hz, F, X, Y, hx, L, t, heat, gk, still: o.still }

    // The city ahead: it rises over the last tenth of the goal, and fills the sky in the flyover.
    const p = d && d.goal > 0 ? d.today / d.goal : 0
    const rise = p < 1 ? smooth(clamp01((p - 0.9) / 0.1)) : 0
    const flying = goal && p >= 1 ? goal.u : -1
    const cityA = flying >= 0 ? 1 - smooth(clamp01((flying - 0.72) / 0.28)) : rise
    const cityS = flying >= 0 ? 1 + smooth(flying) * 2.4 : 0.5 + rise * 0.5

    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    this.paintSky(v, sky, o.still)
    if (this.scene.land === 'orbit') this.paintPlanet(v)
    const sunX = hx + (this.scene.sunDx ?? 0) * W
    const sunR = H * (0.16 + gk * 0.03)
    if (sky.sun > -0.17) this.paintSun(v, sunX, hz - sky.sun * H, sunR)
    if (sky.moon > -0.1 && this.scene.land !== 'orbit')
      this.paintMoon(v, sunX + sky.moonX * W, hz - sky.moon * H, H * 0.075)
    const glow = ctx.createRadialGradient(hx, hz, 0, hx, hz, W * 0.5)
    glow.addColorStop(0, rgb(L.sky[2], 0.3 + gk * 0.2))
    glow.addColorStop(1, rgb(L.sky[2], 0))
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, hz)
    this.paintLand(v)
    if (cityA > 0.01) this.paintCity(v, hx, cityS, cityA)

    // The ground, the grid and the tiles the keys light.
    const ground = ctx.createLinearGradient(0, hz, 0, H)
    ground.addColorStop(0, rgb(mixc(L.ground, L.grid, 0.1)))
    ground.addColorStop(1, rgb(mixc(L.ground, [0, 0, 0], 0.5)))
    ctx.fillStyle = ground
    ctx.fillRect(0, hz, W, H - hz)
    this.paintGrid(v)
    for (let i = 0; i < keys.length; i++) {
      const side = Math.random() < 0.5 ? -1 : 1
      const x =
        side > 0
          ? ROAD + 0.6 + Math.floor(Math.random() * 7)
          : -ROAD - 1.6 - Math.floor(Math.random() * 7)
      this.tiles.push({ x, zw: Math.floor(this.travel + 5 + Math.random() * 9), t0: t })
    }
    this.tiles = this.tiles.filter((tl) => tl.zw + 1 - this.travel > 0.45).slice(-120)
    for (const tl of this.tiles) {
      const z0 = Math.max(0.45, tl.zw - this.travel)
      const z1 = tl.zw + 1 - this.travel
      const fresh = Math.max(0, 1 - (t - tl.t0) * 1.5)
      const near = Math.min(1, (z0 - 0.45) / 2)
      ctx.fillStyle = rgb(
        mixc(L.grid, L.hot, fresh),
        (Math.min(0.35, 1.6 / z0) + fresh * 0.45) * near,
      )
      this.quad(X(tl.x, z0), Y(0, z0), X(tl.x + 1, z0), X(tl.x + 1, z1), Y(0, z1), X(tl.x, z1))
    }
    if (this.scene.land === 'coast') this.paintSea(v, sunX, sunR, sky.sun)
    this.paintRoad(v, sunX, sunR, sky, cityA, driver)
    if (this.scene.land === 'orbit') this.paintCurve(v)
    const haze = ctx.createLinearGradient(0, hz - H * 0.03, 0, hz + H * 0.08)
    haze.addColorStop(0, rgb(L.sky[2], 0))
    haze.addColorStop(0.4, rgb(L.sky[2], 0.3))
    haze.addColorStop(1, rgb(L.sky[2], 0))
    ctx.fillStyle = haze
    ctx.fillRect(0, hz - H * 0.03, W, H * 0.11)

    this.roadside(v, d)
    if (driver === 'car') this.paintCar(v)
    else if (driver === 'bike') this.paintBike(v, dt)
    this.paintFireworks(v, dt)
    // Passing through a gate: the screen flares in its colour for a blink.
    const fu = (t - this.passedAt) / 0.35
    if (fu >= 0 && fu < 1) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = rgb(L.accent, 0.16 * (1 - fu))
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
    }
    this.post(v, d)
  }

  // ---------------------------------------------------------------- the writing's beats
  private onSentence(t: number) {
    const ahead = Math.max(9, Math.min(26, this.speed * 3))
    this.gates.push({ zw: this.travel + CAR_Z + ahead, tone: this.gates.length % 2, passed: false })
    if (this.gates.length > 12) this.gates.shift()
    this.wobbleAt = t
  }

  private onGoal(t: number) {
    // Fireworks over the first two thirds of the flyover.
    this.bursts.push(...[0.5, 1.1, 1.6, 2.2, 2.7, 3.3, 3.8, 4.5, 5.1, 5.8].map((s) => t + s))
  }

  // ---------------------------------------------------------------- sky
  private paintSky(v: View, sky: ReturnType<typeof skyAt>, still: boolean) {
    const { ctx, W } = this
    const { L, hz, t } = v
    const g = ctx.createLinearGradient(0, 0, 0, hz)
    g.addColorStop(0, rgb(L.sky[0]))
    g.addColorStop(0.55, rgb(L.sky[1]))
    g.addColorStop(1, rgb(L.sky[2]))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, hz + 1)
    const n = this.scene.land === 'orbit' ? Math.max(0.7, sky.stars) : sky.stars
    if (n > 0.02) {
      for (const [x, y, s, ph] of this.stars) {
        const tw = still ? 1 : 0.55 + 0.45 * Math.sin(t * (0.6 + s) + ph)
        ctx.fillStyle = rgb(L.hot, n * tw * (0.25 + s * 0.35))
        ctx.fillRect(x * W, y * hz * 0.95, s * (this.H / 900) * 1.4, s * (this.H / 900) * 1.4)
      }
    }
    // Shooting stars, one for each new paragraph.
    this.shooting = this.shooting.filter((s) => t - s.t0 < 1.2)
    for (const s of this.shooting) {
      const u = (t - s.t0) / 1.2
      const x = (s.x - u * 0.32) * W
      const y = (s.y + u * 0.2) * hz
      const tail = 0.12 * W * Math.min(1, u * 4)
      const a = Math.sin(Math.PI * u)
      const lg = ctx.createLinearGradient(x, y, x + tail, y - tail * 0.62)
      lg.addColorStop(0, rgb(L.hot, a))
      lg.addColorStop(1, rgb(L.hot, 0))
      ctx.strokeStyle = lg
      ctx.lineWidth = Math.max(1.5, this.H / 450)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + tail, y - tail * 0.62)
      ctx.stroke()
    }
  }

  /** The banded sun, clipped at the horizon; its bands slide down as the car runs. */
  private paintSun(v: View, x: number, y: number, R: number) {
    const { ctx, W } = this
    const { L, hz } = v
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, hz)
    ctx.clip()
    const halo = ctx.createRadialGradient(x, y, R * 0.6, x, y, R * 2.6)
    halo.addColorStop(0, rgb(L.sun[1], 0.35 + v.gk * 0.2))
    halo.addColorStop(1, rgb(L.sun[1], 0))
    ctx.fillStyle = halo
    ctx.fillRect(x - R * 2.6, y - R * 2.6, R * 5.2, R * 5.2)
    const g = ctx.createLinearGradient(0, y - R, 0, y + R)
    g.addColorStop(0, rgb(L.sun[0]))
    g.addColorStop(0.5, rgb(mixc(L.sun[0], L.sun[1], 0.6)))
    g.addColorStop(1, rgb(L.sun[1]))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, R, 0, TAU)
    ctx.fill()
    ctx.globalCompositeOperation = 'destination-out'
    const slide = (this.travel * 0.18) % 1
    for (let k = 0; k < 8; k++) {
      const yy = y + R * (0.02 + (k + slide) * 0.12)
      const h = R * (0.01 + (k + slide) * 0.014) * (1 + v.gk)
      ctx.fillRect(x - R, yy, R * 2, h)
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.restore()
  }

  private paintMoon(v: View, x: number, y: number, R: number) {
    const { ctx, W } = this
    const { L, hz } = v
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, hz)
    ctx.clip()
    const halo = ctx.createRadialGradient(x, y, R * 0.8, x, y, R * 4)
    halo.addColorStop(0, rgb(L.sun[1], 0.25))
    halo.addColorStop(1, rgb(L.sun[1], 0))
    ctx.fillStyle = halo
    ctx.fillRect(x - R * 4, y - R * 4, R * 8, R * 8)
    const face = ctx.createLinearGradient(x - R, y - R, x + R, y + R)
    face.addColorStop(0, rgb(L.sun[0]))
    face.addColorStop(1, rgb(L.sun[1]))
    ctx.fillStyle = face
    ctx.beginPath()
    ctx.arc(x, y, R, 0, TAU)
    ctx.fill()
    const r = rng(this.scene.seed + 11)
    ctx.fillStyle = rgb(L.sky[1], 0.22)
    for (let i = 0; i < 6; i++) {
      ctx.beginPath()
      ctx.arc(x + (r() - 0.5) * R * 1.1, y + (r() - 0.5) * R * 1.1, R * (0.08 + r() * 0.18), 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  /** Orbit: a ringed planet hangs over the road. */
  private paintPlanet(v: View) {
    const { ctx, W, H } = this
    const { L, hz, hx } = v
    const x = Math.min(W * 0.9, hx + W * 0.04)
    const y = hz - H * 0.33
    const R = H * 0.11
    const ring = (front: boolean) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(-0.32)
      ctx.beginPath()
      ctx.ellipse(0, 0, R * 2.1, R * 0.42, 0, front ? 0 : Math.PI, front ? Math.PI : TAU)
      ctx.strokeStyle = rgb(L.grid, 0.75)
      ctx.lineWidth = Math.max(1.5, H / 300)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(0, 0, R * 1.7, R * 0.33, 0, front ? 0 : Math.PI, front ? Math.PI : TAU)
      ctx.strokeStyle = rgb(L.accent, 0.5)
      ctx.lineWidth = Math.max(1, H / 600)
      ctx.stroke()
      ctx.restore()
    }
    ring(false)
    const g = ctx.createLinearGradient(x - R, y - R, x + R, y + R)
    g.addColorStop(0, rgb(mixc(L.accent, L.hot, 0.3)))
    g.addColorStop(1, rgb(mixc(L.sky[1], [0, 0, 0], 0.3)))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, R, 0, TAU)
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.fillStyle = rgb(L.sky[0], 0.25)
    for (let k = -3; k <= 3; k++) ctx.fillRect(x - R, y + k * R * 0.28, R * 2, R * 0.08)
    ctx.restore()
    ring(true)
  }

  // ---------------------------------------------------------------- the land on the horizon
  private paintLand(v: View) {
    const land: DriveLand = this.scene.land
    if (land === 'mountains') this.paintRidges(v, true, true)
    else if (land === 'coast') this.paintRidges(v, false, true)
    else if (land === 'mesas') this.paintMesas(v)
    else if (land === 'skyline') this.paintTowers(v, this.skyline, v.hx, this.W * 1.3, this.H, 1)
  }

  private paintRidges(v: View, left: boolean, right: boolean) {
    const { ctx, W, H } = this
    const { L, hz, hx } = v
    this.ridges.forEach((rd, k) => {
      if ((k === 0 && !left) || (k === 1 && !right)) return
      const side = k ? 1 : -1
      const pts: [number, number][] = []
      for (let i = 0; i < rd.length; i++) {
        const f = i / (rd.length - 1)
        const x = hx + side * (W * 0.05 + f * W * 0.8)
        const env = Math.sin(Math.PI * Math.min(1, f * 1.15 + 0.05)) * (side < 0 ? 1 : 0.8)
        pts.push([x, hz - env * H * (0.04 + rd[i]! * 0.11)])
      }
      ctx.beginPath()
      ctx.moveTo(pts[0]![0], hz)
      for (const [x, y] of pts) ctx.lineTo(x, y)
      ctx.lineTo(pts[pts.length - 1]![0], hz)
      ctx.fillStyle = rgb(mixc(L.sky[0], [0, 0, 0], 0.3))
      ctx.fill()
      ctx.strokeStyle = rgb(L.grid, 0.7)
      ctx.lineWidth = Math.max(1, H / 700)
      ctx.stroke()
      ctx.strokeStyle = rgb(L.grid, 0.2)
      ctx.beginPath()
      for (const [x, y] of pts) {
        ctx.moveTo(x, y)
        ctx.lineTo(x + (hx - x) * 0.05, hz)
      }
      ctx.stroke()
    })
  }

  private paintMesas(v: View) {
    const { ctx, W, H } = this
    const { L, hz, hx } = v
    ctx.lineWidth = Math.max(1, H / 800)
    for (const m of this.mesas) {
      const cx = hx + m.x * W
      const w = m.w * W
      const h = m.h * H
      const tw = w * m.top
      ctx.beginPath()
      ctx.moveTo(cx - w / 2, hz)
      ctx.lineTo(cx - tw / 2, hz - h)
      ctx.lineTo(cx + tw / 2, hz - h)
      ctx.lineTo(cx + w / 2, hz)
      ctx.closePath()
      ctx.fillStyle = rgb(mixc(L.ground, L.sun[1], 0.12))
      ctx.fill()
      ctx.strokeStyle = rgb(L.grid, 0.75)
      ctx.stroke()
      // Bands of rock across its face.
      ctx.strokeStyle = rgb(L.grid, 0.22)
      ctx.beginPath()
      for (let k = 1; k < 4; k++) {
        const y = hz - h * (k / 4)
        const half = tw / 2 + ((w - tw) / 2) * (k / 4 > 0 ? 1 - k / 4 : 1)
        ctx.moveTo(cx - half, y)
        ctx.lineTo(cx + half, y)
      }
      ctx.stroke()
    }
  }

  /** Towers standing on the horizon, outlined in the grid's light, their windows lit. */
  private paintTowers(
    v: View,
    towers: Tower[],
    cx: number,
    width: number,
    height: number,
    a: number,
    line: Rgb = v.L.grid,
  ) {
    const { ctx, H } = this
    const { L, hz, t } = v
    ctx.lineWidth = Math.max(1, H / 800)
    for (const tw of towers) {
      const x = cx + tw.x * width
      const w = tw.w * width
      const h = tw.h * height
      if (h < 1) continue
      ctx.fillStyle = rgb(mixc(L.sky[0], [0, 0, 0], 0.35), a)
      ctx.fillRect(x, hz - h, w, h)
      ctx.strokeStyle = rgb(line, 0.7 * a)
      ctx.strokeRect(x + 0.5, hz - h + 0.5, w - 1, h)
      const r = rng(Math.floor(tw.seed))
      const step = Math.max(2, H * 0.011 * (width / this.W))
      ctx.fillStyle = rgb(mixc(L.grid, L.hot, 0.5), 0.75 * a)
      for (let wy = hz - h + step; wy < hz - step * 0.6; wy += step)
        for (let wx = x + w * 0.18; wx < x + w * 0.82; wx += Math.max(2, w * 0.22))
          if (r() < (line === L.grid ? 0.25 : 0.45))
            ctx.fillRect(wx, wy, Math.max(1, w * 0.08), Math.max(1, step * 0.35))
      // A light on the tallest ones, blinking.
      if (tw.h > 0.6 && Math.sin(t * 2 + tw.seed) > 0.2) {
        ctx.fillStyle = rgb(L.tail, a)
        ctx.fillRect(
          x + w / 2 - 1,
          hz - h - step * 0.6,
          Math.max(2, step * 0.3),
          Math.max(2, step * 0.3),
        )
      }
    }
  }

  /** The destination: a city growing out of the horizon, then flown over. */
  private paintCity(v: View, cx: number, scale: number, a: number) {
    const { W, H, ctx } = this
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, v.hz)
    ctx.clip()
    const glow = ctx.createRadialGradient(cx, v.hz, 0, cx, v.hz, W * 0.3 * scale)
    glow.addColorStop(0, rgb(v.L.accent, 0.3 * a))
    glow.addColorStop(1, rgb(v.L.accent, 0))
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, v.hz)
    ctx.lineWidth = Math.max(1.5, H / 500)
    this.paintTowers(v, this.city, cx, W * 0.34 * scale, H * 0.36 * scale * a, a, v.L.accent)
    ctx.restore()
  }

  // ---------------------------------------------------------------- ground
  private paintGrid(v: View) {
    const { ctx, W, H } = this
    const { L, X, Y, heat, gk } = v
    ctx.lineWidth = Math.max(1, H / 800)
    // Lines across, rolling toward us.
    const base = Math.floor(this.travel)
    for (let k = 1; k < 70; k++) {
      const z = base + k - this.travel
      if (z < 0.42) continue
      ctx.strokeStyle = rgb(L.grid, Math.min(0.9, 2.4 / z) * (0.55 + heat * 0.35 + gk * 0.3))
      const y = Y(0, z)
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }
    // Lines along, out to the vanishing point.
    ctx.strokeStyle = rgb(L.grid, 0.55 + gk * 0.3)
    ctx.beginPath()
    for (let x = -26; x <= 26; x++) {
      if (Math.abs(x) < ROAD) continue
      DEPTHS.forEach((z, i) => (i ? ctx.lineTo(X(x, z), Y(0, z)) : ctx.moveTo(X(x, z), Y(0, z))))
    }
    ctx.stroke()
  }

  /** Coast: the sea runs off to the left of the road, glinting, with the sun laid on it. */
  private paintSea(v: View, sunX: number, sunR: number, sunAlt: number) {
    const { ctx, W, H } = this
    const { L, X, Y, hz } = v
    const shore = -ROAD - 1
    ctx.save()
    ctx.beginPath()
    DEPTHS.forEach((z, i) =>
      i ? ctx.lineTo(X(shore, z), Y(0, z)) : ctx.moveTo(X(shore, z), Y(0, z)),
    )
    ctx.lineTo(-W, hz)
    ctx.lineTo(-W, H * 2)
    ctx.lineTo(X(shore, DEPTHS[0]!), H * 2)
    ctx.closePath()
    const sea = ctx.createLinearGradient(0, hz, 0, H)
    sea.addColorStop(0, rgb(mixc(L.sky[2], L.ground, 0.4)))
    sea.addColorStop(0.25, rgb(mixc(L.sky[1], L.ground, 0.6)))
    sea.addColorStop(1, rgb(mixc(L.ground, [0, 0, 0], 0.4)))
    ctx.fillStyle = sea
    ctx.fill()
    ctx.clip()
    if (sunAlt > -0.17) this.reflect(v, sunX, sunR * 1.2, L.sun[1], 0.55)
    for (const [gx, gz, ph] of this.glints) {
      const z = ((((gz - this.travel) % 60) + 60) % 60) + 0.6
      const a = Math.min(1, 3 / z) * (0.4 + 0.6 * Math.sin(v.t * 2 + ph)) * 0.6
      if (a <= 0.02) continue
      const x = X(gx, z)
      const y = Y(0, z)
      const len = (F2(v, z) * 0.5) | 0
      ctx.fillStyle = rgb(L.sun[0], a)
      ctx.fillRect(x - len / 2, y, len, Math.max(1, H / 900))
    }
    ctx.restore()
    // The shore's edge, lit.
    ctx.strokeStyle = rgb(L.grid, 0.8)
    ctx.lineWidth = Math.max(1, H / 600)
    ctx.beginPath()
    DEPTHS.forEach((z, i) =>
      i ? ctx.lineTo(X(shore, z), Y(0, z)) : ctx.moveTo(X(shore, z), Y(0, z)),
    )
    ctx.stroke()
  }

  /** A light laid on wet ground below it: broken stripes fading down. */
  private reflect(v: View, x: number, w: number, col: Rgb, a: number) {
    const { ctx, H } = this
    const step = Math.max(2, H / 260)
    for (let y = v.hz + 1; y < H; y += step) {
      const f = (y - v.hz) / (H - v.hz)
      const wave = v.still ? 0.6 : Math.max(0, Math.sin(y * 0.11 - v.t * 3.2))
      const al = a * Math.pow(1 - f, 2.2) * wave
      if (al < 0.01) continue
      const ww = w * (1 - f * 0.6) * (0.5 + 0.5 * Math.sin(y * 0.047 + v.t * 1.3))
      const dx = v.still ? 0 : Math.sin(y * 0.021 + v.t * 2) * w * 0.12
      ctx.fillStyle = rgb(col, al)
      ctx.fillRect(x - ww / 2 + dx, y, ww, Math.max(1, step * 0.4))
    }
  }

  /** The road: dark and wet, mirroring the sky's lights, its lanes dashed, its edges lit. */
  private paintRoad(
    v: View,
    sunX: number,
    sunR: number,
    sky: ReturnType<typeof skyAt>,
    cityA: number,
    driver: Driver,
  ) {
    const { ctx, H } = this
    const { L, X, Y, heat } = v
    const edge = (x: number) => DEPTHS.map((z) => [X(x, z), Y(0, z)] as [number, number])
    const left = edge(-ROAD)
    const right = edge(ROAD)
    ctx.save()
    ctx.beginPath()
    left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i]![0], right[i]![1])
    ctx.closePath()
    const road = ctx.createLinearGradient(0, v.hz, 0, H)
    road.addColorStop(0, rgb(mixc(L.ground, L.sky[2], 0.25), 0.95))
    road.addColorStop(1, rgb(mixc(L.ground, [0, 0, 0], 0.55), 0.95))
    ctx.fillStyle = road
    ctx.fill()
    ctx.clip()
    // What the wet road mirrors: the sun or the moon, the city, and the car's lights (paintCar).
    if (sky.sun > -0.17) this.reflect(v, sunX, sunR * 0.9, mixc(L.sun[0], L.sun[1], 0.5), 0.4)
    if (sky.moon > -0.1)
      this.reflect(
        v,
        sunX + sky.moonX * this.W,
        H * 0.06,
        L.sun[0],
        Math.min(0.3, (sky.moon + 0.1) * 0.8),
      )
    if (cityA > 0.01) this.reflect(v, v.hx, this.W * 0.2, L.accent, 0.3 * cityA)
    // Dashes between the lanes, rolling toward us.
    ctx.fillStyle = rgb(L.hot, 0.8)
    for (const lx of [-LANE / 2, LANE / 2]) {
      const base = Math.floor(this.travel / 2) * 2
      for (let k = 0; k < 30; k++) {
        const z0 = base + k * 2 - this.travel
        const z1 = z0 + 0.9
        if (z1 < 0.45) continue
        const za = Math.max(0.45, z0)
        ctx.globalAlpha = Math.min(1, 3 / za) * Math.min(1, za / 1.6) * 0.6
        this.quad(
          X(lx - 0.035, za),
          Y(0, za),
          X(lx + 0.035, za),
          X(lx + 0.035, z1),
          Y(0, z1),
          X(lx - 0.035, z1),
        )
      }
    }
    ctx.globalAlpha = 1
    // The headlights' throw ahead of the car.
    if (driver !== 'none') {
      const z0 = driver === 'car' ? CAR_Z + 2.1 : BIKE_Z + 2.7 * BIKE_S
      const z1 = z0 + 7
      const x = this.carX
      const y0 = Y(0, z0)
      const y1 = Y(0, z1)
      const g = ctx.createLinearGradient(0, y0, 0, y1)
      g.addColorStop(0, rgb(L.hot, 0.1 + heat * 0.14))
      g.addColorStop(1, rgb(L.hot, 0))
      ctx.fillStyle = g
      this.quad(X(x - 0.45, z0), y0, X(x + 0.45, z0), X(x + 1.3, z1), y1, X(x - 1.3, z1))
    }
    ctx.restore()
    // The edges: a wide soft glow, then the line.
    for (const [w, a] of [
      [Math.max(4, H / 160), 0.18],
      [Math.max(1.5, H / 520), 0.95],
    ] as const) {
      ctx.strokeStyle = rgb(mixc(L.grid, L.hot, 0.25), a)
      ctx.lineWidth = w
      for (const side of [left, right]) {
        ctx.beginPath()
        side.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.stroke()
      }
    }
  }

  /** Orbit: the ground curves away at the edges, a world's rim lit against space. */
  private paintCurve(v: View) {
    const { ctx, W, H } = this
    const { L, hz, hx } = v
    const yAt = (x: number) => hz + Math.pow((x - hx) / W, 2) * H * 0.2
    ctx.beginPath()
    ctx.moveTo(0, hz - 1)
    for (let x = 0; x <= W; x += W / 48) ctx.lineTo(x, yAt(x))
    ctx.lineTo(W, hz - 1)
    ctx.closePath()
    ctx.fillStyle = rgb(L.sky[2])
    ctx.fill()
    ctx.strokeStyle = rgb(L.grid, 0.9)
    ctx.lineWidth = Math.max(1.5, H / 450)
    ctx.beginPath()
    for (let x = 0; x <= W; x += W / 48) {
      if (x) ctx.lineTo(x, yAt(x))
      else ctx.moveTo(x, yAt(x))
    }
    ctx.stroke()
  }

  // ---------------------------------------------------------------- along the road
  /** Everything standing by the road, far to near: posts, palms, rings, gates, signs, billboards. */
  private roadside(v: View, d: DriveOptions | undefined) {
    const { t } = v
    const items: [number, () => void][] = []
    const near = 0.45
    const far = 70
    const land = this.scene.land
    const add = (z: number, f: () => void) => {
      if (z > near && z < far) items.push([z, f])
    }
    // Reflector posts every few metres, both sides.
    if (land !== 'tunnel') {
      const base = Math.ceil(this.travel / 3) * 3
      for (let k = 0; k < 24; k++) {
        const z = base + k * 3 - this.travel
        for (const side of [-1, 1] as const)
          add(z, () => this.post3(v, side * (ROAD + 0.4), z, side))
      }
    }
    if (land === 'palms') {
      // A row of palms down each side, staggered.
      const base = Math.ceil(this.travel / 2) * 2
      for (let k = 0; k < 32; k++) {
        const zw = base + k * 2
        const side = (zw / 2) % 2 ? 1 : -1
        const r = rng(zw + 7)
        const x = side * (ROAD + 1.3 + r() * 0.8)
        const lean = side * (0.04 + r() * 0.1)
        const h = 3.6 + r() * 1.2
        add(zw - this.travel, () => this.palm(v, x, zw - this.travel, lean, h))
      }
    }
    if (land === 'tunnel') {
      const base = Math.ceil(this.travel / 4) * 4
      for (let k = 0; k < 17; k++) {
        const zw = base + k * 4
        add(zw - this.travel, () => this.ring(v, zw - this.travel, zw))
      }
    }
    // Gates: one for each sentence. Passing one rings and flares.
    for (const g of this.gates) {
      const z = g.zw - this.travel
      if (!g.passed && z < CAR_Z + 0.3) {
        g.passed = true
        this.passedAt = t
        this.onEvent?.('gate')
      }
      add(z, () => this.gate(v, z, g.tone))
    }
    this.gates = this.gates.filter((g) => g.zw - this.travel > near)
    // Mile markers: the day's words, one sign at each milestone, met as it is reached.
    if (d) {
      if (this.nextSign < 0) this.nextSign = MILESTONES.findIndex((m) => m > d.today)
      const m = MILESTONES[this.nextSign]
      if (this.nextSign >= 0 && m !== undefined && d.today >= m - 4) {
        this.nextSign++
        if (d.today < m + 30)
          this.signs.push({
            zw: this.travel + CAR_Z + Math.max(10, Math.min(28, this.speed * 3.5)),
            n: m,
            passed: false,
          })
      }
    }
    for (const s of this.signs) {
      const z = s.zw - this.travel
      if (!s.passed && z < CAR_Z) {
        s.passed = true
        this.onEvent?.('milestone')
      }
      add(z, () => this.sign(v, z, s.n, d?.labels.words ?? ''))
    }
    this.signs = this.signs.filter((s) => s.zw - this.travel > near)
    // Billboards with the last word typed, now and then while the writing runs.
    if (this.lastWord && t >= this.nextBoard && v.heat > 0.1) {
      this.boards.push({
        zw: this.travel + 46,
        word: this.lastWord,
        side: this.boardSide,
        seed: Math.random() * 100,
      })
      this.boardSide = this.boardSide > 0 ? -1 : 1
      this.nextBoard = t + 40 + Math.random() * 50
    }
    for (const b of this.boards) add(b.zw - this.travel, () => this.board(v, b.zw - this.travel, b))
    this.boards = this.boards.filter((b) => b.zw - this.travel > near)
    items.sort((a, b) => b[0] - a[0])
    for (const [, f] of items) f()
  }

  private post3(v: View, x: number, z: number, side: number) {
    const { ctx } = this
    const { X, Y, L } = v
    const a = Math.min(1, 4 / z)
    const s = Math.max(1, (v.F / z) * 0.05)
    ctx.strokeStyle = rgb(L.grid, 0.35 * a)
    ctx.lineWidth = Math.max(1, s * 0.5)
    ctx.beginPath()
    ctx.moveTo(X(x, z), Y(0, z))
    ctx.lineTo(X(x, z), Y(0.4, z))
    ctx.stroke()
    ctx.fillStyle = rgb(side > 0 ? L.tail : L.hot, 0.9 * a)
    ctx.fillRect(X(x, z) - s / 2, Y(0.4, z) - s / 2, s, Math.max(1, s))
  }

  private gate(v: View, z: number, tone: number) {
    const { ctx } = this
    const { X, Y, L, t } = v
    const col = tone ? L.accent : mixc(L.grid, L.hot, 0.2)
    const gx = ROAD + 0.35
    const top = 2.3
    const close = clamp01(1 - (z - CAR_Z) / 3)
    const w = Math.max(1.5, (v.F / z) * 0.05)
    const pts: [number, number][] = [
      [X(-gx, z), Y(0, z)],
      [X(-gx, z), Y(top, z)],
      [X(gx, z), Y(top, z)],
      [X(gx, z), Y(0, z)],
    ]
    const inner: [number, number][] = [
      [X(-gx + 0.22, z), Y(0, z)],
      [X(-gx + 0.22, z), Y(top - 0.22, z)],
      [X(gx - 0.22, z), Y(top - 0.22, z)],
      [X(gx - 0.22, z), Y(0, z)],
    ]
    const a = Math.min(1, 6 / z)
    for (const [k, lw, al] of [
      [0, w * 5, 0.16],
      [1, w, 1],
    ] as const) {
      ctx.strokeStyle = rgb(mixc(col, L.hot, close * 0.6 + (k ? 0.2 : 0)), al * a)
      ctx.lineWidth = lw
      for (const line of [pts, inner]) {
        ctx.beginPath()
        line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.stroke()
      }
    }
    // Chevrons along the top beam, running inward.
    ctx.fillStyle = rgb(L.hot, 0.8 * a)
    for (let k = 0; k < 5; k++) {
      const x = -gx + 0.5 + k * ((gx * 2 - 1) / 4)
      const blink = 0.5 + 0.5 * Math.sin(t * 8 - k)
      ctx.globalAlpha = blink
      const s = Math.max(1, (v.F / z) * 0.07)
      ctx.fillRect(X(x, z) - s / 2, Y(top - 0.11, z) - s / 2, s, s)
    }
    ctx.globalAlpha = 1
  }

  private sign(v: View, z: number, n: number, label: string) {
    const { ctx } = this
    const { X, Y, L } = v
    const x0 = ROAD + 0.7
    const x1 = ROAD + 2.6
    const y0 = 1.25
    const y1 = 2.2
    const a = Math.min(1, 5 / z)
    ctx.strokeStyle = rgb(L.grid, 0.5 * a)
    ctx.lineWidth = Math.max(1, (v.F / z) * 0.03)
    ctx.beginPath()
    for (const x of [x0 + 0.3, x1 - 0.3]) {
      ctx.moveTo(X(x, z), Y(0, z))
      ctx.lineTo(X(x, z), Y(y0, z))
    }
    ctx.stroke()
    const sx0 = X(x0, z)
    const sx1 = X(x1, z)
    const sy0 = Y(y1, z)
    const sy1 = Y(y0, z)
    ctx.fillStyle = rgb(mixc(L.ground, L.accent, 0.18), 0.92 * a)
    ctx.fillRect(sx0, sy0, sx1 - sx0, sy1 - sy0)
    ctx.strokeStyle = rgb(L.accent, a)
    ctx.lineWidth = Math.max(1, (v.F / z) * 0.025)
    ctx.strokeRect(sx0, sy0, sx1 - sx0, sy1 - sy0)
    const h = sy1 - sy0
    if (h < 10) return
    ctx.fillStyle = rgb(L.hot, a)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 ${Math.round(h * 0.42)}px ${MONO}`
    ctx.fillText(n.toLocaleString(), (sx0 + sx1) / 2, sy0 + h * 0.4)
    ctx.font = `500 ${Math.round(h * 0.18)}px ${MONO}`
    ctx.fillText(label.toUpperCase(), (sx0 + sx1) / 2, sy0 + h * 0.78)
  }

  private board(v: View, z: number, b: Board) {
    const { ctx } = this
    const { X, Y, L, t } = v
    const inner = b.side * (ROAD + 2.2)
    const outer = b.side * (ROAD + 6.2)
    const y0 = 1.6
    const y1 = 3.1
    const a = Math.min(1, 9 / z)
    ctx.strokeStyle = rgb(L.grid, 0.45 * a)
    ctx.lineWidth = Math.max(1, (v.F / z) * 0.05)
    ctx.beginPath()
    for (const f of [0.25, 0.75]) {
      const x = inner + (outer - inner) * f
      ctx.moveTo(X(x, z), Y(0, z))
      ctx.lineTo(X(x, z), Y(y0, z))
    }
    ctx.stroke()
    const xa = Math.min(X(inner, z), X(outer, z))
    const xb = Math.max(X(inner, z), X(outer, z))
    const ya = Y(y1, z)
    const yb = Y(y0, z)
    ctx.fillStyle = rgb(mixc(L.ground, [0, 0, 0], 0.3), 0.92 * a)
    ctx.fillRect(xa, ya, xb - xa, yb - ya)
    ctx.strokeStyle = rgb(L.accent, a)
    ctx.lineWidth = Math.max(1.5, (v.F / z) * 0.04)
    ctx.strokeRect(xa, ya, xb - xa, yb - ya)
    const h = yb - ya
    if (h < 8) return
    // The word in neon, flickering now and then like a tube about to go.
    const flick = Math.sin(t * 31 + b.seed) > 0.96 ? 0.35 : 1
    const word = b.word.toUpperCase()
    let size = h * 0.55
    ctx.font = `800 ${Math.round(size)}px ${MONO}`
    const fit = ctx.measureText(word).width
    if (fit > (xb - xa) * 0.86) {
      size *= ((xb - xa) * 0.86) / fit
      ctx.font = `800 ${Math.round(size)}px ${MONO}`
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = rgb(mixc(L.accent, L.hot, 0.55), a * flick)
    ctx.fillText(word, (xa + xb) / 2, (ya + yb) / 2)
  }

  private palm(v: View, x: number, z: number, lean: number, h: number) {
    const { ctx } = this
    const { X, Y, L, t } = v
    const sway = v.still ? 0 : Math.sin(t * 0.8 + x) * 0.05
    const bx = X(x, z)
    const by = Y(0, z)
    const tx = X(x + (lean + sway) * h, z)
    const ty = Y(h, z)
    const s = v.F / z
    const a = Math.min(1, 7 / z)
    ctx.fillStyle = rgb(mixc(L.ground, [0, 0, 0], 0.5), a)
    ctx.strokeStyle = rgb(L.grid, 0.6 * a)
    ctx.lineWidth = Math.max(1, s * 0.02)
    const w0 = s * 0.12
    const w1 = s * 0.06
    ctx.beginPath()
    ctx.moveTo(bx - w0, by)
    ctx.quadraticCurveTo(bx + (tx - bx) * 0.15 - w0, (by + ty) / 2, tx - w1, ty)
    ctx.lineTo(tx + w1, ty)
    ctx.quadraticCurveTo(bx + (tx - bx) * 0.15 + w0, (by + ty) / 2, bx + w0, by)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    for (let k = 0; k < 7; k++) {
      const an = -Math.PI / 2 + (k - 3) * 0.5 + sway * 3
      const len = s * (1.5 + (k % 2) * 0.4)
      const ex = tx + Math.cos(an) * len
      const ey = ty + Math.sin(an) * len * 0.4 + len * 0.38
      const cx = tx + Math.cos(an) * len * 0.5
      const cy = ty + Math.sin(an) * len * 0.6 - len * 0.12
      const nx = -Math.sin(an) * s * 0.14
      const ny = Math.cos(an) * s * 0.14
      ctx.beginPath()
      ctx.moveTo(tx, ty)
      ctx.quadraticCurveTo(cx + nx, cy + ny, ex, ey)
      ctx.quadraticCurveTo(cx - nx, cy - ny, tx, ty)
      ctx.fill()
      ctx.stroke()
    }
  }

  /** The tunnel's rings: each key sends a pulse of light running away down them. */
  private ring(v: View, z: number, zw: number) {
    const { ctx } = this
    const { X, Y, L, t } = v
    const shape: [number, number][] = [
      [-3, 0],
      [-3, 1.9],
      [-1.9, 3.1],
      [1.9, 3.1],
      [3, 1.9],
      [3, 0],
    ]
    const run = (t - this.keyAt) * 28
    const pulse = Math.exp(-Math.pow(z - run, 2) / 6) * Math.exp(-(t - this.keyAt) * 0.8)
    const col = (zw / 4) % 2 ? L.accent : L.grid
    const a = Math.min(1, 5 / z) * (0.55 + v.heat * 0.3) + pulse * 0.6
    const w = Math.max(1.2, (v.F / z) * 0.06)
    for (const [lw, al] of [
      [w * 5, 0.14],
      [w, 1],
    ] as const) {
      ctx.strokeStyle = rgb(mixc(col, L.hot, pulse * 0.8), Math.min(1, a * al))
      ctx.lineWidth = lw
      ctx.beginPath()
      shape.forEach(([x, y], i) =>
        i ? ctx.lineTo(X(x, z), Y(y, z)) : ctx.moveTo(X(x, z), Y(y, z)),
      )
      ctx.stroke()
    }
  }

  // ---------------------------------------------------------------- drivers
  private paintCar(v: View) {
    const { ctx, H } = this
    const { X, Y, L, heat, t } = v
    const c = Math.cos(this.yaw)
    const s = Math.sin(this.yaw)
    const bounce = v.still ? 0 : Math.sin(t * 23) * 0.004 * this.speed
    const P = CAR.map(([x, y, z]) => {
      const xr = x * c + (z - 1) * s
      const zr = (z - 1) * c - x * s + 1
      const zz = CAR_Z + zr
      return [X(this.carX + xr, zz), Y(y + bounce, zz)] as [number, number]
    })
    const at = (x: number, y: number, z: number) => {
      const xr = x * c + (z - 1) * s
      const zr = (z - 1) * c - x * s + 1
      return [X(this.carX + xr, CAR_Z + zr), Y(y + bounce, CAR_Z + zr)] as [number, number]
    }
    const lit = 0.55 + heat * 0.45
    // Under-glow on the road, and the tail lights laid on the wet road.
    const [ux, uy] = at(0, 0, 1)
    const ug = ctx.createRadialGradient(ux, uy, 0, ux, uy, (v.F / CAR_Z) * 1.1)
    ug.addColorStop(0, rgb(L.accent, 0.3))
    ug.addColorStop(1, rgb(L.accent, 0))
    ctx.fillStyle = ug
    ctx.fillRect(ux - v.F, uy - v.F * 0.3, v.F * 2, v.F * 0.6)
    for (const lx of [-0.3, 0.3]) {
      const [rx, ry] = at(lx, 0.3, 0)
      const g = ctx.createLinearGradient(0, ry, 0, H)
      g.addColorStop(0, rgb(L.tail, 0.4 * lit))
      g.addColorStop(1, rgb(L.tail, 0))
      ctx.fillStyle = g
      const w = (v.F / CAR_Z) * 0.16
      ctx.fillRect(rx - w / 2, ry + (v.F / CAR_Z) * 0.25, w, H - ry)
    }
    // Tyres below the body.
    ctx.fillStyle = rgb([0, 0, 0], 0.9)
    for (const side of [-1, 1]) {
      const a = at(side * 0.46, 0, 0.3)
      const b = at(side * 0.3, 0.16, 0.3)
      ctx.fillRect(Math.min(a[0], b[0]), b[1], Math.abs(a[0] - b[0]), a[1] - b[1])
    }
    // The body: dark faces, the rear window catching the sky, then every edge lit.
    ctx.fillStyle = rgb(mixc(L.ground, [0, 0, 0], 0.4), 0.95)
    for (const f of CAR_FACES) {
      ctx.beginPath()
      f.forEach((i, k) => (k ? ctx.lineTo(P[i]![0], P[i]![1]) : ctx.moveTo(P[i]![0], P[i]![1])))
      ctx.closePath()
      ctx.fill()
    }
    const win = [4, 5, 7, 6].map((i) => P[i]!)
    const wg = ctx.createLinearGradient(0, win[2]![1], 0, win[0]![1])
    wg.addColorStop(0, rgb(L.sky[1], 0.9))
    wg.addColorStop(1, rgb(L.sky[2], 0.7))
    ctx.fillStyle = wg
    ctx.beginPath()
    win.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.fill()
    for (const [lw, al] of [
      [Math.max(4, H / 150), 0.18],
      [Math.max(1.4, H / 520), 1],
    ] as const) {
      ctx.strokeStyle = rgb(mixc(L.grid, L.hot, 0.15), al)
      ctx.lineWidth = lw
      ctx.beginPath()
      for (const [a, b] of CAR_EDGES) {
        ctx.moveTo(P[a!]![0], P[a!]![1])
        ctx.lineTo(P[b!]![0], P[b!]![1])
      }
      ctx.stroke()
    }
    // Tail lights: a strip across the back that flares as the writing heats up.
    for (const [x0, x1] of [
      [-0.43, -0.12],
      [0.12, 0.43],
    ] as const) {
      const a = at(x0, 0.35, 0)
      const b = at(x1, 0.28, 0)
      const cx = (a[0] + b[0]) / 2
      const cy = (a[1] + b[1]) / 2
      const R = Math.abs(b[0] - a[0]) * (0.8 + heat * 0.9)
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R)
      g.addColorStop(0, rgb(L.tail, 0.55 * lit))
      g.addColorStop(1, rgb(L.tail, 0))
      ctx.fillStyle = g
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2)
      ctx.fillStyle = rgb(mixc(L.tail, L.hot, heat * 0.5), 1)
      ctx.fillRect(Math.min(a[0], b[0]), a[1], Math.abs(b[0] - a[0]), Math.max(2, b[1] - a[1]))
    }
  }

  /**
   * The light-bike: Shiro's own, a long low shell between two hubless wheels of light, its rider
   * folded over it, seen from behind and to the right. It leans into each lane change, its wheel
   * rims and side strip burn brighter as the writing heats up, and it lays a wall of light behind
   * it on the grid, throwing embers off the rear wheel when the writing runs hot.
   */
  private paintBike(v: View, dt: number) {
    const { ctx, H } = this
    const { X, Y, L, heat, t } = v
    const col = L.accent
    const lit = 0.5 + heat * 0.5
    const rear = this.travel + BIKE_Z
    // The wall: points along the rear wheel's path, from the bike back past the camera.
    const lastT = this.trail[this.trail.length - 1]
    if (!lastT || rear - lastT.zw > 0.1) this.trail.push({ x: this.carX, zw: rear })
    this.trail = this.trail.filter((p) => p.zw - this.travel > 0.42)
    const pts = [...this.trail, { x: this.carX, zw: rear }]
    if (pts.length > 1) {
      const top = 0.32
      const zOf = (p: { zw: number }) => p.zw - this.travel
      ctx.beginPath()
      pts.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(p.x, zOf(p)), Y(top, zOf(p))))
      for (let i = pts.length - 1; i >= 0; i--)
        ctx.lineTo(X(pts[i]!.x, zOf(pts[i]!)), Y(0, zOf(pts[i]!)))
      ctx.closePath()
      // Brightest at the bike, fading toward us.
      const near = pts[0]!
      const g = ctx.createLinearGradient(
        X(this.carX, BIKE_Z),
        Y(top, BIKE_Z),
        X(near.x, zOf(near)),
        Y(0, zOf(near)),
      )
      g.addColorStop(0, rgb(col, 0.4 + heat * 0.2))
      g.addColorStop(0.35, rgb(col, 0.14))
      g.addColorStop(1, rgb(col, 0.03))
      ctx.fillStyle = g
      ctx.fill()
      // Its top edge burns; its foot glows on the grid.
      for (const [y, lw, al] of [
        [top, Math.max(6, H / 100), 0.18],
        [top, Math.max(1.6, H / 420), 1],
        [0, Math.max(1, H / 700), 0.6],
      ] as const) {
        ctx.strokeStyle = rgb(mixc(col, L.hot, y ? 0.55 : 0.2), al)
        ctx.lineWidth = lw
        ctx.beginPath()
        pts.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(p.x, zOf(p)), Y(y, zOf(p))))
        ctx.stroke()
      }
    }

    // The bike in its own frame: x right, y up, z forward from the rear wheel's contact. It turns
    // with its lane change (yaw) and leans into it (roll), about its contact with the road.
    const cy = Math.cos(this.yaw)
    const sy = Math.sin(this.yaw)
    const roll = -this.yaw * 1.6
    const cr = Math.cos(roll)
    const sr = Math.sin(roll)
    const P = (x0: number, y0: number, z0: number): [number, number] => {
      const x = x0 * BIKE_S
      const y = y0 * BIKE_S
      const z = z0 * BIKE_S
      const xl = x * cr - y * sr
      const yl = x * sr + y * cr
      const xr = xl * cy + z * sy
      const zr = z * cy - xl * sy
      const zz = BIKE_Z + zr
      return [X(this.carX + xr, zz), Y(yl, zz)]
    }
    const path = (ps: [number, number][], close = false) => {
      ctx.beginPath()
      ps.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      if (close) ctx.closePath()
    }
    const glowLine = (draw: () => void, c: Rgb, w: number, a = 1) => {
      for (const [lw, al] of [
        [w * 4, 0.16],
        [w, 1],
      ] as const) {
        ctx.strokeStyle = rgb(c, al * a)
        ctx.lineWidth = lw
        draw()
        ctx.stroke()
      }
    }
    const base = Math.max(1.4, H / 520)
    // A pool of its light on the road under it.
    const [gx, gy] = P(0, 0, 0.9)
    const pool = ctx.createRadialGradient(gx, gy, 0, gx, gy, (v.F / BIKE_Z) * 1.1)
    pool.addColorStop(0, rgb(col, 0.32 * lit))
    pool.addColorStop(1, rgb(col, 0))
    ctx.fillStyle = pool
    ctx.fillRect(gx - v.F, gy - v.F * 0.35, v.F * 2, v.F * 0.7)

    // The wheels: rings of light with no hub, a few bright marks turning on each.
    const R = 0.3
    const spin = this.travel / R
    const wheel = (cz: number, near: boolean) => {
      for (const side of near ? [0.055] : [-0.055]) {
        const ring = Array.from({ length: 33 }, (_, i) => {
          const a = (i / 32) * TAU
          return P(side, R + Math.cos(a) * R, cz + Math.sin(a) * R)
        })
        const inner = Array.from({ length: 33 }, (_, i) => {
          const a = (i / 32) * TAU
          return P(side, R + Math.cos(a) * R * 0.62, cz + Math.sin(a) * R * 0.62)
        })
        // The tyre, dark, so the wheel is solid where it stands.
        ctx.fillStyle = rgb(mixc(L.ground, [0, 0, 0], 0.6), 0.9)
        path(ring, true)
        for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i]![0], inner[i]![1])
        ctx.closePath()
        ctx.fill('evenodd')
        glowLine(() => path(ring, true), mixc(col, L.hot, 0.35), base * 1.2, near ? 1 : 0.6)
        glowLine(
          () => path(inner, true),
          mixc(col, L.hot, heat * 0.6),
          base * 0.8,
          (near ? 0.9 : 0.5) * lit,
        )
        ctx.strokeStyle = rgb(L.hot, (near ? 0.95 : 0.5) * lit)
        ctx.lineWidth = base * 1.4
        ctx.beginPath()
        for (let k = 0; k < 3; k++) {
          const a = spin + (k * TAU) / 3
          const [x0, y0] = P(side, R + Math.cos(a) * R * 0.66, cz + Math.sin(a) * R * 0.66)
          const [x1, y1] = P(
            side,
            R + Math.cos(a + 0.35) * R * 0.66,
            cz + Math.sin(a + 0.35) * R * 0.66,
          )
          ctx.moveTo(x0, y0)
          ctx.lineTo(x1, y1)
        }
        ctx.stroke()
      }
    }
    // The shell, as sections from tail to nose: half width, underside, top.
    const SECTIONS: [number, number, number, number][] = [
      [-0.02, 0.07, 0.5, 0.62],
      [0.3, 0.15, 0.36, 0.72],
      [0.7, 0.18, 0.3, 0.62],
      [1.05, 0.2, 0.28, 0.66],
      [1.4, 0.17, 0.32, 0.76],
      [1.72, 0.12, 0.4, 0.66],
      [2.06, 0.04, 0.47, 0.53],
    ]
    const corners = SECTIONS.map(([z, w, b, tp]) => [
      P(-w, b, z),
      P(w, b, z),
      P(w * 0.62, tp, z),
      P(-w * 0.62, tp, z),
    ])
    wheel(0.32, false)
    // Dark faces first, so the grid and the far wheel do not show through.
    ctx.fillStyle = rgb(mixc(L.ground, [0, 0, 0], 0.55), 0.96)
    for (let i = 0; i < corners.length - 1; i++) {
      const a = corners[i]!
      const b = corners[i + 1]!
      for (let k = 0; k < 4; k++) {
        path([a[k]!, a[(k + 1) % 4]!, b[(k + 1) % 4]!, b[k]!], true)
        ctx.fill()
      }
    }
    path(corners[0]!, true)
    ctx.fill()
    wheel(1.72, true)
    // The shell's lines: each section's ring faint, the long lines along it lit.
    ctx.strokeStyle = rgb(mixc(col, L.hot, 0.2), 0.35)
    ctx.lineWidth = base * 0.7
    for (const c of corners.slice(1, -1)) {
      path(c, true)
      ctx.stroke()
    }
    for (let k = 0; k < 4; k++)
      glowLine(
        () => path(corners.map((c) => c[k]!)),
        mixc(col, L.hot, k >= 2 ? 0.45 : 0.15),
        base,
        k === 1 || k === 2 ? 1 : 0.55,
      )
    // The side strip: a line of light down the shell that runs hotter with the writing.
    const strip = SECTIONS.slice(1, -1).map(([z, w, b, tp]) => P(w * 0.86, b + (tp - b) * 0.45, z))
    glowLine(() => path(strip), mixc(col, L.hot, 0.3 + heat * 0.6), base * 1.5, lit)
    // The rider, folded over the tank: back, arms to the bars, the helmet with its visor lit.
    const hip = P(0, 0.74, 0.62)
    const shoulder = P(0, 0.9, 1.05)
    const hand = P(0.16, 0.74, 1.42)
    const helm = P(0, 0.94, 1.24)
    const hr = (v.F / (BIKE_Z + 1.24 * BIKE_S)) * 0.12 * BIKE_S
    ctx.fillStyle = rgb(mixc(L.ground, [0, 0, 0], 0.6), 0.97)
    path([P(-0.15, 0.66, 0.5), P(0.15, 0.66, 0.5), P(0.16, 0.86, 1.08), P(-0.16, 0.86, 1.08)], true)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(helm[0], helm[1], hr, hr * 0.85, roll, 0, TAU)
    ctx.fill()
    glowLine(() => path([hip, shoulder, hand]), mixc(col, L.hot, 0.3), base * 0.9, 0.8)
    glowLine(
      () => {
        ctx.beginPath()
        ctx.ellipse(helm[0], helm[1], hr, hr * 0.85, roll, 0, TAU)
      },
      mixc(col, L.hot, 0.4),
      base,
    )
    glowLine(
      () => {
        ctx.beginPath()
        ctx.ellipse(helm[0], helm[1], hr * 0.82, hr * 0.62, roll, -0.5, 1.1)
      },
      L.hot,
      base * 1.2,
      0.6 + heat * 0.4,
    )
    // The tail light, and its flare.
    const [tx, ty] = P(0, 0.56, -0.02)
    const tr = (v.F / BIKE_Z) * (0.18 + heat * 0.16)
    const tg = ctx.createRadialGradient(tx, ty, 0, tx, ty, tr)
    tg.addColorStop(0, rgb(L.tail, 0.7 * lit))
    tg.addColorStop(1, rgb(L.tail, 0))
    ctx.fillStyle = tg
    ctx.fillRect(tx - tr, ty - tr, tr * 2, tr * 2)
    glowLine(
      () => path([P(-0.06, 0.56, -0.02), P(0.06, 0.56, -0.02)]),
      mixc(L.tail, L.hot, heat * 0.5),
      base * 2,
    )

    // Embers off the rear wheel when the writing runs hot; the road carries them back.
    if (dt > 0 && heat > 0.45) {
      const n = Math.random() < (heat - 0.45) * 30 * dt ? 1 + Math.floor(Math.random() * 2) : 0
      for (let i = 0; i < n; i++)
        this.embers.push({
          x: this.carX + (Math.random() - 0.5) * 0.15,
          y: 0.04,
          zw: rear + 0.1,
          vx: (Math.random() - 0.5) * 0.8,
          vy: 0.6 + Math.random() * 0.9,
          born: t,
        })
    }
    this.embers = this.embers
      .filter((e) => t - e.born < 0.9 && e.zw - this.travel > 0.45)
      .slice(-60)
    ctx.globalCompositeOperation = 'lighter'
    for (const e of this.embers) {
      e.x += e.vx * dt
      e.vy -= 2.6 * dt
      e.y = Math.max(0, e.y + e.vy * dt)
      const z = e.zw - this.travel
      const a = 1 - (t - e.born) / 0.9
      ctx.strokeStyle = rgb(mixc(L.hot, col, 1 - a), a)
      ctx.lineWidth = Math.max(1, (v.F / z) * 0.012)
      ctx.beginPath()
      ctx.moveTo(X(e.x, z), Y(e.y, z))
      ctx.lineTo(X(e.x - e.vx * 0.04, z + 0.12), Y(e.y - e.vy * 0.04, z + 0.12))
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  // ---------------------------------------------------------------- arrival
  private paintFireworks(v: View, dt: number) {
    const { ctx, W, H } = this
    const { L, t, hz } = v
    const cols = [L.grid, L.accent, L.hot, L.tail]
    while (this.bursts.length && this.bursts[0]! <= t) {
      this.bursts.shift()
      const x = Math.max(W * 0.45, Math.min(W * 0.97, v.hx + (Math.random() - 0.5) * W * 0.55))
      const y = hz * (0.15 + Math.random() * 0.45)
      const col = cols[Math.floor(Math.random() * cols.length)]!
      this.rings.push({ x, y, born: t, col })
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * TAU + Math.random() * 0.1
        const sp = H * (0.16 + Math.random() * 0.1)
        this.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: t, col })
      }
    }
    this.sparks = this.sparks.filter((s) => t - s.born < 1.7)
    this.rings = this.rings.filter((r) => t - r.born < 1.2)
    if (!this.sparks.length && !this.rings.length) return
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineWidth = Math.max(1.5, H / 450)
    for (const s of this.sparks) {
      s.vy += H * 0.1 * dt
      s.vx *= 1 - dt * 0.6
      s.vy *= 1 - dt * 0.6
      s.x += s.vx * dt
      s.y += s.vy * dt
      const a = 1 - (t - s.born) / 1.7
      ctx.strokeStyle = rgb(s.col, a)
      ctx.beginPath()
      ctx.moveTo(s.x, s.y)
      ctx.lineTo(s.x - s.vx * 0.06, s.y - s.vy * 0.06)
      ctx.stroke()
    }
    // Each burst also opens a square of grid light.
    for (const r of this.rings) {
      const u = (t - r.born) / 1.2
      const R = H * 0.04 + u * H * 0.16
      ctx.strokeStyle = rgb(r.col, (1 - u) * 0.8)
      ctx.save()
      ctx.translate(r.x, r.y)
      ctx.rotate(Math.PI / 4)
      ctx.strokeRect(-R, -R, R * 2, R * 2)
      ctx.strokeRect(-R * 0.5, -R * 0.5, R, R)
      ctx.restore()
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  // ---------------------------------------------------------------- the deck
  private post(v: View, d: DriveOptions | undefined) {
    const { W, H, ctx } = this
    const { t, still } = v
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
      // Colour bleed: the lights smeared out in red one way and in cyan the other, like tape.
      const tA = this.tintA
      const tB = this.tintB
      if (tA && tB) {
        const ta = ctxOf(tA)
        const tb = ctxOf(tB)
        const q = Math.max(1, Math.round(a.width * 0.004))
        ta.globalCompositeOperation = 'copy'
        tb.globalCompositeOperation = 'copy'
        tb.drawImage(a as CanvasImageSource, q, 0)
        tb.globalCompositeOperation = 'multiply'
        tb.fillStyle = 'rgb(255,40,110)'
        tb.fillRect(0, 0, tB.width, tB.height)
        ta.drawImage(a as CanvasImageSource, -q, 0)
        ta.globalCompositeOperation = 'multiply'
        ta.fillStyle = 'rgb(40,200,255)'
        ta.fillRect(0, 0, tA.width, tA.height)
        ta.globalCompositeOperation = 'lighter'
        ta.drawImage(tB as CanvasImageSource, 0, 0)
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.2
        ctx.drawImage(tA as CanvasImageSource, 0, 0, W, H)
      }
      ctx.globalCompositeOperation = 'lighter'
      ctx.imageSmoothingEnabled = true
      ctx.globalAlpha = 0.4
      ctx.drawImage(a as CanvasImageSource, 0, 0, W, H)
      ctx.globalAlpha = 0.5 + v.heat * 0.25
      ctx.drawImage(b as CanvasImageSource, 0, 0, W, H)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    // A sentence's end: the tape wobbles, the picture bending sideways for a moment.
    const wu = (t - this.wobbleAt) / 0.6
    if (wu >= 0 && wu < 1 && !still) {
      const amp = W * 0.006 * (1 - wu)
      const step = Math.max(4, Math.round(H / 140))
      for (let y = 0; y < H; y += step) {
        const dx = Math.sin(y * 0.018 + t * 40) * amp
        ctx.drawImage(this.el, 0, y, W, step, dx, y, W, step)
      }
    }
    if (d) {
      this.hud(v, d)
      this.counter(v, d)
    }
    // Tracking: a band of torn lines drifting down, and the head switch fraying the bottom edge.
    if (!still) {
      const ty = ((t * 0.045) % 1.3) * H - H * 0.15
      ctx.fillStyle = 'rgba(255,255,255,0.07)'
      for (let k = 0; k < 9; k++) {
        const y = ty + Math.random() * H * 0.05
        const x = Math.random() * W
        ctx.fillRect(x, y, W * (0.05 + Math.random() * 0.4), Math.max(1, H / 700))
      }
      const hs = Math.max(4, H * 0.014)
      ctx.drawImage(this.el, 0, H - hs, W, hs, (Math.random() - 0.3) * W * 0.02, H - hs, W, hs)
      ctx.fillStyle = 'rgba(255,255,255,0.05)'
      ctx.fillRect(0, H - hs, W, hs)
    }
    if (this.scan) {
      ctx.globalAlpha = 0.4
      ctx.fillStyle = this.scan
      ctx.fillRect(0, 0, W, H)
      ctx.globalAlpha = 1
    }
    if (this.grain) {
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = 0.3
      ctx.fillStyle = this.grain
      ctx.save()
      if (!still) ctx.translate(Math.random() * 64, Math.random() * 64)
      ctx.fillRect(-64, -64, W + 64, H + 64)
      ctx.restore()
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    const vg = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.38,
      W / 2,
      H / 2,
      Math.hypot(W, H) * 0.62,
    )
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, 'rgba(0,0,0,0.58)')
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, W, H)
  }

  /** The dashboard, top right: words a minute on a dial, the heat on a tach, today's words. */
  private hud(v: View, d: DriveOptions) {
    const { ctx, W, H } = this
    const { L, heat } = v
    const bh = H * 0.105
    const bw = bh * 3.5
    const m = H * 0.035
    const x0 = W - m - bw
    const y0 = m
    ctx.fillStyle = 'rgba(0,0,0,0.38)'
    ctx.fillRect(x0, y0, bw, bh)
    ctx.strokeStyle = rgb(L.grid, 0.45)
    ctx.lineWidth = Math.max(1, H / 900)
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, bw - 1, bh - 1)
    // The dial.
    const cx = x0 + bh * 0.58
    const cy = y0 + bh * 0.56
    const R = bh * 0.38
    const a0 = Math.PI * 0.8
    const span = Math.PI * 1.4
    ctx.strokeStyle = rgb(L.grid, 0.5)
    ctx.lineWidth = Math.max(1.5, bh * 0.03)
    ctx.beginPath()
    ctx.arc(cx, cy, R, a0, a0 + span)
    ctx.stroke()
    ctx.beginPath()
    for (let k = 0; k <= 6; k++) {
      const a = a0 + (k / 6) * span
      ctx.moveTo(cx + Math.cos(a) * R * 0.82, cy + Math.sin(a) * R * 0.82)
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
    }
    ctx.stroke()
    const na = a0 + clamp01(this.wpm / 120) * span
    ctx.strokeStyle = rgb(L.tail)
    ctx.lineWidth = Math.max(1.5, bh * 0.035)
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(na) * R * 0.92, cy + Math.sin(na) * R * 0.92)
    ctx.stroke()
    ctx.fillStyle = rgb(L.hot)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 ${Math.round(bh * 0.24)}px ${MONO}`
    ctx.fillText(String(Math.round(this.wpm)), cx, cy + R * 0.42)
    ctx.font = `600 ${Math.round(bh * 0.13)}px ${MONO}`
    ctx.fillStyle = rgb(L.grid, 0.9)
    ctx.fillText(d.labels.wpm, cx, y0 + bh * 0.93)
    // The tach: the writing's heat, in segments.
    const tx = x0 + bh * 1.18
    const tw = bw - (tx - x0) - bh * 0.12
    const n = 16
    const sw = tw / n
    for (let i = 0; i < n; i++) {
      const on = heat * n > i
      const col = i < 10 ? L.grid : i < 13 ? L.accent : L.tail
      const h = bh * (0.1 + (i / n) * 0.2)
      ctx.fillStyle = rgb(col, on ? 0.95 : 0.15)
      ctx.fillRect(tx + i * sw, y0 + bh * 0.42 - h, sw * 0.7, h)
    }
    // The odometer: today's words.
    const digits = String(Math.min(99999, Math.max(0, Math.round(d.today)))).padStart(5, '0')
    const dw = tw / 5
    ctx.font = `700 ${Math.round(bh * 0.22)}px ${MONO}`
    for (let i = 0; i < 5; i++) {
      const x = tx + i * dw
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      ctx.fillRect(x, y0 + bh * 0.5, dw * 0.86, bh * 0.28)
      ctx.fillStyle = rgb(i === 4 ? L.tail : L.hot)
      ctx.fillText(digits[i]!, x + dw * 0.43, y0 + bh * 0.645)
    }
    ctx.font = `600 ${Math.round(bh * 0.13)}px ${MONO}`
    ctx.fillStyle = rgb(L.grid, 0.9)
    ctx.textAlign = 'left'
    ctx.fillText(d.labels.today, tx, y0 + bh * 0.93)
    // The route to the goal: a line with the car on it and the city at its end.
    if (d.goal > 0) {
      const ry = y0 + bh + H * 0.014
      const p = clamp01(d.today / d.goal)
      ctx.strokeStyle = rgb(L.grid, 0.4)
      ctx.lineWidth = Math.max(1, H / 700)
      ctx.beginPath()
      ctx.moveTo(x0, ry)
      ctx.lineTo(x0 + bw - bh * 0.25, ry)
      ctx.stroke()
      ctx.strokeStyle = rgb(L.accent)
      ctx.beginPath()
      ctx.moveTo(x0, ry)
      ctx.lineTo(x0 + (bw - bh * 0.25) * p, ry)
      ctx.stroke()
      ctx.fillStyle = rgb(L.hot)
      ctx.fillRect(x0 + (bw - bh * 0.25) * p - 2, ry - 2, 4, 4)
      ctx.fillStyle = rgb(L.accent)
      const cxp = x0 + bw - bh * 0.18
      for (const [dx, h] of [
        [0, 0.12],
        [0.06, 0.18],
        [0.12, 0.09],
      ] as const)
        ctx.fillRect(cxp + dx * bh, ry - h * bh + 2, bh * 0.045, h * bh)
    }
  }

  /** The tape's own display, top left: play, the tape speed and the time on the counter. */
  private counter(v: View, d: DriveOptions) {
    const { ctx, H } = this
    const m = H * 0.035
    const sec = Math.max(0, Math.floor(v.t))
    const hms = `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
    ctx.font = `700 ${Math.round(H * 0.028)}px ${MONO}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const lines = [`▶ ${d.labels.play}`, hms]
    lines.forEach((s, i) => {
      const y = m + i * H * 0.036
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.fillText(s, m + 2, y + 2)
      ctx.fillStyle = 'rgba(255,255,255,0.86)'
      ctx.fillText(s, m, y)
    })
  }

  // ---------------------------------------------------------------- helpers
  /** A quad on the ground from two depths: near left, near right, far right, far left. */
  private quad(x0: number, y0: number, x1: number, x2: number, y1: number, x3: number) {
    const ctx = this.ctx
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y0)
    ctx.lineTo(x2, y1)
    ctx.lineTo(x3, y1)
    ctx.closePath()
    ctx.fill()
  }

  private scanlines(): CanvasPattern | null {
    const step = Math.max(2, Math.round(this.H / 360))
    const c = surface(4, step * 2)
    const x = ctxOf(c)
    x.fillStyle = 'rgba(0,0,0,0.34)'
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
      img.data[i + 3] = r() < 0.5 ? 0 : 12 + r() * 24
    }
    x.putImageData(img, 0, 0)
    return this.ctx.createPattern(c as CanvasImageSource, 'repeat')
  }
}

/** A size in pixels of one unit at depth `z`. */
const F2 = (v: View, z: number) => v.F / z

/** What every part of a frame shares: the horizon, the projection and the light. */
interface View {
  hz: number
  F: number
  X: (x: number, z: number) => number
  Y: (y: number, z: number) => number
  /** Where the road meets the horizon on screen. */
  hx: number
  L: Sky
  t: number
  heat: number
  /** How far into the goal's flyover, as an envelope 0 to 1. */
  gk: number
  still: boolean
}
