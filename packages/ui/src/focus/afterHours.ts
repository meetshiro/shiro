// The After hours nook: a night tram crosses one small town, and each scene is a stop where a light
// is still on. Pixel art painted by code at 320×180 (afterHoursPainter.ts scales it up crisp). The
// town's windows light up as the day's words climb towards the goal. The colours here are artwork,
// not interface, so they live in this file (the token check leaves it out).

type Ctx = CanvasRenderingContext2D

export const PX_W = 320
export const PX_H = 180

/** What a stop's moving part needs each frame. */
export interface StopState {
  /** Share of the day's goal written, 0 to 1: how much of the town is lit. */
  lit: number
  /** How hot the typing runs, 0 to 1. */
  heat: number
  /** The heron's flight after a goal, 0 to 1, or -1 (on its post), or 2 (away). */
  fly: number
  /** A tram passing in the street, 0 to 1, or -1. */
  tram: number
  /** Hold every movement (prefers-reduced-motion). */
  still: boolean
}

export interface AfterHoursStop {
  id: string
  /** Paints what never moves, once. */
  bg(g: Ctx): void
  /** Paints what moves, every frame, over the still part. */
  fg(g: Ctx, t: number, st: StopState): void
}

// ------------------------------------------------------------------ drawing
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 100000) / 100000
  }
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as number[]

/** A sky or a wall in bands of colour, dithered where one band meets the next. */
function grad(g: Ctx, x0: number, y0: number, w: number, h: number, stops: string[]) {
  const img = g.getImageData(x0, y0, w, h)
  const d = img.data
  const cs = stops.map(rgb)
  for (let y = 0; y < h; y++) {
    const t = (y / Math.max(1, h - 1)) * (cs.length - 1)
    const i = Math.min(cs.length - 2, Math.floor(t))
    const f = t - i
    for (let x = 0; x < w; x++) {
      const c = f * 16 > BAYER[((y + y0) & 3) * 4 + ((x + x0) & 3)]! ? cs[i + 1]! : cs[i]!
      const o = (y * w + x) * 4
      d[o] = c[0]!
      d[o + 1] = c[1]!
      d[o + 2] = c[2]!
      d[o + 3] = 255
    }
  }
  g.putImageData(img, x0, y0)
}
function R(g: Ctx, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}
function disc(g: Ctx, cx: number, cy: number, r: number, c: string) {
  g.fillStyle = c
  for (let y = -r; y <= r; y++) {
    const hw = Math.floor(Math.sqrt(r * r - y * y + r * 0.6))
    g.fillRect(Math.round(cx - hw), Math.round(cy + y), hw * 2 + 1, 1)
  }
}
/** Light around a lamp, in three soft rings. */
function glow(g: Ctx, x: number, y: number, r: number, c: string, a = 0.12) {
  g.save()
  for (let k = 3; k >= 1; k--) {
    g.globalAlpha = a
    disc(g, x, y, Math.round((r * k) / 3), c)
  }
  g.restore()
}
function line(g: Ctx, x0: number, y0: number, x1: number, y1: number, c: string) {
  g.fillStyle = c
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0
  for (let i = 0; i <= n; i++)
    g.fillRect(
      Math.round(x0 + ((x1 - x0) * i) / (n || 1)),
      Math.round(y0 + ((y1 - y0) * i) / (n || 1)),
      1,
      1,
    )
}
function alpha(g: Ctx, a: number, draw: () => void) {
  g.save()
  g.globalAlpha = a
  draw()
  g.restore()
}

