import {
  BUILTIN_MARKS,
  KNOWLEDGE_TYPES,
  RATING_MAX,
  factTypeOf,
  fieldDefOf,
  type FactType,
  type FactValue,
  type MarkKind,
  type ProjectFile,
  type SceneFieldDef,
} from '@shiro/core'
import type { Action, ActionOutput } from '../actions/format'

/**
 * The schema the model fills, built from the definitions (docs/analysis section 11.5), so writers
 * never write JSON schema for the usual cases. Every item carries its `quote`: the exact words of
 * the text it comes from. A field is a list of items, empty when the text does not say; a field
 * that holds one value takes the first.
 */

export interface ReadingPart {
  /** The key in the model's answer and in the ledger. */
  key: string
  /** A scene field, an analyzer's own data key, a fact type (7.3) or the marks it proposes (14). */
  kind: 'field' | 'data' | 'fact' | 'mark'
  def?: SceneFieldDef
  /** For a fact: its type. */
  type?: FactType
  /** For marks: the kinds it may propose. */
  marks?: string[]
  /** For data: how many items it may give (one by default). */
  max?: number
  schema: Record<string, unknown>
}

/** What the analyzer's reading needs besides the project's fields: fact types and mark kinds. */
export interface PartsContext {
  types?: readonly FactType[]
  marks?: readonly MarkKind[]
}

/** How many facts of one type a scene may give, and how many marks. */
export const MAX_FACTS = 24
export const MAX_MARKS = 8

/** The words that stand for a scene's narrator, in the model's answer (8.3). */
export const NARRATOR =
  /^(i|me|myself|narrator|the narrator|je|moi|narrateur|narratrice|le narrateur|la narratrice)$/i
/** The words that stand for the reader. */
export const READER = /^(reader|the reader|lecteur|le lecteur|la lectrice|lectrice)$/i

function factValueSchema(v: FactValue): Record<string, unknown> {
  switch (v.type) {
    case 'number':
      return { type: 'number' }
    case 'rating':
      return { type: 'integer', minimum: 1, maximum: RATING_MAX }
    case 'checkbox':
      return { type: 'boolean' }
    case 'list':
      return v.options?.length ? { type: 'string', enum: v.options } : { type: 'string' }
    case 'entry':
    case 'entries':
      return {
        type: 'string',
        description: 'A name from the World, written exactly as there.',
      }
    default:
      return { type: 'string' }
  }
}

/** One fact type's part: who it is about, its value, and for knowledge the stance and how. */
function factPart(t: FactType): ReadingPart {
  const knowledge = KNOWLEDGE_TYPES.has(t.id)
  const properties: Record<string, unknown> = {
    subject: {
      type: 'string',
      description: `Who it is about: a name from the World as written there, or "I" for a narrator who tells the scene in the first person${t.held ? ', or "reader" for what the reader learns here' : ''}.`,
    },
    value: knowledge
      ? {
          type: 'string',
          description:
            'What is known: the name of a secret or entry from the World when it is one, else a short statement.',
        }
      : factValueSchema(t.value),
    quote: { type: 'string' },
  }
  if (t.id === 'knows') {
    properties.stance = { type: 'string', enum: ['knows', 'suspects', 'believes', 'pretends'] }
    properties.how = {
      type: 'string',
      description: 'How: told, saw, read, overheard, inferred, dreamt.',
    }
  } else
    properties.until = {
      type: 'boolean',
      description: 'True when it ends in this scene: a wound that heals, a thing given away.',
    }
  return {
    key: t.id,
    kind: 'fact',
    type: t,
    schema: {
      type: 'array',
      maxItems: MAX_FACTS,
      items: {
        type: 'object',
        properties,
        required: ['subject', 'value', 'quote'],
        additionalProperties: false,
      },
    },
  }
}

function markPart(kinds: string[]): ReadingPart {
  return {
    key: 'marks',
    kind: 'mark',
    marks: kinds,
    schema: {
      type: 'array',
      maxItems: MAX_MARKS,
      items: {
        type: 'object',
        properties: { kind: { type: 'string', enum: kinds }, quote: { type: 'string' } },
        required: ['kind', 'quote'],
        additionalProperties: false,
      },
    },
  }
}

