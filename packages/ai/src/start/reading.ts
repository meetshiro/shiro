import {
  builtinStructures,
  builtinTemplates,
  GENRES,
  isBookTemplate,
  type BookTemplate,
} from '@shiro/core'
import type { ModelHandle } from '../agent/harness'
import { readOutline, type OutlineIdea } from '../agent/ideas'
import { answerText, propose } from '../agent/propose'
import { jsonBefore } from '../agent/structured'
import type { Part } from '../types'

/**
 * Start with AI (docs/start-with-ai): what the writer gave, as Shiro reads it. `text` is the
 * braindump, `parts` the files as the model can read them (`attachmentParts`).
 */
export interface Material {
  text: string
  parts: Part[]
  /** The book's title (and subtitle) as the writer named it; left out while it is untitled. */
  title?: string
  subtitle?: string
}

/** A title the app gave, not the writer: it says nothing about the book. */
const UNNAMED =
  /^(untitled|sans titre|ohne titel|sin t[ií]tulo|new book|nouveau livre|my book|mon livre)$/i

/**
 * What the writer gave, as the start prompts open with it: the book's title first, since a title
 * often names the subject ("The Art of Meditation" teaches meditation), then their words, cut to
 * `max` characters. Empty when there is neither.
 */
export function materialText(m: Material, max: number, lead: string): string {
  const title = m.title?.trim()
  const named = title && !UNNAMED.test(title)
  const sub = m.subtitle?.trim()
  const text = m.text.trim()
  return [
    named
      ? `The book's title, as the writer named it: "${title}"${sub ? `, subtitle "${sub}"` : ''}. Take from it what it plainly says (the subject, the setting, the promise to the reader) as settled by the writer: never ask what the title already answers.`
      : '',
    text ? `${lead}\n"""\n${text.slice(0, max)}\n"""` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Whether there is anything to read: words, files or a title. */
export const hasMaterial = (m: Material) =>
  !!m.text.trim() || !!m.parts.length || !!materialText(m, 1, '')

/**
 * Who Shiro is in every call of the setting up: one line, the same for Reading, the steps, an
 * answer asked again, the styles and the Notebook's entries, so the material after it is a prefix
 * they share and a provider that caches reads it from the cache (docs/start-with-ai, "Reading").
 * What each call is for comes after the material, in its task.
 */
export const START_ROLE = 'You are a story editor setting up a new book with its writer.'

/**
 * What the writer gave, as every call of the setting up opens with it: the book's title and the
 * writer's notes in one block, then the files, the last part marked as the end of the prefix the
 * calls share. The notes come as `prepareMaterial` left them, cut where the budget ends.
 */
export function materialParts(m: Material): Part[] {
  const head =
    materialText(m, Infinity, 'What the writer says about the book, in their words:') ||
    (m.parts.length ? '' : 'The writer gave nothing yet.')
  const out: Part[] = [
    ...(head ? [{ type: 'text' as const, text: head }] : []),
    ...(m.parts.length && !m.text.trim()
      ? [
          {
            type: 'text' as const,
            text: 'The writer gave no notes of their own, only these files:',
          },
        ]
      : []),
    ...m.parts,
  ]
  const last = out[out.length - 1]
  // A copy: the files' parts are kept between calls, and the mark is this call's.
  if (last && (last.type === 'text' || last.type === 'image' || last.type === 'file'))
    out[out.length - 1] = { ...last, breakpoint: true }
  return out
}

/** The tokens a text takes, counted high, as the budget does (`materialBudget`). */
const tokens = (text: string) => Math.ceil(text.length / 3.5)

/**
 * What the calls of the setting up send besides the material, in tokens, at most (the steps'
 * answer, the longest; Reading's catalogue and rules; a model without native JSON gets the schema
 * in its prompt): taken off the window before the material shares the rest. One figure for every
 * call, so each sends the same material and they share it as a prefix.
 */
export function startReserve(c: Catalogue, window: number): number {
  return (
    tokens(catalogueText(c, window)) +
    tokens(RULES.join('\n')) +
    // The steps' rules, the style's, the schema a small model reads in its prompt, the answer.
    3_500 +
    Math.min(STEPS_ANSWER, Math.floor(window * 0.4))
  )
}
/** The longest answer a call of the setting up asks for: the steps with their styles. */
const STEPS_ANSWER = 7_500

/** A book template as Reading weighs it: what it is for, and the choices the material may settle. */
export interface TemplateDigest {
  id: string
  name: string
  description: string
  genre?: string
  fiction: boolean
  /** Its choice questions: id, the question, and its choices by id. */
  choices: { id: string; question: string; choices: { id: string; label: string }[] }[]
}

/** What Reading may pick from: the genres, the book templates, the structures. */
export interface Catalogue {
  genres: { id: string; fiction: boolean }[]
  templates: TemplateDigest[]
  structures: { id: string; name: string }[]
}

/** What the material settles and what it leaves open, and the plan for the rest. */
export interface Reading {
  fiction: boolean
  genre: string | null
  /** The template that fills what the material leaves open; null when it needs none. */
  template: string | null
  /** A structure the writer named. */
  structure: string | null
  /** A length the material gives, in words. */
  words: number | null
  /** What the material settles, in short phrases, for the Reading screen. */
  found: string[]
  /** What Shiro fills in. */
  missing: string[]
  /** Template choice questions the material settles: question id to choice id. */
  answers: Record<string, string>
  /** The writer's own chapters, when the material holds a plan. */
  plan: OutlineIdea | null
}

/** A template's digest for Reading. */
export function templateDigest(t: BookTemplate): TemplateDigest {
  return {
    id: t.id,
    name: t.name,
    description: t.description ?? '',
    ...(t.genre ? { genre: t.genre } : {}),
    fiction: t.fiction,
    choices: t.ask
      .filter((q) => q.type === 'choice' && q.choices.length > 1)
      .map((q) => ({
        id: q.id,
        question: q.question,
        choices: q.choices.map((c) => ({ id: c.id, label: c.label })),
      })),
  }
}

/** Everything Reading may pick from, in a language: Shiro's book templates of a whole book. */
export function startCatalogue(lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): Catalogue {
  const templates = (builtinTemplates(lang).filter(isBookTemplate) as BookTemplate[]).filter(
    (t) => t.shape === 'book',
  )
  return {
    genres: GENRES.map((g) => ({ id: g.id, fiction: g.fiction })),
    templates: templates.map(templateDigest),
    structures: builtinStructures(lang)
      .filter((s) => s.kind === 'book')
      .map((s) => ({ id: s.id, name: s.name })),
  }
}

const RULES = [
  'Read what the writer gave: their words and every file.',
  'fiction: whether the book is fiction.',
  'genre: the genre it clearly is, from the list; "" when none fits or it is not clear.',
  'template: the book template that would fill best what the material leaves open, from the list; "" when nothing fits, or when the material already settles the characters, the story and the plan of chapters.',
  'structure: a structure the writer names or clearly follows, from the list; "" otherwise.',
  'words: the length the material gives, in words (a number of pages times 250); 0 when it gives none.',
  'found: what the material settles, three to six short phrases in the writer\'s language ("Maëlle, Yann and Gwen", "How it ends", "Quiet and eerie"). Use the writer\'s names. The title counts as material: a subject or place it names is settled ("Meditation").',
  'missing: what it leaves open that the book needs, two to five short phrases ("What the island does", "The middle of the story", "The length").',
  'answers: for the chosen template, each choice question the material clearly settles, with the id of the choice; leave out the others.',
  "plan: the writer's own chapters with their scenes, only when the material holds a plan of chapters or scenes, as they wrote it; an empty list otherwise. Never invent a plan.",
]

function readingSchema(c: Catalogue): Record<string, unknown> {
  const ids = (l: { id: string }[]) => ['', ...l.map((x) => x.id)]
  return {
    type: 'object',
    properties: {
      fiction: { type: 'boolean' },
      genre: { type: 'string', enum: ids(c.genres) },
      template: { type: 'string', enum: ids(c.templates) },
      structure: { type: 'string', enum: ids(c.structures) },
      words: { type: 'integer' },
      found: { type: 'array', items: { type: 'string' } },
      missing: { type: 'array', items: { type: 'string' } },
      answers: {
        type: 'array',
        items: {
          type: 'object',
          properties: { question: { type: 'string' }, choice: { type: 'string' } },
          required: ['question', 'choice'],
          additionalProperties: false,
        },
      },
      plan: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: { title: { type: 'string' }, synopsis: { type: 'string' } },
                required: ['title', 'synopsis'],
                additionalProperties: false,
              },
            },
          },
          required: ['title', 'scenes'],
          additionalProperties: false,
        },
      },
    },
    required: [
      'fiction',
      'genre',
      'template',
      'structure',
      'words',
      'found',
      'missing',
      'answers',
      'plan',
    ],
    additionalProperties: false,
  }
}