interface Win {
  x: number
  y: number
  v: number
  c: string
}
interface Building {
  x: number
  w: number
  h: number
  wins: Win[]
  roof: boolean
}
interface Strip {
  b: Building[]
  period: number
}
/** A row of buildings that repeats every `period` px; each window has its turn to light up. */
function strip(
  seed: number,
  period: number,
  minW: number,
  maxW: number,
  minH: number,
  maxH: number,
): Strip {
  const r = rng(seed)
  const b: Building[] = []
  let x = 0
  while (x < period) {
    const w = Math.round(minW + r() * (maxW - minW))
    const h = Math.round(minH + r() * (maxH - minH))
    const wins: Win[] = []
    for (let wy = 4; wy < h - 4; wy += 6)
      for (let wx = 3; wx < w - 3; wx += 5)
        if (r() < 0.8)
          wins.push({
            x: wx,
            y: wy,
            v: r(),
            c: r() < 0.2 ? '#ffd9a0' : r() < 0.5 ? '#ffc46b' : '#f5a85a',
          })
    b.push({ x, w, h, wins, roof: r() < 0.3 })
    x += w + Math.round(r() * 3)
  }
  return { b, period }
}
function drawStrip(g: Ctx, s: Strip, off: number, base: number, col: string, lit: number) {
  for (let k = -1; k <= 1; k++)
    for (const b of s.b) {
      const x = Math.round(b.x - off + k * s.period)
      if (x > PX_W || x + b.w < 0) continue
      R(g, x, base - b.h, b.w, b.h, col)
      if (b.roof) R(g, x + 2, base - b.h - 3, 3, 3, col)
      for (const w of b.wins) if (w.v < lit) R(g, x + w.x, base - b.h + w.y, 2, 3, w.c)
    }
}
function rain(
  g: Ctx,
  t: number,
  n: number,
  area: [number, number, number, number],
  col: string,
  slant = 1,
) {
  const r = rng(7)
  g.fillStyle = col
  const [x0, y0, w, h] = area
  for (let i = 0; i < n; i++) {
    const sp = 90 + r() * 60
    const y = y0 + ((r() * h + t * sp) % h)
    const x = x0 + ((((r() * w + t * sp * 0.25 * slant) % w) + w) % w)
    g.fillRect(x | 0, y | 0, 1, 3)
  }
}
function clip(g: Ctx, x: number, y: number, w: number, h: number, draw: () => void) {
  g.save()
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
  draw()
  g.restore()
}
/** A tram crossing a street seen through a window: `u` is how far across, 0 to 1. */
function tramCar(g: Ctx, u: number, x0: number, x1: number, base: number, dir = 1) {
  if (u < 0) return
  const len = 66
  const x = dir > 0 ? x0 - len + u * (x1 - x0 + len) : x1 - u * (x1 - x0 + len)
  R(g, x, base - 15, len, 13, '#c8463a')
  R(g, x, base - 15, len, 2, '#e8d8b0')
  for (let k = 0; k < 7; k++) R(g, x + 4 + k * 9, base - 12, 6, 5, '#ffd88a')
  R(g, x + 2, base - 3, len - 4, 2, '#2a2030')
  line(g, x + 30, base - 15, x + 38, base - 22, '#2a2030')
  glow(g, x + len / 2, base - 9, 24, '#ffd88a', 0.05)
}
const HERON = [
  '..ww.....',
  '.wwwbb...',
  '..ww.....',
  '..w......',
  '..w......',
  '..ww.....',
  '.wwww....',
  'wwwwww...',
  '.wwwwww..',
  '..wwwww..',
  '...www...',
  '...w.w...',
  '...w.w...',
]
const HERON_FLY = [
  '.........bb',
  '........ww.',
  'ww.....ww..',
  '.wwwwwwww..',
  '..wwwwww...',
  '...wwww....',
  '....ww.....',
]
function sprite(g: Ctx, rows: string[], x: number, y: number, map: Record<string, string>) {
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      const c = map[ch]
      if (c) R(g, x + i, y + j, 1, 1, c)
    }),
  )
}
const HERON_INK = { w: '#f4f2ea', b: '#e0b860' }

