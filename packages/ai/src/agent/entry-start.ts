import { structuredCall } from './structured'
import type { ModelHandle } from './harness'

/**
 * With AI on a new entry's title page (docs/world, "A new entry"): the writer describes a
 * character (or a place, an item) in their own words, and the model picks the template that fits
 * and fills the fields the description supports. Nothing is written until the writer keeps it:
 * the page shows each proposed field with a box to untick. The model never invents: a field the
 * description says nothing about stays empty, and a name is proposed only when the text gives one.
 */

/** A template the writer could start from, as the model reads it. */
export interface EntryStartTemplate {
  id: string
  name: string
  description?: string
  fields: { key: string; prompt: string }[]
}

export interface EntryStartRequest {
  /** What the entry is, as the writer reads it: "character", "place". */
  kindName: string
  /** The writer's words: a sentence, or a page of notes. */
  description: string
  /** The kind's own fields, by key, with what each holds. */
  fields: { key: string; label: string }[]
  /** The templates for this kind. */
  templates: EntryStartTemplate[]
  /** The language the fields are written in: the book's. */
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The book, in a line, when there is one: its title and type. */
  book?: string
}

export interface EntryStartProposal {
  /** A name the description gives, or null. */
  name: string | null
  /** The id of the template that fits, or null when none does. */
  template: string | null
  /** What goes in each field, by key: only keys of the kind or of the chosen template. */
  fields: Record<string, string>
}

/** The longest name kept; anything longer is a sentence, not a name. */
export const ENTRY_NAME_MAX = 80
/** The longest field value kept. */
export const ENTRY_FIELD_MAX = 600
/** How much of the writer's description is read. */
const DESCRIPTION_CHARS = 8000

const LANGUAGES = {
  en: 'English',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  hi: 'Hindi',
  ja: 'Japanese',
} as const

function schemaFor(r: EntryStartRequest) {
  const keys = [
    ...new Set([
      ...r.fields.map((f) => f.key),
      ...r.templates.flatMap((t) => t.fields.map((f) => f.key)),
    ]),
  ]
  return {
    type: 'object',
    properties: {
      name: { type: 'string' },
      template: { type: 'string', enum: ['', ...r.templates.map((t) => t.id)] },
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: { key: { type: 'string', enum: keys }, value: { type: 'string' } },
          required: ['key', 'value'],
          additionalProperties: false,
        },
      },
    },
    required: ['name', 'template', 'fields'],
    additionalProperties: false,
  }
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * Keeps what the page can show: a known template, short values for the fields that template or
 * the kind has, and a name only when it reads as one. Returns null when the reply is not an object.
 */
export function checkEntryStart(raw: unknown, r: EntryStartRequest): EntryStartProposal | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as { name?: unknown; template?: unknown; fields?: unknown }
  const template =
    typeof o.template === 'string' && r.templates.some((t) => t.id === o.template)
      ? o.template
      : null
  const allowed = new Set([
    ...r.fields.map((f) => f.key),
    ...(r.templates.find((t) => t.id === template)?.fields.map((f) => f.key) ?? []),
  ])
  const fields: Record<string, string> = {}
  const list = Array.isArray(o.fields) ? o.fields : []
  for (const f of list) {
    if (!f || typeof f !== 'object') continue
    const { key, value } = f as { key?: unknown; value?: unknown }
    if (typeof key !== 'string' || !allowed.has(key) || key in fields) continue
    if (typeof value !== 'string') continue
    const v = value.trim()
    if (!v || v.length > ENTRY_FIELD_MAX) continue
    fields[key] = v
  }
  const name =
    typeof o.name === 'string'
      ? clean(o.name)
          .replace(/^["“«\s]+|["”»\s]+$/g, '')
          .replace(/^「([^「」]*)」$/, '$1')
      : ''
  return {
    name: name && name.length <= ENTRY_NAME_MAX ? name : null,
    template,
    fields,
  }
}

/** What the model reads. */
export function entryStartPrompt(r: EntryStartRequest): string {
  const description = r.description.trim().slice(0, DESCRIPTION_CHARS)
  const templates = r.templates.length
    ? r.templates
        .map(
          (t) =>
            `- ${t.id}: ${t.name}${t.description ? `, ${t.description}` : ''}\n${t.fields
              .map((f) => `    ${f.key}: ${f.prompt}`)
              .join('\n')}`,
        )
        .join('\n')
    : '(none)'
  return [
    r.book ? `Book: ${r.book}` : '',
    `The writer is adding a ${r.kindName} to their book's World, and describes them like this:\n"""\n${description}\n"""`,
    `The ${r.kindName}'s own fields:\n${r.fields.map((f) => `- ${f.key}: ${f.label}`).join('\n')}`,
    `The templates the writer could start from, with the fields each adds and the question each field answers:\n${templates}`,
    [
      'Pick the one template that fits best, or "" when none does.',
      'Fill only the fields the description answers, from the kind and the chosen template, in a short phrase or a sentence each, using the writer’s own words where you can.',
      'Never invent: leave out any field the description does not answer.',
      'Give the name only when the description names them; otherwise "".',
      `Write the values in ${LANGUAGES[r.language]}.`,
    ].join(' '),
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** The proposal, or null when the model gave nothing usable after one retry. */
export async function proposeEntry(
  m: ModelHandle,
  r: EntryStartRequest,
  signal?: AbortSignal,
): Promise<EntryStartProposal | null> {
  if (!r.description.trim()) return null
  const schema = schemaFor(r)
  const { value } = await structuredCall<EntryStartProposal>(
    m,
    {
      system: [
        {
          text: 'You file what a fiction writer says about someone or something in their story into the fields of an entry. You never add anything they did not say. Answer with JSON only.',
        },
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text: entryStartPrompt(r) }] }],
      maxTokens: 1200,
      effort: 'low',
    },
    { name: 'entry_start', schema },
    (v) => (checkEntryStart(v, r) ? null : 'Reply with one JSON object: name, template, fields.'),
    signal,
  )
  return value ? checkEntryStart(value, r) : null
}
