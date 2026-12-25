// An unfolded series on Home: its books spread out on the desk from where the stack lay, in the
// grid's own cells, the first book where the stack was and the rest after it like words wrapping
// to the next line. A grid item is a rectangle, so the series is not a box: seriesOutline draws the
// shape its books take, row by row, the way a selection of text is drawn across lines; spread and
// gather move the covers between the stack and their cells (FLIP), so the eye follows each one.

/** A book's card, in the grid's own coordinates. */
export interface Card {
  left: number
  top: number
  width: number
  height: number
}

export interface OutlineOptions {
  /** How far the outline stands off the cards across, and up and down. */
  padX: number
  padY: number
  radius: number
}

interface Row {
  left: number
  right: number
  top: number
  bottom: number
}

type Point = readonly [number, number]

/** One piece of an outline: the shape to fill, and the line around it. */
export interface Piece {
  fill: string
  edge: string
}

/**
 * The shape a series' books take on the grid, in pieces. Its rows run edge to edge and meet, so a
 * series over three rows or more is one piece. Over two rows that do not overlap (it starts near
 * the end of a row and ends near the start of the next) it is two, each a row, and each is left
 * open at the desk's edge where the series goes on, the way a selection of text is. `top` is the
 * outline's upper edge over the first book, where its name sits.
 */
export function seriesOutline(cards: Card[], o: OutlineOptions): { paths: Piece[]; top: number } {
  const rows: Row[] = []
  for (const c of cards) {
    const row = rows.find((r) => Math.abs(r.top - (c.top - o.padY)) < 1)
    const box = {
      left: c.left - o.padX,
      right: c.left + c.width + o.padX,
      top: c.top - o.padY,
      bottom: c.top + c.height + o.padY,
    }
    if (!row) rows.push(box)
    else {
      row.left = Math.min(row.left, box.left)
      row.right = Math.max(row.right, box.right)
      row.bottom = Math.max(row.bottom, box.bottom)
    }
  }
  if (!rows.length) return { paths: [], top: 0 }
  rows.sort((a, b) => a.top - b.top)
  const pieces: Row[][] = [[rows[0]!]]
  for (let i = 1; i < rows.length; i++) {
    const above = rows[i - 1]!
    const row = rows[i]!
    if (Math.max(above.left, row.left) < Math.min(above.right, row.right)) {
      // Rows of one piece meet across the gap between them.
      row.top = above.bottom
      pieces[pieces.length - 1]!.push(row)
    } else pieces.push([row])
  }
  const paths = pieces.map((p, i): Piece => {
    if (pieces.length > 1 && p.length === 1) {
      const edge = openRow(p[0]!, o.radius, i > 0 ? 'left' : 'right')
      return { fill: `${edge} Z`, edge }
    }
    const d = rounded(trace(p), o.radius)
    return { fill: d, edge: d }
  })
  return { paths, top: rows[0]!.top }
}

/** A row's outline left open on one side, from one end of the open side round to the other. */
function openRow(row: Row, radius: number, open: 'left' | 'right'): string {
  const { left: l, right: r, top: t, bottom: b } = row
  const c = r2(Math.min(radius, (r - l) / 2, (b - t) / 2))
  return open === 'right'
    ? `M${r2(r)} ${r2(t)} L${r2(l + c)} ${r2(t)} A${c} ${c} 0 0 0 ${r2(l)} ${r2(t + c)} ` +
        `L${r2(l)} ${r2(b - c)} A${c} ${c} 0 0 0 ${r2(l + c)} ${r2(b)} L${r2(r)} ${r2(b)}`
    : `M${r2(l)} ${r2(t)} L${r2(r - c)} ${r2(t)} A${c} ${c} 0 0 1 ${r2(r)} ${r2(t + c)} ` +
        `L${r2(r)} ${r2(b - c)} A${c} ${c} 0 0 1 ${r2(r - c)} ${r2(b)} L${r2(l)} ${r2(b)}`
}