// ------------------------------------------------------------------ the stops
const tramFar = strip(11, 640, 14, 30, 30, 70)
const tramNear = strip(12, 640, 20, 44, 20, 50)
const tram: AfterHoursStop = {
  id: 'tram',
  bg(g) {
    R(g, 0, 0, PX_W, PX_H, '#1c1b30')
    R(g, 0, 0, PX_W, 16, '#2a2540')
    R(g, 0, 11, PX_W, 2, '#ffe2a8')
    grad(g, 16, 26, 288, 92, ['#0e1230', '#1f2452', '#3a3268', '#5c3a6e'])
    R(g, 0, 120, PX_W, 60, '#3a2f4a')
    R(g, 0, 120, PX_W, 2, '#54456a')
    for (let i = 0; i < 3; i++) {
      const x = 18 + i * 100
      R(g, x, 132, 84, 40, '#6f2a3a')
      R(g, x + 2, 134, 80, 6, '#8e3a4c')
      R(g, x, 168, 84, 4, '#4a1f2a')
    }
    R(g, 0, 172, PX_W, 8, '#211b2b')
  },
  fg(g, t, st) {
    clip(g, 16, 26, 288, 92, () => {
      drawStrip(g, tramFar, (t * 6) % 640, 112, '#1a1c3c', 0.25 + st.lit * 0.6)
      drawStrip(g, tramNear, (t * 26) % 640, 118, '#11122a', 0.15 + st.lit * 0.7)
      for (let i = 0; i < 4; i++) {
        const x = 304 - ((t * 90 + i * 110) % 440)
        R(g, x, 70, 2, 48, '#0a0b1c')
        glow(g, x + 1, 70, 10, '#ffcf7a', 0.1)
        R(g, x - 2, 68, 6, 3, '#ffe6b0')
      }
      rain(g, t, 30 + st.heat * 60, [16, 26, 288, 92], 'rgba(200,210,255,.35)', -2)
      alpha(g, 0.07, () => R(g, 16, 26, 288, 92, '#ffd9a0'))
    })
    for (const x of [16, 112, 208, 300]) R(g, x, 24, 4, 96, '#2c2840')
    R(g, 16, 24, 288, 3, '#2c2840')
    R(g, 16, 117, 288, 3, '#2c2840')
    for (let i = 0; i < 6; i++) {
      const top = 40 + i * 48
      const x = top + Math.round(Math.sin(t * 1.4 + i * 0.7) * 1.6)
      R(g, top, 16, 1, 6, '#8d86a8')
      line(g, top, 21, x, 26, '#8d86a8')
      R(g, x - 2, 26, 5, 1, '#c8c0e0')
      R(g, x - 2, 30, 5, 1, '#c8c0e0')
      R(g, x - 2, 26, 1, 5, '#c8c0e0')
      R(g, x + 2, 26, 1, 5, '#c8c0e0')
    }
  },
}

const laundryStreet = strip(21, 300, 22, 40, 40, 64)
const laundromat: AfterHoursStop = {
  id: 'laundromat',
  bg(g) {
    R(g, 0, 0, PX_W, PX_H, '#3d6866')
    R(g, 0, 0, PX_W, 10, '#4f7d78')
    grad(g, 20, 16, 280, 74, ['#121630', '#232a52', '#33335e'])
    R(g, 0, 92, PX_W, 6, '#d9cbb4')
    R(g, 0, 98, PX_W, 4, '#a89a84')
    for (let i = 0; i < 4; i++) {
      const x = 22 + i * 72
      R(g, x, 104, 60, 66, '#e6e2d8')
      R(g, x + 56, 104, 4, 66, '#bdb7aa')
      R(g, x, 104, 60, 8, '#97a3a5')
      R(g, x + 6, 107, 3, 2, i === 2 ? '#ff7a6a' : '#7fe0a8')
      R(g, x + 44, 106, 8, 4, '#5d6b70')
      disc(g, x + 29, 138, 19, '#8c969a')
      disc(g, x + 29, 138, 16, '#24344c')
    }
    for (let y = 170; y < PX_H; y += 5)
      for (let x = 0; x < PX_W; x += 5) R(g, x, y, 5, 5, ((x + y) / 5) % 2 ? '#d6d0c2' : '#b8b2a5')
    R(g, 0, 0, PX_W, 4, '#2c4c4a')
  },
  fg(g, t, st) {
    clip(g, 20, 16, 280, 74, () => {
      drawStrip(g, laundryStreet, 0, 82, '#1a1a36', 0.2 + st.lit * 0.75)
      R(g, 20, 82, 280, 8, '#2a2a40')
      for (let x = 20; x < 300; x += 14) R(g, x, 86, 6, 1, '#ffd36b')
      tramCar(g, st.tram, 20, 300, 84)
      const fl = st.still || Math.sin(t * 3) > 0.2 ? 1 : 0.7
      alpha(g, fl, () => {
        line(g, 236, 36, 260, 36, '#ff6f91')
        line(g, 236, 36, 236, 52, '#ff6f91')
        line(g, 260, 36, 260, 52, '#ff6f91')
        line(g, 236, 52, 260, 52, '#ff6f91')
        disc(g, 248, 44, 4, '#5fd3c8')
        glow(g, 248, 44, 18, '#ff6f91', 0.08)
      })
      rain(g, t, 40 + st.heat * 80, [20, 16, 280, 74], 'rgba(190,200,255,.45)')
    })
    for (const x of [20, 112, 206, 296]) R(g, x, 14, 4, 78, '#2c4c4a')
    R(g, 20, 14, 280, 3, '#2c4c4a')
    const cols = ['#e86a5a', '#f0d27a', '#6ab0e0', '#e6e6e6', '#9a7ad0', '#f0a0b0']
    for (let i = 0; i < 3; i++) {
      const cx = 22 + i * 72 + 29
      // The middle machine spins faster as the typing heats up.
      const sp = i === 1 ? 3 + st.heat * 6 : 2.4
      for (let k = 0; k < 6; k++) {
        const a = t * sp + k * 1.05
        R(
          g,
          cx + Math.round(Math.cos(a) * 9) - 2,
          138 + Math.round(Math.sin(a) * 9) - 1,
          4,
          3,
          cols[k]!,
        )
      }
      R(g, cx - 10, 125, 6, 1, 'rgba(255,255,255,.35)')
      R(g, cx - 12, 127, 2, 4, 'rgba(255,255,255,.35)')
    }
    const flick = !st.still && t % 9 < 0.12
    R(g, 30, 4, 120, 3, flick ? '#9fb0a8' : '#f6fff8')
    R(g, 170, 4, 120, 3, '#f6fff8')
    if (!flick) glow(g, 90, 6, 28, '#f6fff8', 0.05)
  },
}