/** How many items a field may give: one for a single value, a few for a list of entries. */
export const MAX_ITEMS = { one: 1, many: 12 }

/** The schema of one value of a field's type. */
export function valueSchema(def: SceneFieldDef): Record<string, unknown> {
  switch (def.type) {
    case 'number':
      return { type: 'number' }
    case 'rating':
      return { type: 'integer', minimum: 1, maximum: RATING_MAX }
    case 'checkbox':
      return { type: 'boolean' }
    case 'list':
      return def.options?.length ? { type: 'string', enum: def.options } : { type: 'string' }
    case 'entry':
    case 'entries':
      return {
        type: 'string',
        description:
          'A name from the World, written exactly as there; another name if it is not in the World.',
      }
    case 'date':
      return { type: 'string', description: 'YYYY-MM-DD' }
    case 'shift':
      return {
        type: 'string',
        description:
          'The value at stake and how the scene turns it, from + (positive) or - (negative) to + or -, written as "Trust: + → -".',
      }
    default:
      return { type: 'string' }
  }
}

const item = (value: Record<string, unknown>) => ({
  type: 'object',
  properties: { value, quote: { type: 'string' } },
  required: ['value', 'quote'],
  additionalProperties: false,
})

function fieldPart(key: string, def: SceneFieldDef): ReadingPart {
  return {
    key,
    kind: 'field',
    def,
    schema: {
      type: 'array',
      maxItems: def.type === 'entries' ? MAX_ITEMS.many : MAX_ITEMS.one,
      items: item(valueSchema(def)),
    },
  }
}

/** What an analyzer writes, each with its schema; unknown field keys are left out and named. */
export function partsOf(
  a: Action,
  project: Pick<ProjectFile, 'fields'>,
  ctx: PartsContext = {},
): { parts: ReadingPart[]; unknown: string[] } {
  const parts: ReadingPart[] = []
  const unknown: string[] = []
  for (const o of a.outputs) partsOfOutput(o, project, ctx, parts, unknown)
  return { parts, unknown }
}

function partsOfOutput(
  o: ActionOutput,
  project: Pick<ProjectFile, 'fields'>,
  ctx: PartsContext,
  parts: ReadingPart[],
  unknown: string[],
) {
  if (o.to === 'facts')
    // A type no tracker declares reads as text that may change from any scene (7.1).
    for (const id of o.facts ?? []) parts.push(factPart(factTypeOf(ctx.types ?? [], id)))
  if (o.to === 'marks') {
    const known = new Set((ctx.marks ?? BUILTIN_MARKS).map((k) => k.id))
    const kinds = (o.marks ?? []).filter((k) => known.has(k))
    for (const k of o.marks ?? []) if (!known.has(k)) unknown.push(k)
    if (kinds.length) parts.push(markPart(kinds))
  }
  if (o.to === 'fields')
    for (const key of o.fields ?? []) {
      const def = fieldDefOf(project, key === 'time' ? 'story_time' : key)
      if (def) parts.push(fieldPart(def.key, def))
      else unknown.push(key)
    }
  if (o.to === 'data')
    for (const k of o.keys ?? [])
      parts.push({
        key: k.id,
        kind: 'data',
        ...(k.max ? { max: k.max } : {}),
        schema: { type: 'array', maxItems: k.max ?? 1, items: item(k.schema) },
      })
}

/** The schema of one analyzer's answer. */
export function analyzerSchema(parts: ReadingPart[]): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  for (const p of parts) properties[p.key] = p.schema
  return {
    type: 'object',
    properties,
    required: parts.map((p) => p.key),
    additionalProperties: false,
  }
}

/** Several analyzers in one call (11.7): each its own part of the answer, side by side. */
export function mergedSchema(
  list: { id: string; parts: ReadingPart[] }[],
): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  for (const x of list) properties[x.id] = analyzerSchema(x.parts)
  return {
    type: 'object',
    properties,
    required: list.map((x) => x.id),
    additionalProperties: false,
  }
}
