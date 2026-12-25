// The Mist nook: quiet places half lost in fog, drawn by the mist painter (mistPainter.ts). Each
// scene turns slowly through its day palettes over a session, and has its own night for the Ink
// theme. The colours here are artwork, not interface, so they live in this file (the token check
// leaves it out).

/** What stands in the fog. */
export type MistLand =
  'snowfield' | 'ridges' | 'harbour' | 'pines' | 'dunes' | 'islands' | 'birches' | 'peaks'

export interface MistPalette {
  /** The sky's top, middle and horizon. */
  sky: [string, string, string]
  /** The fog itself. */
  fog: string
  /** The land far off, then near. */
  far: string
  near: string
  /** The ground or the water: at the horizon, then at the foot of the screen. */
  ground: [string, string]
  /** The darkest thing in the scene: trees, boats, birds. */
  ink: string
  /** The light behind the fog: the sun by day, the moon by night. */
  glow: string
}

export interface MistScene {
  id: string
  land: MistLand
  seed: number
  /** Where the horizon lies, as a share of the height (1: the land runs to the foot). */
  horizon: number
  /** Where the light stands, as shares of the width and the height. */
  sun: [number, number]
  /** Snow falls. */
  snow?: boolean
  day: MistPalette[]
  night: MistPalette[]
}

/** A palette in one line: sky top, middle, horizon, fog, far, near, ground top, bottom, ink, glow. */
function p(line: string): MistPalette {
  const c = line.trim().split(/\s+/)
  return {
    sky: [c[0]!, c[1]!, c[2]!],
    fog: c[3]!,
    far: c[4]!,
    near: c[5]!,
    ground: [c[6]!, c[7]!],
    ink: c[8]!,
    glow: c[9]!,
  }
}

