// The Synthwave nook: a drive through the night toward seven destinations, drawn by the drive
// painter (drive.ts). Each destination has three skies, dusk, night and dawn, and the session turns
// through them unless the writer holds the golden hour or midnight. The colours are artwork (the
// token check leaves them out).

/** What stands along the road and on the horizon. */
export type DriveLand = 'mountains' | 'skyline' | 'palms' | 'coast' | 'tunnel' | 'mesas' | 'orbit'

/** Who drives: nobody (a camera gliding over the grid), a wireframe car, or a light-bike. */
export const DRIVERS = ['none', 'car', 'bike'] as const
export type Driver = (typeof DRIVERS)[number]

/** The sky turns through the night, or holds at the golden hour or at midnight. */
export const SKY_HOLDS = ['turn', 'dusk', 'night'] as const
export type SkyHold = (typeof SKY_HOLDS)[number]

export interface DrivePalette {
  /** The sky's top, middle and horizon. */
  sky: [string, string, string]
  /** The sun's top and bottom (the moon's light and shade at night). */
  sun: [string, string]
  /** The grid's lines. */
  grid: string
  /** The brightest light: lit tiles, the HUD, sparks. */
  hot: string
  /** The ground under the grid. */
  ground: string
  /** Gates, signs and billboards. */
  accent: string
  /** Tail lights. */
  tail: string
}

export interface DriveScene {
  id: string
  land: DriveLand
  seed: number
  /** Where the sun and moon stand, as a share of the width from the road's vanishing point. */
  sunDx?: number
  dusk: DrivePalette
  night: DrivePalette
  dawn: DrivePalette
}

/** A palette in one line: sky top, middle, horizon, sun top, bottom, grid, hot, ground, accent, tail. */
function p(line: string): DrivePalette {
  const c = line.split(' ')
  return {
    sky: [c[0]!, c[1]!, c[2]!],
    sun: [c[3]!, c[4]!],
    grid: c[5]!,
    hot: c[6]!,
    ground: c[7]!,
    accent: c[8]!,
    tail: c[9]!,
  }
}

export const SYNTHWAVE: DriveScene[] = [
  {
    id: 'sunset-grid',
    land: 'mountains',
    seed: 41,
    dusk: p('#0b0420 #3a0b4a #ff4f8b #ffe066 #ff2e7e #ff3fb0 #fff0f8 #12041c #38e1ff #ff2a55'),
    night: p('#02030f #0b0b2e #3b1a5e #f4f1ff #a9a4ff #b04cff #f2e9ff #06051a #38e1ff #ff2a6a'),
    dawn: p('#1a0f3a #6a2a6a #ff9a6a #fff2b0 #ff7a5a #ff6fb5 #fff4ea #1a0a24 #5affd0 #ff3a5a'),
  },
  {
    id: 'night-drive',
    land: 'skyline',
    seed: 43,
    dusk: p('#060a24 #22104a #ff5fa0 #ffd36a #ff3f7a #38e1ff #eafcff #050820 #ff6fd8 #ff2a55'),
    night: p('#01040e #040d24 #10305a #eafcff #8fdcff #38e1ff #eafcff #020814 #ff6fd8 #ff2a6a'),
    dawn: p('#0e1a3a #3a3a7a #ff9fb0 #fff0c0 #ff8fa0 #5ad8ff #f0fbff #0a1024 #ffb347 #ff3a5a'),
  },
  {
    id: 'palms',
    land: 'palms',
    seed: 47,
    dusk: p('#14051c #4a0f3c #ff7a5a #ffe08a #ff5f9e #ff5f9e #fff0f4 #170614 #ffd36a #ff2a4a'),
    night: p('#04030f #120a2a #3a1a4a #fff4e8 #ffb0c8 #e05cff #fbefff #08051a #5ae8ff #ff2a6a'),
    dawn: p('#20103a #7a3a6a #ffb07a #fff6c0 #ff8a6a #ff7ab0 #fff6ec #1e0c20 #5ae8ff #ff3a4a'),
  },
  {
    id: 'coast-road',
    land: 'coast',
    seed: 53,
    sunDx: -0.1,
    dusk: p('#0a0a2a #3a1450 #ff7a6a #ffe9a0 #ff4f7a #ff4fb0 #fff0f6 #0a0618 #4fe0ff #ff2a55'),
    night: p('#010612 #04122a #0a2a4a #f0fbff #9fe0ff #2fd8ff #eafcff #010a16 #ff6fd8 #ff2a6a'),
    dawn: p('#0f1a40 #4a3a80 #ffa0a0 #fff2d0 #ff9a8a #6ae0ff #f6fcff #0a1028 #ffb05a #ff3a5a'),
  },
  {
    id: 'neon-tunnel',
    land: 'tunnel',
    seed: 59,
    dusk: p('#08021a #200634 #c02aff #ffd0ff #ff3fd0 #ff2fd0 #ffe8fb #0a0216 #2affe0 #ff2a55'),
    night: p('#020108 #08041a #1a0a3a #e8e0ff #a07aff #7a5cff #efeaff #04020e #2affe0 #ff2a6a'),
    dawn: p('#0c0828 #2a1a5a #ff6ad0 #fff0ff #ff8ae0 #ff5ae0 #fff0fc #0a0620 #6affb0 #ff3a5a'),
  },
  {
    id: 'desert-mesas',
    land: 'mesas',
    seed: 61,
    dusk: p('#120612 #4a1420 #ff8a3a #ffe27a #ff5a2a #ff7a3a #fff2e0 #160806 #ff4fb0 #ff2a3a'),
    night: p('#03030c #0a0a22 #2a1a3a #fff2dc #ffc9a0 #ff6a4a #fff0e6 #0a0608 #4fe0ff #ff2a4a'),
    dawn: p('#1a1030 #6a3a5a #ffb06a #fff4c0 #ff9a5a #ff8a5a #fff6ea #1a0e10 #ff6fd8 #ff3a3a'),
  },
  {
    id: 'orbit',
    land: 'orbit',
    seed: 67,
    dusk: p('#04020e #120a30 #5a2a7a #fff0d0 #ff9a6a #8a6aff #f4f0ff #06041a #ff6fd8 #ff2a55'),
    night: p('#000006 #02021a #0a0a3a #e0f0ff #80a0ff #4a8aff #eaf2ff #02020e #ff6fd8 #ff2a6a'),
    dawn: p('#0a0626 #2a1a5a #ff7aa0 #fff0e0 #ff8a8a #9a7aff #f6f2ff #0a0820 #5affd0 #ff3a5a'),
  },
]
