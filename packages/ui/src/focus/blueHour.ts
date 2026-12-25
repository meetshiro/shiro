// The Blue hour nook: a country halt at dusk under a tower of cloud. Shiro sells it, so its art is
// never in this repo or in the app: bought, the pictures come from Shiro Cloud and the installed
// nook names them (`source.files`). Here is only how to compose them and what moves over them (the
// blue hour painter, blueHourPainter.ts). The colours here are the sky's and the lights', which the
// painter draws itself; they are artwork, not interface (the token check leaves this file out).

/**
 * The picture's own frame, in its units: a thousand high, wider than any screen needs. A 16:9
 * screen shows it from `home` to its right edge; a wider one sees more of the fields on the left.
 */
export const ART = { w: 2334, h: 1000, home: 556 }
/** What a narrow screen must still show across: the halt, its lamp and the tower over them. */
export const ART_NEED = 1200
/** Where the hills meet the fields, and where the platform's top lies. */
export const HORIZON = 775
export const PLATFORM = 832

/** The lights the pictures come in: three of dusk, two of night. */
export const LIGHTS = ['gold', 'rose', 'deep', 'night', 'small'] as const
export type Light = (typeof LIGHTS)[number]

/** The pictures, back to front, and where each lies in the frame. */
export const LAYERS = {
  /** High strokes of cirrus, in patches. */
  wisps: { x: 0, y: 0, w: ART.w, h: 450 },
  /** A bank of far cumulus low on the horizon, going into the haze. */
  bank: { x: 0, y: 480, w: ART.w, h: 310 },
  /** Small clouds crossing the middle of the sky. */
  puffs: { x: 0, y: 240, w: ART.w, h: 370 },
  /** The tower over the halt. */
  clouds: { x: 0, y: 0, w: ART.w, h: 790 },
  /** Long bars of thin cloud along the horizon, in front of the tower's foot. */
  streaks: { x: 0, y: 470, w: ART.w, h: 315 },
  /** Hills, fields, trees, the poles and their wires. */
  land: { x: 0, y: 290, w: ART.w, h: 580 },
  /** The railcar, on its own so it can leave. */
  railcar: { x: 1660, y: 668, w: 640, h: 160 },
  /** The platform, the shelter, the lamp, the near track and the ground in front. */
  halt: { x: 0, y: 560, w: ART.w, h: 440 },
  /** The tall grass, in rows from the far one to the near one, stacked in one picture. */
  grass: { x: 0, y: 820, w: ART.w, h: 180 },
} as const
export type LayerName = keyof typeof LAYERS
export const LAYER_NAMES = Object.keys(LAYERS) as LayerName[]
/**
 * The layers of cloud that drift, and how fast, in units a second: each is a strip whose two ends
 * meet, as wide as the frame, so it slides round and round. The higher and farther, the slower.
 * The tower stays where it is.
 */
export const DRIFT = { wisps: 0.45, bank: 1.1, puffs: 2.3, streaks: 0.85 } as const
export type DriftName = keyof typeof DRIFT
export const DRIFT_NAMES = Object.keys(DRIFT) as DriftName[]
/** Where each row of grass stands, so it sways about its feet. */
export const GRASS_FEET = [913, 946, 981, 1016]
/** The row below which each row has nothing: the far rows stop well short of the frame's foot. */
export const GRASS_ENDS = [934, 970, 1000, 1000]

/** The name the installed nook gives a layer's picture in a light. */
export const pictureName = (layer: LayerName, light: Light) => `${layer}-${light}`

/** Where things stand, for what the painter draws over the pictures. */
export const HERON = { x: 1608, y: 829, h: 74 }
export const LAMP = { x: 2110, y: 593 }
export const TUBE = { x: 1870, y: 674 }
export const MACHINE = { x: 1942, y: 780 }
export const HEADLAMP = { x: 1675, y: 792 }
export const SALOON = { x: 1980, y: 738, r: 343 }
export const MOON = { x: 2165, y: 147, r: 17 }
export const SUN = { x: 2156 }
/** Where the tower is thick enough to light from within. */
export const TOWER = [
  { x: 1690, y: 300, r: 190 },
  { x: 1600, y: 450, r: 210 },
  { x: 1790, y: 470, r: 230 },
  { x: 1960, y: 430, r: 170 },
  { x: 1660, y: 190, r: 130 },
]

export interface BlueHourLight {
  /** The sky from its top to the glow on the horizon. */
  sky: [string, string, string, string, string, string]
  /** The light where the sun went down. */
  glow: string
  /** The stars and the moon, and how many of the stars are out (0 to 1). */
  star: string
  stars: number
  /** The lamp's light, a lit window's, the drinks machine's. */
  lamp: string
  window: string
  cold: string
  /** The frame's dark corners. */
  ink: string
  /** The heron: its grey, its folded wing, its black. */
  heron: [string, string, string]
  /** A firefly, and the lightning inside the tower. */
  fly: string
  flash: string
}