const phrases = (v: unknown, max: number) =>
  (Array.isArray(v) ? v : [])
    .map((x) => answerText(x, { max: 120 }))
    .filter(Boolean)
    .slice(0, max)

/** The lengths a book may have, in words, as the first step's field takes them. */
export const WORDS_MIN = 1_000
export const WORDS_MAX = 400_000

/** What is usable in a reading: known ids only, choices that exist, something found. */
export function readReading(v: unknown, c: Catalogue): Reading | null {
  const o = (v ?? {}) as Record<string, unknown>
  const pick = (x: unknown, of: { id: string }[]) =>
    typeof x === 'string' && of.some((y) => y.id === x) ? x : null
  const found = phrases(o.found, 8)
  if (!found.length) return null
  const fiction = o.fiction !== false
  // A genre or a template of the other kind is not this book's: the first step offers the kind's
  // templates alone, and Make would build the book on one it never showed.
  const genre = pick(
    o.genre,
    c.genres.filter((g) => g.fiction === fiction),
  )
  const template = pick(
    o.template,
    c.templates.filter((t) => t.fiction === fiction),
  )
  const digest = c.templates.find((t) => t.id === template)
  const answers: Record<string, string> = {}
  for (const a of Array.isArray(o.answers) ? o.answers : []) {
    const x = (a ?? {}) as Record<string, unknown>
    const q = digest?.choices.find((q) => q.id === x.question)
    if (q && q.choices.some((ch) => ch.id === x.choice)) answers[q.id] = x.choice as string
  }
  // Within the lengths the first step offers: a length past them went on to the steps' prompt,
  // the length field and the book's target as it came (5,000,000,000 words).
  const words =
    typeof o.words === 'number' && o.words > 0
      ? Math.min(WORDS_MAX, Math.max(WORDS_MIN, Math.round(o.words)))
      : null
  return {
    fiction,
    genre,
    template,
    structure: pick(o.structure, c.structures),
    words,
    found,
    missing: phrases(o.missing, 6),
    answers,
    plan: readOutline({ chapters: o.plan }, 1),
  }
}

