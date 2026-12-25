// The heron, drawn from one rig: a grey heron in the style of the Shiro mark (a dagger beak, a
// rounded crown, the eye left as paper, two crest plumes thrown back, a long S-neck with plumes off
// the breast). A pose is a handful of numbers; any two poses blend number by number, and every pose
// gives the same shapes with the same points, so the focus scenes can move the bird freely and the
// brand drawings (studio/still-water/heron/brand.ts) can animate between poses with SMIL.
//
// It gives the bird twice. Its shapes (Heron, LAYERS) are the whole silhouette in a few flat layers:
// what a one-colour drawing needs. Its plumage (Plumage) is what a painted bird has over that, laid
// on by heronPaint.ts. Change a shape and the brand drawings must be redrawn (brand.ts).
//
// Units: the standing bird is about 330 tall, facing right, feet on y = 0, y down. Self-contained
// (no imports) so the studio script can load it with Node's type stripping.

export type Pt = [number, number]
export type Poly = Pt[]

export interface WingPose {
  /** 0 folded on the back, 1 spread. */
  open: number
  /** The beat: the spread wing's angle, up positive, in radians. */
  th: number
}

export interface Pose {
  /** Where the bird stands or flies, from its spot, in its units: x along the shore, y up. */
  x: number
  y: number
  /** Size (smaller is farther off) and facing (1 right, -1 left). */
  k: number
  flip: number
  hip: Pt
  /** The body's lean: positive tips the breast down. */
  tilt: number
  head: Pt
  /** The beak's angle, down positive. */
  beak: number
  /** The head turned back over the shoulder: 1 forward, -1 looking behind. */
  face: number
  /** How far the neck's controls reach from its ends, and how they bend. */
  neck: Pt
  bend: [number, number, number, number]
  thick: number
  /** Breast plumes' length, crest lift, open bill, breath, feathers puffed. */
  plumes: number
  crest: number
  gape: number
  breath: number
  ruffle: number
  /** [heel, foot] for the near leg then the far one. */
  legs: [[Pt, Pt], [Pt, Pt]]
  wing: WingPose
  far: WingPose
  /** 1 open, 0 shut. */
  eye: number
  /** A fish across the bill, 0 to 1. */
  fish: number
  /** Snow on the back, 0 to 1. */
  snow: number
}

/** The shapes of one pose, layer by layer, back to front. */
export interface Heron {
  farWing: Poly[]
  farLeg: Poly[]
  /** Body, neck and head in one: the grey of the bird. */
  base: Poly[]
  /** The near wing, folded on the back or spread. */
  wing: Poly[]
  /** The black of a grey heron: bill, crest, the stripe over the eye, the foreneck streaks, the
   * patch at the bend of the wing. */
  accents: Poly[]
  nearLeg: Poly[]
  fish: Poly[]
  snow: Poly[]
  /** The eye, drawn in a light colour (unless it is cut out of `base`). */
  eye: Poly[]
}

export const LAYERS = [
  'farWing',
  'farLeg',
  'base',
  'wing',
  'accents',
  'nearLeg',
  'fish',
  'snow',
  'eye',
] as const satisfies readonly (keyof Heron)[]

/** What a painted heron has over a drawn one: the paler and darker parts of its plumage, laid over
 * the shapes above (heronPaint.ts). Every pose gives these with the same points too. */
export interface Plumage {
  /** Neck and head by themselves, to wash paler toward the head. */
  neck: Poly[]
  /** The pale foreneck and cheek. */
  throat: Poly[]
  /** The plumes hanging off the foreneck over the breast. */
  beard: Poly[]
  /** Light along the leading edge of the near wing. */
  sheen: Poly[]
  /** The dark flight feathers of the near wing, the fine lines that part them, and the far wing's. */
  flight: Poly[]
  barbs: Poly[]
  farFlight: Poly[]
  /** The pale plumes draped from the shoulders over the folded wing. */
  scapulars: Poly[]
  /** The lower mandible, paler and warmer than the rest of the bill. */
  bill: Poly[]
  /** The near leg's feathered thigh, to lay back over the top of the leg. */
  thigh: Poly[]
  iris: Poly[]
  pupil: Poly[]
  /** Where the neck leaves the body and where the head is: the neck pales from one to the other. */
  from: Pt
  to: Pt
  /** The body's top and bottom (y), for the light that falls on its back. */
  back: [number, number]
}

/** The standing bird's height, crest to feet. */
export const HERON_HEIGHT = 330

// ------------------------------------------------------------------ geometry
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]]
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k]
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const len = (a: Pt) => Math.hypot(a[0], a[1])
const norm = (a: Pt): Pt => mul(a, 1 / (len(a) || 1))
const rot = (p: Pt, a: number): Pt => [
  p[0] * Math.cos(a) - p[1] * Math.sin(a),
  p[0] * Math.sin(a) + p[1] * Math.cos(a),
]
export const deg = Math.PI / 180