const noodleStreet = strip(31, 120, 18, 30, 50, 80)
const noodles: AfterHoursStop = {
  id: 'noodles',
  bg(g) {
    R(g, 0, 0, PX_W, PX_H, '#3b2420')
    for (let x = 0; x < PX_W; x += 12) R(g, x, 0, 1, 128, '#331e1b')
    R(g, 106, 16, 108, 108, '#24140f')
    grad(g, 110, 20, 100, 104, ['#141834', '#232650', '#2f2a52'])
    for (const [x, y] of [
      [18, 40],
      [236, 40],
    ] as const) {
      R(g, x, y, 64, 44, '#eadcc0')
      R(g, x, y, 64, 3, '#c9b48e')
      for (let k = 0; k < 6; k++) {
        R(g, x + 6, y + 9 + k * 6, 28 + ((k * 7) % 18), 2, '#5a4030')
        R(g, x + 50, y + 9 + k * 6, 8, 2, '#a8432f')
      }
    }
  },
  fg(g, t, st) {
    clip(g, 110, 20, 100, 104, () => {
      drawStrip(g, noodleStreet, 0, 110, '#191a33', 0.2 + st.lit * 0.75)
      R(g, 110, 110, 100, 14, '#20203a')
      for (let x = 110; x < 210; x += 6)
        R(g, x, 116 + Math.round(Math.sin(t * 2 + x) * 0.5), 3, 1, 'rgba(255,200,120,.35)')
      tramCar(g, st.tram, 110, 210, 112)
      rain(g, t, 18 + st.heat * 40, [110, 20, 100, 104], 'rgba(190,200,255,.45)')
    })
    // The counter stands in front of the doorway.
    R(g, 0, 128, PX_W, 52, '#8a5a3a')
    R(g, 0, 128, PX_W, 3, '#b8835a')
    R(g, 0, 150, PX_W, 30, '#6a4228')
    for (let x = 0; x < PX_W; x += 40) R(g, x, 150, 1, 30, '#5a3820')
    for (const cx of [116, 204]) {
      R(g, cx - 14, 120, 28, 3, '#3a5a9a')
      for (let y = 0; y < 7; y++) R(g, cx - 13 + y, 123 + y, 26 - y * 2, 1, '#ece4d4')
      R(g, cx - 8, 119, 16, 2, '#e8c070')
      line(g, cx + 6, 110, cx + 16, 121, '#c89a60')
      line(g, cx + 8, 110, cx + 18, 121, '#c89a60')
    }
    for (let p = 0; p < 3; p++) {
      const x = 108 + p * 35
      const sw = Math.round(Math.sin(t * 0.9 + p) * 1.5)
      for (let y = 0; y < 30; y++) R(g, x + Math.round((sw * y) / 30), 16 + y, 34, 1, '#22335a')
      disc(g, x + 17 + sw / 2, 31, 5, '#e8e0cc')
    }
    for (const [x, ph] of [
      [60, 0],
      [260, 1.7],
    ] as const) {
      const sx = x + Math.round(Math.sin(t * 0.8 + ph) * 1.5)
      R(g, x, 0, 1, 18, '#2a1a14')
      glow(g, sx, 28, 26, '#ff9a5a', 0.09)
      disc(g, sx, 28, 9, '#d9483b')
      for (let k = -6; k <= 6; k += 4) R(g, sx - 8, 28 + k, 17, 1, '#a8302a')
      R(g, sx - 4, 17, 9, 3, '#2a1a14')
      R(g, sx - 4, 37, 9, 3, '#2a1a14')
    }
    const r = rng(5)
    for (const cx of [116, 204])
      for (let i = 0; i < 14; i++) {
        const life = (t * 0.5 + r()) % 1
        const y = 118 - life * 46
        const x = cx - 6 + r() * 12 + Math.sin(t * 1.5 + i + life * 6) * 3
        alpha(g, (1 - life) * 0.5, () => R(g, x, y, 2, 2, '#f4efe6'))
      }
  },
}

