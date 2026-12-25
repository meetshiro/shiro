// The Midnight train nook: a night in a sleeper compartment. Shiro sells it, and its art and rail
// recordings are licensed for sale only: they are never in this repo or in the app. Bought, they come
// from Shiro Cloud and the installed nook names them (`source.files`). Here is only how to compose
// them: one illustration with its window cut out, two landscapes in parallax behind it, seven ways.
// The colours here are artwork, not interface (the token check leaves them out).

/** The illustration's own size, and its window in it. */
export const COMPARTMENT = { file: 'compartment', w: 2560, h: 1440 }
export const WINDOW = { x: 585, y: 460, w: 1165, h: 602 }
/** How much of the illustration fills the screen: the page takes the left, the window the right. */
export const ZOOM = 1.4
/** The landscapes are 2000 by 1000 of these units; only the rows a layer uses ship. */
export const LAND_W = 2000

/** The two recordings under the nook, slow and fast, and where each file's seamless loop is. */
export const RAILS = {
  slow: { file: 'rails-slow', loop: [0.5, 14.983] as [number, number] },
  fast: { file: 'rails-fast', loop: [0.5, 6.535] as [number, number] },
}

/** Each view's sound bed: the rails, except when the train is stopped. */
export const MIDNIGHT_TRAIN_AMBIENCE: Record<string, 'train' | 'train-rain' | 'station'> = {
  midnight: 'train',
  town: 'train',
  rain: 'train-rain',
  station: 'station',
  snow: 'train',
  sunrise: 'train',
  sunset: 'train',
}

export interface LandLayer {
  /** The name the installed nook gives its file. */
  file: string
  /** The row it starts on, in land units. */
  top: number
  /** Land units a second at full speed. */
  speed: number
}

export const LANDS: Record<'night' | 'sunset', { sky: string; layers: LandLayer[] }> = {
  night: {
    sky: 'night-sky',
    layers: [
      { file: 'night-1', top: 472, speed: 6 }, // mountains
      { file: 'night-2', top: 482, speed: 18 },
      { file: 'night-3', top: 511, speed: 34 },
      { file: 'night-4', top: 590, speed: 60 },
      { file: 'night-5', top: 832, speed: 220 }, // the grass and the water
      { file: 'night-6', top: 446, speed: 420 }, // telegraph poles
      { file: 'night-7', top: 340, speed: 640 }, // pines
    ],
  },
  sunset: {
    sky: 'sunset-sky',
    layers: [
      { file: 'sunset-1', top: 468, speed: 14 },
      { file: 'sunset-2', top: 527, speed: 30 },
      { file: 'sunset-3', top: 524, speed: 70 },
      { file: 'sunset-4', top: 446, speed: 420 },
      { file: 'sunset-5', top: 438, speed: 640 },
    ],
  },
}

export interface TrainScene {
  id: string
  land: keyof typeof LANDS
  /** Colours laid over the sky, in order, each with how it mixes. */
  wash?: { op: GlobalCompositeOperation; colour: string; a?: number }[]
  /** Cloud over the whole sky, top to bottom: the moon and the stars go behind it. */
  overcast?: string[]
  /** A colour for each layer (null leaves one as painted), and how strongly. */
  colours?: (string | null)[]
  strength?: number
  /** Layers this scene leaves out, by index. */
  omit?: number[]
  /** Snow along the top edge of these layers. */
  snowcaps?: number[]
  /** What the hour does to the compartment, multiplied over it. */
  grade: string
  /** The reading lamp, 0 to 1. */
  lamp: number
  /** How much of the compartment shows in the glass. */
  reflection: number
  /** What a far bird is drawn in. */
  ink: string
  weather?: 'rain' | 'snow'
  /** Stars that twinkle over the sky. */
  stars?: boolean
  /** A town passes behind this layer index. */
  town?: number
  /** The train is stopped at a platform. */
  station?: boolean
}

