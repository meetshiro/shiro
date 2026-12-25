/**
 * The books of a pile (styles/book-pile.css): each one's cloth, and how it lies. A natural pile
 * (pick 4A, 2026-11-15): longer books toward the bottom, a little offset and tilt from one to the
 * next, always the same for the same book so the pile does not shuffle between visits.
 */

/** Deep bookcloth for a label tone: the same in both themes, as a bound book is. */
export const CLOTH_BY_TONE: Record<string, string> = {
  plum: '#6b2f4a',
  indigo: '#2f3f73',
  slate: '#2f3238',
  ochre: '#86663a',
  vermilion: '#8a2f25',
  moss: '#2f5a43',
}

/** A genre's own cloth, so neighbours of one tone still differ on the pile. */
const CLOTH_BY_ID: Record<string, string> = {
  romance: '#6b2f4a',
  fantasy: '#2f3f73',
  romantasy: '#5a3566',
  'science-fiction': '#1f4f5c',
  mystery: '#2f3238',
  'cozy-mystery': '#86663a',
  thriller: '#8a2f25',
  horror: '#1e1e22',
  historical: '#6e5228',
  literary: '#2f5a43',
  novel: '#4f5a2f',
  'snowflake-planning': '#3d5a8a',
  'young-adult': '#a0523a',
  'non-fiction': '#4a4f58',
  memoir: '#6b3f2f',
  'how-to': '#245c5c',
  narrative: '#463f6b',
  essays: '#5e4b23',
  academic: '#2a3654',
  'non-fiction-proposal': '#5b4a3a',
  'feature-film': '#2a2a33',
  'tv-hour': '#4f2f57',
  'half-hour': '#8a4f1e',
  'one-act-play': '#2f5a48',
  'full-length-play': '#6e2a2a',
}

/** The pale linen of a book with no cloth of its own. */
export const LINEN = '#ece5d3'

/** Each kind of writer as a book on the first run's pile; "something else" is pale linen. */
export const CLOTH_BY_WRITER_KIND: Record<string, string | null> = {
  fiction: '#6b2f4a',
  nonfiction: '#2f5a43',
  script: '#8a5a1e',
  other: null,
}

/** The cloth for a book: its own, else its tone's; null for a pale linen book. */
export function clothOf(id: string, tone: string | null | undefined): string | null {
  return CLOTH_BY_ID[id] ?? (tone ? (CLOTH_BY_TONE[tone] ?? CLOTH_BY_TONE.slate!) : null)
}

function hash(s: string) {
  let h = 7
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

/**
 * How book `i` of `n` lies on the pile, keyed by `key` so it lies the same each time: thicker and
 * longer toward the bottom, with a small offset and tilt.
 */
export function pileStyle(key: string, i: number, n: number, cloth: string | null) {
  const h = hash(key)
  const low = n > 1 ? i / (n - 1) : 1
  return {
    '--book-h': `${42 + (h % 9) + Math.round(low * 4)}px`,
    '--book-len': `${Math.min(100, Math.round(76 + low * 18 + (h % 9) - 4))}%`,
    '--book-x': `${((h >> 4) % 4) * 4}px`,
    '--book-r': `${((((h >> 7) % 5) - 2) * 0.18).toFixed(2)}deg`,
    ...(cloth ? { '--cloth': cloth } : {}),
  }
}
