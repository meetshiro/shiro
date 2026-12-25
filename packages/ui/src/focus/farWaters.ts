// The Far waters nook: a small boat with a lantern and the heron on its bow, drifting through
// waters no map shows (docs/focus/README.md). This file holds what the places are and what the
// writing does to the boat; farWatersPainter.ts draws them in 3D. Nothing here draws but the small
// sketch a thumbnail or a machine without WebGL shows. The colours are artwork, not interface, so
// they live in this file (the token check leaves it out).

export type WatersWorldId = 'lotus' | 'islands' | 'blades' | 'gates' | 'glowcaps' | 'moon'

/** One light a place is seen in: its day, or its night for the Ink theme. */
export interface WatersLight {
  /** The sky's top, middle and horizon. */
  sky: [string, string, string]
  /** The haze things dissolve into, and how thick it is. */
  fog: string
  haze: number
  /** The sun or the moon: its colour, where it stands (degrees right of the way ahead, degrees
   * above the horizon), how wide its disc is (radians) and how far its glow spreads. */
  sun: string
  sunAt: [number, number]
  sunSize: number
  glow: number
  /** A moon shows its seas; a sun is plain light. */
  moon: boolean
  /** Clouds: their lit side, their shade, and how much of the sky they take (0 to 1). */
  cloud: [string, string]
  clouds: number
  stars: number
  /** The water far off, then near. */
  water: [string, string]
  /** How much of the water is mirror before the angle adds to it (0 to 1). */
  mirror: number
  /** The light from above, the light off the water, and how strong each and the sun are. */
  hemi: [string, string]
  light: [number, number]
  /** The heron's tones: the darkest thing here, the pale it stands against. */
  ink: string
  air: string
  /** The lantern, and what a key's ring on the water glows with. */
  lamp: string
  ring: string
  /** Text over this place turns light. */
  dark: boolean
}

/** Where a kind of thing stands along the way. */
export interface WatersScatter {
  prop: string
  /** One cell of the way, in metres, and how many stand in it. */
  every: number
  count: number
  /** Either side of the channel, across it (the boat passes under), in the air, or far off. */
  place: 'sides' | 'span' | 'sky' | 'far'
  /** How far from the channel's middle, in metres. */
  near: number
  far: number
  scale: [number, number]
  /** How high above the water, in metres. */
  lift?: [number, number]
  /** How far it may lean, in radians. */
  tilt?: number
  /** How far it reaches sideways at the eye's height, in metres before scaling: the eye rides to
   * the left of the boat, and nothing may stand in its way. */
  wide?: number
  /** Tints an instance may take (they multiply its own colours). */
  tints?: string[]
  /** The colour of what it lights from inside; with `tintGlow` the tints colour that light, and
   * only touch the rest. */
  glow?: string
  tintGlow?: boolean
  seed: number
}

/** What drifts in the air. */
export interface WatersMotes {
  kind: 'mote' | 'petal'
  count: number
  colors: [string, string]
  /** A mote's size in metres, and how bright it burns (above 1 it blooms). */
  size: number
  gain: number
  /** Metres a second: sideways, up, along. */
  drift: [number, number, number]
  sway: number
  /** How high the air they fill reaches. */
  height: number
}

export interface WatersWorld {
  id: WatersWorldId
  day: WatersLight
  night: WatersLight
  /** The colours its things are built in, by name (farWatersKit.ts). */
  tints: Record<string, string>
  scatter: WatersScatter[]
  motes: WatersMotes[]
  /** Whales cross its sky. */
  whales?: boolean
}

/** A light in a few lines: sky ×3, fog, sun, cloud ×2, water ×2, hemi ×2, ink, air, lamp, ring. */
function light(
  colours: string,
  n: Omit<
    WatersLight,
    'sky' | 'fog' | 'sun' | 'cloud' | 'water' | 'hemi' | 'ink' | 'air' | 'lamp' | 'ring'
  >,
): WatersLight {
  const c = colours.trim().split(/\s+/)
  return {
    sky: [c[0]!, c[1]!, c[2]!],
    fog: c[3]!,
    sun: c[4]!,
    cloud: [c[5]!, c[6]!],
    water: [c[7]!, c[8]!],
    hemi: [c[9]!, c[10]!],
    ink: c[11]!,
    air: c[12]!,
    lamp: c[13]!,
    ring: c[14]!,
    ...n,
  }
}