export const MIDNIGHT_TRAIN: TrainScene[] = [
  {
    id: 'midnight',
    land: 'night',
    grade: '#7d7396',
    lamp: 0.9,
    reflection: 0.07,
    ink: '#160a24',
    stars: true,
  },
  {
    id: 'town',
    land: 'night',
    wash: [{ op: 'multiply', colour: '#6a648f' }],
    colours: ['#3b2a5e', '#180c2c', '#21103a', '#1a0d30', '#120a20', '#0e0918', null],
    strength: 0.8,
    omit: [6],
    grade: '#736a90',
    lamp: 0.9,
    reflection: 0.09,
    ink: '#0e0918',
    stars: true,
    town: 3,
  },
  {
    id: 'rain',
    land: 'night',
    overcast: ['#0e0f1a', '#1b1e30', '#2d3249', '#454b66'],
    colours: ['#39435a', '#232a3f', '#29304a', '#2d3550', '#1c2235', '#141826', '#10131f'],
    strength: 0.9,
    grade: '#6c7290',
    lamp: 0.95,
    reflection: 0.1,
    ink: '#10131f',
    weather: 'rain',
  },
  {
    id: 'station',
    land: 'night',
    wash: [{ op: 'multiply', colour: '#7f76a0' }],
    colours: [null, '#1e1036', '#2c1649', '#2a1546'],
    strength: 0.75,
    omit: [4, 5, 6],
    grade: '#7d7396',
    lamp: 0.9,
    reflection: 0.06,
    ink: '#0e0918',
    stars: true,
    station: true,
  },
  {
    id: 'snow',
    land: 'night',
    wash: [
      { op: 'saturation', colour: '#596a88', a: 1 },
      { op: 'multiply', colour: '#8aa6d6' },
    ],
    colours: ['#c0cfe2', '#34466c', '#465a80', '#5e7599', '#cfdcea', '#1b2336', '#172033'],
    strength: 0.92,
    snowcaps: [1, 2, 3, 6],
    grade: '#7c84a2',
    lamp: 0.85,
    reflection: 0.07,
    ink: '#172033',
    weather: 'snow',
  },
  {
    id: 'sunrise',
    land: 'sunset',
    wash: [
      { op: 'hue', colour: '#f3a6b4', a: 0.55 },
      { op: 'screen', colour: '#4a3a4a' },
    ],
    colours: ['#d8a3a3', '#8a7a96', '#55526e', '#2c2a3e', '#34314a'],
    strength: 0.85,
    grade: '#c9bbb9',
    lamp: 0.12,
    reflection: 0.02,
    ink: '#2c2a3e',
  },
  {
    id: 'sunset',
    land: 'sunset',
    grade: '#c9a68f',
    lamp: 0.2,
    reflection: 0.03,
    ink: '#1b1c2a',
  },
]

/** Where the illustration sits: it covers the screen with its window right of the middle. */
export function placeCompartment(W: number, H: number, bleed = 0) {
  const s = Math.max((W + 2 * bleed) / COMPARTMENT.w, (H + 2 * bleed) / COMPARTMENT.h) * ZOOM
  const midX = WINDOW.x + WINDOW.w / 2
  const midY = WINDOW.y + WINDOW.h / 2
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  return {
    s,
    x: clamp(0.64 * W - midX * s, W + bleed - COMPARTMENT.w * s, -bleed),
    y: clamp(0.4 * H - midY * s, H + bleed - COMPARTMENT.h * s, -bleed),
  }
}

/** The writer's own speed for the train until they move the slider, 0 (stopped) to 1. */
export const TRAIN_CRUISE = 0.25

/**
 * How fast the train wants to go: the speed the writer set, and, when it follows the writing, up
 * towards full speed with the heat. Set to nothing, it only moves while they write.
 */
export function trainSpeed(heat: number, cruise = TRAIN_CRUISE, follows = true): number {
  if (!follows) return cruise
  return cruise + (Math.max(0.85, cruise) - cruise) * Math.min(1, Math.max(0, heat))
}

/** Below this the train is standing: no rail joints, no tunnel. */
export const TRAIN_STANDING = 0.03

/** What the rails sound like at a speed: how loud, and how much of the fast recording. */
export function railsAt(speed: number): { level: number; fast: number } {
  const x = Math.min(1, Math.max(0, (speed - 0.25) / 0.45))
  return { level: Math.min(1, Math.max(0, speed / 0.12)), fast: x * x * (3 - 2 * x) }
}

/** Seconds between two tunnels, and how long one lasts. */
export const TUNNEL_EVERY = 600
export const TUNNEL_LENGTH = 12

/** Where a tunnel is at session time `t`: 0 to 1 while the train is in it, else -1. */
export function tunnelAt(t: number): number {
  if (t < TUNNEL_EVERY) return -1
  const phase = t % TUNNEL_EVERY
  return phase < TUNNEL_LENGTH ? phase / TUNNEL_LENGTH : -1
}

/** The heron's way across the window `since` seconds after a goal: 0 to 1, else -1. */
export function heronAt(since: number): number {
  return since < 0 || since >= 14 ? -1 : since / 14
}

/** The distance on the plate: the day's words, a kilometre for every fifty. */
export function kmOf(words: number): number {
  return Math.floor(Math.max(0, words) / 50)
}
