import type { BinderNode, Vault } from './vault/vault'

/**
 * Spots the writer flagged to come back to, read from a scene's Markdown:
 * - TK placeholders: `TK`, or `[[TK: check the date]]` with a note;
 * - highlights: `==words==` in yellow, the default, as Obsidian writes them, and
 *   `<mark class="green">words</mark>` for the other colours;
 * - CriticMarkup suggestions not yet accepted or rejected (Publish counts them too).
 */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'red', 'purple'] as const
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number]

export const isHighlightColor = (c: unknown): c is HighlightColor =>
  HIGHLIGHT_COLORS.includes(c as HighlightColor)

/** What each highlight colour means in a project, as the writer named it (the colour key). */
export type HighlightKey = Partial<Record<HighlightColor, string>>

/** The colour key as kept in `project.json`, without what is not a colour or a name. */
export function readHighlightKey(raw: unknown): HighlightKey {
  const out: HighlightKey = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [c, name] of Object.entries(raw as Record<string, unknown>))
    if (isHighlightColor(c) && typeof name === 'string' && name.trim()) out[c] = name.trim()
  return out
}

export interface Marker {
  kind: 'tk' | 'highlight' | 'suggestion'
  /** A highlight's colour. */
  color?: HighlightColor
  /** What the text shows: the placeholder as typed, the highlighted words, the suggestion. */
  text: string
  /** Where it starts in the Markdown. */
  at: number
}

const TK = /\bTK\b|\[\[TK[^\]]*\]\]/g
/** Within one paragraph: line breaks, but not a blank line. */
const INLINE = String.raw`(?:[^\n]|\n(?![ \t]*\n))`
const HIGHLIGHT = new RegExp(
  String.raw`(?<![{=\\])==(?![\s=])(${INLINE}*?)(?<![\s\\])==(?![=}])`,
  'g',
)
const MARK = new RegExp(String.raw`<mark\s+class="([a-z]+)"\s*>(${INLINE}*?)</mark>`, 'gi')
const CRITIC = /\{(\+\+|--|~~|==|>>)([\s\S]*?)(\+\+|--|~~|==|<<)\}/g

/** Markdown's own marks taken out, for a passage as it reads. */
export function readsAs(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>\n]+>/g, '')
    .replace(/\*\*|__|~~|==|[*_`]/g, '')
    .replace(/\\(.)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The markers of one scene's text, in reading order. */
export function findMarkers(markdown: string): Marker[] {
  const out: Marker[] = []
  for (const m of markdown.matchAll(TK)) out.push({ kind: 'tk', text: m[0], at: m.index })
  for (const m of markdown.matchAll(HIGHLIGHT))
    out.push({ kind: 'highlight', color: 'yellow', text: readsAs(m[1]!), at: m.index })
  for (const m of markdown.matchAll(MARK)) {
    const color = m[1]!.toLowerCase()
    if (isHighlightColor(color))
      out.push({ kind: 'highlight', color, text: readsAs(m[2]!), at: m.index })
  }
  for (const m of markdown.matchAll(CRITIC)) {
    const inner = m[1] === '~~' ? m[2]!.replace('~>', ' → ') : m[2]!
    out.push({ kind: 'suggestion', text: readsAs(inner), at: m.index })
  }
  // A highlight comes before a placeholder it holds, as Write lists them.
  return out.sort((a, b) => a.at - b.at || (a.kind === 'tk' ? 1 : b.kind === 'tk' ? -1 : 0))
}

/** TK placeholders, highlights and suggestions not yet resolved, in a text. */
export function countMarkers(markdown: string): number {
  return findMarkers(markdown).length
}

/** One scene's markers, for the lists of the whole book. */
export interface SceneMarkers {
  id: string
  title: string
  /** The chapter (or part) the scene is in, empty at the top of the manuscript. */
  chapter: string
  markers: (Marker & {
    /**
     * Among the scene's markers that show the same text, which one this is (from 0): Write
     * opens the scene with that one selected.
     */
    nth: number
  })[]
}

/**
 * The markers of the whole manuscript, scene by scene in reading order; scenes without any are
 * left out. `compiled`: only what the book compiles with these settings (the scenes and folders
 * left out of compile, and scenes set not to compile, are skipped).
 */
export function bookMarkers(
  vault: Vault,
  opts: { kinds?: Marker['kind'][]; compiled?: { exclude: string[] } } = {},
): SceneMarkers[] {
  const out: SceneMarkers[] = []
  const skip = new Set(opts.compiled?.exclude ?? [])
  const walk = (nodes: BinderNode[], chapter: string) => {
    for (const n of nodes) {
      if (skip.has(n.id) || (n.folderId && skip.has(n.folderId))) continue
      if (n.kind === 'folder') walk(n.children, n.title)
      else if (n.kind === 'scene') {
        if (opts.compiled && n.meta.compile === false) continue
        const seen = new Map<string, number>()
        const markers = findMarkers(vault.bodyOf(n.id))
          .map((m) => {
            const key = `${m.kind === 'suggestion' ? 's' : 'm'}:${m.text}`
            const nth = seen.get(key) ?? 0
            seen.set(key, nth + 1)
            return { ...m, nth }
          })
          .filter((m) => !opts.kinds || opts.kinds.includes(m.kind))
        if (!markers.length) continue
        out.push({ id: n.id, title: n.title, chapter, markers })
      }
    }
  }
  walk(vault.manuscript.children, '')
  return out
}

/** A count of each kind and each highlight colour, for filters. */
export function markerTally(list: SceneMarkers[]): {
  all: number
  tk: number
  suggestion: number
  colors: Record<HighlightColor, number>
} {
  const colors = Object.fromEntries(HIGHLIGHT_COLORS.map((c) => [c, 0])) as Record<
    HighlightColor,
    number
  >
  const out = { all: 0, tk: 0, suggestion: 0, colors }
  for (const s of list)
    for (const m of s.markers) {
      out.all++
      if (m.kind === 'tk') out.tk++
      else if (m.kind === 'suggestion') out.suggestion++
      else if (m.color) colors[m.color]++
    }
  return out
}