/** The corners of rows stacked edge to edge, clockwise from the top left. */
function trace(rows: Row[]): Point[] {
  const first = rows[0]!
  const last = rows[rows.length - 1]!
  const pts: Point[] = [
    [first.left, first.top],
    [first.right, first.top],
  ]
  for (let i = 0; i < rows.length - 1; i++)
    pts.push([rows[i]!.right, rows[i]!.bottom], [rows[i + 1]!.right, rows[i]!.bottom])
  pts.push([last.right, last.bottom], [last.left, last.bottom])
  for (let i = rows.length - 1; i > 0; i--)
    pts.push([rows[i]!.left, rows[i]!.top], [rows[i - 1]!.left, rows[i]!.top])
  // Rows as wide as the one above add corners that are none: points twice over, or on a line.
  const out: Point[] = []
  for (const p of pts) {
    const q = out[out.length - 1]
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p)
  }
  while (out.length > 1 && same(out[0]!, out[out.length - 1]!)) out.pop()
  return out.filter((p, i) => {
    const a = out[(i - 1 + out.length) % out.length]!
    const b = out[(i + 1) % out.length]!
    return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]))
  })
}

const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1]
const r2 = (n: number) => Math.round(n * 100) / 100

/** A path through the corners, each rounded, outward or inward, by up to `radius`. */
function rounded(pts: Point[], radius: number): string {
  const n = pts.length
  const parts: string[] = []
  for (let i = 0; i < n; i++) {
    const p = pts[i]!
    const a = pts[(i - 1 + n) % n]!
    const b = pts[(i + 1) % n]!
    const la = Math.hypot(a[0] - p[0], a[1] - p[1])
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1])
    const r = Math.min(radius, la / 2, lb / 2)
    const from: Point = [p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r]
    const to: Point = [p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r]
    // Clockwise on the screen is a turn to the right: an outward corner.
    const turn = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])
    parts.push(
      `${i ? 'L' : 'M'}${r2(from[0])} ${r2(from[1])}`,
      `A${r2(r)} ${r2(r)} 0 0 ${turn > 0 ? 1 : 0} ${r2(to[0])} ${r2(to[1])}`,
    )
  }
  return `${parts.join(' ')} Z`
}

// Moving the covers: where each card is just before the change, then each one played from there
// to where it lands. Cards are found by `data-flip`; a card that was not there before comes from
// a place given for it (a cover in the stack).

export type Places = Map<string, DOMRect>

export function places(root: HTMLElement): Places {
  const out: Places = new Map()
  for (const el of root.querySelectorAll<HTMLElement>('[data-flip]'))
    out.set(el.dataset.flip!, el.getBoundingClientRect())
  return out
}

const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)'

/**
 * Plays every card from where it was to where it is. `from` gives a new card its starting place
 * (and whether it fades in, for a book the stack did not show); `lift` names what to raise over
 * the other cards while a card flies. A card inside another (a cover in a folded stack) moves by
 * what is left once the one around it has moved.
 */
export function play(
  root: HTMLElement,
  before: Places,
  opts: {
    from?: (key: string) => { at: DOMRect; fade?: boolean } | undefined
    lift?: (el: HTMLElement) => HTMLElement | null | undefined
    delay?: (key: string) => number
  } = {},
) {
  const moved = new Map<HTMLElement, readonly [number, number]>()
  for (const el of root.querySelectorAll<HTMLElement>('[data-flip]')) {
    const key = el.dataset.flip!
    const now = el.getBoundingClientRect()
    const came = before.has(key) ? undefined : opts.from?.(key)
    const was = came?.at ?? before.get(key)
    if (!was) continue
    // A card's cover is at its top: line the tops and the middles up.
    let dx = was.left + was.width / 2 - (now.left + now.width / 2)
    let dy = was.top - now.top
    const outer = el.parentElement?.closest<HTMLElement>('[data-flip]')
    const by = outer && moved.get(outer)
    if (by) {
      dx -= by[0]
      dy -= by[1]
    }
    moved.set(el, [dx, dy])
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !came?.fade) continue
    // On top of its own transform (a cover in the stack sits a little up and across).
    const own = getComputedStyle(el).transform
    const base = own === 'none' ? '' : own
    const raise = opts.lift?.(el)
    if (raise) raise.style.zIndex = '2'
    const anim = el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) ${base}`, opacity: came?.fade ? 0 : 1 },
        { transform: base || 'none', opacity: 1 },
      ],
      { duration: 420, easing: EASE, delay: opts.delay?.(key) ?? 0, fill: 'backwards' },
    )
    if (raise) anim.finished.then(() => (raise.style.zIndex = '')).catch(() => {})
  }
}