const BOOKS = [
  '#7b3b3b',
  '#3b5b7b',
  '#6b7b3b',
  '#a07a3b',
  '#4b3b6b',
  '#8a8a7a',
  '#2f5f5a',
  '#b0654a',
  '#d0b070',
]
const bookshop: AfterHoursStop = {
  id: 'bookshop',
  bg(g) {
    R(g, 0, 0, PX_W, PX_H, '#241d33')
    const r = rng(41)
    for (const [x0, x1] of [
      [0, 96],
      [224, 320],
    ] as const) {
      R(g, x0, 0, x1 - x0, 156, '#3a2a24')
      for (let y = 26; y <= 152; y += 30) {
        R(g, x0, y, x1 - x0, 3, '#6a4a34')
        let x = x0 + 3
        while (x < x1 - 4) {
          const w = 3 + Math.floor(r() * 4)
          const h = 14 + Math.floor(r() * 12)
          if (r() < 0.07) {
            x += 4
            continue
          }
          R(g, x, y - h, w, h, BOOKS[Math.floor(r() * BOOKS.length)]!)
          if (r() < 0.4) R(g, x, y - h + 3, w, 1, 'rgba(255,230,180,.35)')
          x += w + (r() < 0.2 ? 1 : 0)
        }
      }
    }
    grad(g, 116, 20, 88, 76, ['#121733', '#222a55', '#30356a'])
    R(g, 120, 50, 26, 46, '#191b38')
    R(g, 176, 40, 30, 56, '#191b38')
    R(g, 0, 156, PX_W, 24, '#1a1424')
    R(g, 112, 160, 96, 16, '#4a2a3a')
    R(g, 114, 162, 92, 12, '#5a3446')
    R(g, 96, 124, 128, 6, '#6a4630')
    R(g, 102, 130, 4, 30, '#4a3020')
    R(g, 214, 130, 4, 30, '#4a3020')
    R(g, 120, 119, 30, 5, '#f0e8d8')
    R(g, 134, 119, 2, 5, '#c8bca6')
    R(g, 182, 116, 9, 8, '#c86a4a')
    R(g, 191, 118, 2, 4, '#c86a4a')
    R(g, 164, 98, 2, 26, '#c8a050')
    R(g, 158, 122, 14, 2, '#c8a050')
  },
  fg(g, t, st) {
    clip(g, 116, 20, 88, 76, () => {
      const r = rng(3)
      for (let i = 0; i < 18; i++) {
        const x = i < 9 ? 123 + (i % 3) * 7 : 179 + (i % 3) * 8
        const y = (i < 9 ? 55 : 45) + Math.floor((i % 9) / 3) * 10
        if (r() < 0.25 + st.lit * 0.7) R(g, x, y, 3, 4, '#ffc46b')
      }
      tramCar(g, st.tram, 116, 204, 94, -1)
      R(g, 160, 50, 1, 46, '#0c0d22')
      glow(g, 160, 50, 16, '#ffcf7a', 0.12)
      R(g, 158, 48, 5, 3, '#ffe6b0')
      rain(g, t, 20 + st.heat * 50, [116, 20, 88, 76], 'rgba(190,200,255,.45)')
    })
    R(g, 114, 18, 92, 3, '#4a3828')
    R(g, 114, 95, 92, 4, '#4a3828')
    R(g, 158, 18, 4, 80, '#4a3828')
    R(g, 114, 56, 92, 2, '#4a3828')
    const pulse = 1 + (st.still ? 0 : Math.sin(t * 2) * 0.03)
    alpha(g, 0.1, () => {
      for (let y = 104; y < 124; y++) {
        const hw = (y - 104) * 1.6 * pulse + 6
        R(g, 165 - hw, y, hw * 2, 1, '#ffe2a0')
      }
    })
    glow(g, 165, 112, 30, '#ffd38a', 0.06)
    for (let y = 0; y < 8; y++) R(g, 158 - y, 96 + y, 14 + y * 2, 1, y < 2 ? '#3f8a62' : '#2f6b4a')
    // A moth around the lamp, and dust in its light.
    const mx = 165 + Math.round(Math.sin(t * 2.3) * 12)
    const my = 92 + Math.round(Math.sin(t * 4.6) * 5)
    R(g, mx, my, 2, 1, '#efe6cc')
    R(g, mx + (Math.sin(t * 30) > 0 ? -1 : 2), my - 1, 1, 1, '#d8ccb0')
    const rr = rng(9)
    for (let i = 0; i < 10; i++) {
      const x = 150 + rr() * 30
      const y = 106 + ((rr() * 18 + t * 2) % 18)
      alpha(g, 0.5, () => R(g, x + Math.sin(t + i) * 3, y, 1, 1, '#fff2d0'))
    }
    for (let k = 0; k < 4; k++) {
      const life = (t * 0.4 + k / 4) % 1
      alpha(g, (1 - life) * 0.4, () =>
        R(g, 186 + Math.sin(t * 2 + k) * 2, 113 - life * 16, 1, 2, '#f4efe6'),
      )
    }
  },
}

