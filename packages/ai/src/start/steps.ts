import {
  listText,
  manyText,
  peopleText,
  type SetupKind,
  type SetupPerson,
  type SetupQuestion,
  type TemplateStep,
} from '@shiro/core'
import type { ModelHandle } from '../agent/harness'
import { answerText, propose } from '../agent/propose'
import { jsonBefore, partialJsonObjects } from '../agent/structured'
import type { Checklist } from './answers'
import {
  materialParts,
  START_ROLE,
  WORDS_MAX,
  WORDS_MIN,
  type Material,
  type Reading,
} from './reading'
import {
  readStyleOffer,
  styleRules,
  styleSchema,
  STYLE_OWN_ANSWER,
  STYLE_SCHEMA_KEYS,
  STYLE_STEP,
  type OfferedStyle,
  type StyleOffer,
} from './style'

/**
 * The steps Shiro writes for a book (docs/start-with-ai, "The steps Shiro writes"): after Reading,
 * the questions this book still needs answered, in short steps, each already answered with the
 * writer's words where the material has them and Shiro's where it does not. They take the shape of
 * a book template's setup (`TemplateStep`, `SetupQuestion`), so the template's own setup screen
 * shows them. The first step, The book, is the app's: what Reading found, to correct.
 */
export interface StartSteps {
  steps: TemplateStep[]
  ask: SetupQuestion[]
  /** What Shiro gave for the app's style step (docs/start-with-ai, "How it reads"). */
  style?: StyleOffer
}

/** The kinds Shiro may ask in: a book template's four but tropes, and the five of its own. */
export const STEP_KINDS = [
  'line',
  'text',
  'name',
  'choice',
  'many',
  'number',
  'list',
  'people',
] as const satisfies readonly SetupKind[]

/**
 * Where an answer goes when the book is made: the cast (`cast`), the logline note (`logline`), the
 * book's description (`synopsis`), the questions the outline places (`questions`), a template's own
 * question (`ask.<id>`), or a note named after its step (`note`).
 */
export const STEP_INTO = ['note', 'cast', 'logline', 'synopsis', 'questions'] as const

/** The app's cover step (docs/start-with-ai, "The cover"), and the cover's answer: never Shiro's. */
const COVER_STEP = 'cover'

export const STEPS_MAX = 7
export const STEP_QUESTIONS_MAX = 4
const ROLES = ['lead', 'supporting', 'mentioned'] as const

/**
 * A list row as the model writes it: its name and what it covers, apart, so both are always
 * filled (a row given as one string landed in Name or in What it covers by its length alone).
 */
const ROW_SCHEMA = {
  type: 'object',
  properties: { name: { type: 'string' }, line: { type: 'string' } },
  required: ['name', 'line'],
  additionalProperties: false,
} as const
const ROWS_SCHEMA = { type: 'array', items: ROW_SCHEMA } as const
/** What the prompt says of a row, every time it asks for rows. */
const ROW_RULE =
  'Every row has a name (a short title, 2 to 6 words, no colon) and a line (what it covers, one sentence); fill both, always.'

function stepsSchema(
  into: string[],
  slots: string[],
  styles?: OfferedStyle[],
  /** The writer's answered questions are given back with a key: each question says its own. */
  keys = false,
): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      ...(styles ? styleSchema(styles) : {}),
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            tip: { type: 'string' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  ...(keys ? { keep: { type: 'string' } } : {}),
                  type: { type: 'string', enum: [...STEP_KINDS] },
                  question: { type: 'string' },
                  why: { type: 'string' },
                  into: { type: 'string', enum: into },
                  answer: { type: 'string' },
                  suggestion: { type: 'string' },
                  choices: { type: 'array', items: { type: 'string' } },
                  picked: { type: 'array', items: { type: 'string' } },
                  rows: ROWS_SCHEMA,
                  unit: { type: 'string' },
                  people: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        role: { type: 'string', enum: [...ROLES] },
                        line: { type: 'string' },
                        added: { type: 'boolean' },
                        why: { type: 'string' },
                        slot: { type: 'string', enum: ['', ...slots] },
                      },
                      required: ['name', 'role', 'line', 'added', 'why', 'slot'],
                      additionalProperties: false,
                    },
                  },
                },
                required: [
                  ...(keys ? ['keep'] : []),
                  'type',
                  'question',
                  'why',
                  'into',
                  'answer',
                  'suggestion',
                  'choices',
                  'picked',
                  'rows',
                  'unit',
                  'people',
                ],
                additionalProperties: false,
              },
            },
          },
          required: ['title', 'description', 'tip', 'questions'],
          additionalProperties: false,
        },
      },
    },
    required: ['steps', ...(styles ? STYLE_SCHEMA_KEYS : [])],
    additionalProperties: false,
  }
}

