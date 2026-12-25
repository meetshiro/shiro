/**
 * Scene-break ornaments Shiro ships (docs/export-styles): small drawings in the ink's own colour, so
 * they follow an ebook's dark theme. Each has a character to fall back on where a drawing cannot go
 * (Word, Markdown, plain text).
 */
export interface Ornament {
  id: string
  /** What Word, Markdown and text print in its place. */
  glyph: string
  /** The drawing's box, in its own units. */
  width: number
  height: number
  /** The SVG's inside: shapes filled or stroked with `currentColor`. */
  body: string
}

const stroke = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"'

export const ORNAMENTS: readonly Ornament[] = [
  {
    id: 'fleuron',
    glyph: '❦',
    width: 40,
    height: 24,
    body: `<path fill="currentColor" d="M20 20.5C11 15 7.5 9.5 10.5 6.2c2.4-2.6 6.6-1.8 9.5 2.3 2.9-4.1 7.1-4.9 9.5-2.3 3 3.3-.5 8.8-9.5 14.3z"/><path ${stroke} stroke-width="1.4" d="M20 9.5v8M4 12c3-2 4.5-2 6.5 0M36 12c-3-2-4.5-2-6.5 0"/>`,
  },
  {
    id: 'diamonds',
    glyph: '◆',
    width: 48,
    height: 16,
    body: `<path fill="currentColor" d="M8 8l4-4 4 4-4 4zM18 8l6-6 6 6-6 6zM32 8l4-4 4 4-4 4z"/>`,
  },
  {
    id: 'asterism',
    glyph: '⁂',
    width: 36,
    height: 24,
    body: [
      [18, 6],
      [10, 17],
      [26, 17],
    ]
      .map(
        ([x, y]) =>
          `<path ${stroke} stroke-width="1.6" d="M${x} ${y! - 4.5}v9M${x! - 3.9} ${y! - 2.25}l7.8 4.5M${x! - 3.9} ${y! + 2.25}l7.8-4.5"/>`,
      )
      .join(''),
  },
  {
    id: 'rule',
    glyph: '—◆—',
    width: 120,
    height: 12,
    body: `<path ${stroke} stroke-width="1" d="M6 6h42M72 6h42"/><path fill="currentColor" d="M54 6l6-5 6 5-6 5z"/>`,
  },
  {
    id: 'vine',
    glyph: '~',
    width: 72,
    height: 20,
    body: `<path ${stroke} stroke-width="1.5" d="M30 10c-4-6-12-6-14 0s6 7 8 3M42 10c4-6 12-6 14 0s-6 7-8 3M8 10h8M56 10h8"/><circle fill="currentColor" cx="36" cy="10" r="2.6"/>`,
  },
  {
    id: 'dots',
    glyph: '•••',
    width: 40,
    height: 10,
    body: `<circle fill="currentColor" cx="8" cy="5" r="2.2"/><circle fill="currentColor" cx="20" cy="5" r="2.2"/><circle fill="currentColor" cx="32" cy="5" r="2.2"/>`,
  },
  {
    id: 'star',
    glyph: '✦',
    width: 20,
    height: 20,
    body: `<path fill="currentColor" d="M10 1.5l2.2 6.3 6.3 2.2-6.3 2.2-2.2 6.3-2.2-6.3L1.5 10l6.3-2.2z"/>`,
  },
  {
    id: 'bar',
    glyph: '■',
    width: 40,
    height: 8,
    body: `<rect fill="currentColor" x="8" y="2.5" width="24" height="3" rx="0.5"/>`,
  },
]

export const ornamentById = (id: string | undefined) =>
  id ? ORNAMENTS.find((o) => o.id === id) : undefined

/** The ornament as an SVG file of its own (print, previews). */
export function ornamentSvg(o: Ornament, color = 'currentColor'): string {
  const body = color === 'currentColor' ? o.body : o.body.replaceAll('currentColor', color)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.width} ${o.height}" width="${o.width}" height="${o.height}" color="${color === 'currentColor' ? '#000' : color}">${body}</svg>`
}

/** The ornament inside XHTML: it takes the text's colour, so it follows a reader's dark theme. */
export function ornamentSvgInline(o: Ornament, cls = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg"${cls ? ` class="${cls}"` : ''} viewBox="0 0 ${o.width} ${o.height}" width="${o.width / 10}em" height="${o.height / 10}em" aria-hidden="true" focusable="false">${o.body}</svg>`
}
