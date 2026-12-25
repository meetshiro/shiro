import {
  BRAKE,
  CATCH,
  CROUCH_UP,
  FLY_DOWN,
  GLIDE,
  LEAN,
  LOOK_DOWN,
  LOOK_UP,
  POISED,
  PREEN,
  PREEN_2,
  REST,
  STAND,
  STIR,
  STRETCH,
  STRIKE,
  SWALLOW,
  TOSS,
  WATCH,
  billTip,
  blend,
  deg,
  legRoot,
  pose,
  type Pose,
  type Pt,
} from './heronRig'

// What the Still Water heron does from moment to moment. It keeps to its scene's way of being
// (standing, fishing, asleep) and, now and then, does something: looks about, preens, stretches a
// wing, shifts its weight, blinks, takes a few steps along the shore. It answers the writer: the end
// of a sentence may send it after a fish, a goal or a finished sprint sends it up for a turn of the
// sky, a long pause turns its head to the page. Every move starts from the pose it holds, so nothing
// jumps.

export type HeronKind = 'stand' | 'hunt' | 'rest'

export interface HeronWeather {
  rain?: boolean
  snow?: boolean
}

/** Something the pond should answer: a ring where the bill or the feet touch the water. Points are
 * in the bird's units from its spot (x right, y down), already moved, sized and turned. */
export interface HeronEvent {
  kind: 'splash' | 'takeoff' | 'land' | 'step'
  at: Pt
}

/** How far the screen reaches from the bird's spot, in its units: left and right edges, and the
 * top (up from the water). */
export interface Bounds {
  left: number
  right: number
  top: number
}

interface Key {
  at: number
  pose: Pose
  /** How much the wings beat on their own at this key, 0 to 1. */
  flap?: number
  /** Arrive slowly, leave slowly; 'snap' jumps (off screen); 'linear' for dense keys. */
  ease?: 'smooth' | 'in' | 'out' | 'snap' | 'linear'
}

interface Action {
  name: string
  start: number
  keys: Key[]
  events: { at: number; kind: HeronEvent['kind']; where: 'bill' | 'feet' }[]
  /** Whether an answer to the writer may cut it short. */
  idle: boolean
  /** Move along one smooth curve through the keys' places (x, y, size), never stopping at a key. */
  path?: boolean
  done?: () => void
}

const ease = (k: Key['ease'], u: number) =>
  k === 'snap'
    ? 1
    : k === 'linear'
      ? u
      : k === 'in'
        ? u * u
        : k === 'out'
          ? 1 - (1 - u) * (1 - u)
          : u * u * (3 - 2 * u)

/** A place along a path through the keys at `u` seconds: a cubic through each pair of keys whose
 * slopes agree with the neighbours (Fritsch–Butland), so it neither stops at a key nor overshoots.
 * It starts and ends at rest, and goes straight on into and out of a snap. */
function along(keys: Key[], i: number, u: number, get: (p: Pose) => number): number {
  const n = keys.length
  const v = (j: number) => get(keys[j]!.pose)
  const slope = (j: number) => (v(j + 1) - v(j)) / Math.max(1e-6, keys[j + 1]!.at - keys[j]!.at)
  const tangent = (j: number) => {
    const inTo = j > 0 && keys[j]!.ease !== 'snap'
    const outOf = j < n - 1 && keys[j + 1]!.ease !== 'snap'
    if (inTo && outOf) {
      const d0 = slope(j - 1)
      const d1 = slope(j)
      if (d0 * d1 <= 0) return 0
      const h0 = keys[j]!.at - keys[j - 1]!.at
      const h1 = keys[j + 1]!.at - keys[j]!.at
      return (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1)
    }
    if (inTo && j < n - 1) return slope(j - 1)
    if (outOf && j > 0) return slope(j)
    return 0
  }
  const k0 = keys[i]!
  const k1 = keys[i + 1] ?? k0
  const h = k1.at - k0.at
  if (h <= 0 || k1.ease === 'snap') return u >= k1.at ? v(Math.min(n - 1, i + 1)) : v(i)
  const s = Math.min(1, Math.max(0, (u - k0.at) / h))
  const s2 = s * s
  const s3 = s2 * s
  return (
    (2 * s3 - 3 * s2 + 1) * v(i) +
    (s3 - 2 * s2 + s) * h * tangent(i) +
    (-2 * s3 + 3 * s2) * v(i + 1) +
    (s3 - s2) * h * tangent(i + 1)
  )
}

