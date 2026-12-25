import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// What stands in the Far waters (farWaters.ts), built from a few solids and painted at their
// corners. Every thing is made once and stood many times along the way, so nothing here knows
// where it is: its origin is at the water, a metre is a metre. A thing comes in up to three parts:
// what takes the light, what gives its own (a lantern's paper, a mushroom's gills), and what
// falls (an island's water).

export interface Parts {
  lit?: BufferGeometry
  glow?: BufferGeometry
  flow?: BufferGeometry
}
type Tints = Record<string, string>
type Paint = (p: Vector3, n: Vector3, out: Color) => void

/** A small seeded generator, so a thing is the same every time it is built. */
export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hash3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return s - Math.floor(s)
}
/** Value noise in space, 0 to 1. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const f = (v: number) => v * v * (3 - 2 * v)
  const u = f(x - xi)
  const v = f(y - yi)
  const w = f(z - zi)
  const l = (a: number, b: number, t: number) => a + (b - a) * t
  return l(
    l(
      l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u),
      l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u),
      v,
    ),
    l(
      l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u),
      l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u),
      v,
    ),
    w,
  )
}

const c = (hex: string) => new Color(hex)
const sm = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Sets a solid's place: scaled, turned (radians about x, y, z), then moved. */
function at(
  g: BufferGeometry,
  x: number,
  y: number,
  z: number,
  r: [number, number, number] = [0, 0, 0],
  s: number | [number, number, number] = 1,
): BufferGeometry {
  const sc = typeof s === 'number' ? new Vector3(s, s, s) : new Vector3(...s)
  g.applyMatrix4(
    new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...r)), sc),
  )
  return g
}

/** Paints a solid at its corners. */
function paint(g: BufferGeometry, fn: Paint): BufferGeometry {
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const out = new Float32Array(pos.count * 3)
  const p = new Vector3()
  const n = new Vector3()
  const col = new Color()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    n.fromBufferAttribute(nor, i)
    col.setRGB(1, 1, 1)
    fn(p, n, col)
    out[i * 3] = col.r
    out[i * 3 + 1] = col.g
    out[i * 3 + 2] = col.b
  }
  g.setAttribute('color', new BufferAttribute(out, 3))
  return g
}

/** One tone at the foot, another at the head, with a little of the brush between. */
function rise(low: Color, high: Color, y0: number, y1: number, rough = 0.12): Paint {
  return (p, _n, out) => {
    const t = sm(y0, y1, p.y) + (noise3(p.x * 1.7, p.y * 1.7, p.z * 1.7) - 0.5) * rough * 2
    out.copy(low).lerp(high, Math.min(1, Math.max(0, t)))
  }
}

/** Cuts a solid into flat faces, as a palette knife would. */
function facet(g: BufferGeometry): BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g
  f.computeVertexNormals()
  return f
}

/** Pushes a solid's surface in and out, so stone looks like stone. */
function crumple(g: BufferGeometry, amount: number, freq: number, seed = 0): BufferGeometry {
  const pos = g.getAttribute('position')
  const p = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    const k =
      1 + (noise3(p.x * freq + seed, p.y * freq + seed * 1.7, p.z * freq - seed) - 0.5) * 2 * amount
    pos.setXYZ(i, p.x * k, p.y * (1 + (k - 1) * 0.5), p.z * k)
  }
  pos.needsUpdate = true
  g.computeVertexNormals()
  return g
}

/** Several solids as one. */
function join(parts: BufferGeometry[]): BufferGeometry {
  const ready = parts.map((g) => {
    const f = g.index ? g.toNonIndexed() : g
    f.deleteAttribute('uv')
    if (!f.getAttribute('color')) paint(f, () => {})
    return f
  })
  return mergeGeometries(ready, false)!
}

/** A stalk or a branch through a few points, thick at the foot and thin at the tip. */
function limb(points: [number, number, number][], r0: number, r1 = r0, sides = 6): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
  const g = new TubeGeometry(curve, Math.max(6, points.length * 5), 1, sides, false)
  // The tube is drawn a metre thick, then drawn in toward its own line.
  const pos = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  const on = new Vector3()
  const p = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    const t = uv.getX(i)
    curve.getPointAt(Math.min(1, Math.max(0, t)), on)
    p.fromBufferAttribute(pos, i).sub(on)
    p.multiplyScalar(r0 + (r1 - r0) * t).add(on)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  g.computeVertexNormals()
  return g
}

/** A rough stone, a metre across before it is stretched. */
function stone(seed: number, detail = 1): BufferGeometry {
  return facet(crumple(new IcosahedronGeometry(1, detail), 0.22, 1.3, seed))
}

// ------------------------------------------------------------------ the boat

/** The boat's colours ride with it from place to place. */
export const BOAT = { length: 5.4, beam: 0.82 }
const sheer = (u: number) => 0.5 + 0.44 * u ** 3 + 0.1 * (1 - u) ** 2
const keel = (u: number) => -0.2 + 0.78 * sm(0.68, 1, u) ** 1.6
const halfBeam = (u: number) =>
  Math.max(0.015, BOAT.beam * Math.sin(Math.PI * (0.14 + 0.86 * u)) ** 0.62)
const along = (u: number) => BOAT.length / 2 - u * BOAT.length