/** A frame: points given in its own units land in the drawing, turned by `a` around `o`. */
const frame =
  (o: Pt, a: number, k = 1, sx = 1) =>
  (p: Pt): Pt =>
    add(o, rot([p[0] * k * sx, p[1] * k], a))

type Seg = [Pt, Pt, Pt, Pt]
function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ]
}

/** Points along a chain of cubic segments, `n` per segment, joins kept. */
function chain(segs: Seg[], n: number): Pt[] {
  const pts: Pt[] = []
  segs.forEach((s, i) => {
    for (let k = i === 0 ? 0 : 1; k <= n; k++) pts.push(bez(s[0], s[1], s[2], s[3], k / n))
  })
  return pts
}

/** A smooth line through `pts` (Catmull-Rom), as `n` points. */
function spline(pts: Pt[], n: number): Pt[] {
  const out: Pt[] = []
  const seg = pts.length - 1
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * seg
    const j = Math.min(seg - 1, Math.floor(u))
    const t = u - j
    const p0 = pts[Math.max(0, j - 1)]!
    const p1 = pts[j]!
    const p2 = pts[j + 1]!
    const p3 = pts[Math.min(seg, j + 2)]!
    out.push(bez(p1, add(p1, mul(sub(p2, p0), 1 / 6)), sub(p2, mul(sub(p3, p1), 1 / 6)), p2, t))
  }
  return out
}

/** A closed smooth loop through `pts`, as `n` points. */
function loop(pts: Pt[], n: number): Pt[] {
  const m = pts.length
  const out: Pt[] = []
  for (let i = 0; i < n; i++) {
    const u = (i / n) * m
    const j = Math.floor(u)
    const t = u - j
    const p0 = pts[(j - 1 + m) % m]!
    const p1 = pts[j % m]!
    const p2 = pts[(j + 1) % m]!
    const p3 = pts[(j + 2) % m]!
    out.push(bez(p1, add(p1, mul(sub(p2, p0), 1 / 6)), sub(p2, mul(sub(p3, p1), 1 / 6)), p2, t))
  }
  return out
}

/** A tapered stroke around a centre line: `w(t)` gives the half widths [left, right]. */
function stroke(line: Pt[], w: (t: number) => [number, number]): Poly {
  const L: Pt[] = []
  const R: Pt[] = []
  const n = line.length
  for (let i = 0; i < n; i++) {
    const d = norm(sub(line[Math.min(n - 1, i + 1)]!, line[Math.max(0, i - 1)]!))
    const nn: Pt = [-d[1], d[0]]
    const [wl, wr] = w(i / (n - 1))
    L.push(add(line[i]!, mul(nn, wl)))
    R.push(sub(line[i]!, mul(nn, wr)))
  }
  return [...L, ...R.reverse()]
}

function ellipse(c: Pt, rx: number, ry: number, a: number, n = 12): Poly {
  const out: Poly = []
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2
    out.push(add(c, rot([Math.cos(t) * rx, Math.sin(t) * ry], a)))
  }
  return out
}

const area = (poly: Poly) =>
  poly.reduce((s, p, i) => {
    const q = poly[(i + 1) % poly.length]!
    return s + p[0] * q[1] - q[0] * p[1]
  }, 0)

/** Every shape winds the same way, so overlapping shapes fill as one; a hole winds the other. A
 * shape shrunk to nothing keeps its points (and its winding), so poses still line up. */
function wind(poly: Poly, hole = false): Poly {
  const a = area(poly)
  if (Math.abs(a) < 1e-6) return poly
  return a > 0 !== hole ? poly : [...poly].reverse()
}

const smooth = (t: number) => t * t * (3 - 2 * t)
/** Through [t, v] stops, eased between them. */
const profile = (stops: [number, number][]) => (t: number) => {
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, v0] = stops[i]!
    const [t1, v1] = stops[i + 1]!
    if (t <= t1) return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0 || 1))
  }
  return stops[stops.length - 1]![1]
}

// ------------------------------------------------------------------ the bird
const BEAK = 56
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

/** A lens along a line: nothing at its ends, `w` wide (each side) where it is fullest. */
const lens = (line: Pt[], w: number, power = 0.8): Poly =>
  stroke(line, (t) => {
    const ww = w * Math.pow(Math.sin(Math.PI * t), power)
    return [ww, ww]
  })

/** A lance-shaped plume: fullest a third of the way along, then a long fine point. */
const lance = (line: Pt[], w: number): Poly =>
  stroke(line, (t) => {
    const ww = w * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6)), 0.85)
    return [ww, ww]
  })