const LAMP = '#ffc46e'

/** The boat is the same boat in every place. */
export const BOAT_TINTS: Record<string, string> = {
  wood: '#7a4c34',
  woodLight: '#c08c5c',
  woodDark: '#2c1a20',
  iron: '#1c1a26',
}

export const FAR_WATERS: WatersWorld[] = [
  {
    // Dawn over a sea of lotus taller than the boat.
    id: 'lotus',
    day: light(
      `#8a86ea #f7a6c6 #fff0d2 #f4c6d4 #fff0c0 #ffffff #ea9cba
       #1d7d78 #86dcc4 #ffe0ee #7fbfae #1d3b4a #f6e3ea ${LAMP} #fff3c4`,
      {
        haze: 0.0082,
        sunAt: [26, 13],
        sunSize: 0.05,
        glow: 0.9,
        moon: false,
        clouds: 0.42,
        stars: 0,
        mirror: 0.42,
        light: [2.3, 2.2],
        dark: false,
      },
    ),
    night: light(
      `#0b1040 #2b2f7e #6c62b4 #2e3180 #dfe6ff #6a70c4 #20276a
       #0a1a48 #3a68a0 #6470d0 #24406a #070b24 #8590da ${LAMP} #bfe8ff`,
      {
        haze: 0.009,
        sunAt: [26, 28],
        sunSize: 0.045,
        glow: 0.55,
        moon: true,
        clouds: 0.3,
        stars: 0.8,
        mirror: 0.5,
        light: [1.5, 1.1],
        dark: true,
      },
    ),
    tints: {
      petal: '#ff9cc4',
      petalTip: '#fff0f6',
      petalDeep: '#e0508e',
      pod: '#ffd86a',
      stalk: '#3f9a6c',
      leaf: '#3fae7c',
      leafLight: '#a8ecb0',
      leafDark: '#1f6a5c',
      pad: '#58c48c',
      ridge: '#b89ad6',
    },
    scatter: [
      {
        prop: 'lotus',
        wide: 1.4,
        every: 34,
        count: 3,
        place: 'sides',
        near: 9,
        far: 70,
        scale: [0.8, 2.3],
        tilt: 0.16,
        seed: 11,
        tints: ['#ffffff', '#ffe6f0', '#fff4e0', '#f0e0ff'],
      },
      {
        prop: 'leaf',
        wide: 3.2,
        every: 26,
        count: 4,
        place: 'sides',
        near: 7,
        far: 90,
        scale: [0.7, 2.6],
        tilt: 0.3,
        seed: 12,
        tints: ['#ffffff', '#e4ffe8', '#d8f4ff'],
      },
      {
        prop: 'bud',
        every: 30,
        count: 2,
        place: 'sides',
        near: 6,
        far: 40,
        scale: [0.6, 1.6],
        tilt: 0.2,
        seed: 13,
      },
      {
        prop: 'pads',
        wide: 0,
        every: 14,
        count: 5,
        place: 'sides',
        near: 3.4,
        far: 46,
        scale: [0.6, 1.9],
        seed: 14,
        tints: ['#ffffff', '#eaffd8', '#d6f6ee'],
      },
      {
        prop: 'ridge',
        every: 260,
        count: 2,
        place: 'far',
        near: 260,
        far: 520,
        scale: [70, 150],
        seed: 15,
      },
    ],
    motes: [
      {
        kind: 'mote',
        count: 220,
        colors: ['#fff2a8', '#ffd0e4'],
        size: 0.14,
        gain: 2.4,
        drift: [0.12, 0.05, 0.1],
        sway: 0.8,
        height: 9,
      },
      {
        kind: 'petal',
        count: 60,
        colors: ['#ffb0d0', '#fff0f6'],
        size: 0.24,
        gain: 1,
        drift: [0.5, -0.35, 0.2],
        sway: 0.9,
        height: 14,
      },
    ],
  },
  {
    // Noon among islands that hang in the air and pour into the sea.
    id: 'islands',
    day: light(
      `#2668e0 #6cbcff #ffe4c0 #cfe6ff #fff6d8 #ffffff #f4b890
       #0e8ca8 #74e4dc #d4ecff #6fc4b8 #173252 #e6f4ff ${LAMP} #ffffff`,
      {
        haze: 0.0046,
        sunAt: [38, 34],
        sunSize: 0.04,
        glow: 0.7,
        moon: false,
        clouds: 0.62,
        stars: 0,
        mirror: 0.3,
        light: [2.4, 2.6],
        dark: false,
      },
    ),
    night: light(
      `#060a2c #18266e #4258ac #1c2a68 #e6ecff #5262b0 #141c4e
       #071a44 #2a5c94 #5a70c8 #223e6c #060a20 #8a9ce0 ${LAMP} #c8f0ff`,
      {
        haze: 0.0052,
        sunAt: [38, 36],
        sunSize: 0.045,
        glow: 0.5,
        moon: true,
        clouds: 0.5,
        stars: 1,
        mirror: 0.45,
        light: [1.5, 1.2],
        dark: true,
      },
    ),
    tints: {
      rock: '#8a7a8e',
      rockLight: '#d8c4b0',
      rockDark: '#4a4460',
      grass: '#5cc46c',
      grassLight: '#c8f08c',
      tree: '#2f9a5c',
      treeLight: '#8adc7c',
      blossom: '#ffc0d8',
      trunk: '#5a4038',
      fall: '#e8fbff',
      ridge: '#7fa8e8',
    },
    scatter: [
      {
        prop: 'island',
        wide: 7,
        every: 70,
        count: 2,
        place: 'sides',
        near: 16,
        far: 120,
        scale: [0.7, 2.4],
        seed: 21,
        tints: ['#ffffff', '#fff0e0', '#eaf4ff'],
      },
      {
        prop: 'islet',
        every: 46,
        count: 3,
        place: 'sky',
        near: 30,
        far: 220,
        scale: [0.5, 2.2],
        lift: [18, 90],
        seed: 22,
      },
      {
        prop: 'arch',
        every: 150,
        count: 1,
        place: 'span',
        near: 0,
        far: 0,
        scale: [1, 1.5],
        seed: 23,
      },
      {
        prop: 'stack',
        wide: 1.6,
        every: 30,
        count: 3,
        place: 'sides',
        near: 7,
        far: 80,
        scale: [0.6, 2.2],
        tilt: 0.08,
        seed: 24,
      },
      {
        prop: 'ridge',
        every: 300,
        count: 2,
        place: 'far',
        near: 320,
        far: 640,
        scale: [80, 170],
        seed: 25,
      },
    ],
    motes: [
      {
        kind: 'petal',
        count: 70,
        colors: ['#ffffff', '#ffd0e0'],
        size: 0.22,
        gain: 1,
        drift: [0.7, -0.3, 0.3],
        sway: 1,
        height: 16,
      },
      {
        kind: 'mote',
        count: 80,
        colors: ['#ffffff', '#d8f4ff'],
        size: 0.12,
        gain: 1.8,
        drift: [0.2, 0.06, 0.1],
        sway: 0.6,
        height: 8,
      },
    ],
  },
  {
    // A misty afternoon where the swords of giants stand in the shallows.
    id: 'blades',
    day: light(
      `#38687a #8cc2b0 #ffe8a8 #cfe2c0 #fff0b4 #f6f4d4 #7cac9e
       #1a525a #84c6aa #e8f2c8 #6a9c8c #132d33 #e4efd0 ${LAMP} #f4ffd8`,
      {
        haze: 0.0105,
        sunAt: [16, 11],
        sunSize: 0.06,
        glow: 1.1,
        moon: false,
        clouds: 0.7,
        stars: 0,
        mirror: 0.45,
        light: [2.2, 1.9],
        dark: false,
      },
    ),
    night: light(
      `#06141c #123840 #2f6e6a #143c42 #d0f0e2 #3c7c76 #0c2a30
       #06202a #256264 #3f8c84 #1c4a4c #04100f #7ab8a8 ${LAMP} #b8ffe8`,
      {
        haze: 0.0105,
        sunAt: [16, 22],
        sunSize: 0.05,
        glow: 0.6,
        moon: true,
        clouds: 0.6,
        stars: 0.45,
        mirror: 0.5,
        light: [1.4, 1],
        dark: true,
      },
    ),
    tints: {
      steel: '#9fb6b4',
      steelLight: '#eef6e4',
      steelDark: '#3f6468',
      rust: '#b0683c',
      moss: '#5c9a5c',
      gold: '#e8c060',
      wrap: '#5a2c34',
      reed: '#7c9c5c',
      reedLight: '#d8dc94',
      rock: '#4c6a68',
      ridge: '#6c9c98',
    },
    scatter: [
      {
        prop: 'sword',
        wide: 2.6,
        every: 64,
        count: 2,
        place: 'sides',
        near: 16,
        far: 130,
        scale: [0.7, 2.2],
        tilt: 0.3,
        seed: 31,
        tints: ['#ffffff', '#f0ffe8', '#fff0d8'],
      },
      {
        prop: 'shard',
        wide: 1.8,
        every: 30,
        count: 2,
        place: 'sides',
        near: 7,
        far: 60,
        scale: [0.6, 2],
        tilt: 0.5,
        seed: 32,
      },
      {
        prop: 'shield',
        wide: 3.6,
        every: 90,
        count: 1,
        place: 'sides',
        near: 9,
        far: 50,
        scale: [0.8, 1.8],
        seed: 33,
      },
      {
        prop: 'reeds',
        every: 16,
        count: 4,
        place: 'sides',
        near: 4.5,
        far: 44,
        scale: [0.7, 1.7],
        seed: 34,
      },
      {
        prop: 'ridge',
        every: 240,
        count: 2,
        place: 'far',
        near: 240,
        far: 480,
        scale: [60, 130],
        seed: 35,
      },
    ],
    motes: [
      {
        kind: 'mote',
        count: 260,
        colors: ['#fff6c8', '#d8ffe8'],
        size: 0.11,
        gain: 1.9,
        drift: [0.15, 0.03, 0.05],
        sway: 0.7,
        height: 12,
      },
    ],
  },
  {
    // Sunset through vermilion gates that stand in the sea.
    id: 'gates',
    day: light(
      `#46308e #f06078 #ffbe5c #f68c78 #ffd27a #ffb480 #8a3e90
       #54286c #ff9c7c #ffb89a #a05a80 #2a1238 #ffd0b8 ${LAMP} #ffe0a0`,
      {
        haze: 0.0074,
        sunAt: [20, 5.5],
        sunSize: 0.085,
        glow: 1.3,
        moon: false,
        clouds: 0.55,
        stars: 0.12,
        mirror: 0.5,
        light: [2, 2.3],
        dark: false,
      },
    ),
    night: light(
      `#0a0626 #3a1560 #a03a78 #4c1c68 #ffd6e6 #8c3c84 #2a0c48
       #180a38 #74307c #8a4ab0 #4a2060 #0a0418 #c08ac8 ${LAMP} #ffc8e8`,
      {
        haze: 0.008,
        sunAt: [20, 20],
        sunSize: 0.05,
        glow: 0.6,
        moon: true,
        clouds: 0.45,
        stars: 0.7,
        mirror: 0.55,
        light: [1.4, 1.1],
        dark: true,
      },
    ),
    tints: {
      vermilion: '#ee4a2c',
      vermilionLight: '#ff8a50',
      vermilionDark: '#8c1c28',
      black: '#241828',
      stone: '#8c7c94',
      stoneLight: '#d4b8b4',
      pine: '#2f6a54',
      pineLight: '#7cb46c',
      trunk: '#5a2e34',
      rock: '#5c486c',
      rockLight: '#c89c98',
      paper: '#fff0d0',
      ridge: '#8c5ca4',
    },
    scatter: [
      {
        prop: 'gate',
        every: 44,
        count: 1,
        place: 'span',
        near: 0,
        far: 0,
        scale: [1, 1.35],
        seed: 41,
      },
      {
        prop: 'farGate',
        every: 80,
        count: 2,
        place: 'sides',
        near: 30,
        far: 150,
        scale: [1.4, 4],
        seed: 42,
      },
      {
        prop: 'toro',
        glow: '#ffac4c',
        every: 22,
        count: 2,
        place: 'sides',
        near: 6,
        far: 26,
        scale: [0.8, 1.4],
        seed: 43,
      },
      {
        prop: 'pineRock',
        wide: 4.6,
        every: 36,
        count: 3,
        place: 'sides',
        near: 12,
        far: 90,
        scale: [0.7, 2.2],
        seed: 44,
      },
      {
        prop: 'ridge',
        every: 260,
        count: 2,
        place: 'far',
        near: 280,
        far: 560,
        scale: [70, 160],
        seed: 45,
      },
    ],
    motes: [
      {
        kind: 'petal',
        count: 80,
        colors: ['#ff7048', '#ffc060'],
        size: 0.24,
        gain: 1.1,
        drift: [0.6, -0.4, 0.3],
        sway: 1.1,
        height: 15,
      },
      {
        kind: 'mote',
        count: 70,
        colors: ['#ffd890', '#ff9c70'],
        size: 0.12,
        gain: 2.4,
        drift: [0.1, 0.12, 0.05],
        sway: 0.6,
        height: 7,
      },
    ],
  },
  {
    // Night in a wood of mushrooms as tall as towers, lit from inside.
    id: 'glowcaps',
    day: light(
      `#0c0a30 #2a1668 #6a30a0 #301a6c #c4b0ff #46349a #140c40
       #0a1038 #2c4a8c #6450cc #20306a #05041a #8472dc ${LAMP} #7ff5e6`,
      {
        haze: 0.0115,
        sunAt: [30, 46],
        sunSize: 0.03,
        glow: 0.45,
        moon: true,
        clouds: 0.3,
        stars: 0.6,
        mirror: 0.55,
        light: [1.5, 0.9],
        dark: true,
      },
    ),
    night: light(
      `#05051c #170c48 #44207c #1e1250 #b0a0f0 #302470 #0a062c
       #05082a #1f3c7c #4c40b0 #18245a #030310 #6c60c8 ${LAMP} #6ff0ff`,
      {
        haze: 0.012,
        sunAt: [30, 46],
        sunSize: 0.03,
        glow: 0.35,
        moon: true,
        clouds: 0.3,
        stars: 0.8,
        mirror: 0.6,
        light: [1.2, 0.7],
        dark: true,
      },
    ),
    tints: {
      cap: '#5a3aa8',
      capLight: '#b488f0',
      capDark: '#261650',
      stem: '#8c80c4',
      stemLight: '#e0d8ff',
      stemDark: '#2c2460',
      gill: '#ffffff',
      spot: '#ffffff',
      root: '#2a2058',
      ridge: '#3a2c88',
    },
    scatter: [
      {
        prop: 'mushroom',
        wide: 1.8,
        tintGlow: true,
        every: 40,
        count: 3,
        place: 'sides',
        near: 10,
        far: 110,
        scale: [0.6, 2.6],
        tilt: 0.12,
        seed: 51,
        tints: ['#5ff2e0', '#ff6fd8', '#8ca8ff', '#b4ff9c', '#ffd070'],
      },
      {
        prop: 'cluster',
        wide: 2.4,
        tintGlow: true,
        every: 18,
        count: 3,
        place: 'sides',
        near: 5,
        far: 40,
        scale: [0.6, 1.8],
        seed: 52,
        tints: ['#5ff2e0', '#ff6fd8', '#8ca8ff', '#ffd070'],
      },
      {
        prop: 'ridge',
        every: 220,
        count: 2,
        place: 'far',
        near: 220,
        far: 420,
        scale: [50, 110],
        seed: 55,
      },
    ],
    motes: [
      {
        kind: 'mote',
        count: 420,
        colors: ['#6ff5e6', '#ff7fe0'],
        size: 0.2,
        gain: 3,
        drift: [0.06, 0.28, 0.04],
        sway: 0.9,
        height: 22,
      },
    ],
  },
  {
    // Deep night: rings of stone under a moon too large, lanterns on the water, whales in the sky.
    id: 'moon',
    day: light(
      `#050927 #17246c #5662b8 #24327a #f6f2ff #6c7acc #18205c
       #091238 #3450a8 #6c7cdc #20306c #05081f #8c9ae4 ${LAMP} #ffd890`,
      {
        haze: 0.006,
        sunAt: [21, 13],
        sunSize: 0.13,
        glow: 0.85,
        moon: true,
        clouds: 0.25,
        stars: 1,
        mirror: 0.62,
        light: [1.6, 1.3],
        dark: true,
      },
    ),
    night: light(
      `#03051c #101a56 #4450a4 #1a2668 #f0ecff #5866b8 #10184c
       #060c2c #2c4498 #5868cc #1a2860 #030514 #7c8ad8 ${LAMP} #ffd890`,
      {
        haze: 0.0064,
        sunAt: [21, 13],
        sunSize: 0.13,
        glow: 0.8,
        moon: true,
        clouds: 0.25,
        stars: 1,
        mirror: 0.66,
        light: [1.4, 1.2],
        dark: true,
      },
    ),
    tints: {
      stone: '#8a94c8',
      stoneLight: '#e4e8ff',
      stoneDark: '#2c3470',
      rune: '#a8d8ff',
      paper: '#ffc878',
      paperDark: '#b0602c',
      whale: '#2c3c8c',
      whaleBelly: '#a8b4f0',
      ridge: '#3c4c9c',
    },
    scatter: [
      {
        prop: 'ring',
        glow: '#a8d8ff',
        every: 62,
        count: 1,
        place: 'span',
        near: 0,
        far: 0,
        scale: [1, 1.5],
        seed: 61,
      },
      {
        prop: 'farRing',
        glow: '#a8d8ff',
        every: 110,
        count: 2,
        place: 'sides',
        near: 40,
        far: 180,
        scale: [1.5, 5],
        tilt: 0.25,
        seed: 62,
      },
      {
        prop: 'menhir',
        glow: '#a8d8ff',
        every: 28,
        count: 3,
        place: 'sides',
        near: 8,
        far: 80,
        scale: [0.6, 2.4],
        tilt: 0.14,
        seed: 63,
      },
      {
        prop: 'floats',
        wide: 0,
        glow: '#ffa040',
        tintGlow: true,
        every: 12,
        count: 5,
        place: 'sides',
        near: 3.2,
        far: 70,
        scale: [0.8, 1.3],
        seed: 64,
        tints: ['#ffffff', '#ffe0c0', '#ffd0d8', '#fff0c0'],
      },
      {
        prop: 'ridge',
        every: 280,
        count: 2,
        place: 'far',
        near: 300,
        far: 600,
        scale: [70, 150],
        seed: 65,
      },
    ],
    motes: [
      {
        kind: 'mote',
        count: 200,
        colors: ['#ffffff', '#c8d8ff'],
        size: 0.11,
        gain: 2.4,
        drift: [0.08, 0.04, 0.04],
        sway: 0.6,
        height: 14,
      },
    ],
    whales: true,
  },
]

