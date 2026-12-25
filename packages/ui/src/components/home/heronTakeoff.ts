// The heron's take-off, so it reads as one move from whatever pose it holds.
//
// The heron files share one drawing: seven paths with the same points, animated by SMIL. heronPose
// works out the pose a standing heron shows at an instant (from its own <animate> timing, which
// every engine can do, rather than read back from the browser); flyOff takes off from it, drawing
// every frame from the rig; flyIn is the other half, the landing; settleHeron eases a heron back
// to standing.

import {
  BRAKE,
  CROUCH_UP,
  FLY_UP,
  GLIDE,
  LAYERS,
  STAND,
  blend,
  deg,
  drawHeron,
  pathOf,
  pose,
  type Pose,
  type Poly,
  type WingPose,
} from '../../focus/heronRig'

const NUM = /-?\d+(?:\.\d+)?/g

function bezierY(x1: number, y1: number, x2: number, y2: number, u: number): number {
  let lo = 0
  let hi = 1
  let s = u
  for (let i = 0; i < 24; i++) {
    s = (lo + hi) / 2
    const x = 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s
    if (x < u) lo = s
    else hi = s
  }
  return 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s
}

function mix(a: string, b: string, e: number): string {
  const to = b.match(NUM) ?? []
  let k = 0
  return a.replace(NUM, (x) => (+x + (+(to[k++] ?? x) - +x) * e).toFixed(1))
}

/** What an <animate> on `d` shows `now` seconds into its svg's clock. */
function valueAt(anim: Element, now: number): string {
  const values = (anim.getAttribute('values') ?? '').split(';')
  const times = (anim.getAttribute('keyTimes') ?? '').split(';').map(Number)
  const splines = (anim.getAttribute('keySplines') ?? '').split(';').map((s) =>
    s
      .trim()
      .split(/[\s,]+/)
      .map(Number),
  )
  const dur = parseFloat(anim.getAttribute('dur') ?? '1') || 1
  const begin = parseFloat(anim.getAttribute('begin') ?? '0') || 0
  const elapsed = Math.max(0, now - begin)
  const t =
    anim.getAttribute('repeatCount') === 'indefinite'
      ? (elapsed % dur) / dur
      : Math.min(1, elapsed / dur)
  let i = 0
  while (i < times.length - 2 && t > times[i + 1]!) i++
  const span = times[i + 1]! - times[i]!
  const u = span > 0 ? (t - times[i]!) / span : 1
  const sp = splines[i]
  const e = sp?.length === 4 ? bezierY(sp[0]!, sp[1]!, sp[2]!, sp[3]!, u) : u
  return mix(values[i]!, values[i + 1] ?? values[i]!, e)
}

/** The heron's paths as `svg` shows them right now. */
export function heronPose(svg: SVGSVGElement): string[] {
  const now = svg.getCurrentTime()
  return [...svg.querySelectorAll('path')].map((p) => {
    const a = p.querySelector('animate[attributeName="d"]')
    return a ? valueAt(a, now) : (p.getAttribute('d') ?? '')
  })
}

