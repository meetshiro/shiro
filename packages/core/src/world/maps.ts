/**
 * Maps (docs/analysis section 19): a media board with one large image becomes a map. Its board
 * file gains a `map` block of pins, zones and routes, each naming World entries by id, with
 * positions as shares of the image so a new image of the same map keeps them. The scale gives
 * distances; the speeds of `travel` (per day, in the scale's unit) give travel times, which the
 * `travel-time` check reads.
 */

export type MapPoint = [number, number]

export interface MapPin {
  id: string
  /** The World entry pinned, by id. */
  entry: string
  /** Shares of the image's width and height, 0 to 1. */
  x: number
  y: number
  /** Positions it shows from and until (4.1), like the relationship map's slider. */
  from?: string
  until?: string
}

export interface MapZone {
  id: string
  entry: string
  points: MapPoint[]
  from?: string
  until?: string
}

export interface MapRoute {
  id: string
  /** The entries at either end, by id. */
  ends: [string, string]
  points: MapPoint[]
  /** How it is travelled (`road`, `sea`), for the speeds of `travel`. */
  mode?: string
}

export interface MapScale {
  /** The image's width, in `unit`. */
  width: number
  unit: string
}

export interface MapBlock {
  v: 1
  /** The image, a path in the World. */
  image: string
  scale?: MapScale
  /**
   * The image's height over its width, so distances read the same both ways. Set when the board
   * becomes a map; a square image is assumed without it.
   */
  aspect?: number
  /** The pin on another map this map is inside: the city inside the region. */
  parent?: { board: string; pin: string }
  pins: MapPin[]
  zones: MapZone[]
  routes: MapRoute[]
  [key: string]: unknown
}

/** Speeds per route mode, per day, in the scale's unit (`travel: { road: 40, sea: 120 }`). */
export type TravelSpeeds = Record<string, number>

const share = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

function point(v: unknown): MapPoint | null {
  return Array.isArray(v) && share(v[0]) && share(v[1]) ? [clamp(v[0]), clamp(v[1])] : null
}
const points = (v: unknown): MapPoint[] =>
  Array.isArray(v) ? v.map(point).filter((p): p is MapPoint => !!p) : []
function times(o: Record<string, unknown>) {
  const from = str(o.from)
  const until = str(o.until)
  return { ...(from ? { from } : {}), ...(until ? { until } : {}) }
}

/**
 * Reads a board's `map` block leniently: pins without an entry or a place, zones of fewer than
 * three points and routes without two ends are left out. Null when there is no image.
 */
export function readMap(raw: unknown): MapBlock | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const image = str(o.image)
  if (!image) return null
  const { pins: rp, zones: rz, routes: rr, scale: rs, parent: rpa, aspect: ra, ...rest } = o
  const objects = (v: unknown) =>
    (Array.isArray(v) ? v : []).filter(
      (x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x),
    )
  const pins: MapPin[] = []
  for (const p of objects(rp)) {
    const id = str(p.id)
    const entry = str(p.entry)
    if (!id || !entry || !share(p.x) || !share(p.y)) continue
    pins.push({ id, entry, x: clamp(p.x), y: clamp(p.y), ...times(p) })
  }
  const zones: MapZone[] = []
  for (const z of objects(rz)) {
    const id = str(z.id)
    const entry = str(z.entry)
    const pts = points(z.points)
    if (!id || !entry || pts.length < 3) continue
    zones.push({ id, entry, points: pts, ...times(z) })
  }
  const routes: MapRoute[] = []
  for (const r of objects(rr)) {
    const id = str(r.id)
    const ends = Array.isArray(r.ends) ? r.ends.map(str) : []
    const pts = points(r.points)
    if (!id || !ends[0] || !ends[1] || pts.length < 2) continue
    const mode = str(r.mode)
    routes.push({ id, ends: [ends[0], ends[1]], points: pts, ...(mode ? { mode } : {}) })
  }
  const scale =
    rs && typeof rs === 'object' && share((rs as MapScale).width) && (rs as MapScale).width > 0
      ? { width: (rs as MapScale).width, unit: str((rs as MapScale).unit) ?? 'km' }
      : undefined
  const pa = rpa as { board?: unknown; pin?: unknown } | undefined
  const parent =
    pa && str(pa.board) && str(pa.pin) ? { board: str(pa.board)!, pin: str(pa.pin)! } : undefined
  const aspect = share(ra) && ra > 0 ? ra : undefined
  return {
    ...rest,
    v: 1,
    image,
    ...(scale ? { scale } : {}),
    ...(aspect ? { aspect } : {}),
    ...(parent ? { parent } : {}),
    pins,
    zones,
    routes,
  }
}

/** A new map of one image: no pins yet, and no scale until the writer gives one. */
export function newMap(image: string, aspect?: number): MapBlock {
  return {
    v: 1,
    image,
    ...(aspect && aspect > 0 ? { aspect: Math.round(aspect * 10000) / 10000 } : {}),
    pins: [],
    zones: [],
    routes: [],
  }
}

/** The distance between two points of the map, in the scale's unit; null without a scale. */
export function mapDistance(m: MapBlock, a: MapPoint, b: MapPoint): number | null {
  if (!m.scale) return null
  const w = m.scale.width
  const h = w * (m.aspect ?? 1)
  return Math.hypot((b[0] - a[0]) * w, (b[1] - a[1]) * h)
}

/** The length of a line through points, in the scale's unit; null without a scale. */
export function pathLength(m: MapBlock, pts: readonly MapPoint[]): number | null {
  if (!m.scale) return null
  let n = 0
  for (let i = 1; i < pts.length; i++) n += mapDistance(m, pts[i - 1]!, pts[i]!)!
  return n
}