/** The heel between where the leg leaves the body and the foot, bent back like a heron's. */
function heel(root: Pt, foot: Pt, upper: number, lower: number): Pt {
  const dx = foot[0] - root[0]
  const dy = foot[1] - root[1]
  const d = Math.min(
    upper + lower - 0.01,
    Math.max(Math.abs(upper - lower) + 0.01, Math.hypot(dx, dy)),
  )
  const a = (upper * upper - lower * lower + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, upper * upper - a * a))
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  // Of the two places the joint can be, the one toward the back (smaller x).
  const p1: Pt = [root[0] + ux * a - uy * h, root[1] + uy * a + ux * h]
  const p2: Pt = [root[0] + ux * a + uy * h, root[1] + uy * a - ux * h]
  return p1[0] < p2[0] ? p1 : p2
}

/** A small seeded random, so two scenes do not move alike. */
function rng(seed: number) {
  let s = (seed * 16807) % 2147483647 || 1
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

const STEP = 22
const STEPS = 4
const ROAM = 120
/** A heron's wingbeat: slow and deep, about one a second. */
const BEAT = 1.05

export class HeronActor {
  private action: Action | null = null
  /** The pose shown. */
  private last: Pose
  /** The pose it holds under its breath, the wind in its crest, its look toward the page and its
   * blinks: what the next doing starts from. */
  private held: Pose
  /** How deeply it breathes: 1 asleep, 0 awake, easing from one to the other. */
  private sleep: number
  private dir = 1
  private home = 0
  private rand: () => number
  private nextIdle: number
  private blinkAt: number
  private lastKey = -1
  private look = 0
  private lastAnswer = -Infinity
  private clock = 0
  private bounds: Bounds = { left: -900, right: 400, top: 700 }
  private roam: [number, number] = [-ROAM, ROAM]
  private idles = 0
  /** What the pond should answer, taken by the painter each frame. */
  events: HeronEvent[] = []

  constructor(
    private kind: HeronKind,
    private weather: HeronWeather,
    seed: number,
    /** Which way it faces to begin with: 1 right, -1 left. */
    facing: 1 | -1 = 1,
    /** A heron to be watched (the website's): it soon sets off along the shore, and walks more
     * than it stands. */
    private lively = false,
  ) {
    this.dir = facing
    this.rand = rng(seed * 31 + 7)
    this.nextIdle = lively ? 2 + this.rand() * 1.5 : 6 + this.rand() * 10
    this.blinkAt = 2 + this.rand() * 3
    this.held = this.last = this.rest()
    this.sleep = kind === 'rest' ? 1 : 0
  }

  /** Where along the shore it shows now, in its units from its spot. */
  get x(): number {
    return this.last.x
  }

  /** Away on a flight: the painter leaves out its reflection and the rings at its legs. */
  get flying(): boolean {
    return this.last.y > 1
  }

  /** The pose it keeps between doings, for its scene and weather, where it stands now. */
  private rest(): Pose {
    let p: Pose
    if (this.kind === 'rest') p = pose(this.weather.rain ? { ruffle: 0.9, crest: -3 } : {}, REST)
    else if (this.kind === 'hunt') p = pose({}, WATCH)
    else p = pose({}, STAND)
    if (this.weather.snow)
      p = pose(
        {
          snow: 1,
          ruffle: 0.35,
          head: [p.head[0] - 2, p.head[1] + 18],
          bend: [p.bend[0] + 6, p.bend[1], p.bend[2] - 4, p.bend[3]],
        },
        p,
      )
    p.flip = this.dir
    p.x = this.home
    return p
  }

  /** How far along the shore it may walk from its spot, in its units: to the left (negative) and
   * to the right. */
  setRoam(left: number, right: number) {
    this.roam = [Math.min(0, left), Math.max(0, right)]
  }

  /** The screen's reach from the bird's spot, for flights. */
  setBounds(b: Bounds) {
    this.bounds = b
  }

  /** A key went down in the text. */
  typed(t: number) {
    this.lastKey = t
  }

  /** A sentence ended. Now and then the heron goes after a fish, or stirs in its sleep. */
  sentence(t: number) {
    this.lastKey = t
    if (this.action && !this.action.idle) return
    if (t - this.lastAnswer < 26) return
    if (this.rand() > 0.55) return
    this.lastAnswer = t
    this.settle()
    if (this.kind === 'rest') this.play(t, this.stir())
    else this.play(t, this.fish(this.rand() < 0.7))
  }

  /** Something calls it out of its rest: the head comes up from the shoulders, an eye opens, it
   * holds a long look, and it settles back. Awake already, it looks about. */
  wake(t: number) {
    if (this.action && !this.action.idle) return
    this.settle()
    if (this.kind !== 'rest') return this.play(t, this.lookAbout())
    const r = this.rest()
    const wet = this.weather.rain ? { ruffle: 0.6 } : {}
    const half = this.here(STIR, this.weather.rain ? { ruffle: 0.9 } : {})
    const up = this.here(STIR, {
      ...wet,
      head: [42, -246],
      beak: 5 * deg,
      neck: [0.44, 0.4],
      bend: [20, -6, -26, 8],
      thick: 0.82,
      crest: 1.2,
    })
    this.play(t, {
      name: 'wake',
      idle: true,
      events: [],
      keys: [
        { at: 1.1, pose: half },
        { at: 2.5, pose: up },
        { at: 7.5, pose: up },
        { at: 9, pose: half },
        { at: 10.8, pose: r },
      ],
    })
  }

  /** A goal reached or a sprint done: up for a turn of the sky, then back to its spot. */
  celebrate(t: number, toward?: 1 | -1) {
    if (this.action && !this.action.idle) return
    this.settle()
    // Asked to leave over one side, it turns that way as it gathers itself.
    if (toward) this.dir = toward
    this.play(t, this.flight(5))
  }

  /** The evening flock passes: it goes with them, and comes back after. */
  flyAway(t: number, seconds: number) {
    if (this.action && !this.action.idle) return
    this.settle()
    this.play(t, this.flight(Math.max(4, seconds - 12)))
  }

  /** The pose `t` seconds in. `wind` (-1 to 1) stirs the crest. */
  at(t: number, still: boolean, wind = 0): Pose {
    if (still) return (this.held = this.last = this.rest())
    const dt = Math.min(0.25, Math.max(0, t - this.clock))
    this.clock = t
    let p: Pose
    let flap = 0
    const a = this.action
    if (a) {
      const u = t - a.start
      const keys = a.keys
      let i = 0
      while (i < keys.length - 2 && u > keys[i + 1]!.at) i++
      const k0 = keys[i]!
      const k1 = keys[i + 1] ?? k0
      const span = k1.at - k0.at
      const e = span > 0 ? ease(k1.ease, Math.min(1, Math.max(0, (u - k0.at) / span))) : 1
      p = blend(k0.pose, k1.pose, e)
      if (a.path) {
        p.x = along(keys, i, u, (q) => q.x)
        p.y = Math.max(
          0,
          along(keys, i, u, (q) => q.y),
        )
        p.k = along(keys, i, u, (q) => q.k)
      }
      flap = (k0.flap ?? 0) + ((k1.flap ?? 0) - (k0.flap ?? 0)) * e
      for (const ev of a.events)
        if (ev.at <= u && ev.at > u - dt - 1e-6) this.emit(ev.kind, ev.where, p)
      if (u >= keys[keys.length - 1]!.at) {
        this.action = null
        a.done?.()
        this.nextIdle = t + this.idleGap()
      }
    } else {
      p = this.rest()
      if (t >= this.nextIdle) this.idle(t)
    }
    // Wings that beat by themselves through a flight: a long, full downstroke, then a quicker
    // upstroke with the hand half folded, and the body lifted a little by each downstroke.
    if (flap > 0) {
      const beat = (lag: number) => {
        const ph = ((t - lag) / BEAT) * Math.PI * 2
        return ph + 0.35 * Math.sin(ph)
      }
      const w = beat(0)
      const up = Math.max(0, Math.cos(w))
      const th = (Math.sin(w) * 62 + 4) * deg
      p.wing = {
        open: p.wing.open * (1 - 0.28 * flap * up),
        th: p.wing.th + (th - p.wing.th) * flap,
      }
      const w2 = beat(0.07)
      const th2 = (Math.sin(w2) * 56 + 4) * deg
      p.far = {
        open: p.far.open * (1 - 0.28 * flap * Math.max(0, Math.cos(w2))),
        th: p.far.th + (th2 - p.far.th) * flap,
      }
      if (p.y > 1) {
        p.y -= Math.sin(w) * 5 * p.k * flap
        p.head = [p.head[0], p.head[1] - Math.sin(w) * 2 * flap]
      }
    }
    // What it holds, and what the next doing starts from. All that follows is laid over a copy,
    // frame by frame, so none of it is in a doing's first key to be laid on a second time.
    this.held = p
    p = { ...p }
    // Breath: deep and slow asleep, light awake, one easing into the other as it stirs and settles.
    const asleep = this.kind === 'rest' && !this.action
    this.sleep += ((asleep ? 1 : 0) - this.sleep) * Math.min(1, dt * 0.9)
    const light = Math.sin(t * 0.8) * 0.6
    const deep = (Math.sin(t * 1.3) + 1) * 1.4
    p.breath += light + (deep - light) * this.sleep * this.sleep * (3 - 2 * this.sleep)
    // The crest in the wind.
    p.crest += wind * 1.6 + Math.sin(t * 2.3) * 0.25 * Math.abs(wind)
    // A long pause in the writing: it turns its head toward the page (to the left of it).
    const want = !this.action && this.kind !== 'rest' && this.lastKey >= 0 && t - this.lastKey > 25
    this.look += ((want ? 1 : 0) - this.look) * Math.min(1, dt * 1.6)
    if (this.look > 0.002) {
      const toPage =
        this.dir > 0
          ? pose(
              { face: -1, beak: 8 * deg, head: [p.head[0] - 4, p.head[1] - 6], crest: p.crest + 1 },
              p,
            )
          : pose({ beak: -4 * deg, head: [p.head[0] + 2, p.head[1] - 10] }, p)
      p = blend(p, toPage, this.look * this.look * (3 - 2 * this.look))
    }
    // Blinks, while awake.
    if (t >= this.blinkAt) {
      if (t > this.blinkAt + 0.16) this.blinkAt = t + 2.5 + this.rand() * 5
      else p.eye *= 0.05
    }
    this.last = p
    return p
  }

  // ------------------------------------------------------------------ doings
  private play(t: number, a: Omit<Action, 'start'>) {
    // Each doing starts from the pose it holds now.
    a.keys.unshift({ at: 0, pose: this.held })
    this.action = { ...a, start: t }
  }

  /** Cut short in the middle of a walk, it is where it has got to, not where it set out from.
   * Called before the next doing is built, since a doing's poses are placed where it stands. */
  private settle() {
    if (this.action?.name === 'walk') this.home = this.last.x
  }

  private idleGap() {
    if (this.lively) return 2 + this.rand() * 3
    return this.kind === 'rest'
      ? 16 + this.rand() * 30
      : this.kind === 'hunt'
        ? 9 + this.rand() * 14
        : 10 + this.rand() * 20
  }

  private idle(t: number) {
    const r = this.rand()
    if (this.kind === 'rest') {
      this.play(t, this.weather.rain && r < 0.5 ? this.shake() : this.stir())
      return
    }
    if (this.kind === 'hunt') {
      // Watched, it sets off at once and walks twice before it does anything else.
      if (this.lively && this.idles++ < 2) return this.play(t, this.walk(1.7))
      const still = this.lively ? 0.16 : 0.45
      const walks = this.lively ? 0.84 : 0.8
      this.play(t, r < still ? this.lean() : r < walks ? this.walk(1.7) : this.lookAbout())
      return
    }
    this.play(
      t,
      r < 0.26
        ? this.lookAbout()
        : r < 0.44
          ? this.preen()
          : r < 0.58
            ? this.stretch()
            : r < 0.76
              ? this.shift()
              : this.walk(1.15),
    )
  }

  private here(p: Pose, over: Partial<Pose> = {}): Pose {
    const q = pose(over, p)
    q.flip = this.dir
    q.x = this.home
    if (this.weather.snow) q.snow = 1
    return q
  }

  private lookAbout(): Omit<Action, 'start'> {
    const r = this.rest()
    return {
      name: 'look',
      idle: true,
      events: [],
      keys: [
        { at: 1.8, pose: this.here(LOOK_UP) },
        { at: 3.8, pose: this.here(LOOK_UP) },
        { at: 5.2, pose: this.here(LOOK_DOWN) },
        { at: 7, pose: r },
      ],
    }
  }

  private preen(): Omit<Action, 'start'> {
    const r = this.rest()
    return {
      name: 'preen',
      idle: true,
      events: [],
      keys: [
        { at: 1.3, pose: this.here(PREEN) },
        { at: 1.7, pose: this.here(PREEN_2) },
        { at: 2.1, pose: this.here(PREEN) },
        { at: 2.6, pose: this.here(PREEN_2) },
        { at: 3.1, pose: this.here(PREEN) },
        { at: 4.4, pose: r },
      ],
    }
  }

  private stretch(): Omit<Action, 'start'> {
    const r = this.rest()
    return {
      name: 'stretch',
      idle: true,
      events: [],
      keys: [
        { at: 1.6, pose: this.here(STRETCH) },
        { at: 3.4, pose: this.here(STRETCH) },
        { at: 5, pose: r },
      ],
    }
  }

  /** The weight from one leg to the other, and back after a while. */
  private shift(): Omit<Action, 'start'> {
    const r = this.rest()
    const s = pose(
      {
        hip: [r.hip[0] - 4, r.hip[1] + 2],
        tilt: r.tilt + 2 * deg,
        head: [r.head[0] - 3, r.head[1] + 2],
      },
      r,
    )
    return {
      name: 'shift',
      idle: true,
      events: [],
      keys: [
        { at: 1.4, pose: s },
        { at: 6, pose: s },
        { at: 7.6, pose: r },
      ],
    }
  }

  private lean(): Omit<Action, 'start'> {
    const r = this.rest()
    return {
      name: 'lean',
      idle: true,
      events: [],
      keys: [
        { at: 2.6, pose: this.here(LEAN) },
        { at: 5.2, pose: this.here(LEAN) },
        { at: 7.2, pose: r },
      ],
    }
  }

  private stir(): Omit<Action, 'start'> {
    const r = this.rest()
    return {
      name: 'stir',
      idle: true,
      events: [],
      keys: [
        { at: 1.4, pose: this.here(STIR, this.weather.rain ? { ruffle: 0.9 } : {}) },
        { at: 4.2, pose: this.here(STIR, this.weather.rain ? { ruffle: 0.9 } : {}) },
        { at: 6, pose: r },
      ],
    }
  }

  /** Rain off its back: the feathers puffed and shaken twice. */
  private shake(): Omit<Action, 'start'> {
    const r = this.rest()
    const up = pose({ ruffle: 1.8, hip: [r.hip[0], r.hip[1] - 3], crest: 1 }, r)
    const flat = pose({ ruffle: 0.5 }, r)
    return {
      name: 'shake',
      idle: true,
      events: [],
      keys: [
        { at: 0.35, pose: up },
        { at: 0.6, pose: flat },
        { at: 0.85, pose: up },
        { at: 1.1, pose: flat },
        { at: 1.8, pose: r },
      ],
    }
  }

  /** A few slow, high steps along the shore, or a turn when it has gone far enough that way.
   * Each foot stays put on the ground while the body moves over it, then lifts and swings
   * through to land ahead; the heels follow from where the feet and the body are. */
  private walk(pace: number): Omit<Action, 'start'> {
    const r = this.rest()
    // As many steps as there is shore left that way; with room for fewer than two, it turns.
    const room = this.dir > 0 ? this.roam[1] - this.home : this.home - this.roam[0]
    const steps = Math.min(STEPS, Math.floor(room / STEP))
    const reach = STEP * steps
    if (steps < 2 || (this.idles > 2 || !this.lively ? this.rand() < 0.2 : false)) {
      const turned = pose({ flip: -this.dir }, r)
      return {
        name: 'turn',
        idle: true,
        events: [],
        keys: [
          { at: 0.8, pose: turned },
          { at: 1.4, pose: turned },
        ],
        done: () => {
          this.dir = -this.dir
        },
      }
    }
    // Leg lengths from the pose it stands in.
    const len = (k: number) => {
      const [h, f] = r.legs[k]!
      const root = legRoot(r, k)
      return [Math.hypot(h[0] - root[0], h[1] - root[1]), Math.hypot(f[0] - h[0], f[1] - h[1])]
    }
    const lens = [len(0), len(1)]
    const front = r.legs[0][1][0]
    // Where each foot is along the shore, from where the walk starts: the near foot ahead.
    const feet = [r.legs[0][1][0], r.legs[1][1][0]]
    const ground = [r.legs[0][1][1], r.legs[1][1][1]]
    const total = pace * steps
    // The body eases in and out over the whole walk, steady in the middle.
    const bodyAt = (u: number) => {
      const s = Math.min(1, Math.max(0, u / total))
      const ramp = 0.18
      const v = 1 / (1 - ramp)
      const g =
        s < ramp
          ? (v * s * s) / (2 * ramp)
          : s > 1 - ramp
            ? 1 - (v * (1 - s) * (1 - s)) / (2 * ramp)
            : v * (s - ramp / 2)
      return reach * g
    }
    const keys: Key[] = []
    const events: Action['events'] = []
    const PER = 10
    for (let j = 0; j < steps; j++) {
      // The far foot goes first, then they take turns; each lands as the front foot.
      const mover = j % 2 === 0 ? 1 : 0
      const from = feet[mover]!
      const to = STEP * (j + 1) + front
      for (let i = 1; i <= PER; i++) {
        const u = (j + i / PER) * pace
        const s = i / PER
        const b = bodyAt(u)
        const swing = Math.min(1, Math.max(0, (s - 0.12) / 0.72))
        const q = pose({}, r)
        q.x = this.home + this.dir * b
        // The body rides highest over the standing foot; the head goes forward, then waits.
        const lift = Math.sin(Math.PI * s)
        q.hip = [r.hip[0], r.hip[1] - 2.5 * lift]
        q.head = [r.head[0] + 7 * Math.sin(Math.PI * Math.min(1, s * 1.4)), r.head[1] - 2 * lift]
        q.tilt = r.tilt + 0.02 * lift
        const legs = [0, 1].map((k) => {
          const x = k === mover ? from + (to - from) * swing * swing * (3 - 2 * swing) : feet[k]!
          const foot: Pt = [x - b, ground[k]! - (k === mover ? 22 * Math.sin(Math.PI * swing) : 0)]
          const [up, low] = lens[k]!
          return [heel(legRoot(q, k), foot, up!, low!), foot] as [Pt, Pt]
        })
        q.legs = [legs[0]!, legs[1]!]
        keys.push({ at: u, pose: q, ease: 'linear' })
      }
      feet[mover] = to
      events.push({ at: (j + 0.86) * pace, kind: 'step', where: 'feet' })
    }
    // Settle back into its own stance where it has got to.
    const end = pose({}, r)
    end.x = this.home + this.dir * reach
    keys.push({ at: total + 0.6, pose: end })
    return {
      name: 'walk',
      idle: true,
      events,
      keys,
      done: () => {
        this.home = end.x
      },
    }
  }

  /** After a fish: poised, a slow lean, the strike, and with luck one to toss and swallow. */
  private fish(caught: boolean): Omit<Action, 'start'> {
    const r = this.rest()
    const keys: Key[] = [
      { at: 1, pose: this.here(POISED) },
      { at: 2.8, pose: this.here(LEAN) },
      { at: 3.6, pose: this.here(LEAN) },
      { at: 3.85, pose: this.here(STRIKE), ease: 'in' },
      { at: 4.3, pose: this.here(caught ? CATCH : STRIKE) },
    ]
    if (caught) {
      keys.push({ at: 5.2, pose: this.here(TOSS) })
      keys.push({ at: 5.8, pose: this.here(SWALLOW) })
      keys.push({ at: 6.4, pose: this.here(SWALLOW, { beak: -10 * deg }) })
      keys.push({ at: 8, pose: r })
    } else {
      keys.push({ at: 5.4, pose: this.here(POISED) })
      keys.push({ at: 7, pose: r })
    }
    return {
      name: 'fish',
      idle: false,
      events: [{ at: 3.85, kind: 'splash', where: 'bill' }],
      keys,
    }
  }

  /** Up off the water, away over the edge it faces, round behind the screen, and in again from the
   * other side, down onto its spot. */
  private flight(away: number): Omit<Action, 'start'> {
    const r = this.rest()
    const d = this.dir
    const b = this.bounds
    const out = d > 0 ? b.right + 260 : b.left - 260
    const back = d > 0 ? b.left - 320 : b.right + 320
    const fly = (p: Pose, x: number, y: number, k = 1) => {
      const q = this.here(p)
      q.x = x
      q.y = y
      q.k = k
      q.snow = 0
      return q
    }
    const t0 = this.kind === 'rest' ? 1.6 : 0
    const keys: Key[] = []
    if (t0) keys.push({ at: t0, pose: this.here(STIR) })
    keys.push(
      { at: t0 + 0.8, pose: this.here(CROUCH_UP) },
      { at: t0 + 1.3, pose: fly(BRAKE, this.home + d * 20, 40), ease: 'out' },
      { at: t0 + 2, pose: fly(FLY_DOWN, this.home + d * 90, 110), flap: 1 },
      { at: t0 + 4.8, pose: fly(GLIDE, out, b.top * 0.55, 0.9), flap: 1, ease: 'in' },
      { at: t0 + 4.8 + away, pose: fly(GLIDE, out, b.top * 0.55, 0.9), flap: 1 },
      { at: t0 + 4.81 + away, pose: fly(GLIDE, back, b.top * 0.75, 0.45), flap: 1, ease: 'snap' },
      {
        at: t0 + 9 + away,
        pose: fly(GLIDE, this.home - d * 160, 120, 0.85),
        flap: 0.7,
        ease: 'smooth',
      },
      { at: t0 + 10.6 + away, pose: fly(BRAKE, this.home - d * 18, 14), flap: 0, ease: 'out' },
      { at: t0 + 11.4 + away, pose: this.here(STAND), ease: 'smooth' },
      { at: t0 + 12.6 + away, pose: r },
    )
    return {
      name: 'flight',
      idle: false,
      path: true,
      events: [
        { at: t0 + 1.3, kind: 'takeoff', where: 'feet' },
        { at: t0 + 11.3 + away, kind: 'land', where: 'feet' },
      ],
      keys,
    }
  }

  private emit(kind: HeronEvent['kind'], where: 'bill' | 'feet', p: Pose) {
    const local: Pt = where === 'bill' ? billTip(p) : [0, 0]
    this.events.push({
      kind,
      at: [p.x + p.flip * p.k * local[0], p.k * local[1] - p.y],
    })
  }
}
