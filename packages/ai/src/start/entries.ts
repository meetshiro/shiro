import type { EntryKind } from '@shiro/core'
import type { ModelHandle } from '../agent/harness'
import { answerText, propose } from '../agent/propose'
import { materialParts, START_ROLE, type Material } from './reading'

/**
 * What Make the book puts in the Notebook besides the cast (docs/start-with-ai, "Make the book"):
 * in fiction the places, groups and objects the steps settled; outside fiction the ideas, sources,
 * people and tools. Each with the line the material gives it, so the outline and the draft read
 * them as entries and scenes link to them.
 */
export interface EntryIdea {
  kind: EntryKind
  name: string
  line: string
}

/** What a kind is, in the prompt's words. */
const KIND_WORDS: Partial<Record<EntryKind, string>> = {
  place: 'a place the story goes to',
  group: 'a family, crew, order or institution',
  item: 'an object the story turns on',
  idea: 'an idea or concept the book explains',
  source: 'a book, study or report the book draws on',
  character: 'a real person the book discusses (not the writer)',
}

/**
 * The Notebook entries the material and the settled answers name, in the kinds the book shows.
 * Names already in the Notebook (`known`) are not proposed again. Empty when nothing is named.
 */
export async function proposeEntries(
  m: ModelHandle,
  o: {
    material: Material
    /** The steps' answers, one a line. */
    context: string
    kinds: EntryKind[]
    known: string[]
    fiction: boolean
    language: string
  },
  signal?: AbortSignal,
): Promise<EntryIdea[]> {
  const words = (k: EntryKind) =>
    !o.fiction && k === 'item' ? 'a tool, method or product the book teaches' : KIND_WORDS[k]
  const kinds = o.kinds.filter((k) => words(k))
  if (!kinds.length) return []
  const known = new Set(o.known.map((x) => x.trim().toLowerCase()))
  const r = await propose(
    m,
    {
      name: 'entries',
      role: START_ROLE,
      parts: materialParts(o.material),
      prompt: [
        o.fiction
          ? 'Now set up the World of this novel with the writer.'
          : 'Now set up the research notebook of this non-fiction book with the writer.',
        o.context ? `What the writer settled:\n${o.context}` : '',
        o.known.length ? `Already in the Notebook, not to list again: ${o.known.join(', ')}` : '',
        `List what deserves an entry of its own in the Notebook, of these kinds:\n${kinds.map((k) => `- ${k}: ${words(k)}`).join('\n')}\nOnly what the material or the answers name or clearly need: the places the story returns to, not every room. At most 12. Give each its name as the book would write it, and one line in ${o.language} on what it is in this book, from the material. Never invent a name the material does not give, except a place the story needs and the answers describe.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: {
        type: 'object',
        properties: {
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: kinds },
                name: { type: 'string' },
                line: { type: 'string' },
              },
              required: ['kind', 'name', 'line'],
              additionalProperties: false,
            },
          },
        },
        required: ['entries'],
        additionalProperties: false,
      },
      read: (v) => {
        const list = (v as { entries?: unknown })?.entries
        if (!Array.isArray(list)) return null
        const seen = new Set<string>()
        return list.slice(0, 12).flatMap((x): EntryIdea[] => {
          const e = (x ?? {}) as Record<string, unknown>
          const kind = kinds.find((k) => k === e.kind)
          const name = answerText(e.name, { max: 80 })
          const key = name.toLowerCase()
          if (!kind || !name || known.has(key) || seen.has(key)) return []
          seen.add(key)
          return [
            {
              kind,
              name,
              line: answerText(e.line, { lines: true, max: 300 }).replace(/\s+/g, ' '),
            },
          ]
        })
      },
      maxTokens: 1500,
      temperature: 0.4,
    },
    signal,
  )
  return r ?? []
}