/** Below this window, the catalogue lists the templates without their descriptions and choices. */
const SMALL_WINDOW = 32_000

/**
 * The catalogue as the prompt lists it. A small model's window would go to it whole (some 4,000
 * tokens), so there it names the templates alone.
 */
function catalogueText(c: Catalogue, window = Infinity): string {
  if (window < SMALL_WINDOW)
    return `Genres: ${c.genres.map((g) => `${g.id}${g.fiction ? '' : ' (non-fiction)'}`).join(', ')}.\n\nBook templates: ${c.templates.map((t) => `${t.id}${t.fiction ? '' : ' (non-fiction)'}`).join(', ')}.\n\nStructures: ${c.structures.map((s) => s.id).join(', ')}.`
  const templates = c.templates
    .map(
      (t) =>
        `- ${t.id}${t.genre ? ` (genre ${t.genre})` : ''}${t.fiction ? '' : ', non-fiction'}: ${t.name}. ${t.description}${t.choices.length ? `\n  choices: ${t.choices.map((q) => `${q.id} "${q.question}" [${q.choices.map((ch) => `${ch.id}: ${ch.label}`).join('; ')}]`).join(' / ')}` : ''}`,
    )
    .join('\n')
  return `Genres: ${c.genres.map((g) => `${g.id}${g.fiction ? '' : ' (non-fiction)'}`).join(', ')}.\n\nBook templates:\n${templates}\n\nStructures: ${c.structures.map((s) => `${s.id} (${s.name})`).join(', ')}.`
}

/**
 * Reads what the writer gave once (docs/start-with-ai, "Reading"): what it settles, what is
 * missing, which template fills the rest, and the writer's own plan if there is one.
 */
export async function readMaterial(
  m: ModelHandle,
  material: Material,
  catalogue: Catalogue,
  language: string,
  signal?: AbortSignal,
  /** The reply as it streams, to show what Reading finds as it comes. */
  onRaw?: (raw: string) => void,
): Promise<Reading | null> {
  if (!hasMaterial(material)) return null
  return propose(
    m,
    {
      name: 'reading',
      role: START_ROLE,
      parts: materialParts(material),
      prompt: [
        'First, read everything above, before you plan the book with the writer.',
        catalogueText(catalogue, m.profile.context),
        `Answer in ${language} for found and missing.`,
        RULES.join('\n'),
      ].join('\n\n'),
      schema: readingSchema(catalogue),
      read: (v) => readReading(v, catalogue),
      // Cut at its limit (a local model, notes with a long plan to copy back): all but the plan,
      // the last field, which a cut plan would give as less than the writer wrote.
      salvage: (raw) => {
        const v = jsonBefore(raw, 'plan')
        return v ? readReading({ ...v, plan: [] }, catalogue) : null
      },
      maxTokens: 4000,
      temperature: 0.2,
      effort: 'medium',
      ...(onRaw ? { onRaw } : {}),
    },
    signal,
  )
}