/** Where the heron stands on the bow, and where the lantern's crook stands at the stern. */
export const PERCH = { y: sheer(0.86) - 0.05, z: along(0.86) }
export const HANG = { y: 1.78, z: along(0) - 1.12 }

export function boat(t: Tints): Parts {
  const wood = c(t.wood!)
  const pale = c(t.woodLight!)
  const dark = c(t.woodDark!)
  const N = 26
  const M = 9
  const pos: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const tone = new Color()
  for (let i = 0; i <= N; i++) {
    const u = i / N
    for (let j = -M; j <= M; j++) {
      const a = Math.abs(j) / M
      pos.push(
        Math.sign(j) * halfBeam(u) * a ** 0.7,
        keel(u) + (sheer(u) - keel(u)) * a ** 2,
        along(u),
      )
      // Planks: each strake a tone of its own, darker toward the keel.
      const plank = Math.floor(a * 5.999)
      tone.copy(dark).lerp(plank % 2 ? wood : pale, 0.35 + 0.65 * a)
      col.push(tone.r, tone.g, tone.b)
    }
  }
  const W = 2 * M + 1
  for (let i = 0; i < N; i++)
    for (let j = 0; j < W - 1; j++) {
      const a = i * W + j
      idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W)
    }
  // The transom closes the stern.
  const mid = pos.length / 3
  pos.push(0, sheer(0) - 0.05, along(0))
  col.push(wood.r, wood.g, wood.b)
  for (let j = 0; j < W - 1; j++) idx.push(mid, j + 1, j)
  const hull = new BufferGeometry()
  hull.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  hull.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  hull.setIndex(idx)
  hull.computeVertexNormals()

  const flat =
    (tint: Color): Paint =>
    (_p, _n, out) =>
      void out.copy(tint)
  const rail = (side: number) => {
    const pts: [number, number, number][] = []
    for (let i = 0; i <= 12; i++) {
      const u = i / 12
      pts.push([side * halfBeam(u), sheer(u) + 0.01, along(u)])
    }
    return paint(limb(pts, 0.05, 0.05, 5), flat(pale))
  }
  const thwart = (u: number) =>
    paint(
      at(new BoxGeometry(2 * halfBeam(u) * 0.96, 0.05, 0.3), 0, sheer(u) - 0.2, along(u)),
      flat(pale),
    )
  // The foredeck the heron stands on.
  const deck = new BufferGeometry()
  const dp: number[] = []
  for (let i = 0; i < 6; i++) {
    const u0 = 0.8 + (i / 6) * 0.2
    const u1 = 0.8 + ((i + 1) / 6) * 0.2
    const q = (u: number, s: number) => [s * halfBeam(u) * 0.98, sheer(u) - 0.05, along(u)]
    dp.push(...q(u0, -1), ...q(u0, 1), ...q(u1, 1), ...q(u0, -1), ...q(u1, 1), ...q(u1, -1))
  }
  deck.setAttribute('position', new BufferAttribute(new Float32Array(dp), 3))
  deck.computeVertexNormals()
  paint(deck, flat(wood))
  // The crook at the stern the lantern hangs from.
  const z0 = along(0) - 0.08
  const crook = paint(
    limb(
      [
        [0, sheer(0) - 0.3, z0],
        [0, 1.4, z0 - 0.04],
        [0, 2.1, z0 - 0.3],
        [0, 2.24, z0 - 0.75],
        [0, 2.08, HANG.z + 0.02],
        [0, HANG.y, HANG.z],
      ],
      0.045,
      0.022,
      5,
    ),
    flat(c(t.iron!)),
  )
  return { lit: join([hull, rail(-1), rail(1), thwart(0.3), thwart(0.58), deck, crook]) }
}

/** The lantern, hung from the point it swings on. */
export function lantern(t: Tints): Parts {
  const iron = c(t.iron!)
  const flat: Paint = (_p, _n, out) => void out.copy(iron)
  const post = (x: number, z: number) => at(new BoxGeometry(0.025, 0.34, 0.025), x, -0.3, z)
  const lit = join(
    [
      at(new ConeGeometry(0.2, 0.12, 4), 0, -0.08, 0, [0, Math.PI / 4, 0]),
      at(new BoxGeometry(0.26, 0.03, 0.26), 0, -0.48, 0),
      at(new BoxGeometry(0.012, 0.1, 0.012), 0, -0.02, 0),
      post(-0.11, -0.11),
      post(0.11, -0.11),
      post(-0.11, 0.11),
      post(0.11, 0.11),
    ].map((g) => paint(g, flat)),
  )
  const glow = paint(at(new BoxGeometry(0.19, 0.3, 0.19), 0, -0.3, 0), () => {})
  return { lit, glow }
}

// ------------------------------------------------------------------ far off

/** A ridge on the horizon: one flat wash with a broken head, a unit high and four wide, seen
 * broadside. The far painter gives it its haze. */
function ridge(): Parts {
  const N = 48
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= N; i++) {
    const u = i / N
    const x = (u - 0.5) * 4
    const ends = Math.sin(Math.PI * u) ** 0.6
    const h =
      ends *
      (0.34 +
        0.3 * noise3(u * 3.1, 2.7, 0) +
        0.24 * Math.abs(Math.sin(u * 9.4 + 1)) ** 2 +
        0.12 * noise3(u * 13, 5.1, 0))
    pos.push(x, -0.02, 0, x, h, 0)
    if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return { lit: g }
}