/** The crossing's order: dawn, noon, a misty afternoon, sunset, night, deep night. */
export const CROSSING: WatersWorldId[] = ['lotus', 'islands', 'blades', 'gates', 'glowcaps', 'moon']

/** The backdrops the nook offers: the crossing through all six, then each place on its own. */
export const FAR_WATERS_SCENES = ['crossing', ...CROSSING] as const
export type WatersSceneId = (typeof FAR_WATERS_SCENES)[number]

export const worldOf = (id: WatersWorldId): WatersWorld => FAR_WATERS.find((w) => w.id === id)!

/** Minutes the crossing stays in one place when the writer writes nothing. */
export const CROSSING_MINUTES = 10

/**
 * Which leg of the crossing the boat is on. The day's words are the distance: the six places span
 * the day's goal (`day` is today's words over it), and the round starts again past it. Left
 * alone, the boat still moves on every ten minutes of the session.
 */
export function crossingLeg(day: number, seconds: number): number {
  const byWords = Math.floor(Math.max(0, day) * CROSSING.length)
  const byTime = Math.floor(Math.max(0, seconds) / (CROSSING_MINUTES * 60))
  return byWords + byTime
}

/** The place a backdrop shows now. */
export function watersWorldAt(scene: string, day: number, seconds: number): WatersWorldId {
  if (scene !== 'crossing') return (CROSSING.find((w) => w === scene) ?? CROSSING[0])!
  return CROSSING[crossingLeg(day, seconds) % CROSSING.length]!
}