export const BLUE_HOUR_LIGHTS: Record<Light, BlueHourLight> = {
  gold: {
    sky: ['#243a82', '#3c57a8', '#6d7fc6', '#ab97cf', '#e9a9b4', '#ffc296'],
    glow: '#ffdd9e',
    star: '#fff6ea',
    stars: 0.3,
    lamp: '#ffe2a6',
    window: '#ffd58a',
    cold: '#c7f2f4',
    ink: '#161a44',
    heron: ['#d9d3ee', '#a9a6d6', '#1b1d44'],
    fly: '#f4ff9a',
    flash: '#fff0c8',
  },
  rose: {
    sky: ['#1c2472', '#2a3594', '#4250b6', '#6f68c6', '#a583cb', '#e3a3bd'],
    glow: '#ffc7a2',
    star: '#f4f0ff',
    stars: 0.8,
    lamp: '#ffe2a6',
    window: '#ffd58a',
    cold: '#bdeef2',
    ink: '#0f1130',
    heron: ['#cdc7ee', '#9d9ad6', '#0f1130'],
    fly: '#eaff8f',
    flash: '#ffe9d6',
  },
  deep: {
    sky: ['#10164f', '#18216e', '#27328f', '#4444a6', '#6f5cb2', '#ae7ab6'],
    glow: '#e79cab',
    star: '#f1efff',
    stars: 1,
    lamp: '#ffdfa0',
    window: '#ffd184',
    cold: '#b4e9f0',
    ink: '#0a0c26',
    heron: ['#b9b6e2', '#8a89c6', '#0a0c26'],
    fly: '#e4ff86',
    flash: '#f3e2ff',
  },
  night: {
    sky: ['#070a22', '#0c1238', '#141d52', '#22306e', '#3a4686', '#665f9c'],
    glow: '#9c86b8',
    star: '#f2f4ff',
    stars: 1,
    lamp: '#ffdc9a',
    window: '#ffcd7c',
    cold: '#a9e2ee',
    ink: '#04050f',
    heron: ['#a9aed6', '#787eb4', '#04050f'],
    fly: '#dcff80',
    flash: '#dfe6ff',
  },
  small: {
    sky: ['#05081c', '#09102f', '#0f1a45', '#18295c', '#27406f', '#3f5f84'],
    glow: '#5f86a0',
    star: '#eef6ff',
    stars: 1,
    lamp: '#ffd994',
    window: '#ffc977',
    cold: '#a2dcea',
    ink: '#03040c',
    heron: ['#a2b0d0', '#7084ac', '#03040c'],
    fly: '#d4ff7c',
    flash: '#d8ecff',
  },
}

export interface BlueHourScene {
  id: string
  seed: number
  /** The lights it turns through, in order and round again: dusk for Paper, night for Ink. */
  day: Light[]
  night: Light[]
}

export const BLUE_HOUR: BlueHourScene[] = [
  {
    id: 'halt',
    seed: 29,
    // The picture opens in the rose light, goes deeper into the dusk, comes back and warms to
    // gold: it never jumps from one light to another.
    day: ['rose', 'deep', 'rose', 'gold'],
    night: ['night', 'small'],
  },
]

/** Each backdrop's sound bed. */
export const BLUE_HOUR_AMBIENCE: Record<string, 'night'> = {
  halt: 'night',
}

/** How many steps one light takes to pass into the next: the layers are mixed again at each. */
export const LIGHT_STEPS = 40

/** The two lights a moment lies between, and how far it is from the first to the second. */
export function lightAt(
  scene: Pick<BlueHourScene, 'day' | 'night'>,
  drift: number,
  dark: boolean,
): { a: Light; b: Light; t: number } {
  const turn = dark ? scene.night : scene.day
  const p = (((drift % 1) + 1) % 1) * turn.length
  const i = Math.floor(p) % turn.length
  const f = p - Math.floor(p)
  // It lingers in each light and passes between them in the middle of the stretch.
  const eased = f < 0.25 ? 0 : f > 0.75 ? 1 : (f - 0.25) * 2
  const t = Math.round(eased * eased * (3 - 2 * eased) * LIGHT_STEPS) / LIGHT_STEPS
  return { a: turn[i]!, b: turn[(i + 1) % turn.length]!, t }
}

/**
 * How the frame lies on a screen: pixels to a unit, the unit at the screen's left edge, and the
 * pixel its top row falls on. The ground always meets the foot of the screen. A 16:9 screen shows
 * the frame from `ART.home`; a wider one more of the left, until the frame runs out and its sky is
 * cropped; a narrow one keeps the halt and its tower, with plain sky above them.
 */
export function viewOf(W: number, H: number): { s: number; x: number; y: number } {
  let s = H / ART.h
  let across = W / s
  if (across > ART.w) {
    s = W / ART.w
    across = ART.w
  } else if (across < ART_NEED) {
    s = W / ART_NEED
    across = ART_NEED
  }
  const home = ART.w - ART.home
  // Narrower than 16:9, the trees at the right edge give a little, the fields on the left more.
  const x = across >= home ? ART.w - across : ART.w - across - (home - across) * 0.2
  return { s, x, y: H - ART.h * s }
}

/** Every ten minutes of a session the railcar leaves, and the next one comes in. */
export const CAR_EVERY = 600
const CAR_WAIT = 3
const CAR_LEAVES = 22
const CAR_BACK = 78
const CAR_ARRIVES = 11
/** How long the halt stands empty, from the horn to the next railcar's bell. */
export const CAR_AWAY = CAR_BACK

/**
 * Where the railcar is, `t` seconds into a session: how far from its place at the platform, in
 * units (it leaves to the left, the next comes in from the right), or null while the halt is empty.
 */
export function carAt(t: number): number | null {
  if (t < CAR_EVERY) return 0
  const since = t % CAR_EVERY
  if (since < CAR_WAIT) return 0
  if (since < CAR_WAIT + CAR_LEAVES) return -5.5 * (since - CAR_WAIT) ** 2
  if (since < CAR_BACK) return null
  if (since < CAR_BACK + CAR_ARRIVES) return 760 * (1 - (since - CAR_BACK) / CAR_ARRIVES) ** 2
  return 0
}