// ------------------------------------------------------------------ vermilion gates

function gate(t: Tints): Parts {
  const red = c(t.vermilion!)
  const hot = c(t.vermilionLight!)
  const deep = c(t.vermilionDark!)
  const black = c(t.black!)
  const lacquer: Paint = (p, n, out) => {
    out.copy(deep).lerp(red, sm(-1, 5, p.y))
    out.lerp(hot, Math.max(0, n.y) * 0.5)
  }
  const ink: Paint = (_p, _n, out) => void out.copy(black)
  // A beam whose ends turn up toward the sky.
  const beam = (len: number, h: number, d: number, y: number, curl: number) => {
    const g = new BoxGeometry(len, h, d, 12, 1, 1)
    const pos = g.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const k = Math.abs(pos.getX(i)) / (len / 2)
      pos.setY(i, pos.getY(i) + curl * k ** 2.4)
    }
    g.computeVertexNormals()
    return at(g, 0, y, 0)
  }
  const pillar = (x: number) =>
    paint(at(new CylinderGeometry(0.5, 0.62, 16.5, 10, 1), x, 6.2, 0), lacquer)
  const foot = (x: number) => paint(at(new CylinderGeometry(0.72, 0.78, 1.5, 10), x, 0.3, 0), ink)
  return {
    lit: join([
      pillar(-8.6),
      pillar(8.6),
      foot(-8.6),
      foot(8.6),
      paint(beam(23, 0.8, 1.3, 14.9, 1.5), lacquer),
      paint(beam(24, 0.34, 1.7, 15.5, 1.6), ink),
      paint(beam(20.4, 0.62, 0.8, 12, 0), lacquer),
      paint(at(new BoxGeometry(0.9, 2.4, 0.5), 0, 13.4, 0), lacquer),
    ]),
  }
}

/** A stone lantern standing in the shallows. */
function toro(t: Tints): Parts {
  const stoneC = c(t.stone!)
  const pale = c(t.stoneLight!)
  const p = rise(stoneC, pale, -0.5, 3.2)
  const lit = join(
    [
      at(stone(3), 0, -0.1, 0, [0, 0, 0], [0.9, 0.5, 0.8]),
      at(new CylinderGeometry(0.17, 0.24, 1.9, 6), 0, 0.9, 0),
      at(new CylinderGeometry(0.55, 0.4, 0.16, 6), 0, 1.9, 0),
      at(new BoxGeometry(0.1, 0.56, 0.1), -0.24, 2.26, -0.24),
      at(new BoxGeometry(0.1, 0.56, 0.1), 0.24, 2.26, -0.24),
      at(new BoxGeometry(0.1, 0.56, 0.1), -0.24, 2.26, 0.24),
      at(new BoxGeometry(0.1, 0.56, 0.1), 0.24, 2.26, 0.24),
      at(new ConeGeometry(0.84, 0.5, 4), 0, 2.78, 0, [0, Math.PI / 4, 0]),
      at(new SphereGeometry(0.12, 6, 5), 0, 3.1, 0),
    ].map((g) => paint(facet(g), p)),
  )
  return { lit, glow: paint(at(new BoxGeometry(0.42, 0.5, 0.42), 0, 2.26, 0), () => {}) }
}

/** A rock with a pine that has leaned into the wind all its life. */
function pineRock(t: Tints): Parts {
  const rock = rise(c(t.rock!), c(t.rockLight!), -0.6, 2.4, 0.25)
  const bark: Paint = (_p, _n, out) => void out.copy(c(t.trunk!))
  const green = c(t.pine!)
  const lightGreen = c(t.pineLight!)
  const needles: Paint = (p, n, out) => {
    out.copy(green).lerp(lightGreen, sm(-0.2, 0.9, n.y) * (0.6 + 0.4 * noise3(p.x, p.y, p.z)))
  }
  const pad = (x: number, y: number, z: number, s: number, seed: number) =>
    paint(at(stone(seed), x, y, z, [0, seed, 0], [s * 1.7, s * 0.42, s * 1.3]), needles)
  return {
    lit: join([
      paint(at(stone(1, 2), 0, 0.2, 0, [0, 0, 0], [3, 1.5, 2.4]), rock),
      paint(at(stone(2), 2.2, -0.1, 1.1, [0, 1, 0], [1.4, 0.8, 1.2]), rock),
      paint(
        limb(
          [
            [0.2, 1.2, 0],
            [0.5, 2.6, 0.1],
            [1.5, 3.8, 0.2],
            [2.9, 4.4, 0],
            [4.1, 4.5, -0.3],
          ],
          0.3,
          0.1,
        ),
        bark,
      ),
      paint(
        limb(
          [
            [1.1, 3.4, 0.1],
            [0.6, 4.6, 0.6],
            [-0.3, 5.3, 0.9],
          ],
          0.15,
          0.07,
        ),
        bark,
      ),
      pad(4.1, 4.8, -0.3, 1.2, 4),
      pad(2.6, 5, 0.3, 1, 5),
      pad(-0.4, 5.6, 0.9, 1.1, 6),
      pad(1.3, 4.3, -0.9, 0.8, 7),
    ]),
  }
}

// ------------------------------------------------------------------ lotus sea