/**
 * A question's id from its words: the same question asked again keeps its id, so an answer the
 * writer gave it is kept when Shiro writes the steps again.
 */
export function questionId(text: string, taken: Set<string>): string {
  const base =
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'q'
  let id = base
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`
  taken.add(id)
  return id
}

const strings = (v: unknown, max: number, len = 200) =>
  (Array.isArray(v) ? v : [])
    .map((x) => answerText(x, { max: len }))
    .filter(Boolean)
    .slice(0, max)
/** A sentence on one line, as written: its full stop kept. */
const sentence = (x: unknown, max: number) =>
  answerText(x, { lines: true, max }).replace(/\s+/g, ' ')
/** Between a row's name and its line, as the list shows them: French puts a space before the colon. */
const rowSep = (language = '') => (/^(fr|fran)/i.test(language.trim()) ? '\u00a0: ' : ': ')
/**
 * Rows of a list, each "Name: what it covers" on one line (SetupList splits them again). A row is
 * {name, line}; a plain string, as older answers were, is kept as written.
 */
const rowsOf = (v: unknown, max: number, language?: string) =>
  (Array.isArray(v) ? v : [])
    .map((x) => {
      if (!x || typeof x !== 'object') return sentence(x, 400)
      const r = x as Record<string, unknown>
      const name = sentence(r.name, 80)
        .replace(/[:：]+$/, '')
        .trim()
      const line = sentence(r.line, 320)
      return name && line ? `${name}${rowSep(language)}${line}` : name || line
    })
    .filter(Boolean)
    .slice(0, max)

/** A number question about the book's length, by its unit or its words, in the app's languages. */
const LENGTH_UNIT =
  /^(chapters?|chapitres?|kapiteln?|cap[ií]tulos?|words?|mots?|w[öo]rter|palabras|pages?|seiten|p[áa]ginas)$/i
const LENGTH_ASK =
  /\b(how many|combien de|wie viele|cu[aá]nt[oa]s)\s+(chapters|chapitres|kapitel|cap[ií]tulos|words|mots|w[öo]rter|palabras|pages|seiten|p[áa]ginas)\b/i
const isLength = (unit: string, question: string) =>
  LENGTH_UNIT.test(unit.trim()) || LENGTH_ASK.test(question)

/** The largest number a number question starts with. */
const NUMBER_MAX = 1_000_000
/**
 * A number answer as Shiro wrote it, a whole number from 0 to `NUMBER_MAX`: its sign and decimals
 * read ("1.5" is 2, not 15; "-3" is 0), thousands separators dropped ("80,000"), '' for none.
 */
function numberAnswer(x: unknown): string {
  const s = String(x ?? '')
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(/(\d)[,.'’](?=\d{3}(?!\d))/g, '$1')
    .replace(',', '.')
  const m = /-?\d+(?:\.\d+)?/.exec(s)
  if (!m) return ''
  return String(Math.min(NUMBER_MAX, Math.max(0, Math.round(Number(m[0])))))
}

/**
 * Where an answer of this kind can go (any question may name any place): the cast is the cast
 * card's, the logline a line or a text, the synopsis a list or a text. Anything else is a note,
 * where it is read whatever its kind: a text filed under the cast was read by no one, and a choice
 * under the logline wrote its id ("c2") as the logline.
 */
function intoFor(to: string, type: SetupKind): string {
  if (to === 'cast') return type === 'people' ? to : 'note'
  if (to === 'logline') return type === 'text' || type === 'line' ? to : 'note'
  if (to === 'synopsis') return type === 'list' || type === 'text' ? to : 'note'
  return to
}

/** One question as Shiro wrote it, made a setup question; null when it is not usable. */
function readQuestion(
  x: Record<string, unknown>,
  step: string,
  taken: Set<string>,
  into: readonly string[],
  language?: string,
  /** Its id when it is one of the writer's answered questions, by the key sent back or its words. */
  keyOf: (x: Record<string, unknown>, question: string) => string | null = () => null,
): SetupQuestion | null {
  const type = STEP_KINDS.find((k) => k === x.type)
  const question = answerText(x.question, { max: 160 })
  if (!type || !question) return null
  const to = intoFor(typeof x.into === 'string' && into.includes(x.into) ? x.into : 'note', type)
  const why = sentence(x.why, 200)
  const suggestion = sentence(x.suggestion, 300)
  const key = keyOf(x, question)
  const base = {
    id: key ?? questionId(question, taken),
    question,
    type,
    step,
    into: to,
    choices: [] as SetupQuestion['choices'],
    default: '',
    ...(why ? { why } : {}),
    ...(suggestion ? { placeholder: suggestion } : {}),
  }
  if (type === 'choice' || type === 'many') {
    const labels = [...new Set(strings(x.choices, 8, 80))]
    if (labels.length < 2) return null
    const choices = labels.map((label, i) => ({ id: `c${i + 1}`, label }))
    const picked = strings(x.picked, 8, 80)
      .map((p) => choices.find((c) => c.label === p)?.id)
      .filter((id): id is string => !!id)
    return {
      ...base,
      choices,
      default: type === 'choice' ? (picked[0] ?? '') : manyText(picked),
    }
  }
  if (type === 'list') {
    return { ...base, default: listText(rowsOf(x.rows, 12, language)) }
  }
  if (type === 'people') {
    const seen = new Set<string>()
    const people = (Array.isArray(x.people) ? x.people : []).flatMap((p): SetupPerson[] => {
      const o = (p ?? {}) as Record<string, unknown>
      const name = answerText(o.name, { max: 80 })
      if (!name || seen.has(name.toLowerCase())) return []
      seen.add(name.toLowerCase())
      const role = ROLES.find((r) => r === o.role) ?? 'supporting'
      const why = answerText(o.why, { max: 200 })
      const slot = typeof o.slot === 'string' && o.slot ? o.slot : ''
      return [
        {
          name,
          role,
          line: sentence(o.line, 300),
          ...(slot ? { slot } : {}),
          ...(o.added === true ? { added: true } : {}),
          ...(o.added === true && why ? { why } : {}),
        },
      ]
    })
    // The writer's own first, then at most one Shiro adds for each role a story like this needs.
    const mine = people.filter((p) => !p.added)
    const added = people.filter((p) => p.added && p.why).slice(0, 3)
    if (!mine.length && !added.length) return null
    return { ...base, into: 'cast', default: peopleText([...mine, ...added].slice(0, 10)) }
  }
  if (type === 'number') {
    // The length is the first step's word count alone: a count of chapters, words or pages asked
    // again is left out (2026-12-02).
    if (isLength(answerText(x.unit, { max: 20 }), question)) return null
    const unit = answerText(x.unit, { max: 20 })
    return { ...base, default: numberAnswer(x.answer), ...(unit ? { unit } : {}) }
  }
  const answer = answerText(x.answer, { lines: true, max: 2000 })
  return { ...base, default: type === 'text' ? answer : answer.replace(/\s+/g, ' ') }
}

/**
 * What is usable in the steps Shiro wrote: known kinds only, at most four questions a step and
 * seven steps, one people question, every answer in the kind's own form. Null when no step is left.
 */
export function readSteps(
  v: unknown,
  into: readonly string[] = STEP_INTO,
  language?: string,
  /**
   * The writer's answered questions, by id: given to Shiro as keys to send back. A question that
   * sends one keeps that id, whatever its words now; one that sends none but asks the same words
   * keeps it too; no other question takes it (two questions whose first words were alike shared
   * an id, and an answer landed under the other).
   */
  kept: readonly { key: string; question: string }[] = [],
): StartSteps | null {
  const o = (v ?? {}) as Record<string, unknown>
  // The ids the app's own steps and answers use: a step Shiro titles "Style" or "Cover", or a
  // question whose words give "template", takes the next free id, never the app's.
  const taken = new Set<string>([
    'kind',
    'words',
    'template',
    'chapters',
    COVER_STEP,
    STYLE_STEP,
    STYLE_OWN_ANSWER,
    ...kept.map((k) => k.key),
  ])
  const keyOf = keptKeys(o.steps, kept)
  const stepIds = new Set<string>(['book', COVER_STEP, STYLE_STEP])
  const steps: TemplateStep[] = []
  const ask: SetupQuestion[] = []
  let people = false
  for (const s of Array.isArray(o.steps) ? o.steps : []) {
    if (steps.length >= STEPS_MAX) break
    const x = (s ?? {}) as Record<string, unknown>
    const title = answerText(x.title, { max: 60 })
    if (!title) continue
    const id = questionId(title, stepIds)
    // Four a step first, then one cast: a cast question past the fourth is not the book's cast.
    const qs = (Array.isArray(x.questions) ? x.questions : [])
      .map((q) =>
        readQuestion((q ?? {}) as Record<string, unknown>, id, taken, into, language, keyOf),
      )
      .filter((q): q is SetupQuestion => !!q)
      .slice(0, STEP_QUESTIONS_MAX)
      .filter((q) => {
        if (q.type !== 'people') return true
        if (people) return false
        return (people = true)
      })
    if (!qs.length) continue
    const description = sentence(x.description, 240)
    const tip = sentence(x.tip, 300)
    steps.push({ id, title, ...(description ? { description } : {}), ...(tip ? { tip } : {}) })
    ask.push(...qs)
  }
  return steps.length ? { steps, ask } : null
}

/** A question's words as compared: no case, no spaces or marks around them. */
const sameWords = (q: string) =>
  q
    .toLowerCase()
    .replace(/[\s?？!.:;]+/g, ' ')
    .trim()

/**
 * Finds the writer's answered question each question of a reply is: the key it sends back first
 * (looked for in the whole reply, so a key said later is not taken by words earlier), else the
 * same words. Each is found once.
 */
function keptKeys(
  steps: unknown,
  kept: readonly { key: string; question: string }[],
): (x: Record<string, unknown>, question: string) => string | null {
  const keys = new Set(kept.map((k) => k.key))
  const sent = new Set<string>()
  for (const s of Array.isArray(steps) ? steps : [])
    for (const q of Array.isArray((s as { questions?: unknown })?.questions)
      ? (s as { questions: unknown[] }).questions
      : [])
      if (q && typeof q === 'object') {
        const k = (q as { keep?: unknown }).keep
        if (typeof k === 'string' && keys.has(k)) sent.add(k)
      }
  const used = new Set<string>()
  return (x, question) => {
    const said = typeof x.keep === 'string' && sent.has(x.keep) ? x.keep : null
    const key =
      (said && !used.has(said) ? said : null) ??
      kept.find(
        (k) =>
          !sent.has(k.key) && !used.has(k.key) && sameWords(k.question) === sameWords(question),
      )?.key ??
      null
    if (key) used.add(key)
    return key
  }
}

/** What the writer already answered, for Shiro to keep word for word. */
export interface KeptAnswer {
  /** The question's id: Shiro sends it back on the question, so the answer finds it again. */
  key?: string
  question: string
  type: SetupKind
  answer: string
}

function rules(fiction: boolean, c: Checklist): string {
  const cast = c.roles.length
    ? `The genre's template has these roles (slot: what it asks): ${c.roles.map((r) => `${r.slot}: ${r.asks}`).join('; ')}. Give a person the slot of the role they fill.`
    : ''
  const asks = [...c.facts, ...c.story]
  return [
    'Write the steps that set this book up with the writer: what the book still needs before it is outlined, in 3 to 6 short steps, at most 4 questions each. The app adds a first step of its own (the kind of book and its length in words): do not ask those, nor how many chapters, parts or pages the book has.',
    "Ask only what the material leaves open or what shapes the book; what it settles you still show, answered in the writer's words, so they can correct it.",
    'The title is material too: what it plainly names (the subject a how-to teaches, a place, a person) is settled. Answer it from the title, and never say the material leaves it open.',
    "Answer every question: answer (line, text, number), picked (choice, many), rows (list) or people (people), from the writer's material where it says, else your best proposal for this book. Leave the answer empty, with a suggestion they can take, only for what the writer alone can say (their own life, why them); then why says so.",
    'Kinds: line, one line; text, a few sentences; name, a name; choice, one of 2 to 5 choices (picked: the one); many, any of 3 to 8 choices (picked: those that fit); number, a whole number with its unit; list, rows to keep, reorder and add to; people, the cast as cards.',
    `List rows: ${ROW_RULE} An outcome's name is the skill in a few words ("Sit for ten minutes"), its line what the reader can do with it.`,
    'why: one short line on what the answer does in the book ("Sets where chapter one starts"); "" when plain.',
    'suggestion: for every line, text and name question, an example answer for this book the writer could take as it is, in their language, at most 20 words, shown greyed in the field while it is empty ("Readers who want a quick fix, or a spiritual path"); "" for other kinds.',
    'into: cast for the people; logline for the book in one sentence; synopsis for its movements; questions for the questions the book answers; note for anything else.',
    fiction
      ? 'One step is the cast: one people question, everyone the material names first, as they are (added false), then at most one person for each role a story like this needs and the material lacks (added true, with why: "A story like this needs someone who warns her"). Give the lead a step of their own when the material says most about them.'
      : 'Steps on who the book is for (who they are, what they know already, what they fear, who it is not for), on what they come away with, and the questions the book answers (a many question into questions: every question the material asks or lists, as asked, all picked; then up to three a reader like this asks first, not picked). Why the writer is the one to write it is theirs to say: a line with an empty answer, unless the material says.',
    `The last step is always ${fiction ? 'the story' : 'what the book argues'}: a text question into logline (the book in one sentence of at most 35 words: ${fiction ? 'who, what they want, what stands in the way and what they stand to lose' : 'who it is for, what they come away with, how the book gets them there'}), then a list question into synopsis asking roughly how the ${fiction ? 'story' : 'book'} unfolds (a first sketch the outline grows from, not the outline), with 3 to 5 rows, ${fiction ? 'named "Beginning", "Middle", "End"' : 'one a part: its title as the name, then what it does, "By the end they can …"'}.`,
    cast,
    asks.length
      ? `What a book of this genre needs answered (ask it into ask.<id> when the material leaves it open): ${asks.map((x) => `${x.question}: ${x.asks}`).join('; ')}.`
      : '',
    'Step titles are short ("The reader", "The cast", "Maëlle"); description is one line on what the step is for; tip a craft tip, or "".',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Writes the steps for the book (docs/start-with-ai, "The steps Shiro writes"). `keep` holds what
 * the writer answered: those questions come back as they are, with their answers. `note` is Other
 * questions' direction.
 */
export async function proposeSteps(
  m: ModelHandle,
  o: {
    material: Material
    reading: Reading
    checklist: Checklist
    language: string
    words: number
    keep?: KeptAnswer[]
    note?: string
    /**
     * The style skills the style step offers (docs/start-with-ai, "How it reads"): given, Shiro
     * also writes two styles for the book and the first lines in each. Left out, no style step.
     */
    styles?: OfferedStyle[]
  },
  signal?: AbortSignal,
): Promise<StartSteps | null> {
  const fiction = o.reading.fiction
  const keys = (o.keep ?? []).flatMap((k) => (k.key ? [{ key: k.key, question: k.question }] : []))
  const into = [
    ...STEP_INTO,
    ...[...o.checklist.facts, ...o.checklist.story].map((x) => `ask.${x.question}`),
  ]
  return propose(
    m,
    {
      name: 'steps',
      role: START_ROLE,
      parts: materialParts(o.material),
      prompt: [
        'Now set the book up with the writer, one short step at a time.',
        `A ${fiction ? 'fiction' : 'non-fiction'} book${o.reading.genre ? ` (${o.reading.genre})` : ''}, about ${o.words} words. What the material settles: ${o.reading.found.join('; ')}. What it leaves open: ${o.reading.missing.join('; ') || 'little'}.`,
        o.keep?.length
          ? `The writer answered these: ask them again in the same words, on the same kind, with their answers as they are, and give each its key in keep (keep is "" on every other question):\n${o.keep.map((k) => `- ${k.key ? `[${k.key}] ` : ''}${k.question} (${k.type}): ${k.answer}`).join('\n')}`
          : '',
        o.note?.trim() ? `The writer asks: ${o.note.trim()}` : '',
        `Write in ${o.language}.`,
        rules(fiction, o.checklist),
        o.styles ? styleRules(o.styles) : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: stepsSchema(
        into,
        o.checklist.roles.map((r) => r.slot),
        o.styles,
        !!keys.length,
      ),
      read: (v) => {
        const r = readSteps(v, into, o.language, keys)
        return r && o.styles ? { ...r, style: readStyleOffer(v, o.styles) } : r
      },
      // Cut at its limit: the whole steps it holds, and the styles written before them.
      salvage: (raw) => {
        const r = readSteps({ steps: partialJsonObjects(raw, 'steps') }, into, o.language, keys)
        return r && o.styles
          ? { ...r, style: readStyleOffer(jsonBefore(raw, 'steps'), o.styles) }
          : r
      },
      maxTokens: o.styles ? 7500 : 6000,
      temperature: 0.5,
      effort: 'medium',
    },
    signal,
  )
}

/**
 * Another answer to one question (Another, with the ensō): the same kind, from the material and the rest of the
 * answers, unlike the one there. Lines, texts and lists; the others are picked by hand.
 */
export async function proposeAnswer(
  m: ModelHandle,
  o: {
    material: Material
    question: SetupQuestion
    current: string
    context: string
    language: string
    /** What the writer wants changed, said on the line under Another; may be empty. */
    note?: string
  },
  signal?: AbortSignal,
): Promise<string | null> {
  const q = o.question
  const list = q.type === 'list'
  return propose(
    m,
    {
      name: 'answer',
      role: START_ROLE,
      parts: materialParts(o.material),
      prompt: [
        o.context ? `What is settled so far:\n${o.context}` : '',
        `The question: ${q.question}${q.why ? ` (${q.why})` : ''}`,
        o.current.trim() ? `The answer there now, to do differently:\n${o.current.trim()}` : '',
        steer(o.note),
        list
          ? `Answer with 3 to 5 rows in rows, in ${o.language}, in the same form as the rows there. ${ROW_RULE}`
          : `Answer in ${o.language}, ${q.type === 'text' ? 'in a few sentences' : 'in one line'}, using the writer's words where they fit.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: {
        type: 'object',
        properties: {
          answer: { type: 'string' },
          rows: ROWS_SCHEMA,
        },
        required: ['answer', 'rows'],
        additionalProperties: false,
      },
      read: (v) => {
        const x = (v ?? {}) as Record<string, unknown>
        if (list) {
          const rows = rowsOf(x.rows, 12, o.language)
          return rows.length ? listText(rows) : null
        }
        const a = answerText(x.answer, { lines: true, max: 2000 })
        return (q.type === 'text' ? a : a.replace(/\s+/g, ' ')) || null
      },
      maxTokens: 1500,
      temperature: 0.9,
    },
    signal,
  )
}

/** The writer's line under Another, as the prompt says it: what to change comes first. */
const steer = (note?: string) => {
  const n = note?.replace(/\s+/g, ' ').trim().slice(0, 500)
  return n ? `What the writer wants changed, which comes first:\n"""\n${n}\n"""` : ''
}

/** What Shiro writes again of a list: all of it, one row, or more rows beside it. */
export type RowsAsk = { all: true } | { row: number } | { more: true }

/**
 * Another for a list question (docs/start-with-ai, "Another"): the whole list again, with up to
 * two more rows it leaves out (Shiro also sees); one row again, the others kept; or only more rows,
 * none of the ones there. Every row keeps the list's form ("Name: what it does").
 */
export async function proposeRows(
  m: ModelHandle,
  o: {
    material: Material
    question: SetupQuestion
    rows: string[]
    /** Rows the writer set aside: not to come back. */
    aside?: string[]
    context: string
    language: string
    note?: string
    ask: RowsAsk
  },
  signal?: AbortSignal,
): Promise<{ rows: string[]; more: string[] } | null> {
  const q = o.question
  const numbered = o.rows.map((r, i) => `${i + 1}. ${r}`).join('\n')
  const which =
    'row' in o.ask
      ? `Write row ${o.ask.row + 1} again, differently, so it fits between the others, which stay as they are. Answer with that one row in rows, and more empty.`
      : 'more' in o.ask
        ? 'Propose 2 more rows the list leaves out, each could join it; repeat none of the rows there. Answer with them in more, and rows empty.'
        : 'Write the list again, differently: 3 to 5 rows in rows. In more, up to 2 rows the new list leaves out that could join it.'
  return propose(
    m,
    {
      name: 'rows',
      role: START_ROLE,
      parts: materialParts(o.material),
      prompt: [
        o.context ? `What is settled so far:\n${o.context}` : '',
        `The question: ${q.question}${q.why ? ` (${q.why})` : ''}`,
        numbered ? `The rows there now:\n${numbered}` : '',
        o.aside?.length
          ? `Rows the writer set aside, not to bring back:\n${o.aside.map((r) => `- ${r}`).join('\n')}`
          : '',
        steer(o.note),
        `${which} Write in ${o.language}, every row in the same form as the rows there. ${ROW_RULE}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: {
        type: 'object',
        properties: {
          rows: ROWS_SCHEMA,
          more: ROWS_SCHEMA,
        },
        required: ['rows', 'more'],
        additionalProperties: false,
      },
      read: (v) => {
        const x = (v ?? {}) as Record<string, unknown>
        const rows = rowsOf(x.rows, 'row' in o.ask ? 1 : 12, o.language)
        const known = new Set([...o.rows, ...rows].map((r) => r.toLowerCase()))
        const more = rowsOf(x.more, 2, o.language).filter((r) => !known.has(r.toLowerCase()))
        if ('more' in o.ask) return more.length ? { rows: [], more } : null
        return rows.length ? { rows, more } : null
      },
      maxTokens: 1500,
      temperature: 0.9,
    },
    signal,
  )
}

/** The first step's words, in the app's language. */
export interface BookStepLabels {
  title: string
  description: string
  kind: string
  fiction: string
  nonFiction: string
  length: string
  unit: string
  /** What Shiro took from the writer, before the description. */
  found: (items: string[]) => string
  /** The template question and its "none" choice, when templates are offered. */
  template?: string
  noTemplate?: string
}

/**
 * The first step, the app's own (docs/start-with-ai, "The steps Shiro writes"): what kind of book
 * Reading found and how long, to correct, and what it took from the writer. Changing the kind
 * writes the steps after it again.
 */
export function bookStep(
  r: Reading,
  words: number,
  l: BookStepLabels,
  templates: { id: string; label: string }[] = [],
): StartSteps {
  // The template it is built on (docs/start-with-ai, "The book"): Shiro's pick ticked, the others
  // that fit beside it, and none.
  const built: SetupQuestion[] =
    templates.length && l.template
      ? [
          {
            id: 'template',
            question: l.template,
            type: 'choice',
            step: 'book',
            into: 'template',
            choices: [...templates, { id: 'none', label: l.noTemplate ?? 'None' }],
            default: r.template && templates.some((t) => t.id === r.template) ? r.template : 'none',
          },
        ]
      : []
  return {
    steps: [
      {
        id: 'book',
        title: l.title,
        description: r.found.length ? `${l.found(r.found)} ${l.description}` : l.description,
      },
    ],
    ask: [
      {
        id: 'kind',
        question: l.kind,
        type: 'choice',
        step: 'book',
        into: 'kind',
        choices: [
          { id: 'fiction', label: l.fiction },
          { id: 'non-fiction', label: l.nonFiction },
        ],
        default: r.fiction ? 'fiction' : 'non-fiction',
      },
      ...built,
      {
        id: 'words',
        question: l.length,
        type: 'number',
        step: 'book',
        into: 'words',
        choices: [],
        default: String(words),
        unit: l.unit,
        min: WORDS_MIN,
        max: WORDS_MAX,
        by: 5000,
      },
    ],
  }
}