const roofFar = strip(51, 320, 12, 28, 30, 74)
const roofNear = strip(52, 320, 20, 40, 26, 54)
const rooftop: AfterHoursStop = {
  id: 'rooftop',
  bg(g) {
    grad(g, 0, 0, PX_W, 120, ['#0d1130', '#191d48', '#33296a', '#5e3a72', '#8a4a6a'])
    R(g, 0, 120, PX_W, 60, '#141433')
    disc(g, 254, 30, 10, '#f3ecd2')
    disc(g, 251, 27, 2, '#dcd2b2')
    disc(g, 258, 33, 1, '#dcd2b2')
  },
  fg(g, t, st) {
    const r = rng(61)
    for (let i = 0; i < 40; i++) {
      const x = r() * PX_W
      const y = r() * 70
      const tw = !st.still && Math.sin(t * (1 + r() * 2) + i) > 0.6
      R(g, x, y, 1, 1, tw ? '#ffffff' : '#9aa0d8')
    }
    const px = PX_W + 40 - ((t * 6) % (PX_W + 80))
    R(g, px, 22, 3, 1, '#c8c8e0')
    if (Math.sin(t * 6) > 0.7) R(g, px + 1, 21, 1, 1, '#ff5a5a')
    drawStrip(g, roofFar, 0, 124, '#1d1d44', 0.1 + st.lit * 0.75)
    drawStrip(g, roofNear, 0, 140, '#141433', 0.05 + st.lit * 0.9)
    R(g, 0, 140, PX_W, 40, '#2a2335')
    R(g, 0, 140, PX_W, 3, '#3e3350')
    for (let x = 0; x < PX_W; x += 16) R(g, x, 143, 1, 37, '#231d2d')
    for (const x of [36, 70]) R(g, x, 104, 2, 38, '#3a2f3a')
    R(g, 30, 70, 48, 36, '#4a3a3a')
    for (let y = 76; y < 106; y += 8) R(g, 30, y, 48, 1, '#5e4848')
    for (let k = 0; k < 10; k++) R(g, 30 + k * 2.4, 70 - k, 48 - k * 4.8, 1, '#3a2c2c')
    R(g, 112, 92, 2, 50, '#2f2638')
    R(g, 300, 86, 2, 56, '#2f2638')
    for (let i = 0; i <= 18; i++) {
      const u = i / 18
      const x = 113 + u * 188
      const y = 93 + (86 - 93) * u + Math.sin(u * Math.PI) * 14
      R(g, x, y, 1, 1, '#4a3f55')
      if (i % 2 === 0 && i > 0 && i < 18) {
        const on = st.still || Math.sin(t * 1.5 + i * 1.3) > -0.6
        R(g, x, y + 1, 2, 2, on ? '#ffd88a' : '#7a6448')
        if (on) glow(g, x + 1, y + 2, 5, '#ffd88a', 0.1)
      }
    }
    for (const [x, h] of [
      [132, 10],
      [150, 14],
      [266, 12],
    ] as const) {
      R(g, x, 133, 10, 7, '#a0583a')
      for (let k = 0; k < 6; k++)
        R(
          g,
          x + 1 + k * 1.6,
          133 - h + (k % 2) * 3,
          2,
          h - (k % 2) * 3,
          k % 2 ? '#3f7a4a' : '#4f9a5a',
        )
    }
    R(g, 200, 124, 16, 2, '#6a5a7a')
    R(g, 200, 124, 2, 16, '#6a5a7a')
    R(g, 214, 112, 2, 28, '#6a5a7a')
    R(g, 200, 112, 2, 12, '#6a5a7a')
  },
}