/** One petal, lying along +y from the origin, cupped and bending away as it goes. */
function petal(len: number, wide: number, lean: number, open: number): BufferGeometry {
  const NL = 7
  const NW = 4
  const pos: number[] = []
  const idx: number[] = []
  let r = 0
  let y = 0
  for (let i = 0; i <= NL; i++) {
    const tt = i / NL
    const a = lean + open * tt
    if (i) {
      r += (Math.sin(a) * len) / NL
      y += (Math.cos(a) * len) / NL
    }
    const w = wide * Math.sin(Math.PI * tt ** 0.85) ** 0.75 * 0.5
    for (let j = 0; j <= NW; j++) {
      const u = (j / NW) * 2 - 1
      const cup = (1 - u * u) * wide * 0.16 * Math.sin(Math.PI * tt)
      pos.push(u * w, y - cup * Math.sin(a), r + cup * Math.cos(a))
    }
  }
  for (let i = 0; i < NL; i++)
    for (let j = 0; j < NW; j++) {
      const a = i * (NW + 1) + j
      idx.push(a, a + 1, a + NW + 1, a + 1, a + NW + 2, a + NW + 1)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function bloom(t: Tints, y: number, size: number, closed = 0): BufferGeometry[] {
  const deep = c(t.petalDeep!)
  const mid = c(t.petal!)
  const tip = c(t.petalTip!)
  const paintPetal =
    (top: number): Paint =>
    (p, _n, out) => {
      const k = sm(0, top, p.y)
      out
        .copy(deep)
        .lerp(mid, sm(0, 0.45, k))
        .lerp(tip, sm(0.5, 1, k))
    }
  const out: BufferGeometry[] = []
  const ring = (n: number, len: number, wide: number, lean: number, open: number, turn: number) => {
    for (let i = 0; i < n; i++) {
      const g = paint(petal(len * size, wide * size, lean, open), paintPetal(len * size * 0.9))
      out.push(at(g, 0, y, 0, [0, turn + (i / n) * Math.PI * 2, 0]))
    }
  }
  if (closed) {
    ring(5, 1.5, 0.95, 0.12, -0.3, 0)
    ring(5, 1.3, 0.8, 0.05, -0.2, 0.6)
  } else {
    ring(9, 1.7, 0.95, 0.75, 0.75, 0)
    ring(8, 1.5, 0.85, 0.42, 0.5, 0.35)
    ring(6, 1.2, 0.7, 0.15, 0.3, 0.1)
    const pod = paint(
      at(new CylinderGeometry(0.34 * size, 0.2 * size, 0.42 * size, 9), 0, y + 0.3 * size, 0),
      (_p, _n, o) => void o.copy(c(t.pod!)),
    )
    out.push(pod)
  }
  return out
}

const stalkPaint = (t: Tints): Paint => rise(c(t.leafDark!), c(t.stalk!), -1, 5, 0.1)

function lotus(t: Tints): Parts {
  return {
    lit: join([
      paint(
        limb(
          [
            [0, -1.5, 0],
            [0.25, 2, 0.1],
            [0.1, 4.6, -0.15],
            [0, 6.6, 0],
          ],
          0.16,
          0.11,
        ),
        stalkPaint(t),
      ),
      ...bloom(t, 6.5, 1.55),
    ]),
  }
}

function bud(t: Tints): Parts {
  return {
    lit: join([
      paint(
        limb(
          [
            [0, -1.5, 0],
            [-0.2, 1.6, 0.1],
            [0.15, 3.4, 0],
            [0, 4.4, 0],
          ],
          0.12,
          0.08,
        ),
        stalkPaint(t),
      ),
      ...bloom(t, 4.3, 1, 1),
    ]),
  }
}

/** A leaf as wide as a room, held up like a bowl. */
function leaf(t: Tints): Parts {
  const dark = c(t.leafDark!)
  const green = c(t.leaf!)
  const pale = c(t.leafLight!)
  const R = 3
  const g = new LatheGeometry(
    [0, 0.25, 0.5, 0.75, 0.92, 1].map((k) => new Vector2(k * R + 0.001, 0.75 * k ** 2.2 - 0.05)),
    26,
  )
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const k = Math.hypot(x, z) / R
    // The rim rolls a little, as a leaf's does.
    pos.setY(i, pos.getY(i) + Math.sin(Math.atan2(z, x) * 5) * 0.16 * k ** 2)
  }
  g.computeVertexNormals()
  paint(g, (p, _n, out) => {
    const k = Math.hypot(p.x, p.z) / R
    const vein = Math.abs(Math.sin(Math.atan2(p.z, p.x) * 9)) ** 6
    out
      .copy(dark)
      .lerp(green, sm(0, 0.5, k))
      .lerp(pale, sm(0.6, 1, k) * 0.8 + vein * 0.25 * k)
  })
  return {
    lit: join([
      paint(
        limb(
          [
            [0, -1.5, 0],
            [0.2, 1.8, 0],
            [0, 4.2, 0.1],
            [0, 5.1, 0],
          ],
          0.14,
          0.1,
        ),
        stalkPaint(t),
      ),
      at(g, 0, 5.1, 0, [0.22, 0, 0.1]),
    ]),
  }
}

/** A few pads lying on the water, one with a flower. */
function pads(t: Tints): Parts {
  const r = rng(5)
  const green = c(t.pad!)
  const pale = c(t.leafLight!)
  const dark = c(t.leafDark!)
  const out: BufferGeometry[] = []
  for (let i = 0; i < 6; i++) {
    const R = 0.5 + r() * 0.7
    const g = new CircleGeometry(R, 14, 0.25, Math.PI * 2 - 0.5)
    paint(g, (p, _n, o) => {
      const k = Math.hypot(p.x, p.y) / R
      o.copy(dark)
        .lerp(green, sm(0, 0.6, k))
        .lerp(pale, sm(0.7, 1, k) * 0.6)
    })
    out.push(
      at(g, (r() - 0.5) * 5, 0.03 + i * 0.004, (r() - 0.5) * 5, [-Math.PI / 2, 0, r() * 6.28]),
    )
  }
  out.push(...bloom(t, 0.06, 0.4).map((g) => at(g, 0.6, 0, 0.4)))
  return { lit: join(out) }
}

// ------------------------------------------------------------------ sky islands

function tree(t: Tints, x: number, y: number, z: number, s: number, seed: number, pink = false) {
  const low = c(pink ? t.blossom! : t.tree!)
  const high = pink ? c(t.blossom!).lerp(new Color(1, 1, 1), 0.5) : c(t.treeLight!)
  const leaves: Paint = (p, n, out) => {
    out.copy(low).lerp(high, sm(-0.3, 0.9, n.y) * (0.55 + 0.45 * noise3(p.x * 2, p.y * 2, p.z * 2)))
  }
  const bark: Paint = (_p, _n, out) => void out.copy(c(t.trunk!))
  return [
    paint(at(new CylinderGeometry(0.12 * s, 0.2 * s, 1.6 * s, 5), x, y + 0.8 * s, z), bark),
    paint(at(stone(seed), x, y + 2.1 * s, z, [0, seed, 0], [1.3 * s, 1.05 * s, 1.2 * s]), leaves),
    paint(
      at(
        stone(seed + 1),
        x + 0.5 * s,
        y + 3 * s,
        z - 0.2 * s,
        [0, seed, 0],
        [0.9 * s, 0.8 * s, 0.9 * s],
      ),
      leaves,
    ),
  ]
}

/** A lump of land hanging in the air: grass on top, bare rock tapering under it. */
function lump(t: Tints, seed: number, R: number, depth: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, 3)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (y > 0) pos.setXYZ(i, x, y * 0.16, z)
    else {
      const k = 1 - 0.8 * (-y) ** 1.3
      pos.setXYZ(i, x * k, y * depth, z * k)
    }
  }
  crumple(g, 0.2, 2.2, seed)
  const f = facet(at(g, 0, 0, 0, [0, 0, 0], R))
  const grass = c(t.grass!)
  const pale = c(t.grassLight!)
  const rock = rise(c(t.rockDark!), c(t.rockLight!), -depth * R, 0, 0.3)
  return paint(f, (p, n, out) => {
    if (n.y > 0.55 && p.y > -0.3 * R) out.copy(grass).lerp(pale, noise3(p.x * 0.6, 0, p.z * 0.6))
    else rock(p, n, out)
  })
}