function head(pose: Pose) {
  // Turned back, the head is the same drawing mirrored; a quick flick through the middle.
  const f = pose.face
  const sx = Math.sign(f || 1) * Math.max(0.3, Math.abs(f))
  const P = frame(pose.head, pose.beak, 1.3, sx)
  const g = pose.gape
  const segs: Seg[] = [
    // upper mandible, a long straight dagger with the faintest swell
    [
      [BEAK, 0.5 - g],
      [BEAK * 0.62, -2.3],
      [BEAK * 0.36, -4.1],
      [13, -5.3],
    ],
    // a flat forehead that carries the bill's line into a low crown, the mark's rounded cap
    [
      [13, -5.3],
      [8, -7.4],
      [3.5, -9.8],
      [-2.5, -10.2],
    ],
    [
      [-2.5, -10.2],
      [-8.5, -10.6],
      [-13.6, -8.2],
      [-15.2, -3.8],
    ],
    // the back of the head into the nape
    [
      [-15.2, -3.8],
      [-16.2, -0.4],
      [-15.4, 3.2],
      [-13, 5.3],
    ],
    // throat and chin
    [
      [-13, 5.3],
      [-8, 7.3],
      [-0.5, 6.9],
      [5.5, 5],
    ],
    // lower mandible back to the tip
    [
      [5.5, 5],
      [18, 3.2],
      [BEAK * 0.6, 2.4 + g],
      [BEAK, 1.1 + g],
    ],
  ]
  const outline = chain(segs, 7).map(P)
  const bill = [...chain([segs[5]!], 7), ...chain([segs[0]!], 7)].map(P)
  // The lower mandible by itself, where the bill is paler: from the chin to the tip, under the gape.
  const lower = [
    ...chain([segs[5]!], 7),
    [BEAK * 0.7, 0.9 + g * 0.6] as Pt,
    [BEAK * 0.4, 1 + g * 0.3] as Pt,
    [11, 0.4] as Pt,
  ].map(P)
  const eyeAt = P([2.8, -3.5])
  const eye = ellipse(eyeAt, 1.8 * 1.3, Math.max(0.05, 1.8 * 1.3 * pose.eye), pose.beak)
  const iris = ellipse(eyeAt, 2.5 * 1.3, Math.max(0.05, 2.5 * 1.3 * pose.eye), pose.beak, 14)
  const pupil = ellipse(
    P([3, -3.5]),
    1.25 * 1.3,
    Math.max(0.03, 1.25 * 1.3 * pose.eye),
    pose.beak,
    10,
  )
  // The pale of the face: the cheek under the eye, from the gape back to the nape.
  const cheek = loop(
    (
      [
        [10.5, -1.6],
        [4, -0.4],
        [-5, -1.2],
        [-12.4, 0.2],
        [-12.6, 3.6],
        [-7, 5.9],
        [0.5, 5.6],
        [7.5, 3.4],
      ] as Pt[]
    ).map(P),
    18,
  )
  // Two crest plumes thrown back from the nape, lifting in the wind; they hang, so as the head
  // tips down they stay nearer level.
  const lift = pose.crest
  const crest = (
    [
      [
        [-10, -7.2],
        [-27, -7.6 - lift],
        [-42, -3.6 - lift * 1.6],
        [-56, 5.5 - lift * 2],
      ],
      [
        [-11.5, -4.2],
        [-25, -3 - lift * 0.6],
        [-36, 2 - lift],
        [-46, 9.5 - lift * 1.4],
      ],
    ] as Pt[][]
  ).map((pts, i) =>
    stroke(
      spline(
        pts.map((q) => P(add(pts[0]!, rot(sub(q, pts[0]!), -0.6 * pose.beak * sx)))),
        14,
      ),
      (t) => {
        const w = (i ? 1.9 : 2.4) * Math.pow(1 - t, 0.8)
        return [w, w * 0.85]
      },
    ),
  )
  // The black stripe from over the eye back along the crown, widening into the crest.
  const stripe = stroke(
    spline([P([6.5, -6.6]), P([0, -8.3]), P([-7.5, -8.4]), P([-13.2, -5.6])], 10),
    (t) => {
      const w = 0.7 + 2.3 * smooth(Math.min(1, t * 1.25))
      return [w, w]
    },
  )
  // A fish held across the bill: a leaf of a body and a forked tail.
  const fs = pose.fish
  const fc: Pt = [BEAK * 0.84, 1]
  const fish = [
    ellipse(P(add(fc, [0, 2 * fs])), 4.6 * fs, 15 * fs, 0, 14),
    [
      P(add(fc, [0, 15 * fs])),
      P(add(fc, [-5.5 * fs, 24 * fs])),
      P(add(fc, [0, 20 * fs])),
      P(add(fc, [5.5 * fs, 24 * fs])),
    ],
  ]
  const nape = P([-7, 1.5])
  const napeDir = norm(rot([-0.35 * sx, 1], pose.beak))
  return { outline, bill, lower, cheek, crest, stripe, eye, iris, pupil, fish, nape, napeDir }
}

