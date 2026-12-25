import type { QuestionType, TemplateQuestion } from './parse'

/**
 * The kinds of question a setup screen asks (docs/start-with-ai, "The steps Shiro writes"): a book
 * template's four (`QuestionType`), and five more the steps With AI writes for a book use. A book
 * template's `template.md` still asks only its four; the screen draws all nine.
 *
 * - `line`: one line of text, the width of the step (a `name` is a short field).
 * - `many`: any of its choices, as chips, and the writer's own added.
 * - `number`: a whole number, with its unit ("words").
 * - `list`: rows of text to reorder, add and drop.
 * - `people`: the cast, one card each: a name, a role, a line, kept or not.
 */
export type SetupKind = QuestionType | 'line' | 'many' | 'number' | 'list' | 'people'
export const SETUP_KINDS: readonly SetupKind[] = [
  'choice',
  'text',
  'name',
  'tropes',
  'line',
  'many',
  'number',
  'list',
  'people',
]

/** A question on a setup screen: a book template's, or one of the steps Shiro writes. */
export interface SetupQuestion extends Omit<TemplateQuestion, 'type'> {
  type: SetupKind
  /** A number's unit, after it ("words"). */
  unit?: string
  /** A number's bounds and the amount − and + move it by. */
  min?: number
  max?: number
  by?: number
}

/** A `many` answer's picks: a choice's id, or the words the writer added. One a line. */
export const manyList = (a: string | undefined): string[] =>
  (a ?? '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
export const manyText = (picks: readonly string[]): string =>
  [...new Set(picks.map((x) => x.trim()).filter(Boolean))].join('\n')

/** A `list` answer's rows, one a line; empty rows dropped. */
export const listRows = (a: string | undefined): string[] =>
  (a ?? '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
export const listText = (rows: readonly string[]): string =>
  rows
    .map((x) => x.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .join('\n')

/** A `number` answer, or null when it holds none. */
export function numberOf(a: string | undefined): number | null {
  const n = Number.parseInt((a ?? '').replace(/[^\d-]/g, ''), 10)
  return Number.isFinite(n) ? n : null
}

/** Someone on a `people` question's card. */
export interface SetupPerson {
  name: string
  role: 'lead' | 'supporting' | 'mentioned'
  /** What the notes say of them, or Shiro's line, in a sentence. */
  line: string
  /** The book template's cast slot they fill (`lead-1`), when one is in use. */
  slot?: string
  /** Not in the writer's material: Shiro thinks the story needs them, and says why. */
  added?: boolean
  why?: string
  /** Left out by the writer: not made. */
  out?: boolean
}

const ROLES = ['lead', 'supporting', 'mentioned'] as const

/** A `people` answer's cards; anything unreadable is left out. */
export function peopleOf(a: string | undefined): SetupPerson[] {
  let v: unknown
  try {
    v = JSON.parse(a || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(v)) return []
  return v.flatMap((x): SetupPerson[] => {
    const o = (x ?? {}) as Record<string, unknown>
    const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '')
    const role = ROLES.includes(o.role as never) ? (o.role as SetupPerson['role']) : 'supporting'
    return [
      {
        name: s('name'),
        role,
        line: s('line'),
        ...(s('slot') ? { slot: s('slot') } : {}),
        ...(o.added === true ? { added: true } : {}),
        ...(s('why') ? { why: s('why') } : {}),
        ...(o.out === true ? { out: true } : {}),
      },
    ]
  })
}
export const peopleText = (p: readonly SetupPerson[]): string => JSON.stringify(p)

/** The people kept, with a name: those the book is made with. */
export const keptPeople = (a: string | undefined): SetupPerson[] =>
  peopleOf(a).filter((p) => !p.out && p.name.trim())

/**
 * An answer as words, for a note or a prompt: a choice's label, the picks and rows one a line, the
 * people kept by name and role, a number with its unit.
 */
export function answerWords(q: SetupQuestion, a: string | undefined): string {
  const v = a ?? q.default ?? ''
  const label = (id: string) => q.choices.find((c) => c.id === id)?.label ?? id
  switch (q.type) {
    case 'choice':
      return v ? label(v) : ''
    case 'many':
      return manyList(v).map(label).join('\n')
    case 'tropes':
      return v
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .map(label)
        .join('\n')
    case 'list':
      return listRows(v).join('\n')
    case 'people':
      return keptPeople(v)
        .map((p) => (p.line ? `${p.name}: ${p.line}` : p.name))
        .join('\n')
    case 'number': {
      const n = numberOf(v)
      return n === null ? '' : q.unit ? `${n} ${q.unit}` : String(n)
    }
    default:
      return v.trim()
  }
}