/** Whether text over a backdrop turns light. */
export function watersLightText(world: WatersWorldId, dark: boolean): boolean {
  const w = worldOf(world)
  return (dark ? w.night : w.day).dark
}

/**
 * Whether a WebGL renderer, by the name it gives, draws without a graphics card. The scene is far
 * too much for one that does, so such a machine gets the flat sketch.
 */
export function softwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)
}

// ------------------------------------------------------------------ the way

/** How far the channel swings to either side, in metres: two slow bends laid over each other. */
export function wayX(s: number): number {
  return 9 * Math.sin(s / 83) + 5 * Math.sin(s / 37 + 1.3)
}
/** The channel's slope there (sideways metres per metre along). */
export function waySlope(s: number): number {
  return (9 / 83) * Math.cos(s / 83) + (5 / 37) * Math.cos(s / 37 + 1.3)
}

// ------------------------------------------------------------------ the writing

/** How long a burst of typing takes to cool by about two thirds, in seconds. */
const COOL = 6
/** Seconds without a key before the boat settles and the heron sleeps. */
export const WATERS_PAUSE = 40
/** How long the heron's turn of the sky lasts after a goal. */
export const WATERS_FLIGHT = 16
/** Metres a second: left to drift, and with the writing flat out. */
export const WATERS_DRIFT = 0.45
export const WATERS_FULL = 3.2