function body(pose: Pose) {
  const P = frame(pose.hip, pose.tilt)
  const b = pose.breath
  const r = pose.ruffle
  const segs: Seg[] = [
    // from the base of the neck over the shoulders
    [
      [38, -34],
      [28, -45 - b - r * 3],
      [6, -48 - b - r * 4],
      [-18, -44 - b - r * 3],
    ],
    // the long slope of the back down to the tail
    [
      [-18, -44 - b - r * 3],
      [-46, -39 - r * 2],
      [-74, -22],
      [-100, -2],
    ],
    // a short tail, then under it and along a lean belly
    [
      [-100, -2],
      [-94, 5],
      [-78, 7 + r * 2],
      [-58, 9 + r * 2],
    ],
    [
      [-58, 9 + r * 2],
      [-34, 14 + r * 3],
      [-8, 20 + r * 3],
      [14, 17 + r * 2],
    ],
    // up the deep breast to the throat
    [
      [14, 17 + r * 2],
      [36, 13 + r * 2],
      [51 + r * 3, 0],
      [51 + r * 2, -17],
    ],
    [
      [51 + r * 2, -17],
      [50, -26],
      [45, -32],
      [38, -34],
    ],
  ]
  const outline = chain(segs, 10).map(P)
  // Long grey plumes off the back, falling past the wing tips as a soft fringe at the tail; puffed
  // up in the rain, they stand off the back.
  const plumes = (
    [
      [
        [-30, -30],
        [-62, -22 - r * 6],
        [-90, -8 - r * 6],
        [-114, 7],
      ],
      [
        [-28, -20],
        [-60, -11 - r * 4],
        [-86, 1 - r * 4],
        [-108 - r * 6, 13],
      ],
      [
        [-30, -8],
        [-58, -1],
        [-80, 8],
        [-98, 18 + r * 4],
      ],
    ] as Pt[][]
  ).map((pts, i) =>
    stroke(spline(pts.map(P), 14), (t) => {
      const w =
        [8, 7.5, 6][i]! * (1 + r * 0.3) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.85)
      return [w * 0.5, w]
    }),
  )
  // The pale lance-shaped plumes that drape from the shoulders over the folded wing.
  const scapulars = (
    [
      [
        [24, -40],
        [-2, -41 - r * 5],
        [-36, -33 - r * 5],
        [-70, -15],
      ],
      [
        [20, -35],
        [-6, -34 - r * 4],
        [-36, -24 - r * 4],
        [-64, -5],
      ],
      [
        [15, -29],
        [-8, -26 - r * 3],
        [-32, -15 - r * 3],
        [-54, 2],
      ],
      [
        [10, -22],
        [-6, -18],
        [-22, -9],
        [-36, 4],
      ],
    ] as Pt[][]
  ).map((pts, i) => lance(spline(pts.map(P), 14), [3, 2.8, 2.5, 2.1][i]! * (1 + r * 0.25)))
  // Black at the bend of the wing, where it folds against the breast.
  const patch = stroke(spline([P([33, -30]), P([34, -20]), P([28, -9])], 8), (t) => {
    const w = 2.7 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1))
    return [w, w]
  })
  // Snow along the top of the back.
  const top = chain(segs.slice(0, 2), 10).map(P)
  const sn = pose.snow
  const snow = stroke(top.slice(2, 19), (t) => {
    const w = 6.5 * sn * Math.pow(Math.sin(Math.PI * t), 0.7)
    return [w, w * 0.35]
  })
  return {
    outline,
    plumes,
    scapulars,
    patch,
    snow,
    P,
    neckBase: P([39, -22]),
    neckDir: rot([0.15, -1], pose.tilt),
    leg: (k: number) => P(LEG_ROOT[k]!),
  }
}

/** Where each leg (near, then far) leaves the body, in the body's own frame. */
const LEG_ROOT: Pt[] = [
  [7, 12],
  [-3, 12],
]

