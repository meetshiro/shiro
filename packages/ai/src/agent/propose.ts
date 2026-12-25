import { readPublish, sceneInfo, typeOf } from '@shiro/core'
import { isHidden, visibleEntries, type Book } from './book'
import type { ModelHandle } from './harness'
import type { Effort } from '../catalogue'
import type { Part } from '../types'
import { structuredCall } from './structured'

/**
 * One way for Shiro to propose something (docs/ai, "Proposals"): titles, chapter names, a
 * synopsis, an outline, relationships. Each is one schema-forced call on the book's brief, read
 * by the feature's own `read`, which keeps what is usable and drops the rest. Nothing is written
 * here: the app shows what came back and the writer picks.
 */
export interface ProposalSpec<T> {
  /** The schema's name, for the providers that ask for one. */
  name: string
  /** Who Shiro is for this call, in a sentence. */
  role: string
  prompt: string
  schema: Record<string, unknown>
  /** What is usable in the reply, or null when nothing is. */
  read: (v: unknown) => T | null
  maxTokens?: number
  temperature?: number
  /** Files the call reads, before the prompt: images, PDFs, files as text (`attachmentParts`). */
  parts?: Part[]
  /** How hard the model thinks; low unless the call needs more. */
  effort?: Effort
  /** The raw JSON so far, as it streams: what has come of the reply while it is written. */
  onRaw?: (raw: string) => void
  /**
   * What is usable in a reply cut off at its limit, kept instead of asking again (the whole steps
   * of a cut answer, a Reading without its cut plan); null asks again.
   */
  salvage?: (raw: string) => T | null
}

/**
 * The effort of every call that reads the setting up's material (its last part marked as the end
 * of the prefix they share, `materialParts`): a change of effort makes a provider's cached prefix
 * unusable, so Reading, the steps, Another, the styles, the Notebook's entries and the cover ideas
 * ask at one, whatever each would ask alone.
 */
const SHARED_EFFORT: Effort = 'medium'

export async function propose<T>(
  m: ModelHandle,
  p: ProposalSpec<T>,
  signal?: AbortSignal,
): Promise<T | null> {
  let kept: T | null = null
  // The material marked as a shared prefix: one effort, and the cache kept an hour, as the steps
  // go at the writer's pace and Make comes after (the five minutes' cache was written again).
  const shared = (p.parts ?? []).some((x) => 'breakpoint' in x && !!x.breakpoint)
  const { value } = await structuredCall<unknown>(
    m,
    {
      system: [{ text: `${p.role} Answer with JSON only.` }],
      messages: [{ role: 'user', content: [...(p.parts ?? []), { type: 'text', text: p.prompt }] }],
      temperature: p.temperature ?? 0.8,
      maxTokens: p.maxTokens ?? 1200,
      effort: shared ? SHARED_EFFORT : (p.effort ?? 'low'),
      ...(shared ? { cacheTtl: '1h' as const } : {}),
    },
    { name: p.name, schema: p.schema },
    (v) => {
      kept = p.read(v)
      return kept == null ? 'Nothing usable in that answer. Follow the schema.' : null
    },
    signal,
    p.onRaw,
    p.salvage
      ? (raw) => {
          const v = p.salvage!(raw)
          if (v != null) kept = v
          return v
        }
      : undefined,
  )
  return value == null ? null : kept
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** A string from the reply, on one line or kept as paragraphs, without wrapping quotes. */
export function answerText(x: unknown, opts: { lines?: boolean; max?: number } = {}): string {
  if (typeof x !== 'string') return ''
  let s = opts.lines
    ? x
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : x.replace(/\s+/g, ' ').trim()
  if (!opts.lines)
    s = s
      .replace(/^["“«'*]+|["”»'*]+$/g, '')
      .replace(/\.$/, '')
      .trim()
  return opts.max && s.length > opts.max ? '' : s
}

/**
 * What a proposal knows of the book: its details, its lead cast and its outline, chapter by
 * chapter. `to: 'midpoint'` stops halfway through, so nothing past it can end up on a cover or a
 * back page; `end` reads it all, for a synopsis that must tell the ending. Scenes hidden from
 * Shiro are never named.
 */
export function bookBrief(b: Book, to: 'midpoint' | 'end' = 'end'): string {
  const v = b.vault
  const info = readPublish(v.project)
  const scenes = v.scenes()
  const total = scenes.reduce((n, s) => n + s.words, 0)
  const half = scenes.length / 2
  const lines: string[] = []
  let chapter: string | null = null
  let seen = 0
  scenes.forEach((s, i) => {
    if (to === 'midpoint' && (total ? seen >= total / 2 : i >= half)) return
    seen += s.words
    if (isHidden(b, s.id)) return
    const c = v.chapterOf(s.id)
    if (c && c.id !== chapter) {
      chapter = c.id
      lines.push(`Chapter: ${c.title}`)
    }
    const syn = sceneInfo(s).synopsis.replace(/\s+/g, ' ').trim()
    lines.push(`- ${s.title}${syn ? `: ${cut(syn, 280)}` : ''}`)
  })
  const entries = visibleEntries(b)
  const lead = (b.cast ?? [])
    .map((c) => entries.find((e) => e.name === c.entry))
    .filter((e) => !!e)
    .slice(0, 8)
    .map(
      (e) =>
        `- ${e.name}${e.body.trim() ? `: ${cut(e.body.trim().replace(/\s+/g, ' '), 240)}` : ''}`,
    )
  return [
    `Title: ${v.project.title}`,
    info.subtitle ? `Subtitle: ${info.subtitle}` : '',
    `Kind: ${typeOf(v.project)}.`,
    info.genre ? `Genre: ${info.genre}` : '',
    b.series ? `Series: ${b.series.name}, book ${b.book} of ${b.series.total}` : '',
    lead.length ? `Lead characters:\n${lead.join('\n')}` : '',
    lines.length
      ? `Outline${to === 'midpoint' ? ' to the midpoint' : ''}:\n${cut(lines.join('\n'), 24000)}`
      : '',
    info.description ? `The book's description:\n${cut(info.description, 2000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}