const ISLAND_AT = 15

function island(t: Tints): Parts {
  const H = ISLAND_AT
  const body = at(lump(t, 2, 7.5, 1.5), 0, H, 0)
  // Its water falls from the rim to the sea; the flow painter makes it run.
  const fall = at(new PlaneGeometry(1.7, H + 0.4, 1, 10), 6.1, H / 2 - 0.2, 1, [0, Math.PI / 2, 0])
  const fall2 = at(new PlaneGeometry(0.9, H + 0.2, 1, 10), -3.2, H / 2 - 0.3, 5.6, [0, -0.5, 0])
  const spray = paint(
    at(stone(9), 6.1, 0, 1, [0, 0, 0], [1.6, 0.5, 1.6]),
    (_p, _n, o) => void o.copy(c(t.fall!)),
  )
  return {
    lit: join([
      body,
      ...tree(t, -2, H + 0.9, -1, 1.5, 3),
      ...tree(t, 2.4, H + 0.8, 1.8, 1.1, 5, true),
      ...tree(t, 0.6, H + 1, -3.4, 0.9, 8),
      spray,
    ]),
    flow: join([fall, fall2]),
  }
}

function islet(t: Tints): Parts {
  return {
    lit: join([lump(t, 6, 4, 1.7), ...tree(t, 0.4, 0.5, 0, 1.1, 4, true)]),
  }
}

/** A stone arch the sea has cut, wide enough to pass under. */
function arch(t: Tints): Parts {
  const g = crumple(new TorusGeometry(12, 2.6, 7, 18, Math.PI), 0.1, 0.45, 3)
  const grass = c(t.grass!)
  const rock = rise(c(t.rockDark!), c(t.rockLight!), -1, 14, 0.3)
  const p: Paint = (q, n, out) => {
    if (n.y > 0.6 && q.y > 9) out.copy(grass)
    else rock(q, n, out)
  }
  return {
    lit: join([
      paint(facet(g), p),
      paint(at(stone(4, 2), -12, -0.5, 0, [0, 0, 0], [3.6, 2.4, 3.4]), p),
      paint(at(stone(5, 2), 12, -0.5, 0, [0, 0, 0], [3.4, 2.2, 3.6]), p),
      ...tree(t, 1.5, 14.2, 0, 1.2, 2),
    ]),
  }
}