function neck(base: Pt, baseDir: Pt, nape: Pt, napeDir: Pt, pose: Pose) {
  const reach = len(sub(nape, base))
  const c1 = add(add(base, mul(baseDir, reach * pose.neck[0])), [pose.bend[0], pose.bend[1]])
  const c2 = add(add(nape, mul(napeDir, reach * pose.neck[1])), [pose.bend[2], pose.bend[3]])
  const n = 30
  const line: Pt[] = []
  for (let i = 0; i < n; i++) line.push(bez(base, c1, c2, nape, i / (n - 1)))
  const th = pose.thick
  const w = profile([
    [0, 19.5 * th],
    [0.2, 10.4 * th],
    [0.5, 6.1 + pose.ruffle],
    [0.84, 5.3 + pose.ruffle * 0.5],
    [1, 6.9],
  ])
  const shape = stroke(line, (t) => [w(t), w(t)])
  // The throat side, wherever the neck runs: always the same side of its own line, so nothing
  // changes sides as the neck swings through level.
  const side = (i: number): Pt => {
    const d = norm(sub(line[Math.min(n - 1, i + 1)]!, line[Math.max(0, i - 1)]!))
    return [-d[1], d[0]]
  }
  const at = (t: number) => Math.round(t * (n - 1))
  // The pale foreneck: a band down the throat side, from under the chin to the breast.
  const throat: Poly = (() => {
    const out: Pt[] = []
    const inn: Pt[] = []
    for (let i = at(0.26); i <= at(0.98); i++) {
      const t = i / (n - 1)
      const k = Math.pow(Math.sin(Math.PI * clamp01((t - 0.24) / 0.76)), 0.55)
      out.push(add(line[i]!, mul(side(i), w(t) * 0.94)))
      inn.push(add(line[i]!, mul(side(i), w(t) * (0.94 - 0.82 * k))))
    }
    return [...out, ...inn.reverse()]
  })()
  // Plumes hanging off the foreneck over the breast, as on the mark.
  const plumes = [0.16, 0.23, 0.3, 0.37].map((t0, i) => {
    const i0 = at(t0)
    const s = side(i0)
    const root = add(line[i0]!, mul(s, w(t0) * 0.3))
    const down = norm(add([0.04, 1], mul(s, 0.26)))
    const L = (30 + i * 7) * pose.plumes * (1 + pose.ruffle * 0.3)
    const tip = add(root, mul(down, L))
    const bow = mul(s, 2 + i * 0.7)
    return stroke(
      spline([root, add(lerp(root, tip, 0.3), bow), add(lerp(root, tip, 0.68), bow), tip], 12),
      (t) => {
        const ww = 3.2 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.9)
        return [ww, ww]
      },
    )
  })
  // The dark streaks down the foreneck: fine broken dashes along the throat.
  const streaks = [0.42, 0.52, 0.62, 0.72, 0.82].map((t0, k) => {
    const i0 = at(t0)
    const off = (i: number) => add(line[i]!, mul(side(i), w(i / (n - 1)) * (k % 2 ? 0.46 : 0.56)))
    return lens([off(i0), off(i0 + 1), off(i0 + 2)], 0.85, 0.6)
  })
  return { shape, throat, plumes, streaks }
}

/** A leg: a slim shaft with its joint, and three toes that only open once the foot is off the
 * ground (standing, the foot is under the water). */
function leg(hip: Pt, heel: Pt, foot: Pt): Poly[] {
  const line = spline([hip, lerp(hip, heel, 0.5), heel, lerp(heel, foot, 0.5), foot], 26)
  const w = profile([
    [0, 3.4],
    [0.42, 2.5],
    [0.5, 3.6],
    [0.58, 2.3],
    [1, 1.9],
  ])
  const shaft = stroke(line, (t) => [w(t), w(t)])
  const d = norm(sub(foot, heel))
  const up = smooth(clamp01((-foot[1] - 3) / 12))
  const toes = [-0.26, 0.02, 0.28].map((a, i) => {
    const tip = add(foot, mul(rot(d, a), (i === 1 ? 18 : 13) * up))
    return stroke([foot, lerp(foot, tip, 0.5), tip], (t) => {
      const ww = 1.7 * up * (1 - t * 0.8)
      return [ww, ww]
    })
  })
  return [shaft, ...toes]
}

/** The feathered thigh: the body's own grey down the top of the leg. */
function thigh(hip: Pt, heel: Pt): Poly {
  const up = lerp(heel, hip, 1.14)
  const end = lerp(hip, heel, 0.52)
  return stroke(spline([up, hip, lerp(hip, end, 0.5), end], 10), (t) => {
    const ww = 1.6 + 4.6 * Math.pow(Math.cos((Math.PI / 2) * t), 1.6)
    return [ww * (1 - t * t * 0.4), ww * (1 - t * t * 0.4)]
  })
}

// The wing: twelve points around it, folded along the back or spread, blended between the two.
const FOLDED: Pt[] = [
  [29, -29],
  [19, -39],
  [-2, -43],
  [-32, -38],
  [-64, -24],
  [-103, -1],
  [-95, 4],
  [-72, 3],
  [-46, 5],
  [-20, 6],
  [6, 3],
  [24, -12],
]

/** The spread wing as it shows from the side: arm out to the wrist, the hand lagging behind it
 * through the beat, the trailing edge back in fingers. */
function spread(S: Pt, th: number, scale: number): Pt[] {
  const dir = (a: number): Pt => [-Math.cos(a), -Math.sin(a)]
  const d1 = dir(th)
  const d2 = dir(th + (th > 0.2 ? -0.35 : 0.22))
  const chord = 0.4 + 0.6 * Math.abs(Math.sin(th))
  // The chord runs back along the body when the wing is up or down, across it when edge on.
  const back: Pt = [-1, 0.1]
  const across = (d: Pt): Pt => {
    let n: Pt = [-d[1], d[0]]
    if (-n[0] + n[1] * 0.3 < 0) n = mul(n, -1)
    return norm(lerp(n, back, Math.abs(Math.sin(th))))
  }
  const n1 = across(d1)
  const n2 = across(d2)
  const W = add(S, mul(d1, 46 * scale))
  const T = add(W, mul(d2, 58 * scale))
  const c = 38 * chord * scale
  const at = (p: Pt, d: Pt, along: number, nn: Pt, off: number) =>
    add(add(p, mul(d, along)), mul(nn, off))
  return [
    at(S, d1, 0, n1, -8),
    at(W, d1, 0, n1, -4),
    at(W, d2, 30 * scale, n2, -2),
    T,
    at(T, d2, -6 * scale, n2, c * 0.3),
    at(T, d2, -4 * scale, n2, c * 0.42),
    at(T, d2, -12 * scale, n2, c * 0.55),
    at(T, d2, -12 * scale, n2, c * 0.7),
    at(W, d2, 24 * scale, n2, c * 0.9),
    at(W, d1, 0, n1, c),
    at(S, d1, 20 * scale, n1, c * 0.95),
    at(S, d1, 0, n1, c * 0.75),
  ]
}

