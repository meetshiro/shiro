// Special text blocks in vault Markdown. They are block quotes whose first line names a kind, as
// Obsidian writes callouts, so a scene stays plain Markdown that any reader shows as a quote:
//
//   > [!note] Title          a callout (note, tip, warning, or any other kind)
//   > [!verse]               verse: lines and stanzas kept as written
//   > [!letter]              a letter or a written note
//   > [!texts] Sam           text messages; `**Maya:** text` names the sender, Sam's go right
//   > [!texts|green] Sam     the same in another phone's look (TEXT_STYLES), as Obsidian's metadata
//   > [!quote]               a quote whose last line, `— Mary Shelley`, is its attribution
//   > [!script]              a script passage in Fountain: a play within a novel, a film quoted
//   > [!post] Pinwheel       a story screen: a post, a profile, an email… (screens.ts)

import { screenKind } from './screens'

export type SpecialFamily = 'callout' | 'verse' | 'letter' | 'texts' | 'quote' | 'script' | 'screen'

const FAMILY: Record<string, SpecialFamily> = {
  verse: 'verse',
  poem: 'verse',
  poetry: 'verse',
  lyrics: 'verse',
  letter: 'letter',
  written: 'letter',
  texts: 'texts',
  messages: 'texts',
  sms: 'texts',
  chat: 'texts',
  quote: 'quote',
  cite: 'quote',
  epigraph: 'quote',
  script: 'script',
  screenplay: 'script',
  play: 'script',
  stage: 'script',
}

/** What a block of this kind is: `[!poem]` is verse, `[!info]` a callout. */
export function specialFamily(kind: string): SpecialFamily {
  return FAMILY[kind.toLowerCase()] ?? (screenKind(kind) ? 'screen' : 'callout')
}

/** Families whose line breaks are kept as written, even without a backslash. */
export function keepsLines(kind: string): boolean {
  const f = specialFamily(kind)
  return f === 'verse' || f === 'letter' || f === 'texts' || f === 'script' || f === 'screen'
}

/** A script passage's preset: `[!play]` and `[!stage]` are set for the stage. */
export const scriptKindStyle = (kind: string): 'screenplay' | 'stage' =>
  /^(?:play|stage)$/i.test(kind) ? 'stage' : 'screenplay'

/** A piece of a scene's text: Markdown prose, or a script passage's Fountain, lines as written. */
export type ProsePiece = { prose: string } | { script: string; kind: string }

const SCRIPT_OPEN = /^>[ \t]?\[!(script|screenplay|play|stage)\][ \t]*$/i

/**
 * Cuts a scene's Markdown at its script passages (`> [!script]` block quotes at the top level):
 * their lines are Fountain, read as written and never as Markdown (`# ACT ONE` is a section, `>`
 * a transition). Everything else stays prose. A text with no passage is one piece.
 */
export function proseAndScripts(text: string): ProsePiece[] {
  const lines = text.split('\n')
  const out: ProsePiece[] = []
  let prose: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = SCRIPT_OPEN.exec(lines[i]!)
    if (!m || (i > 0 && lines[i - 1]!.trim() !== '')) {
      prose.push(lines[i]!)
      continue
    }
    const script: string[] = []
    while (i + 1 < lines.length && lines[i + 1]!.startsWith('>'))
      script.push(lines[++i]!.replace(/^> ?/, ''))
    if (prose.length) out.push({ prose: prose.join('\n') })
    prose = []
    out.push({ script: script.join('\n'), kind: m[1]!.toLowerCase() })
  }
  if (prose.length || !out.length) out.push({ prose: prose.join('\n') })
  return out
}

const MARKER = /^\[!([A-Za-z][\w-]*)(?:\|([\w-]*))?\][+-]?(?:[ \t]+(.*))?$/

/**
 * The kind, title and style on a block quote's first line (`[!note] Title`, `[!texts|green] Sam`),
 * or null. The style is Obsidian's callout metadata, after a bar.
 */