/** A stack of rock standing alone in the sea, grass on its head. */
function stack(t: Tints): Parts {
  const body = crumple(new CylinderGeometry(0.75, 1.25, 6.4, 7, 4), 0.16, 0.9, 6)
  const rock = rise(c(t.rockDark!), c(t.rockLight!), -1, 5, 0.3)
  const grass = c(t.grass!)
  return {
    lit: join([
      paint(facet(at(body, 0, 2.4, 0)), (p, n, out) => {
        if (n.y > 0.6) out.copy(grass)
        else rock(p, n, out)
      }),
      paint(
        at(stone(8), 0, 5.7, 0, [0, 0, 0], [1.05, 0.4, 1.05]),
        (_p, _n, o) => void o.copy(grass),
      ),
      ...tree(t, 0.1, 5.8, 0, 0.7, 6),
    ]),
  }
}

// ------------------------------------------------------------------ the fallen blades

/** A length of blade, standing on its point: a diamond in section, pale down the fuller. */
function blade(t: Tints, len: number, wide: number, snapped: boolean): BufferGeometry {
  const g = new CylinderGeometry(1, 1, len, 4, 10, false)
  const pos = g.getAttribute('position')
  const r = rng(len * 10)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const top = snapped && y > len / 2 - 0.01
    pos.setXYZ(
      i,
      (x * wide) / 2,
      y + len / 2 - 3 + (top ? (r() - 0.3) * wide * 0.9 : 0),
      z * wide * 0.11,
    )
  }
  g.computeVertexNormals()
  const steel = c(t.steel!)
  const pale = c(t.steelLight!)
  const dark = c(t.steelDark!)
  const rust = c(t.rust!)
  const moss = c(t.moss!)
  return paint(g, (p, _n, out) => {
    const edge = Math.abs(p.x) / (wide / 2)
    out
      .copy(pale)
      .lerp(steel, sm(0.1, 0.45, edge))
      .lerp(dark, sm(0.85, 1, edge) * 0.4)
    const low = 1 - sm(0, len * 0.4, p.y)
    out.lerp(rust, low * sm(0.35, 0.75, noise3(p.x * 0.5, p.y * 0.25, 3)) * 0.85)
    out.lerp(moss, sm(1.6, 0, p.y) * 0.8)
  })
}

function sword(t: Tints): Parts {
  const gold = c(t.gold!)
  const wrap = c(t.wrap!)
  const dark = c(t.steelDark!)
  const metal: Paint = (p, n, out) => {
    out.copy(dark).lerp(gold, 0.55 + 0.45 * Math.max(0, n.y) + (noise3(p.x, p.y, p.z) - 0.5) * 0.2)
  }
  const L = 27
  const guard = new BoxGeometry(10, 1.1, 1.5, 10, 1, 1)
  const gp = guard.getAttribute('position')
  for (let i = 0; i < gp.count; i++) {
    const k = Math.abs(gp.getX(i)) / 5
    gp.setY(i, gp.getY(i) * (1 - 0.45 * k) - 0.9 * k ** 2)
  }
  guard.computeVertexNormals()
  return {
    lit: join([
      blade(t, L, 3.4, false),
      paint(at(guard, 0, L - 2.6, 0), metal),
      paint(at(new CylinderGeometry(0.5, 0.56, 5.4, 8, 9), 0, L + 0.4, 0), (p, _n, out) => {
        out.copy(wrap).multiplyScalar(0.7 + 0.5 * (Math.floor(p.y * 2.2) % 2 ? 1 : 0.4))
      }),
      paint(
        facet(at(new IcosahedronGeometry(1.15, 1), 0, L + 3.9, 0, [0, 0, 0], [1, 0.85, 1])),
        metal,
      ),
    ]),
  }
}

function shard(t: Tints): Parts {
  return { lit: blade(t, 9.5, 2.6, true) }
}