function wing(B: ReturnType<typeof body>, w: WingPose, far: boolean) {
  const folded = FOLDED.map((p) => B.P(far ? add(p, [4, -3]) : p))
  const S = B.P([6, -36])
  const open = spread(S, w.th, far ? 1.1 : 1.3).map((p) => (far ? add(p, [10, -4]) : p))
  const ctrl = folded.map((p, i) => lerp(p, open[i]!, w.open))
  const shape = loop(ctrl, 40)
  // Its feathers, from the same twelve points, so they fold and spread with it. The leading edge
  // runs from the shoulder to the tip, the trailing edge under it; the flight feathers are the dark
  // half along the trailing edge, parted by fine lines, and the leading edge catches the light.
  const m = 17
  const lead = spline(ctrl.slice(0, 6), m)
  const trail = spline(
    [11, 10, 9, 8, 7, 6].map((i) => ctrl[i]!),
    m,
  )
  const across = (i: number, v: number) => lerp(lead[i]!, trail[i]!, v)
  const flight: Pt[] = []
  for (let i = 3; i < m; i++)
    flight.push(across(i, 0.5 - 0.1 * Math.sin((Math.PI * (i - 3)) / (m - 4))))
  for (let i = m - 1; i >= 3; i--) flight.push(across(i, 0.95))
  const barbs = [5, 7, 9, 11, 13].map((i) => {
    const a = across(i, 0.48)
    const b = across(Math.min(m - 1, i + 2), 0.93)
    return lens([a, lerp(a, b, 0.5), b], 0.75, 0.6)
  })
  const sheen: Pt[] = []
  for (let i = 1; i <= 11; i++) sheen.push(across(i, 0.05))
  for (let i = 11; i >= 1; i--)
    sheen.push(across(i, 0.05 + 0.2 * Math.sin((Math.PI * (i - 1)) / 10)))
  return { shape, flight, barbs, sheen }
}

/** A gentle unevenness along an edge, like a brush that does not quite hold its line. */
function wobble(poly: Poly, seed: number, amp: number): Poly {
  if (!amp) return poly
  const n = poly.length
  const h = (i: number) => {
    const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
    return x - Math.floor(x) - 0.5
  }
  return poly.map((p, i) => {
    const a = poly[(i - 1 + n) % n]!
    const b = poly[(i + 1) % n]!
    const d = norm(sub(b, a))
    const k = i / 5
    const j = Math.floor(k)
    const v = h(j) + (h(j + 1) - h(j)) * smooth(k - j)
    return add(p, mul([-d[1], d[0]], v * amp * 2))
  })
}

export interface DrawOptions {
  /** Cut the eye out of the body (the brand drawings) instead of drawing it as its own layer. */
  eyeHole?: boolean
  /** How much the edges waver, in the bird's units. */
  wobble?: number
}

/** The bird in `pose` twice over: its shapes for a drawing in flat tones, and its plumage for a
 * painted one (heronPaint.ts). Both in its own units: feet at the origin, before x, y, size and
 * facing. */
export function drawBird(pose: Pose, opts: DrawOptions = {}): { shape: Heron; plumage: Plumage } {
  const B = body(pose)
  const H = head(pose)
  const N = neck(B.neckBase, B.neckDir, H.nape, H.napeDir, pose)
  const roots = [B.leg(0), B.leg(1)]
  const legs = pose.legs.map(([heel, foot], k) => leg(roots[k]!, heel, foot))
  const thighs = pose.legs.map(([heel], k) => thigh(roots[k]!, heel))
  const near = wing(B, pose.wing, false)
  const far = wing(B, pose.far, true)
  const amp = opts.wobble ?? 0
  const ws = (polys: Poly[], seed: number, hole = false) =>
    polys.map((p, i) => wind(wobble(p, seed + i * 7, amp), hole))
  // Fine things keep their own line: a waver the width of a streak would break it.
  const fine = (polys: Poly[]) => polys.map((p) => wind(p))
  const eye = [wind(H.eye, !!opts.eyeHole)]
  const neckAndHead = ws([N.shape, H.outline], 31)
  const shape: Heron = {
    farWing: ws([far.shape], 1),
    farLeg: ws(legs[1]!, 2),
    base: [
      ...ws([B.outline, ...B.plumes, ...thighs, ...N.plumes], 3),
      ...neckAndHead,
      ...(opts.eyeHole ? eye : []),
    ],
    wing: ws([near.shape], 4),
    accents: [...ws([H.bill, ...H.crest, H.stripe, B.patch], 5), ...fine(N.streaks)],
    nearLeg: ws(legs[0]!, 6),
    fish: H.fish.map((p) => wind(p)),
    snow: [wind(B.snow)],
    eye: opts.eyeHole ? [] : eye,
  }
  const plumage: Plumage = {
    neck: neckAndHead,
    throat: [wind(N.throat), wind(H.cheek)],
    beard: ws(N.plumes, 3 + (B.plumes.length + thighs.length + 1) * 7),
    sheen: [wind(near.sheen)],
    flight: [wind(near.flight)],
    barbs: fine(near.barbs),
    farFlight: [wind(far.flight)],
    scapulars: fine(B.scapulars),
    bill: [wind(H.lower)],
    thigh: ws([thighs[0]!], 3 + (B.plumes.length + 1) * 7),
    iris: [wind(H.iris)],
    pupil: [wind(H.pupil)],
    from: B.neckBase,
    to: pose.head,
    back: [pose.hip[1] - 52, pose.hip[1] + 26],
  }
  return { shape, plumage }
}