const canal: AfterHoursStop = {
  id: 'canal',
  bg(g) {
    grad(g, 0, 0, PX_W, 110, ['#0c1230', '#1b2350', '#2f3470', '#3b3a74'])
    disc(g, 58, 22, 8, '#efe8d0')
    const r = rng(71)
    for (const [x0, x1] of [
      [0, 112],
      [208, 320],
    ] as const) {
      let x: number = x0
      while (x < x1) {
        const w = 14 + Math.floor(r() * 10)
        const h = 46 + Math.floor(r() * 30)
        const c = ['#272140', '#2f2648', '#272c4c'][Math.floor(r() * 3)]!
        R(g, x, 110 - h, w, h, c)
        for (let k = 0; k < w / 2; k++) R(g, x + k, 110 - h - k, w - k * 2, 1, c)
        x += w
      }
    }
    R(g, 0, 110, PX_W, 70, '#121836')
    R(g, 0, 108, 112, 4, '#3a3352')
    R(g, 208, 108, 112, 4, '#3a3352')
    for (let x = 84; x <= 236; x++) {
      const u = (x - 160) / 64
      const top = 98 - Math.max(0, 1 - u * u) * 4
      const under = Math.abs(u) > 1 ? 112 : 110 - Math.max(0, 1 - u * u) * 24
      R(g, x, top, 1, Math.max(1, under - top), '#3a3352')
    }
    R(g, 84, 94, 152, 2, '#52486e')
    for (let x = 86; x < 236; x += 6) R(g, x, 88, 1, 6, '#52486e')
    R(g, 84, 88, 152, 1, '#52486e')
  },
  fg(g, t, st) {
    const r = rng(72)
    for (let i = 0; i < 40; i++) {
      const x = i < 20 ? 4 + r() * 100 : 212 + r() * 100
      const y = 50 + r() * 50
      if (r() < 0.15 + st.lit * 0.8) {
        R(g, x | 0, y | 0, 2, 3, '#ffc46b')
        for (let k = 0; k < 3; k++)
          R(
            g,
            (x | 0) + Math.round(Math.sin(t * 2 + k + i) * 1.5),
            220 - y + k * 4,
            2,
            1,
            'rgba(255,196,107,.4)',
          )
      }
    }
    for (const x of [120, 200]) {
      R(g, x, 72, 2, 16, '#1a1830')
      R(g, x - 2, 70, 6, 3, '#ffe6b0')
      glow(g, x + 1, 72, 14, '#ffcf7a', 0.1)
      for (let y = 116; y < 176; y += 3)
        R(
          g,
          x - 3 + Math.round(Math.sin(t * 2.2 + y * 0.3) * 2),
          y,
          7 - (((y - 116) / 20) | 0),
          1,
          'rgba(255,207,122,.35)',
        )
    }
    for (let y = 118; y < 150; y += 3)
      R(g, 54 + Math.round(Math.sin(t * 1.8 + y * 0.4) * 2), y, 9, 1, 'rgba(239,232,208,.35)')
    for (let y = 114; y < 180; y += 4)
      for (let x = (y * 7) % 23; x < PX_W; x += 23)
        R(g, x + Math.round(Math.sin(t + y) * 2), y, 6, 1, 'rgba(120,130,200,.18)')
    // A cyclist crosses the bridge now and then.
    const bt = (t % 24) / 24
    if (!st.still && bt < 0.75) {
      const bx = 70 + (bt / 0.75) * 180
      const y = 86
      disc(g, bx, y, 2, '#0e0e20')
      disc(g, bx + 8, y, 2, '#0e0e20')
      line(g, bx, y, bx + 4, y - 4, '#0e0e20')
      line(g, bx + 4, y - 4, bx + 8, y, '#0e0e20')
      R(g, bx + 3, y - 10, 2, 6, '#0e0e20')
      R(g, bx + 3, y - 12, 2, 2, '#0e0e20')
    }
    R(g, 270, 128, 4, 40, '#2a2238')
    R(g, 268, 126, 8, 2, '#3a3050')
    // Shiro's heron waits on its post, and crosses the canal when the goal is reached.
    if (st.fly < 0) sprite(g, HERON, 268, 113, HERON_INK)
    else if (st.fly <= 1) {
      const u = st.fly
      const wing =
        Math.sin(t * 8) > 0 ? HERON_FLY : HERON_FLY.map((row, j) => (j < 2 ? '...........' : row))
      sprite(g, wing, 268 - u * 290, 104 - Math.sin(u * Math.PI) * 50, HERON_INK)
    }
    R(g, 230, 150, 30, 5, '#3a2a30')
    R(g, 232, 147, 22, 3, '#4a3638')
  },
}