/** A round shield, a third of it under the water. */
function shield(t: Tints): Parts {
  const gold = c(t.gold!)
  const steel = c(t.steel!)
  const wrap = c(t.wrap!)
  const dark = c(t.steelDark!)
  const R = 3.4
  const face = new CylinderGeometry(R, R, 0.34, 22, 1)
  paint(face, (p, _n, out) => {
    const k = Math.hypot(p.x, p.z) / R
    const quarter = Math.sin(Math.atan2(p.z, p.x) * 2) > 0
    out.copy(quarter ? wrap : steel).lerp(dark, sm(0.7, 0.2, k) * 0.3)
    if (k > 0.86) out.copy(gold)
  })
  const boss = paint(
    at(new SphereGeometry(0.8, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.17, 0),
    (_p, n, o) => void o.copy(dark).lerp(gold, 0.5 + 0.5 * Math.max(0, n.y)),
  )
  const g = join([face, boss])
  return { lit: at(g, 0, 0.9, 0, [1.25, 0, 0.12]) }
}

function reeds(t: Tints): Parts {
  const r = rng(9)
  const low = c(t.reed!)
  const high = c(t.reedLight!)
  const out: BufferGeometry[] = []
  for (let i = 0; i < 11; i++) {
    const h = 1.5 + r() * 1.6
    const g = new ConeGeometry(0.05, h, 4, 3)
    paint(g, (p, _n, o) => void o.copy(low).lerp(high, sm(-h / 2, h / 2, p.y)))
    out.push(
      at(g, (r() - 0.5) * 1.6, h / 2 - 0.2, (r() - 0.5) * 1.6, [
        (r() - 0.5) * 0.5,
        0,
        (r() - 0.5) * 0.5,
      ]),
    )
  }
  out.push(
    paint(
      at(stone(11), 0, -0.25, 0, [0, 0, 0], [1.2, 0.4, 1.1]),
      (_p, _n, o) => void o.copy(c(t.rock!)),
    ),
  )
  return { lit: join(out) }
}

// ------------------------------------------------------------------ glowcap wood

function shroom(t: Tints, h: number, R: number, x = 0, z = 0, lean = 0): Parts {
  const stemLow = c(t.stemDark!)
  const stem = c(t.stem!)
  const stemHigh = c(t.stemLight!)
  const cap = c(t.cap!)
  const capHigh = c(t.capLight!)
  const capLow = c(t.capDark!)
  const k = R / 5
  const stalk = new LatheGeometry(
    [
      new Vector2(R * 0.32, -1.5),
      new Vector2(R * 0.24, 0),
      new Vector2(R * 0.14, h * 0.25),
      new Vector2(R * 0.11, h * 0.6),
      new Vector2(R * 0.12, h * 0.82),
    ],
    10,
  )
  paint(stalk, (p, _n, out) => {
    // The gills light the top of the stem.
    out
      .copy(stemLow)
      .lerp(stem, sm(0, h * 0.5, p.y))
      .lerp(stemHigh, sm(h * 0.55, h * 0.82, p.y))
  })
  const dome = new LatheGeometry(
    [
      [1, 0],
      [0.99, 0.08],
      [0.9, 0.3],
      [0.7, 0.5],
      [0.42, 0.63],
      [0.16, 0.69],
      [0.001, 0.7],
    ].map(([r, y]) => new Vector2(r! * R, h * 0.8 + y! * R * 0.62)),
    22,
  )
  paint(dome, (p, _n, out) => {
    const up = sm(h * 0.8, h * 0.8 + R * 0.43, p.y)
    out
      .copy(capLow)
      .lerp(cap, sm(0, 0.5, up))
      .lerp(capHigh, sm(0.5, 1, up))
  })
  // The gills, lit from inside: bright between the ribs.
  const gills = new LatheGeometry(
    [new Vector2(R * 0.12, h * 0.8 - 0.5 * k), new Vector2(R * 0.97, h * 0.8 + 0.02)],
    44,
  )
  paint(gills, (p, _n, out) => {
    const rib = Math.abs(Math.sin(Math.atan2(p.z, p.x) * 22))
    const rim = sm(0, R, Math.hypot(p.x, p.z))
    out.setScalar((0.55 + 0.45 * rib) * (0.5 + 0.5 * rim))
  })
  // Spots on the cap, glowing faintly.
  const r = rng(Math.round(h * 7 + R * 13))
  const spots: BufferGeometry[] = []
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.283
    const d = (0.2 + r() * 0.62) * R
    const y = h * 0.8 + 0.7 * R * 0.62 * Math.cos((d / R) * 1.5) ** 0.8
    const s = (0.05 + r() * 0.07) * R
    spots.push(
      paint(
        at(
          new SphereGeometry(1, 7, 4),
          Math.cos(a) * d,
          y,
          Math.sin(a) * d,
          [0, 0, 0],
          [s, s * 0.35, s],
        ),
        (_p, _n, o) => void o.setScalar(0.5),
      ),
    )
  }
  const place = (g: BufferGeometry) => at(g, x, 0, z, [lean, 0, lean * 0.6])
  return {
    lit: place(join([stalk, dome])),
    glow: place(join([gills, ...spots])),
  }
}

function mushroom(t: Tints): Parts {
  return shroom(t, 13, 5.2)
}

function cluster(t: Tints): Parts {
  const mound = paint(
    at(stone(12, 2), 0, -0.2, 0, [0, 0, 0], [2.2, 0.7, 1.9]),
    (_p, _n, o) => void o.copy(c(t.root!)),
  )
  const a = shroom(t, 2.6, 1.1, 0.2, 0, 0.1)
  const b = shroom(t, 1.7, 0.8, -1.1, 0.5, -0.2)
  const d = shroom(t, 1.2, 0.6, 0.9, -0.9, 0.25)
  const e = shroom(t, 0.8, 0.45, -0.3, -1.1, -0.1)
  return {
    lit: join([mound, a.lit!, b.lit!, d.lit!, e.lit!]),
    glow: join([a.glow!, b.glow!, d.glow!, e.glow!]),
  }
}

// ------------------------------------------------------------------ moon gates

const stonePaint = (t: Tints, y0: number, y1: number): Paint => {
  const base = rise(c(t.stoneDark!), c(t.stone!), y0, y1, 0.3)
  const pale = c(t.stoneLight!)
  return (p, n, out) => {
    base(p, n, out)
    out.lerp(pale, Math.max(0, n.y) * 0.55)
  }
}