/** The bird in `pose`, in its own units: feet at the origin, before x, y, size and facing. */
export function drawHeron(pose: Pose, opts: DrawOptions = {}): Heron {
  return drawBird(pose, opts).shape
}

/** Where the bill's tip is, in the bird's units (before x, y, size and facing). */
export function billTip(pose: Pose): Pt {
  const sx = Math.sign(pose.face || 1) * Math.max(0.3, Math.abs(pose.face))
  return frame(pose.head, pose.beak, 1.3, sx)([BEAK, 1])
}

/** Where leg `k` (0 near, 1 far) leaves the body, in the bird's units. */
export function legRoot(pose: Pose, k: number): Pt {
  return frame(pose.hip, pose.tilt)(LEG_ROOT[k ? 1 : 0]!)
}

/** Polygons as an SVG path. */
export function pathOf(polys: Poly[], digits = 1): string {
  const f = (x: number) => (Math.round(x * 10 ** digits) / 10 ** digits).toFixed(digits)
  return polys.map((p) => 'M' + p.map((q) => `${f(q[0])} ${f(q[1])}`).join('L') + 'Z').join('')
}

// ------------------------------------------------------------------ blending
type Num = number | Num[] | { [k: string]: Num }
function blendAny(a: Num, b: Num, t: number): Num {
  if (typeof a === 'number') return a + ((b as number) - a) * t
  if (Array.isArray(a)) return a.map((x, i) => blendAny(x, (b as Num[])[i]!, t))
  const o: { [k: string]: Num } = {}
  for (const k of Object.keys(a)) o[k] = blendAny(a[k]!, (b as { [k: string]: Num })[k]!, t)
  return o
}
/** `a` turned `t` of the way into `b`, number by number. */
export const blend = (a: Pose, b: Pose, t: number): Pose =>
  blendAny(a as unknown as Num, b as unknown as Num, t) as unknown as Pose

const clone = (p: Pose): Pose => JSON.parse(JSON.stringify(p)) as Pose

// ------------------------------------------------------------------ poses
export const STAND: Pose = {
  x: 0,
  y: 0,
  k: 1,
  flip: 1,
  hip: [4, -132],
  tilt: 9 * deg,
  head: [46, -292],
  beak: 4 * deg,
  face: 1,
  neck: [0.5, 0.42],
  bend: [26, -6, -30, 6],
  thick: 1,
  plumes: 1,
  crest: 0,
  gape: 0,
  breath: 0,
  ruffle: 0,
  legs: [
    [
      [14, -66],
      [20, 2],
    ],
    [
      [-4, -68],
      [-6, 2],
    ],
  ],
  wing: { open: 0, th: 0 },
  far: { open: 0, th: 0 },
  eye: 1,
  fish: 0,
  snow: 0,
}

/** STAND with some numbers changed. */
export function pose(over: Partial<Pose>, from: Pose = STAND): Pose {
  return { ...clone(from), ...clone(over as Pose) }
}

// Standing gestures: lifting the head to look, looking down the bill.
export const LOOK_UP = pose({ head: [50, -302], beak: -3 * deg, bend: [22, -4, -34, 8], crest: 2 })
export const LOOK_DOWN = pose({
  head: [52, -296],
  beak: 12 * deg,
  bend: [24, -6, -34, 4],
  crest: 1,
})
// Preening: the bill run down into the breast feathers.
export const PREEN = pose({
  head: [58, -198],
  beak: 112 * deg,
  neck: [0.5, 0.5],
  bend: [30, -30, 20, -30],
  crest: 1,
})
export const PREEN_2 = pose({
  head: [50, -192],
  beak: 128 * deg,
  neck: [0.5, 0.5],
  bend: [30, -30, 20, -30],
  crest: 1.5,
})
// A wing stretched down and back, the neck up.
export const STRETCH = pose({
  head: [44, -304],
  beak: -6 * deg,
  wing: { open: 0.75, th: -52 * deg },
  tilt: 6 * deg,
  crest: 2.5,
})