export function specialMarker(
  line: string,
): { kind: string; title: string; style?: string } | null {
  const m = MARKER.exec(line.trim())
  if (!m) return null
  const style = m[2]?.toLowerCase()
  return { kind: m[1]!.toLowerCase(), title: (m[3] ?? '').trim(), ...(style ? { style } : {}) }
}

/**
 * How a text-message conversation looks: blue bubbles (the default), soft cards, a gradient chat,
 * or a green chat on a patterned ground. Each is drawn like a kind of messaging app, never named.
 */
export const TEXT_STYLES = ['bubbles', 'cards', 'gradient', 'green'] as const
export type TextStyle = (typeof TEXT_STYLES)[number]

/** A conversation's style from its marker: an unknown one, or none, is the default. */
export const textStyle = (s?: string | null): TextStyle =>
  (TEXT_STYLES as readonly string[]).includes(s ?? '') ? (s as TextStyle) : 'bubbles'

/** A quote's attribution line: `— Name`, `– Name`, `―Name` or `-- Name`. */
export const ATTRIBUTION = /^\s*(?:—|–|―|--)\s*/

/**
 * Who sent each message and which side it sits on. A message without a sender continues the one
 * before it. The owner's messages go right; with no owner named, the first sender's go left and
 * everyone else's right.
 */
export function messageSides(
  senders: (string | undefined)[],
  owner?: string,
): { from?: string; me: boolean; head: boolean }[] {
  const key = (s: string) => s.trim().toLocaleLowerCase()
  const own = owner?.trim() ? key(owner) : null
  const first = senders.find((s) => s?.trim())
  let from: string | undefined
  return senders.map((s, i) => {
    const named = s?.trim() || undefined
    const head = i === 0 || (!!named && (!from || key(named) !== key(from)))
    if (named) from = named
    const me = !from ? false : own ? key(from) === own : !!first && key(from) !== key(first)
    return { ...(from ? { from } : {}), me, head }
  })
}

/** The sender at the start of a message (`**Maya:**` or `**Maya**:`), and what follows it. */
export function splitSender<R extends { text: string; strong?: boolean }>(
  runs: R[],
): { from?: string; runs: R[] } {
  let name = ''
  let i = 0
  while (i < runs.length && runs[i]!.strong && runs[i]!.text) name += runs[i++]!.text
  if (!name) return { runs }
  const rest = runs.slice(i)
  let label: string
  if (/:\s*$/.test(name)) label = name.replace(/:\s*$/, '')
  else if (rest[0] && /^\s*:/.test(rest[0].text)) {
    label = name
    rest[0] = { ...rest[0], text: rest[0].text.replace(/^\s*:/, '') }
  } else return { runs }
  label = label.trim()
  if (!label || label.length > 40) return { runs }
  if (rest[0]) rest[0] = { ...rest[0], text: rest[0].text.replace(/^\s+/, '') }
  // Line breaks and note calls have no text of their own.
  return { from: label, runs: rest.filter((r) => r.text || Object.keys(r).length > 1) }
}

/** Families whose lines keep the indentation they were written with (verse, letters). */
export function keepsIndent(kind: string): boolean {
  const f = specialFamily(kind)
  return f === 'verse' || f === 'letter'
}

/**
 * An indented line keeps its indent as no-break spaces: Markdown drops ordinary spaces at the
 * start of a line, and four of them would start a code block.
 */
export const INDENT = '\u00a0'

/** Leading spaces, tabs (four) and no-break spaces, as a count of indent spaces. */
export function indentWidth(s: string): number {
  let n = 0
  for (const c of /^[ \t\u00a0]*/.exec(s)![0]) n += c === '\t' ? 4 : 1
  return n
}

/**
 * The indent of each source line `from` to `to` (exclusive) inside `depth` block quotes: what
 * follows the `>` markers, which Markdown parsers drop from the text.
 */
export function lineIndents(src: string, from: number, to: number, depth: number): number[] {
  return src
    .split('\n')
    .slice(from, to)
    .map((line) => {
      let rest = line
      for (let i = 0; i < depth; i++) rest = rest.replace(/^ {0,3}> ?/, '')
      return indentWidth(rest)
    })
}