/** What the boat knows about the writing. Nothing here draws. */
export class WatersActor {
  private heatV = 0
  private heatAt = 0
  private lastKey = -1e9
  private flight = -1e9

  /** A key went down: a steady five keys a second holds the heat near 0.8. */
  typed(t: number) {
    this.heatV = this.heat(t)
    this.heatAt = t
    this.heatV += (1 - this.heatV) * 0.14
    this.lastKey = t
  }

  /** A goal reached or a sprint finished: the heron leaves the bow for a turn of the sky. */
  celebrate(t: number) {
    this.flight = t
  }

  /** How hot the typing runs, 0 to 1, cooling while the writer stops. */
  heat(t: number): number {
    return this.heatV * Math.exp(-Math.max(0, t - this.heatAt) / COOL)
  }

  /** 0 while the writer writes, rising to 1 over a few seconds once they have stopped a while. */
  idle(t: number): number {
    const quiet = t - this.lastKey - WATERS_PAUSE
    return quiet <= 0 ? 0 : Math.min(1, quiet / 8)
  }

  /** How far through its flight the heron is, 0 to 1, or -1 on the bow. */
  flying(t: number): number {
    const u = (t - this.flight) / WATERS_FLIGHT
    return u >= 0 && u < 1 ? u : -1
  }
}