// Fishing: crouched, neck drawn back in an S, bill angled at the water.
const CROUCH: Partial<Pose> = {
  hip: [0, -122],
  tilt: 6 * deg,
  legs: [
    [
      [10, -60],
      [14, 2],
    ],
    [
      [-6, -62],
      [-10, 2],
    ],
  ],
}
/** Stalking: the body level, the neck up in its S and the bill tipped at the water. What a fishing
 * heron does between strikes. */
export const WATCH = pose({
  ...CROUCH,
  hip: [0, -126],
  tilt: 12 * deg,
  neck: [0.52, 0.44],
  bend: [20, -8, -30, 8],
  head: [72, -262],
  beak: 20 * deg,
})
export const POISED = pose({
  ...CROUCH,
  neck: [0.6, 0.55],
  bend: [-14, -12, -30, 6],
  head: [100, -192],
  beak: 32 * deg,
})
export const LEAN = pose({
  ...CROUCH,
  neck: [0.6, 0.55],
  bend: [-14, -12, -30, 6],
  head: [114, -180],
  beak: 40 * deg,
  tilt: 11 * deg,
})
export const STRIKE = pose({
  ...CROUCH,
  head: [124, -64],
  beak: 66 * deg,
  neck: [0.32, 0.3],
  bend: [16, 0, 8, 0],
  tilt: 22 * deg,
  crest: 2,
  plumes: 0.6,
})
export const CATCH = pose({ fish: 1, gape: 1.6, head: [118, -82] }, STRIKE)
/** The head thrown back to turn the fish and swallow it. */
export const TOSS = pose({
  ...CROUCH,
  head: [70, -270],
  beak: -38 * deg,
  neck: [0.45, 0.4],
  bend: [10, -6, -30, 8],
  tilt: 10 * deg,
  fish: 1,
  gape: 1.6,
  crest: 2,
})
export const SWALLOW = pose({ fish: 0, gape: 0, beak: -24 * deg, head: [66, -276] }, TOSS)

// Asleep: head sunk into the shoulders, bill along the breast, on one leg.
export const REST = pose({
  hip: [4, -130],
  tilt: 8 * deg,
  head: [32, -180],
  beak: 30 * deg,
  neck: [0.2, 0.2],
  bend: [0, 0, 0, 0],
  thick: 0.45,
  crest: -2,
  eye: 0,
  legs: [
    [
      [4, -66],
      [2, 2],
    ],
    [
      [2, -110],
      [8, -124],
    ],
  ],
})
/** Half awake: the head up from the shoulders, an eye open. */
export const STIR = pose({ head: [40, -200], beak: 18 * deg, eye: 1, crest: -1 }, REST)

// Flight: neck folded back, legs trailed, wings beating.
const FLY: Partial<Pose> = {
  hip: [0, -160],
  tilt: 0,
  head: [66, -188],
  beak: 2 * deg,
  neck: [0.4, 0.4],
  bend: [16, 26, 0, 24],
  thick: 1,
  crest: -2,
  plumes: 0.5,
  legs: [
    [
      [-62, -140],
      [-150, -150],
    ],
    [
      [-58, -142],
      [-146, -146],
    ],
  ],
}
export const FLY_UP = pose({
  ...FLY,
  wing: { open: 1, th: 62 * deg },
  far: { open: 1, th: 56 * deg },
})
export const FLY_DOWN = pose({
  ...FLY,
  wing: { open: 1, th: -66 * deg },
  far: { open: 1, th: -58 * deg },
})
export const GLIDE = pose({
  ...FLY,
  wing: { open: 1, th: 24 * deg },
  far: { open: 1, th: 22 * deg },
})
/** Coming in to land: upright, wings raised to brake, legs reaching down. */
export const BRAKE = pose({
  hip: [0, -150],
  tilt: -22 * deg,
  head: [56, -268],
  beak: 10 * deg,
  neck: [0.45, 0.45],
  bend: [16, -6, -24, 10],
  crest: 2,
  legs: [
    [
      [22, -70],
      [30, -8],
    ],
    [
      [8, -72],
      [12, -10],
    ],
  ],
  wing: { open: 1, th: 80 * deg },
  far: { open: 1, th: 74 * deg },
})
/** Gathering to spring up. */
export const CROUCH_UP = pose({
  hip: [0, -112],
  tilt: 8 * deg,
  head: [72, -236],
  beak: 0,
  bend: [20, -6, -30, 8],
  legs: [
    [
      [20, -52],
      [20, 2],
    ],
    [
      [2, -54],
      [-6, 2],
    ],
  ],
  wing: { open: 0.4, th: 40 * deg },
  far: { open: 0.4, th: 36 * deg },
  crest: 1,
})
