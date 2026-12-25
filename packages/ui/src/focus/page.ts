import { FOCUS_FONTS, type Collection, type FocusFont } from './collection'

// The page in focus (docs/focus/README.md): a floating sheet of glass the writer can move, resize
// and dress, kept for each nook. Its place is a share of the window's width for the middle (so it
// keeps its spot when the window changes) and pixels for its width and the gaps above and below
// (so the line keeps its measure).

export interface PagePlace {
  /** The page's middle, as a share of the room's width. */
  x: number
  /** Its width, in pixels. */
  w: number
  /** The gap above it and below it, in pixels. */
  t: number
  b: number
}

/** The parts of focus's settings; a menu shows one or more of them. */
export type FocusSection =
  | 'font'
  | 'size'
  | 'look'
  | 'backdrop'
  /** The backdrops and the nook's own settings, without the nook's name and the recent ones. */
  | 'scenes'
  | 'sound'
  | 'keys'
  | 'sprint'
  | 'writing'

export const PAGE_TINTS = ['glass', 'paper', 'dusk', 'clear'] as const
export type PageTint = (typeof PAGE_TINTS)[number]
/** A standard font, the nook's own, or the one the editor is set to. */
export const PAGE_FONTS = [...FOCUS_FONTS, 'nook', 'editor'] as const
export type PageFont = FocusFont | 'nook' | 'editor'
export const PAGE_SIZES = [16, 18, 20, 22, 24] as const

export interface PageLook {
  tint: PageTint
  /** Null: the nook's own font when it has one, else the editor's. */
  font: PageFont | null
  size: number | null
  /** Corner radius in pixels; 10 is a button's. */
  radius: number
}

export const LOOK_DEFAULT: PageLook = { tint: 'glass', font: null, size: null, radius: 10 }
/** The page never gets narrower or shorter than this, nor closer to the window's edge. */
export const MIN_WIDTH = 360
export const MIN_HEIGHT = 240
export const EDGE = 16
/** Room left and right of the text inside the page. */
export const PAGE_PADDING = 48
const GAP = 40

const SNAPS = [1 / 3, 1 / 2, 2 / 3]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Where a nook puts the page until the writer moves it: clear of its subject, at the text's width. */
export function defaultPlace(c: Pick<Collection, 'page'> | null, measure: number): PagePlace {
  return { x: c?.page?.x ?? 0.5, w: measure + 2 * PAGE_PADDING, t: GAP, b: GAP }
}

export interface PageFrame {
  left: number
  top: number
  width: number
  height: number
}

/** The page's box in a room of this size: always whole, inside the room, never too small. */
export function frameOf(p: PagePlace, room: { w: number; h: number }): PageFrame {
  const maxW = Math.max(0, room.w - 2 * EDGE)
  const width = maxW < MIN_WIDTH ? maxW : clamp(p.w, MIN_WIDTH, maxW)
  const left = clamp(p.x * room.w - width / 2, EDGE, Math.max(EDGE, room.w - EDGE - width))
  const spare = Math.max(0, room.h - MIN_HEIGHT)
  const top = clamp(p.t, 0, spare)
  const bottom = clamp(p.b, 0, Math.max(0, spare - top))
  return { left, top, width, height: Math.max(0, room.h - top - bottom) }
}

/** The middle snaps to the thirds and the centre when it comes within `near` pixels of one. */
export function snapX(x: number, roomW: number, near = 12): number {
  for (const s of SNAPS) if (Math.abs(x - s) * roomW <= near) return s
  return x
}

export type PageEdge = 'left' | 'right' | 'top' | 'bottom' | 'move'

/** The place after dragging an edge (or the whole page) by dx, dy pixels from where it was. */
export function dragged(
  from: PagePlace,
  edge: PageEdge,
  dx: number,
  dy: number,
  room: { w: number; h: number },
): PagePlace {
  const f = frameOf(from, room)
  const fromB = room.h - f.top - f.height
  let { left, top, width } = f
  let bottom = fromB
  if (edge === 'move') {
    left += dx
    const dyc = clamp(dy, -top, bottom)
    top += dyc
    bottom -= dyc
  } else if (edge === 'left') {
    const d = clamp(dx, -left + EDGE, width - MIN_WIDTH)
    left += d
    width -= d
  } else if (edge === 'right') width = clamp(width + dx, MIN_WIDTH, room.w - EDGE - left)
  else if (edge === 'top') top = clamp(top + dy, 0, room.h - bottom - MIN_HEIGHT)
  else bottom = clamp(bottom - dy, 0, room.h - top - MIN_HEIGHT)
  const x = (left + width / 2) / room.w
  return {
    x: edge === 'move' ? snapX(x, room.w) : x,
    w: Math.round(width),
    t: Math.round(top),
    b: Math.round(bottom),
  }
}

/** A saved place, checked; anything odd is dropped so the nook's own place applies. */
export function placeFrom(raw: unknown): PagePlace | null {
  const o = raw as Partial<Record<keyof PagePlace, unknown>> | null
  const num = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
  if (!o || !num(o.x, 0, 1) || !num(o.w, 120, 8000) || !num(o.t, 0, 4000) || !num(o.b, 0, 4000))
    return null
  return { x: o.x as number, w: o.w as number, t: o.t as number, b: o.b as number }
}

export function lookFrom(raw: unknown): PageLook | null {
  const o = raw as Partial<Record<keyof PageLook, unknown>> | null
  if (!o || typeof o !== 'object') return null
  return {
    tint: (PAGE_TINTS as readonly unknown[]).includes(o.tint) ? (o.tint as PageTint) : 'glass',
    font: (PAGE_FONTS as readonly unknown[]).includes(o.font) ? (o.font as PageFont) : null,
    size: (PAGE_SIZES as readonly unknown[]).includes(o.size) ? (o.size as number) : null,
    radius: typeof o.radius === 'number' && o.radius >= 0 && o.radius <= 24 ? o.radius : 10,
  }
}