/** A ring of stone standing in the sea, with signs cut round it that hold a little light. */
function ring(t: Tints): Parts {
  const R = 12.5
  const Y = 8.8
  const body = crumple(new TorusGeometry(R, 1.25, 7, 46), 0.035, 0.5, 2)
  const p = stonePaint(t, -2, 2 * R)
  const runes: BufferGeometry[] = []
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2
    if (Math.sin(a) < -0.62) continue
    for (const side of [-1, 1])
      runes.push(
        paint(
          at(
            new BoxGeometry(0.16, i % 3 ? 0.7 : 1.05, 0.08),
            Math.cos(a) * R,
            Y + Math.sin(a) * R,
            side * 1.2,
            [0, 0, a - Math.PI / 2],
          ),
          () => {},
        ),
      )
  }
  return {
    lit: join([
      paint(facet(at(body, 0, Y, 0)), p),
      paint(at(stone(3, 2), -9.4, -0.3, 0, [0, 0, 0], [3.2, 1.6, 2.6]), p),
      paint(at(stone(4, 2), 9.4, -0.3, 0, [0, 0, 0], [3, 1.5, 2.8]), p),
    ]),
    glow: join(runes),
  }
}

function menhir(t: Tints): Parts {
  const g = crumple(new CylinderGeometry(0.55, 0.95, 7.4, 5, 5), 0.14, 0.8, 5)
  return {
    lit: join([
      paint(facet(at(g, 0, 2.6, 0)), stonePaint(t, -1, 6)),
      paint(at(stone(6), 0.9, -0.1, 0.5, [0, 0, 0], [1.1, 0.6, 1]), stonePaint(t, -1, 1)),
    ]),
    glow: join(
      [1.6, 2.5, 3.4, 4.3].map((y, i) =>
        paint(at(new BoxGeometry(i % 2 ? 0.5 : 0.3, 0.1, 0.06), 0, y, 0.78 - y * 0.035), () => {}),
      ),
    ),
  }
}

/** Paper lanterns set on the water, a few together. */
function floats(t: Tints): Parts {
  const r = rng(21)
  const base = c(t.paperDark!)
  const lit: BufferGeometry[] = []
  const glow: BufferGeometry[] = []
  for (let i = 0; i < 4; i++) {
    const x = (r() - 0.5) * 6
    const z = (r() - 0.5) * 6
    const turn = r() * 3
    lit.push(
      paint(
        at(new BoxGeometry(0.56, 0.07, 0.56), x, 0.03, z, [0, turn, 0]),
        (_p, _n, o) => void o.copy(base),
      ),
    )
    glow.push(
      paint(
        at(new BoxGeometry(0.42, 0.46, 0.42), x, 0.3, z, [0, turn, 0]),
        (p, _n, o) => void o.setScalar(0.55 + 0.45 * sm(0.5, 0.1, p.y)),
      ),
    )
  }
  return { lit: join(lit), glow: join(glow) }
}

/** A whale for the sky, nose toward -z, about a unit long. */
export function whale(t: Tints): BufferGeometry {
  const back = c(t.whale!)
  const belly = c(t.whaleBelly!)
  const N = 22
  const M = 12
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= N; i++) {
    const u = i / N
    const r = 0.13 * Math.sin(Math.PI * u ** 0.62) ** 0.8 * (1 - 0.55 * u) + 0.004
    const y = 0.05 * Math.sin(u * 3.2) - 0.03 * u
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * Math.PI * 2
      pos.push(Math.cos(a) * r * 1.05, y + Math.sin(a) * r * 0.86, -0.5 + u)
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const a = i * (M + 1) + j
      idx.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2)
    }
  const body = new BufferGeometry()
  body.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  body.setIndex(idx)
  body.computeVertexNormals()
  // Flukes and fins: flat blades.
  const fin = (
    x: number,
    y: number,
    z: number,
    len: number,
    wide: number,
    r: [number, number, number],
  ) => {
    const g = new ConeGeometry(wide, len, 3, 1)
    g.scale(1, 1, 0.16)
    return at(g, x, y, z, r)
  }
  const g = join([
    body,
    fin(-0.12, -0.05, 0.56, 0.26, 0.07, [1.2, 0, 1.1]),
    fin(0.12, -0.05, 0.56, 0.26, 0.07, [1.2, 0, -1.1]),
    fin(-0.17, -0.07, -0.18, 0.22, 0.05, [0.5, 0, 1.9]),
    fin(0.17, -0.07, -0.18, 0.22, 0.05, [0.5, 0, -1.9]),
  ])
  return paint(g, (p, n, out) => {
    out.copy(belly).lerp(back, sm(-0.35, 0.3, n.y))
    // The pleats under the jaw.
    if (n.y < -0.2 && p.z < -0.1) out.multiplyScalar(0.8 + 0.2 * Math.abs(Math.sin(p.x * 160)))
  })
}

// ------------------------------------------------------------------ by name

const KIT: Record<string, (t: Tints) => Parts> = {
  ridge,
  gate,
  farGate: gate,
  toro,
  pineRock,
  lotus,
  bud,
  leaf,
  pads,
  island,
  islet,
  arch,
  stack,
  sword,
  shard,
  shield,
  reeds,
  mushroom,
  cluster,
  ring,
  farRing: ring,
  menhir,
  floats,
}

/** The thing a place asks for by name, built in that place's colours. */
export function build(prop: string, tints: Tints): Parts {
  const make = KIT[prop]
  if (!make) throw new Error(`Far waters has no ${prop}`)
  return make(tints)
}