/** The speed the boat makes for, in metres a second: a slow drift, more with the heat, and all
 * but still once the writer has been away a while. */
export function boatSpeed(heat: number, idle: number): number {
  const v = WATERS_DRIFT + (WATERS_FULL - WATERS_DRIFT) * Math.min(1, Math.max(0, heat))
  return v * (1 - 0.8 * Math.min(1, Math.max(0, idle)))
}

/**
 * Where the heron is on its turn of the sky, `u` from 0 to 1: metres to the boat's right, above the
 * water and ahead of its bow perch, and how far the flight has opened (0 on the perch, 1 in the
 * air), so it lifts off and lands in place.
 */
export function heronFlight(u: number): { x: number; y: number; z: number; open: number } {
  const open = Math.min(1, u / 0.12, (1 - u) / 0.14)
  const ease = open * open * (3 - 2 * open)
  const a = u * Math.PI * 2 * 1.5
  return {
    x: Math.sin(a) * 9 * ease,
    y: (4.5 + 2 * Math.sin(a * 0.5)) * ease,
    z: (1 - Math.cos(a)) * 7 * ease,
    open: ease,
  }
}

// ------------------------------------------------------------------ the sketch

type Ctx2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/**
 * A place in a few flat shapes: its sky, its light, the water under it and the boat. What a
 * thumbnail shows, and what a machine without WebGL gets in place of the scene.
 */