export const routeLength = (m: MapBlock, r: MapRoute) => pathLength(m, r.points)

/** A distance as the map shows it: whole units from 10 on, one decimal below. */
export function formatDistance(
  n: number,
  unit: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): string {
  const v = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10
  return `${lang === 'en' ? v : String(v).replace('.', ',')}\u00a0${unit}`
}

/** Whether a pin or zone shows at a position, by its `from` and `until` in an order's ranks. */
export function shownAt(
  x: { from?: string; until?: string },
  rank: (pos: string) => number | null | undefined,
  now: number | null,
): boolean {
  if (now === null) return true
  const f = x.from ? rank(x.from) : null
  const u = x.until ? rank(x.until) : null
  if (f !== null && f !== undefined && f > now) return false
  if (u !== null && u !== undefined && u < now) return false
  return true
}

/** Reads `travel` from series.json or project.json: positive speeds by mode. */
export function readTravel(raw: unknown): TravelSpeeds {
  const out: TravelSpeeds = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw)) {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN
    if (k.trim() && Number.isFinite(n) && n > 0) out[k.trim()] = n
  }
  return out
}

/** A board with its map, as the World holds them. */
export interface MapBoard {
  id: string
  name: string
  map?: MapBlock | null
}

/** Every pin of an entry, on every map. */
export function pinsOf(boards: readonly MapBoard[], entry: string) {
  const out: { board: MapBoard; pin: MapPin }[] = []
  for (const b of boards)
    for (const p of b.map?.pins ?? []) if (p.entry === entry) out.push({ board: b, pin: p })
  return out
}

/** The map a pin opens: the one whose `parent` points back at it. */
export function childMap(boards: readonly MapBoard[], board: string, pin: string) {
  return boards.find((b) => b.map?.parent?.board === board && b.map.parent.pin === pin) ?? null
}

/** The map and pin this map is inside, for its crumb. */
export function parentMap(boards: readonly MapBoard[], b: MapBoard) {
  const p = b.map?.parent
  if (!p) return null
  const board = boards.find((x) => x.id === p.board && x.map)
  const pin = board?.map?.pins.find((x) => x.id === p.pin)
  return board && pin ? { board, pin } : null
}

export interface TravelLeg {
  /** In the scale's unit. */
  distance: number
  unit: string
  /** Days it takes at the speeds given. */
  days: number
  /** Along routes, or as the crow flies when no route joins the two. */
  by: 'route' | 'line'
  /** The modes used, in order along the way. */
  modes: string[]
  /** The speed per day, when one mode is used all the way. */
  speed?: number
  board: string
}

/**
 * The quickest way between two pinned entries on the maps (19.2): along routes, each at its
 * mode's speed (`default` for a route without one or a mode without a speed); with no route
 * between them, as the crow flies at the fastest speed there is. Null when no map has both or
 * no speed is known.
 */
export function travelBetween(
  boards: readonly MapBoard[],
  a: string,
  b: string,
  speeds: TravelSpeeds,
): TravelLeg | null {
  const fastest = Math.max(0, ...Object.values(speeds))
  if (!fastest) return null
  const speedOf = (mode?: string) => (mode ? speeds[mode] : undefined) ?? speeds.default
  let best: TravelLeg | null = null
  for (const board of boards) {
    const m = board.map
    if (!m?.scale) continue
    const pa = m.pins.find((p) => p.entry === a)
    const pb = m.pins.find((p) => p.entry === b)
    if (!pa || !pb) continue
    // Dijkstra over routes between entries, in days.
    const edges = new Map<string, { to: string; days: number; km: number; mode: string }[]>()
    for (const r of m.routes) {
      const s = speedOf(r.mode)
      const len = routeLength(m, r)
      if (!s || len === null) continue
      const add = (x: string, y: string) => {
        const list = edges.get(x) ?? []
        list.push({ to: y, days: len / s, km: len, mode: r.mode ?? 'default' })
        edges.set(x, list)
      }
      add(r.ends[0], r.ends[1])
      add(r.ends[1], r.ends[0])
    }
    const dist = new Map<string, { days: number; km: number; modes: string[] }>([
      [a, { days: 0, km: 0, modes: [] }],
    ])
    const done = new Set<string>()
    for (;;) {
      let cur: string | null = null
      for (const [k, v] of dist)
        if (!done.has(k) && (cur === null || v.days < dist.get(cur)!.days)) cur = k
      if (cur === null || cur === b) break
      done.add(cur)
      const here = dist.get(cur)!
      for (const e of edges.get(cur) ?? []) {
        const next = here.days + e.days
        const old = dist.get(e.to)
        if (!old || next < old.days)
          dist.set(e.to, { days: next, km: here.km + e.km, modes: [...here.modes, e.mode] })
      }
    }
    const unit = m.scale.unit
    const found = dist.get(b)
    let leg: TravelLeg
    if (found && a !== b) {
      const modes = found.modes
      const one = modes.every((x) => x === modes[0]) ? speedOf(modes[0]) : undefined
      leg = {
        distance: found.km,
        unit,
        days: found.days,
        by: 'route',
        modes,
        ...(one ? { speed: one } : {}),
        board: board.id,
      }
    } else {
      const km = mapDistance(m, [pa.x, pa.y], [pb.x, pb.y])!
      leg = {
        distance: km,
        unit,
        days: km / fastest,
        by: 'line',
        modes: [],
        speed: fastest,
        board: board.id,
      }
    }
    if (!best || leg.days < best.days) best = leg
  }
  return best
}