const terminus: AfterHoursStop = {
  id: 'terminus',
  bg(g) {
    grad(g, 0, 0, PX_W, 108, ['#262a5e', '#4c4482', '#9a5a8a', '#e8846a', '#ffc27a'])
    glow(g, 228, 108, 34, '#ffe0a0', 0.18)
    disc(g, 228, 112, 10, '#ffe2a6')
    grad(g, 0, 108, PX_W, 44, ['#5a4a7e', '#3a3a6e', '#2a2c58'])
    R(g, 0, 150, PX_W, 30, '#2d2a40')
    R(g, 0, 150, PX_W, 2, '#45405e')
    line(g, 0, 172, 300, 160, '#6a6480')
    line(g, 0, 178, 300, 166, '#6a6480')
    R(g, 296, 154, 8, 14, '#c84a3a')
    R(g, 296, 158, 8, 2, '#f0e0c0')
    R(g, 34, 90, 92, 5, '#1e1c30')
    R(g, 38, 95, 3, 56, '#1e1c30')
    R(g, 118, 95, 3, 56, '#1e1c30')
    R(g, 48, 130, 60, 4, '#3a3450')
    R(g, 50, 134, 2, 16, '#1e1c30')
    R(g, 104, 134, 2, 16, '#1e1c30')
    R(g, 140, 80, 2, 70, '#1e1c30')
    disc(g, 141, 80, 6, '#e8e0c8')
    disc(g, 141, 80, 4, '#3a6aa8')
    R(g, 176, 112, 56, 38, '#3a3456')
    R(g, 172, 108, 64, 5, '#c84a3a')
    for (let x = 172; x < 236; x += 8) R(g, x, 108, 4, 5, '#f0e0c0')
  },
  fg(g, t, st) {
    for (let y = 112; y < 150; y += 3)
      for (let x = (y * 11) % 17; x < PX_W; x += 17) {
        const near = Math.abs(x - 228) < 30 - (y - 112) * 0.2
        R(
          g,
          x + Math.round(Math.sin(t * 1.2 + y * 0.5 + x) * 2),
          y,
          near ? 4 : 3,
          1,
          near ? 'rgba(255,214,150,.6)' : 'rgba(170,160,220,.25)',
        )
      }
    // The kiosk's shutter rises with the day's words.
    const up = 0.45 + st.lit * 0.55
    R(g, 180, 120, 48, 30 * (1 - up), '#8a8aa0')
    for (let y = 120; y < 120 + 30 * (1 - up); y += 3) R(g, 180, y, 48, 1, '#6a6a82')
    R(g, 180, 120 + 30 * (1 - up), 48, 30 * up, '#ffcf8a')
    R(g, 186, 140, 36, 10, '#c8a070')
    glow(g, 204, 150, 26, '#ffcf8a', 0.06)
    // The tram comes in to the end of the line.
    if (st.tram >= 0) {
      const u = st.tram
      const x = u < 0.5 ? PX_W - (u / 0.5) * 150 : 170
      alpha(g, u < 0.85 ? 1 : (1 - u) / 0.15, () => tramCar(g, 0, x + 66, x + 132, 168))
    }
    for (let i = 0; i < 4; i++) {
      const x = ((40 + i * 70 + t * (6 + i * 2)) % (PX_W + 20)) - 10
      const y = 30 + i * 9 + Math.sin(t + i) * 3
      const f = Math.sin(t * 5 + i) > 0 ? 1 : 0
      for (const [dx, dy] of [
        [0, 0],
        [-1, -f],
        [1, -f],
        [-2, -1],
        [2, -1],
      ] as const)
        R(g, x + dx, y + dy, 1, 1, '#2a2440')
    }
  },
}

/** The stops, in the order the tram reaches them. */
export const AFTER_HOURS: AfterHoursStop[] = [
  tram,
  laundromat,
  noodles,
  bookshop,
  rooftop,
  canal,
  terminus,
]