export const MIST: MistScene[] = [
  {
    id: 'snowfield',
    land: 'snowfield',
    seed: 3,
    horizon: 0.845,
    sun: [0.62, 0.32],
    snow: true,
    day: [
      p('#dfe6e6 #e3e8e8 #e7eaea #eaeded #d3d9d8 #bfc6c3 #eef0ef #e6e9e8 #6d7466 #f6f4ec'),
      p('#e6e5e1 #e9e8e4 #ebeae6 #edecea #d9d7d1 #c5c3bb #f1f0ed #e9e8e4 #6f6e64 #fbf3e4'),
      p('#dbe3e9 #e1e7eb #e6eaec #e9edef #ccd6dc #b8c3ca #edf1f2 #e3e8ea #5f6a70 #f2f5f6'),
    ],
    night: [
      p('#141a22 #1c232d #262e39 #2c3540 #252d37 #1d242d #333c47 #262d37 #0b0f14 #a8b8cc'),
      p('#18171f #201f29 #2a2833 #312f3a #29272f #201f27 #393743 #2b2934 #0c0b10 #c4b8d0'),
    ],
  },
  {
    id: 'ridges',
    land: 'ridges',
    seed: 5,
    horizon: 1,
    sun: [0.66, 0.26],
    day: [
      p('#f3e8c9 #f5edd9 #f4f0e7 #f3efe8 #dedae6 #aaa6bd #000000 #000000 #8a849e #fff5d6'),
      p('#f1dfd8 #f4e8e1 #f3ece8 #f2ebe7 #e0d4dc #b0a1b7 #000000 #000000 #8d7f95 #ffeede'),
      p('#e1e8ef #e9eef1 #f1f2f0 #f1f2f0 #d4d9e3 #a3abbf #000000 #000000 #7b849a #fbfaf0'),
    ],
    night: [
      p('#141327 #1e1c36 #2c2944 #2f2c46 #2a2742 #1b1930 #000000 #000000 #0c0b18 #d8d0ff'),
      p('#101a26 #172435 #233246 #273649 #22304a #151f31 #000000 #000000 #090e16 #c8dcff'),
    ],
  },
  {
    id: 'harbour',
    land: 'harbour',
    seed: 7,
    horizon: 0.79,
    sun: [0.42, 0.18],
    day: [
      p('#f7f3ea #f4f1ea #eceeea #f1efe9 #d7dbd8 #b6bebd #dfe3e0 #7a9fa3 #4f4c58 #fffbf0'),
      p('#f6efe6 #f3ede6 #ebe9e6 #f0ece7 #dad6d3 #bbb6b5 #e2dfdc #8d9fae #554f58 #fff3e4'),
      p('#eef1f1 #edf0f0 #e7ecec #edf0f0 #d3dbdc #b2bec0 #dbe3e4 #6f9aa0 #47505a #f8fbfa'),
    ],
    night: [
      p('#10161d #161e27 #1e2832 #232d37 #1e2730 #161d25 #1f2a33 #0b1418 #07090c #b5c8d6'),
      p('#141320 #1b1a2a #242435 #29283a #222132 #191828 #23222f #0e1018 #08080d #cfc4e0'),
    ],
  },
  {
    id: 'pines',
    land: 'pines',
    seed: 11,
    horizon: 0.93,
    sun: [0.3, 0.22],
    day: [
      p('#d9e1e4 #e0e6e8 #e7eaea #e5e9ea #b3bfc3 #4d5f63 #e9ecec #dde3e4 #3a474a #f3f2ea'),
      p('#dfe2dd #e4e6e1 #e9eae5 #e8e9e4 #bcc3b8 #56604f #ebece7 #e1e3dd #3d4438 #f6f2e2'),
      p('#d6dde6 #dde3ea #e5e8ec #e4e8ec #b0bccb #4a5a6d #e8ebef #dce1e7 #36424f #f0f3f8'),
    ],
    night: [
      p('#0f151b #151d24 #1d262e #212b33 #1b242c #0b1015 #242e36 #1a2229 #05080a #a9c0cc'),
      p('#12141c #181b24 #20242e #252933 #1e222b #0d0f14 #272b35 #1d2028 #06070a #c0c4d8'),
    ],
  },
  {
    id: 'dunes',
    land: 'dunes',
    seed: 13,
    horizon: 1,
    sun: [0.3, 0.3],
    day: [
      p('#f2dfd2 #f5e9df #f5eee8 #f4ece5 #ecd7c6 #d4b096 #000000 #000000 #a98670 #fff0dc'),
      p('#f0e3c8 #f4ebd9 #f4efe5 #f3ede2 #ead9bc #cfb28a #000000 #000000 #a68a64 #fff4d2'),
      p('#ead9de #f0e4e5 #f3ece9 #f2eae8 #e5d0cf #c3a2a6 #000000 #000000 #977780 #ffefe8'),
    ],
    night: [
      p('#171424 #201c30 #2c263b #302a3f #2d2638 #1d1828 #000000 #000000 #0d0b14 #e6d6f0'),
      p('#121826 #1a2133 #262d40 #2a3144 #262b3c #181c29 #000000 #000000 #0a0c13 #d4e0f6'),
    ],
  },
  {
    id: 'islands',
    land: 'islands',
    seed: 17,
    horizon: 0.62,
    sun: [0.7, 0.36],
    day: [
      p('#f2dfe0 #f4e8e4 #f3ece6 #f3eae6 #cfc5cb #857d8f #efe6e3 #c6c0ce #625b6d #fff2e4'),
      p('#e9e3ec #efeaef #f2eeee #f1ecee #c8c3d2 #7e7a91 #ece8ee #bfc0d2 #5a5769 #fbf2f4'),
      p('#f4e6d4 #f5ece0 #f3eee6 #f3ece3 #d3c8bf #8a7f7f #f0e8dd #c9c3c2 #645a5c #fff1d8'),
    ],
    night: [
      p('#141225 #1c1932 #282441 #2c2845 #221f38 #120f20 #27233c #121022 #07060c #e0d4ff'),
      p('#10172a #172038 #222c48 #26304b #1d253b #0e1220 #222b44 #0e1222 #06070c #cfe0ff'),
    ],
  },
  {
    id: 'birches',
    land: 'birches',
    seed: 19,
    horizon: 0.9,
    sun: [0.55, 0.2],
    snow: true,
    day: [
      p('#e4e6e2 #e8e9e5 #ebebe7 #ecece8 #c6c9c3 #f4f4f0 #efefeb #e5e6e1 #353834 #f7f5ec'),
      p('#e6e3dd #eae7e2 #edebe6 #eeece7 #cbc7be #f6f3ec #f1efea #e8e5df #38352f #faf2e2'),
      p('#dfe4e8 #e5e9ec #e9ecee #ebeef0 #c2c9cf #f2f5f7 #eef1f3 #e3e8eb #313840 #f2f6f9'),
    ],
    night: [
      p('#12161b #191e24 #21272e #262c33 #1f252c #8e979f #2a3037 #1e232a #050608 #b8c6d2'),
      p('#15141a #1c1b22 #25232b #2a2830 #232129 #9890a0 #2d2b33 #211f27 #060508 #ccc2d8'),
    ],
  },
  {
    id: 'peaks',
    land: 'peaks',
    seed: 23,
    horizon: 0.7,
    sun: [0.24, 0.24],
    day: [
      p('#d9e4ee #e5ecf1 #eff1f0 #f5f5f2 #c2cbd7 #8693a6 #f5f5f2 #eceeed #5f6c7e #fffaee'),
      p('#e8dde4 #efe6ea #f3eeee #f6f2f1 #d0c5d1 #92879f #f6f2f1 #efe9ea #6a6078 #fff0ea'),
      p('#f0e4d0 #f3ebdf #f4f0e8 #f6f3ec #d7cdc4 #9a8e8a #f6f3ec #efebe4 #6e625e #fff4dc'),
    ],
    night: [
      p('#0d1222 #141b30 #1f2842 #2a3350 #26304a #121a2c #2a3350 #1f2740 #06080e #dfe8ff'),
      p('#120f20 #1a162d #262040 #2f294a #2b2442 #161226 #2f294a #221d38 #07060c #ece0ff'),
    ],
  },
]