/** The paths of a heron file's resting drawing (its own `d`s), to ease into with settleHeron. */
export function heronPaths(svgText: string): string[] {
  return [...svgText.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map((m) => m[1]!)
}

/**
 * Eases the heron in `svg` from the pose it holds back to standing (each path's own `d`, the pose
 * every heron file starts from), or to `to` (another heron's paths, see heronPaths), over `dur`
 * seconds, and holds it there. Returns a function that stops it where it is.
 *
 * The running SMIL animations are never changed in place: an engine may redraw a changed
 * <animate> from its first frame, or from the path's own `d`, for a frame, which shows as a
 * flicker. Instead, in one task, each path takes the pose as its `d` and the animations are
 * removed, then the frames are drawn by script. The svg is spent afterwards: show the drawing
 * afresh.
 */
export function settleHeron(svg: SVGSVGElement, dur = 0.7, to?: string[]): () => void {
  const from = heronPose(svg)
  const paths = [...svg.querySelectorAll('path')]
  const rest = paths.map((p, i) => to?.[i] ?? p.getAttribute('d') ?? '')
  paths.forEach((p, i) => from[i] && p.setAttribute('d', from[i]))
  for (const a of svg.querySelectorAll('animate, animateTransform')) a.remove()
  let frame = 0
  const start = performance.now()
  const step = (now: number) => {
    const u = Math.min(1, (now - start) / (dur * 1000))
    const e = bezierY(0.4, 0, 0.2, 1, u)
    paths.forEach((p, i) => from[i] && rest[i] && p.setAttribute('d', mix(from[i], rest[i], e)))
    if (u < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
  return () => cancelAnimationFrame(frame)
}

// ------------------------------------------------------------------ the take-off, drawn live
//
// flyOff draws the take-off frame by frame from the focus heron's rig (focus/heronRig.ts), the
// rig every heron file is drawn from, so the bird can move as a heron does rather than through a
// handful of keyframes:
//
//   - it gathers itself: a slow crouch, neck drawn forward, wings half lifted;
//   - it springs: the legs straighten and the body rears up as the wings reach the top;
//   - the first downstroke is the deep, slow one that lifts it, the feet leave the line;
//   - then it beats: a long full downstroke, a quicker upstroke with the hand half folded, the far
//     wing a beat behind, the body lifted by each downstroke while the head holds steady;
//   - the legs hang, then swing back to trail; the neck folds into its S; the crest lies flat;
//   - it climbs steeply, then levels out, getting smaller as it goes away over the page, and
//     fades into the paper as it goes.

/** One-colour drawing: the eye is cut out of the body, no snow (studio/still-water/heron/brand.ts). */
const PARTS = LAYERS.filter((l) => l !== 'eye' && l !== 'snow')

function drawnPaths(p: Pose, place: (x: number, y: number) => [number, number]): string[] {
  const h = drawHeron(p, { eyeHole: true })
  return PARTS.map((l) => pathOf(h[l].map((poly): Poly => poly.map(([x, y]) => place(x, y)))))
}

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}
function boxOf(ds: string[]): Box {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const d of ds) {
    const n = (d.match(NUM) ?? []).map(Number)
    for (let i = 0; i + 1 < n.length; i += 2) {
      b.x0 = Math.min(b.x0, n[i]!)
      b.x1 = Math.max(b.x1, n[i]!)
      b.y0 = Math.min(b.y0, n[i + 1]!)
      b.y1 = Math.max(b.y1, n[i + 1]!)
    }
  }
  return b
}

/** The rig's units into a heron file's, worked out the way brand.ts placed the standing bird. */
function placerFor(standing: string[]): (x: number, y: number) => [number, number] {
  const old = boxOf(standing)
  const mine = boxOf(drawnPaths(STAND, (x, y) => [x, y]))
  const k = (old.y1 - old.y0) / (mine.y1 - mine.y0)
  const dx = (old.x0 + old.x1) / 2 - ((mine.x0 + mine.x1) / 2) * k
  const dy = old.y1 - mine.y1 * k
  return (x, y) => [x * k + dx, y * k + dy]
}

const smooth = (u: number) => u * u * (3 - 2 * u)
const clamp01 = (u: number) => Math.min(1, Math.max(0, u))
type Ease = (u: number) => number
const curve =
  (x1: number, y1: number, x2: number, y2: number): Ease =>
  (u) =>
    bezierY(x1, y1, x2, y2, u)

/** Poses through time, each eased in from the one before. */
function track(keys: { at: number; pose: Pose; ease?: Ease }[], t: number): Pose {
  let i = 0
  while (i < keys.length - 2 && t > keys[i + 1]!.at) i++
  const a = keys[i]!
  const b = keys[i + 1] ?? a
  const span = b.at - a.at
  const u = span > 0 ? clamp01((t - a.at) / span) : 1
  return blend(a.pose, b.pose, (b.ease ?? smooth)(u))
}

// The body through the take-off (the wings are worked out on their own, below).
/** Gathered to spring: low on bent legs, the neck drawn forward and the bill level. */
const GATHER = pose(
  {
    hip: [-2, -110],
    tilt: 12 * deg,
    head: [88, -232],
    beak: 4 * deg,
    neck: [0.5, 0.45],
    bend: [18, -4, -30, 8],
    crest: 1.5,
  },
  CROUCH_UP,
)
/** Pushing off: legs straight, the body reared up, the head thrown up and forward. */
const SPRING = pose(
  {
    hip: [6, -146],
    tilt: -18 * deg,
    head: [74, -286],
    beak: -2 * deg,
    neck: [0.45, 0.42],
    bend: [16, -6, -26, 8],
    crest: 2.5,
    plumes: 0.9,
    legs: [
      [
        [18, -72],
        [20, 2],
      ],
      [
        [2, -74],
        [-4, 2],
      ],
    ],
  },
  CROUCH_UP,
)
/** Just up: legs hanging, the neck starting to fold, still nose up. */
const LIFT = pose(
  {
    hip: [0, -154],
    tilt: -14 * deg,
    head: [70, -236],
    beak: 2 * deg,
    neck: [0.42, 0.4],
    bend: [16, 12, -10, 16],
    crest: -0.5,
    plumes: 0.75,
    legs: [
      [
        [-6, -92],
        [-30, -34],
      ],
      [
        [-4, -94],
        [-26, -38],
      ],
    ],
  },
  FLY_UP,
)
/** Climbing away: the heron in flight (the neck in its S, legs trailed), a little nose up. */
const CLIMB = pose({ tilt: -9 * deg }, FLY_UP)
const CRUISE = pose({ tilt: -4 * deg }, FLY_UP)

/** When it leaves the line, and how long the whole take-off lasts, in seconds. */
const LIFT_OFF = 0.46
export const FLY_OFF_SECONDS = 1.8
/** The wings reach the top of the first stroke here, and beat from then on. */
const BEATS_FROM = 0.48

const BODY = [
  { at: 0, pose: STAND },
  { at: 0.3, pose: GATHER, ease: curve(0.45, 0, 0.55, 1) },
  { at: LIFT_OFF, pose: SPRING, ease: curve(0.3, 0, 0.2, 1) },
  { at: 0.82, pose: LIFT, ease: curve(0.4, 0, 0.4, 1) },
  { at: 1.28, pose: CLIMB },
  { at: FLY_OFF_SECONDS, pose: CRUISE },
]

/** The beat's phase: about 2.3 beats a second as it labours up, easing to 2 as it gets going. */
function phase(t: number): number {
  const s = Math.max(0, t - BEATS_FROM)
  // ∫ f dt for f falling from 2.3 to 2.0 over the first second.
  const f0 = 2.3
  const f1 = 2.0
  const r = Math.min(s, 1)
  const turns = f0 * r + ((f1 - f0) * r * r) / 2 + f1 * Math.max(0, s - 1)
  // Starts with the wings at the top (w = π/2 below).
  return 1.24 + turns * Math.PI * 2
}
/** The stroke's angle: slow and full on the way down, quicker on the way up. */
const stroke = (ph: number) => ph + 0.35 * Math.sin(ph)

/** One wing at `t`: lifted through the gather and spring, then beating. */
function wingAt(t: number, lag: number, scale: number): Pose['wing'] {
  if (t < BEATS_FROM) {
    // Folded → half open as it gathers → fully up at the top of the first stroke.
    if (t < 0.3) {
      const e = smooth(clamp01((t - 0.06) / 0.24))
      return { open: 0.32 * e, th: 30 * deg * e * scale }
    }
    const e = curve(0.3, 0, 0.3, 1)(clamp01((t - 0.3) / (BEATS_FROM - 0.3)))
    return { open: 0.32 + 0.68 * e, th: (30 + 52 * e) * scale * deg }
  }
  const w = stroke(phase(t - lag))
  const s = t - BEATS_FROM
  // The first strokes are the deepest; it settles into a steadier beat.
  const settle = smooth(clamp01(s / 0.9))
  const amp = 70 - 12 * settle
  const bias = 12 - 4 * settle
  // On the way up the hand folds in, so the wing shows shorter.
  const up = Math.max(0, Math.cos(w))
  return { open: 1 - 0.3 * up, th: (bias + amp * Math.sin(w)) * scale * deg }
}

export interface FlyOffOptions {
  /** Where it flies to, in px from where it stands: right and up (y negative). */
  to: { x: number; y: number }
  /** How small it is when it fades out, against its size standing. */
  far?: number
}

/**
 * The heron in `svg` takes off from the pose it holds (`from`, see heronPose) and flies away to
 * `to`, drawn frame by frame from the rig; `el` (the box the svg fills, its transform origin at
 * the feet) carries it across the page. The svg's own animations are removed, so the svg is spent
 * afterwards. Resolves when it has gone.
 */
export function flyOff(
  svg: SVGSVGElement,
  el: HTMLElement,
  from: string[],
  opts: FlyOffOptions,
): Promise<void> {
  const paths = [...svg.querySelectorAll('path')]
  // Every heron file's own drawing is the standing bird: it says where the rig's bird goes. It
  // is kept, so a second take-off from the same svg places the bird the same way.
  for (const p of paths) p.dataset.rest ??= p.getAttribute('d') ?? ''
  const place = placerFor(paths.map((p) => p.dataset.rest!))
  // Then, in this same task, the pose shown now, so no frame shows the file's own.
  paths.forEach((p, i) => from[i] && p.setAttribute('d', from[i]))
  for (const a of svg.querySelectorAll('animate, animateTransform')) a.remove()
  for (const g of svg.querySelectorAll('g[transform]')) g.removeAttribute('transform')
  el.style.transform = 'none'
  el.style.opacity = ''
  // It fades from the opacity its place gives it.
  const shade = parseFloat(getComputedStyle(el).opacity) || 1
  const pxPerUnit = el.getBoundingClientRect().height / (svg.viewBox?.baseVal?.height || 450)
  const far = opts.far ?? 0.48
  const { x: X, y: Y } = opts.to
  // The flight line: up steeply off the line, then levelling out as it gets going.
  const P1 = [0.05 * X, 0.46 * Y]
  const P2 = [0.4 * X, 0.88 * Y]
  const along = (u: number, k: 0 | 1) => {
    const v = 1 - u
    return 3 * v * v * u * P1[k]! + 3 * v * u * u * P2[k]! + u * u * u * (k ? Y : X)
  }

  return new Promise((resolve) => {
    let frame = 0
    // A hidden window draws no frames: the take-off still ends on time.
    const late = window.setTimeout(() => done(), FLY_OFF_SECONDS * 1000 + 400)
    const done = () => {
      cancelAnimationFrame(frame)
      clearTimeout(late)
      el.style.opacity = '0'
      resolve()
    }
    const start = performance.now()
    const step = (now: number) => {
      const t = (now - start) / 1000
      const p = track(BODY, t)
      p.wing = wingAt(t, 0, 1)
      p.far = wingAt(t, 0.035, 0.92)
      // The air it pushes down lifts the body on each downstroke; the head holds still.
      const beating = t > BEATS_FROM ? smooth(clamp01((t - BEATS_FROM) / 0.2)) : 0
      const w = stroke(phase(t))
      const bob = Math.sin(w) * 2.4 * beating
      if (beating) {
        const steady = (bob / pxPerUnit) * 0.55
        p.head = [p.head[0], p.head[1] - steady]
        // Hanging legs swing back a little with each downstroke.
        const sway = Math.cos(w) * 6 * beating * (1 - smooth(clamp01((t - 0.8) / 0.4)))
        p.legs = p.legs.map(([heel, foot]) => [heel, [foot[0] + sway, foot[1]]]) as Pose['legs']
      }
      let ds = drawnPaths(p, place)
      // Out of whatever it was doing when Start writing was pressed.
      const into = smooth(clamp01(t / 0.16))
      if (into < 1) ds = ds.map((d, i) => (from[i] ? mix(from[i], d, into) : d))
      paths.forEach((path, i) => ds[i] && path.setAttribute('d', ds[i]))

      // Across the page: nothing until the feet leave the line, then up and away, a heavy bird
      // getting going; smaller as it goes off, and fading into the paper at the end.
      const s = clamp01((t - LIFT_OFF) / (FLY_OFF_SECONDS - LIFT_OFF))
      const u = s * (0.62 + 0.38 * s)
      const k = 1 - (1 - far) * Math.pow(s, 1.25)
      const x = along(u, 0)
      const y = along(u, 1) + bob * k
      el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${k.toFixed(4)})`
      el.style.opacity = String(shade * (1 - smooth(clamp01((s - 0.58) / 0.42))))
      if (t < FLY_OFF_SECONDS) frame = requestAnimationFrame(step)
      else done()
    }
    frame = requestAnimationFrame(step)
  })
}

// ------------------------------------------------------------------ the landing, drawn live
//
// flyIn is the take-off's other half, from the same rig. The title page closes back into the blank
// book with its heron on it, and the heron is the one that comes home: it does not shrink with the
// paper, it steps off the title's rule and comes down to the water as the page closes under it.
//
//   - its weight drops a little and its wings open: it steps off, it does not spring;
//   - wings high and forward to brake, body upright, legs reaching down, it drops with short quick
//     strokes, the body held up by each one while the head stays still;
//   - the feet meet the water with the wings at the top of the last stroke; the knees take the
//     weight, the body dips and comes back up;
//   - the wings fold in two moves, a big fold and then a tuck with a shake; the crest lifts and
//     lies flat again;
//   - it eases into the standing drawing, and the card's own heron goes on from there.
//
// With no heron on the page to bring (closed from a later step, or the template dialog), it
// comes flying in over the cover's top left corner instead, as if it had gone round: it went off
// over the right, and it faces right.

/** A heron drawing on screen: the middle of its viewBox, in px, and how many px one unit is. */
export interface Spot {
  x: number
  y: number
  ppu: number
}

const viewOf = (svg: SVGSVGElement) => {
  const vb = svg.viewBox?.baseVal
  return { w: vb?.width || 470, h: vb?.height || 450 }
}

/** Where the heron in `svg` shows on screen; `box` is the element it fills, untransformed. */
export function spotOf(box: Element, svg: SVGSVGElement): Spot {
  const r = box.getBoundingClientRect()
  const { w, h } = viewOf(svg)
  // The svg meets its box: its viewBox is scaled to fit and centred.
  return {
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    ppu: Math.min(r.width / w, r.height / h),
  }
}

/** How far a heron file moves its whole drawing right now (a landing comes in from off it). */
export function heronOffset(svg: SVGSVGElement): [number, number] {
  const a = svg.querySelector('animateTransform[type="translate"]')
  const v = a
    ? valueAt(a, svg.getCurrentTime())
    : (svg.querySelector('g[transform]')?.getAttribute('transform') ?? '')
  const [x = 0, y = 0] = (v.match(NUM) ?? []).map(Number)
  return [x, y]
}

/** Paths moved by `by`, in their units. */
export function shiftPaths(ds: string[], [dx, dy]: [number, number]): string[] {
  if (!dx && !dy) return ds
  return ds.map((d) => {
    let k = 0
    return d.replace(NUM, (n) => (+n + (k++ % 2 ? dy : dx)).toFixed(1))
  })
}

/** When the feet meet the water, and how long the whole landing lasts, in seconds. */
export const TOUCH_AT = 0.95
export const FLY_IN_SECONDS = TOUCH_AT + 0.75

/** Stepping off: the weight drops a little, the neck draws in. */
const STEP_OFF = pose({ head: [58, -262], beak: 6 * deg, crest: 1 }, blend(STAND, CROUCH_UP, 0.4))
/** Over the water: the legs reach for it, the body still upright. */
const REACH = pose(
  {
    tilt: -16 * deg,
    head: [58, -264],
    legs: [
      [
        [26, -64],
        [22, -6],
      ],
      [
        [6, -66],
        [-4, -8],
      ],
    ],
  },
  BRAKE,
)
/** The feet down, before the weight comes onto them. */
const CONTACT = pose(
  {
    hip: [2, -142],
    tilt: -6 * deg,
    head: [54, -272],
    beak: 8 * deg,
    legs: [
      [
        [18, -70],
        [20, 2],
      ],
      [
        [0, -72],
        [-6, 2],
      ],
    ],
  },
  BRAKE,
)
/** The weight on the knees: the body low, the head kept where it was. */
const TOUCH = pose(
  {
    hip: [2, -116],
    tilt: 8 * deg,
    head: [60, -254],
    beak: 6 * deg,
    neck: [0.48, 0.44],
    bend: [20, -6, -30, 8],
    crest: 2.5,
    legs: CROUCH_UP.legs,
  },
  STAND,
)
/** Back up, a little past standing, the feathers lifted. */
const REBOUND = pose(
  { hip: [4, -136], tilt: 14 * deg, head: [48, -292], crest: 2, ruffle: 0.6 },
  STAND,
)
const SETTLE = pose({ crest: 0.6, ruffle: 0.2 }, STAND)
/** Flying in: the bird in flight, coming down, a little nose down. */
const COMING_IN = pose({ tilt: 5 * deg }, GLIDE)

const T = TOUCH_AT
const DOWN = [
  { at: T, pose: CONTACT, ease: curve(0.45, 0, 0.6, 1) },
  // The weight comes on at once, and is taken more slowly.
  { at: T + 0.1, pose: TOUCH, ease: curve(0.15, 0.55, 0.4, 1) },
  { at: T + 0.32, pose: REBOUND, ease: curve(0.35, 0, 0.35, 1) },
  { at: T + 0.52, pose: SETTLE },
  { at: T + 0.68, pose: STAND },
]
const STEPPING = [
  { at: 0, pose: STAND },
  { at: 0.14, pose: STEP_OFF, ease: curve(0.45, 0, 0.55, 1) },
  { at: 0.42, pose: BRAKE, ease: curve(0.3, 0, 0.3, 1) },
  { at: 0.78, pose: REACH },
  ...DOWN,
]
const ARRIVING = [
  { at: 0, pose: COMING_IN },
  { at: 0.42, pose: COMING_IN },
  { at: 0.66, pose: BRAKE, ease: curve(0.4, 0, 0.3, 1) },
  { at: 0.8, pose: REACH },
  ...DOWN,
]

/** The beat: quick braking strokes, timed so the wings are at the top as the feet touch. */
const BEAT_HZ = 2.6
const beatPhase = (t: number) => Math.PI / 2 + 2 * Math.PI * BEAT_HZ * (t - T)
/** How far the strokes reach: none while it steps off, full in flight, short as it brakes. */
function strokeOf(t: number, arriving: boolean): { bias: number; amp: number; open: number } {
  if (arriving) {
    const b = smooth(clamp01((t - 0.4) / 0.3))
    return { bias: 10 + 44 * b, amp: 60 - 32 * b, open: 1 }
  }
  return {
    bias: 54,
    amp: 28 * smooth(clamp01((t - 0.22) / 0.2)),
    open: smooth(clamp01((t - 0.04) / 0.3)),
  }
}

/** One wing at `t`: braking strokes down to the water, then folded away in two moves. */
function landingWing(t: number, lag: number, scale: number, arriving: boolean): WingPose {
  const tt = t - lag
  const s = tt - T
  if (s >= 0) {
    // Held high a moment for balance, folded most of the way, then tucked in with a shake.
    if (s < 0.08) return { open: 1, th: 82 * scale * deg }
    if (s < 0.32) {
      const e = curve(0.4, 0, 0.3, 1)((s - 0.08) / 0.24)
      return { open: 1 - 0.72 * e, th: (82 - 60 * e) * scale * deg }
    }
    const e = smooth(clamp01((s - 0.32) / 0.24))
    const shake = Math.sin((s - 0.32) * 42) * 5 * (1 - e)
    return { open: 0.28 * (1 - e), th: (22 * (1 - e) + shake) * scale * deg }
  }
  const ph = beatPhase(tt)
  const { bias, amp, open } = strokeOf(tt, arriving)
  // On the way up the hand folds in, so the wing shows shorter.
  const up = Math.max(0, Math.cos(ph))
  return { open: open * (1 - 0.2 * up), th: open * (bias + amp * Math.sin(ph)) * scale * deg }
}

export interface FlyInOptions {
  /** Where it sets off from: the drawing it shows (heronPose), its spot, and the paper under it
   * then. Without it, it comes flying in over the paper's top left corner. */
  from?: { paths: string[]; at: Spot; on: DOMRect }
  /** Where it lands: the spot of the heron that stands there, and the paper it stands on. */
  to: { at: Spot; on: DOMRect }
  /** The paper under it at each frame: the page closing into the cover, then the cover. It keeps
   * its place on the paper, so the closing page carries it; and the paper clips it. */
  paper: () => DOMRect
  /** The feet are in the water. */
  onTouch?: () => void
}

/** The page's heron as the page closes into the blank book, handed to the card to land. */
export interface HeronHome {
  /** Its drawing (heronPose, moved by heronOffset), its spot, and the page then. */
  paths: string[]
  at: Spot
  on: DOMRect
  /** The closing page, then the cover. */
  paper: () => DOMRect
}

export interface Landing {
  /** Resolves true once it stands, false when stopped first. */
  done: Promise<boolean>
  /** It has touched down. */
  down: () => boolean
  /** Stops it where it is; returns the drawing it shows, for a take-off from there. */
  stop: () => string[]
}

/**
 * The heron in `svg` lands, drawn frame by frame from the rig: `el` (the box the svg fills, a
 * heron's size) is carried in `win`, a fixed window over the screen that follows the paper and
 * clips it. The svg's own animations are removed, so it is spent afterwards. It ends on the
 * standing drawing at `to`, so the heron standing there can take over in the same frame.
 */
export function flyIn(
  svg: SVGSVGElement,
  el: HTMLElement,
  win: HTMLElement,
  opts: FlyInOptions,
): Landing {
  const paths = [...svg.querySelectorAll('path')]
  for (const p of paths) p.dataset.rest ??= p.getAttribute('d') ?? ''
  const rest = paths.map((p) => p.dataset.rest!)
  const place = placerFor(rest)
  for (const a of svg.querySelectorAll('animate, animateTransform')) a.remove()
  for (const g of svg.querySelectorAll('g[transform]')) g.removeAttribute('transform')
  const { from, to } = opts
  const arriving = !from
  const keys = arriving ? ARRIVING : STEPPING
  // Its own box, untransformed, and how big the drawing shows in it.
  const { w, h } = viewOf(svg)
  const W = el.offsetWidth
  const H = el.offsetHeight
  const ppuEl = Math.min(W / w, H / h) || 1
  const rel = (s: Spot, r: DOMRect): [number, number] => [
    (s.x - r.left) / (r.width || 1),
    (s.y - r.top) / (r.height || 1),
  ]
  const [u1, v1] = rel(to.at, to.on)
  // Flying in, it starts off the cover, above and to the left of where it lands.
  const [u0, v0] = from ? rel(from.at, from.on) : [-0.55, -0.2]
  const ppu0 = from?.at.ppu ?? to.at.ppu
  const fromPaths = from?.paths
  // Stepping down, it leaves the rule as it opens its wings and slows as it nears the water.
  const drop = curve(0.42, 0, 0.5, 0.94)
  // Flying in, it comes on fast and level, and drops as it brakes.
  const across = curve(0.25, 0.5, 0.45, 1)
  const down = curve(0.45, 0.1, 0.5, 0.95)

  let shown = paths.map((p) => p.getAttribute('d') ?? '')
  let touched = false
  let frame = 0
  let over = false
  let resolve: (landed: boolean) => void = () => {}
  const done = new Promise<boolean>((r) => (resolve = r))
  const finish = (landed: boolean) => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    clearTimeout(late)
    if (landed) paths.forEach((p, i) => rest[i] && p.setAttribute('d', rest[i]))
    resolve(landed)
  }
  // A hidden window draws no frames: the landing still ends on time.
  const late = window.setTimeout(() => finish(true), FLY_IN_SECONDS * 1000 + 400)

  const start = performance.now()
  const step = (now: number) => {
    const t = (now - start) / 1000
    const p = track(keys, t)
    p.wing = landingWing(t, 0, 1, arriving)
    p.far = landingWing(t, 0.035, 0.92, arriving)
    // Each stroke holds the body up; the head holds still. None once it is down.
    const ph = beatPhase(t)
    const beating = t < T ? strokeOf(t, arriving).amp / 28 : 0
    const calm = 1 - smooth(clamp01((t - (T - 0.18)) / 0.18))
    const lift = -Math.cos(ph) * 3 * Math.min(1, beating) * calm
    p.head = [p.head[0], p.head[1] + lift * 0.55]
    // Off the rule: a little up as the wings take it, then down with the page.
    const hop = arriving ? 0 : 20 * Math.sin(Math.PI * clamp01((t - 0.12) / 0.55))
    const alt = hop + lift
    let ds = drawnPaths(p, (x, y) => place(x, y - alt))
    if (fromPaths) {
      // Out of whatever it was doing on the page when it was closed.
      const into = smooth(clamp01(t / 0.18))
      if (into < 1) ds = ds.map((d, i) => (fromPaths[i] ? mix(fromPaths[i], d, into) : d))
    }
    // Into the standing drawing, so the heron standing there takes over without a seam.
    const home = smooth(clamp01((t - (T + 0.6)) / 0.15))
    if (home > 0) ds = ds.map((d, i) => (rest[i] ? mix(d, rest[i], home) : d))
    paths.forEach((path, i) => ds[i] && path.setAttribute('d', ds[i]))
    shown = ds

    // Its place on the paper, the paper on screen.
    let u: number
    let v: number
    if (arriving) {
      const s = clamp01(t / T)
      u = u0 + (u1 - u0) * across(s)
      v = v0 + (v1 - v0) * down(s)
    } else {
      const g = drop(clamp01((t - 0.16) / (T - 0.16)))
      u = u0 + (u1 - u0) * g
      v = v0 + (v1 - v0) * g
    }
    const ppu = ppu0 + (to.at.ppu - ppu0) * smooth(clamp01(t / 0.6))
    const r = opts.paper()
    win.style.left = `${r.left}px`
    win.style.top = `${r.top}px`
    win.style.width = `${r.width}px`
    win.style.height = `${r.height}px`
    const x = u * r.width - W / 2
    const y = v * r.height - H / 2
    el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(ppu / ppuEl).toFixed(4)})`

    if (!touched && t >= T) {
      touched = true
      opts.onTouch?.()
    }
    if (t < FLY_IN_SECONDS) frame = requestAnimationFrame(step)
    else finish(true)
  }
  // The first frame now, in this task: no frame shows the drawing as the file has it.
  step(start)
  return {
    done,
    down: () => touched,
    stop: () => {
      finish(false)
      return shown
    },
  }
}