export function sketchWaters(c: Ctx2, w: number, h: number, id: WatersWorldId, dark: boolean) {
  const world = worldOf(id)
  const l = dark ? world.night : world.day
  const hy = h * 0.56
  const sky = c.createLinearGradient(0, 0, 0, hy)
  sky.addColorStop(0, l.sky[0])
  sky.addColorStop(0.6, l.sky[1])
  sky.addColorStop(1, l.sky[2])
  c.fillStyle = sky
  c.fillRect(0, 0, w, hy)
  const sx = w * 0.64
  const sy = hy - h * (0.04 + l.sunAt[1] / 120)
  const r = Math.max(w, h) * (0.012 + l.sunSize * 0.3)
  const halo = c.createRadialGradient(sx, sy, 0, sx, sy, r * 7)
  halo.addColorStop(0, l.sun)
  halo.addColorStop(0.12, l.sun + 'b0')
  halo.addColorStop(1, l.sun + '00')
  c.fillStyle = halo
  c.fillRect(0, 0, w, hy)
  c.fillStyle = l.sun
  c.beginPath()
  c.arc(sx, sy, r, 0, Math.PI * 2)
  c.fill()
  // What stands in the haze: three shapes, each paler the farther off.
  const tint = world.tints.ridge ?? l.ink
  const stand = (x: number, s: number, a: number) => {
    c.globalAlpha = a
    c.fillStyle = a < 0.6 ? tint : l.ink
    const u = h * s
    c.beginPath()
    if (id === 'gates') {
      c.rect(x - u * 0.5, hy - u, u * 0.1, u)
      c.rect(x + u * 0.4, hy - u, u * 0.1, u)
      c.rect(x - u * 0.7, hy - u * 1.05, u * 1.4, u * 0.12)
      c.rect(x - u * 0.55, hy - u * 0.8, u * 1.1, u * 0.07)
    } else if (id === 'moon') {
      c.arc(x, hy - u * 0.5, u * 0.5, 0, Math.PI * 2)
      c.arc(x, hy - u * 0.5, u * 0.38, 0, Math.PI * 2, true)
    } else if (id === 'blades') {
      c.moveTo(x - u * 0.07, hy)
      c.lineTo(x + u * 0.12, hy - u * 1.5)
      c.lineTo(x + u * 0.2, hy - u * 1.5)
      c.lineTo(x + u * 0.07, hy)
      c.rect(x - u * 0.12, hy - u * 1.52, u * 0.5, u * 0.06)
    } else if (id === 'glowcaps') {
      c.rect(x - u * 0.06, hy - u, u * 0.12, u)
      c.ellipse(x, hy - u, u * 0.5, u * 0.26, 0, Math.PI, 0)
    } else if (id === 'islands') {
      c.moveTo(x - u * 0.5, hy - u * 1.3)
      c.lineTo(x + u * 0.5, hy - u * 1.3)
      c.lineTo(x + u * 0.1, hy - u * 0.7)
      c.lineTo(x - u * 0.15, hy - u * 0.8)
    } else {
      c.rect(x - u * 0.03, hy - u, u * 0.06, u)
      c.ellipse(x, hy - u, u * 0.36, u * 0.2, 0, 0, Math.PI * 2)
    }
    c.fill()
  }
  stand(w * 0.2, 0.2, 0.35)
  stand(w * 0.86, 0.26, 0.45)
  stand(w * 0.44, 0.34, 0.8)
  c.globalAlpha = 1
  const water = c.createLinearGradient(0, hy, 0, h)
  water.addColorStop(0, l.sky[2])
  water.addColorStop(0.25, l.water[1])
  water.addColorStop(1, l.water[0])
  c.fillStyle = water
  c.fillRect(0, hy, w, h - hy)
  // The light's path down the water.
  c.globalAlpha = 0.5
  c.fillStyle = l.sun
  for (let k = 0; k < 9; k++) {
    const y = hy + ((k + 0.5) / 9) * (h - hy) * 0.8
    const half = r * (0.5 + k * 0.28)
    c.fillRect(sx - half, y, half * 2, Math.max(1, h * 0.006))
  }
  c.globalAlpha = 1
  // The boat, its lantern, and the heron on the bow.
  const bx = w * 0.72
  const by = h * 0.8
  const u = h * 0.11
  c.fillStyle = l.ink
  c.beginPath()
  c.moveTo(bx - u * 1.5, by - u * 0.3)
  c.quadraticCurveTo(bx, by + u * 0.5, bx + u * 1.7, by - u * 0.5)
  c.lineTo(bx + u * 1.2, by + u * 0.12)
  c.quadraticCurveTo(bx, by + u * 0.36, bx - u * 1.3, by + u * 0.1)
  c.closePath()
  c.fill()
  c.fillRect(bx + u * 1.02, by - u * 1.3, u * 0.05, u * 1.1)
  c.beginPath()
  c.ellipse(bx + u * 0.98, by - u * 0.86, u * 0.2, u * 0.32, -0.3, 0, Math.PI * 2)
  c.fill()
  c.fillRect(bx - u * 1.3, by - u * 1.5, u * 0.05, u * 1.3)
  const lamp = c.createRadialGradient(bx - u * 1.1, by - u * 1.3, 0, bx - u * 1.1, by - u * 1.3, u)
  lamp.addColorStop(0, l.lamp)
  lamp.addColorStop(1, l.lamp + '00')
  c.fillStyle = lamp
  c.fillRect(bx - u * 2.2, by - u * 2.4, u * 2.2, u * 2.2)
}
