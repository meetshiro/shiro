import type { SetupQuestion, TemplateChoice, TemplateStep } from '@shiro/core'
import type { ModelHandle } from '../agent/harness'
import { answerText, propose } from '../agent/propose'
import { materialParts, START_ROLE, type Material, type Reading } from './reading'

/**
 * How the book reads (docs/start-with-ai, "How it reads"): the app's last step of Questions, one
 * question whose answer turns on a skill when the book is made, so the outline, the beats and the
 * draft all follow it. Shiro writes two styles for the book in the same call as the steps, and the
 * book's first lines in each style the writer could pick, so they choose by reading.
 */

/** A style Shiro wrote for this book. */
export interface WrittenStyle {
  /** `style-<words>`: the same name written again keeps its id, and the writer's pick with it. */
  id: string
  name: string
  /** What makes it, in a few words ("Short sentences, a friend who has done it"). */
  line: string
  /** The rules another writer could follow: what the project's style skill holds. */
  rules: string
  /** The book's first lines in it. */
  sample: string
}

/** What Shiro gave for the style question, kept with the steps it wrote. */
export interface StyleOffer {
  written: WrittenStyle[]
  /** The first lines in each style it was shown (`own`, `pages`, `skill:<name>`), by id. */
  samples: Record<string, string>
  /** Its pick: a choice's id. */
  pick: string
  /** Whether the material holds the writer's own prose (a scene, a chapter), not only notes. */
  prose: boolean
}

/** A style skill the question offers, as the steps call sees it. */
export interface OfferedStyle {
  name: string
  title: string
  /** Its rules in short. */
  short: string
}

/** The step's id, its question's, and where its answer goes. */
export const STYLE_STEP = 'style'
/** Shiro's own: no style skill, the draft finds the voice in its first chapter. */
export const STYLE_OWN = 'own'
/** The writer's pages given to With AI: a voice learned from them when the book is made. */
export const STYLE_PAGES = 'pages'
/** A style the writer describes in their words, in the answer `style-own`. */
export const STYLE_DESCRIBE = 'describe'
/** The answer holding a described style's words. */
export const STYLE_OWN_ANSWER = 'style-own'
export const STYLE_WRITTEN_MAX = 2
const SAMPLE_MAX = 260
const RULES_MAX = 1200
/**
 * A text cut to `max` characters at the end of its last whole sentence, else at a word with an
 * ellipsis: a style a little long is trimmed, never dropped.
 */
export function trimToSentence(s: string, max: number): string {
  if (s.length <= max) return s
  const head = s.slice(0, max)
  const end = Math.max(
    ...['. ', '! ', '? ', '… ', '.\n', '!\n', '?\n', '。', '！', '？'].map((x) =>
      head.lastIndexOf(x),
    ),
  )
  if (end > max / 3) return head.slice(0, end + 1).trim()
  const word = head.lastIndexOf(' ', max - 1)
  return `${head.slice(0, word > max / 3 ? word : max - 1).trimEnd()}…`
}
/** A sample as written: one line, its full stop kept. */
const sampleText = (x: unknown) =>
  trimToSentence(answerText(x, { lines: true }).replace(/\s+/g, ' '), SAMPLE_MAX)

/** A style skill's choice id. */
export const styleSkillId = (name: string) => `skill:${name}`
/** The skill a choice copies into the project, by its id; null for the others. */
export const styleSkillOf = (id: string) => (id.startsWith('skill:') ? id.slice(6) : null)

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'style'

const WRITTEN_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      line: { type: 'string' },
      rules: { type: 'string' },
      sample: { type: 'string' },
    },
    required: ['name', 'line', 'rules', 'sample'],
    additionalProperties: false,
  },
} as const

/** The ids a style sample may be for: Shiro's own, the writer's pages, each offered skill. */
const sampleIds = (offered: OfferedStyle[]) => [
  STYLE_OWN,
  STYLE_PAGES,
  ...offered.map((s) => styleSkillId(s.name)),
]

/** What the steps call adds to its schema for the style question. */
export function styleSchema(offered: OfferedStyle[]): Record<string, unknown> {
  return {
    styles: WRITTEN_SCHEMA,
    samples: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', enum: sampleIds(offered) },
          sample: { type: 'string' },
        },
        required: ['id', 'sample'],
        additionalProperties: false,
      },
    },
    style: {
      type: 'string',
      enum: [
        ...Array.from({ length: STYLE_WRITTEN_MAX }, (_, i) => `written-${i + 1}`),
        ...sampleIds(offered),
      ],
    },
    prose: { type: 'boolean' },
  }
}
export const STYLE_SCHEMA_KEYS = ['styles', 'samples', 'style', 'prose'] as const

const STYLE_RULES = (offered: OfferedStyle[]) =>
  [
    'Rules for each style: 4 to 6 concrete rules another writer could follow (person and tense, sentence length, register, kind of detail, dialogue or examples), one paragraph, imperative ("Keep most sentences under 12 words.").',
    "A sample is the book's first one or two sentences as that style would write them, at most 30 words, about this book.",
    `samples: the same first sentences for ${[
      'own (as you would write them with no style asked: plain and clear)',
      "pages (as the writer's own pages read, only when prose is true)",
      ...offered.map((s) => `${styleSkillId(s.name)} (${s.title}: ${s.short.slice(0, 200)})`),
    ].join('; ')}.`,
  ].join(' ')

/** The steps prompt's lines on the style question. */
export function styleRules(offered: OfferedStyle[]): string {
  return [
    'The app also asks, on a last step of its own, how the book reads: never ask about style, tone, tense, person or voice in your steps.',
    'For that step, styles: two styles that would suit this book and differ clearly, each a name of 2 to 4 words ("Warm and plain"), a line of what makes it in at most 8 words ("Short sentences, a friend who has done it"), its rules and a sample.',
    STYLE_RULES(offered),
    "style: the one you would pick for this book (written-1, written-2, or an id above). prose: true only when the material holds at least a page of the writer's own prose (a scene, a chapter, an essay), not notes, a plan or a summary.",
  ].join('\n')
}

/** One written style as the model gave it; null when it is not usable. */
function readWritten(v: unknown, taken: Set<string>): WrittenStyle | null {
  const x = (v ?? {}) as Record<string, unknown>
  const name = answerText(x.name, { max: 40 })
  const line = answerText(x.line, { max: 90 })
  const rules = trimToSentence(answerText(x.rules, { lines: true }), RULES_MAX)
  const sample = sampleText(x.sample)
  if (!name || !rules || !sample) return null
  let id = `style-${slug(name)}`
  for (let i = 2; taken.has(id); i++) id = `style-${slug(name)}-${i}`
  taken.add(id)
  return { id, name, line, rules, sample }
}

/**
 * The styles Shiro wrote as the reply has them, in its order, null where one is not usable: a
 * pick of "the second" is read before any is left out.
 */
function readWrittenRaw(v: unknown, taken = new Set<string>()): (WrittenStyle | null)[] {
  return (Array.isArray(v) ? v : []).map((x) => readWritten(x, taken))
}
const usable = (l: (WrittenStyle | null)[]) =>
  l.filter((x): x is WrittenStyle => !!x).slice(0, STYLE_WRITTEN_MAX)

/** The styles Shiro wrote, at most two, each with an id no other choice has. */
export function readWrittenStyles(v: unknown, taken = new Set<string>()): WrittenStyle[] {
  return usable(readWrittenRaw(v, taken))
}

/** What is usable of the style fields of the steps call. */
export function readStyleOffer(v: unknown, offered: OfferedStyle[]): StyleOffer {
  const o = (v ?? {}) as Record<string, unknown>
  const raw = readWrittenRaw(o.styles)
  const written = usable(raw)
  const ids = new Set(sampleIds(offered))
  const samples: Record<string, string> = {}
  for (const s of Array.isArray(o.samples) ? o.samples : []) {
    const x = (s ?? {}) as Record<string, unknown>
    const id = typeof x.id === 'string' ? x.id : ''
    const sample = sampleText(x.sample)
    if (ids.has(id) && sample && !samples[id]) samples[id] = sample
  }
  const said = typeof o.style === 'string' ? o.style : ''
  const n = /^written-(\d)$/.exec(said)
  // The style the reply put n-th, found before any was left out; none when it was.
  const chosen = n ? raw[Number(n[1]) - 1]?.id : undefined
  const pick = n
    ? chosen && written.some((w) => w.id === chosen)
      ? chosen
      : ''
    : ids.has(said)
      ? said
      : ''
  return { written, samples, pick, prose: o.prose === true }
}

/** The step's words, in the app's language. */
export interface StyleStepLabels {
  title: string
  description: string
  question: string
  own: string
  ownLine: string
  pages: string
  pagesLine: string
  written: string
  library: string
  shiros: string
}

/**
 * The style step (docs/start-with-ai, "How it reads"): the writer's pages when they gave some prose,
 * Shiro's two styles, Shiro's own, then the style skills of the library and Shiro's in the book's
 * language. Shiro's pick is the default.
 */
export function styleStep(
  offer: StyleOffer | undefined,
  o: {
    labels: StyleStepLabels
    /** Style skills to offer: the library's (`account`) and Shiro's (`builtin`). */
    skills: (OfferedStyle & { where: 'account' | 'builtin' | 'plugin' })[]
    /** Whether the writer's pages are enough to learn a voice from. */
    pages: boolean
  },
): { steps: TemplateStep[]; ask: SetupQuestion[] } {
  const l = o.labels
  const s = offer?.samples ?? {}
  const sample = (id: string) => (s[id] ? { sample: s[id] } : {})
  const choices: TemplateChoice[] = [
    ...(o.pages && offer?.prose
      ? [
          {
            id: STYLE_PAGES,
            label: l.pages,
            description: l.pagesLine,
            ...sample(STYLE_PAGES),
          },
        ]
      : []),
    ...(offer?.written ?? []).map((w) => ({
      id: w.id,
      label: w.name,
      ...(w.line ? { description: w.line } : {}),
      sample: w.sample,
      source: l.written,
    })),
    { id: STYLE_OWN, label: l.own, description: l.ownLine, ...sample(STYLE_OWN) },
    ...o.skills.map((k) => ({
      id: styleSkillId(k.name),
      label: k.title,
      ...sample(styleSkillId(k.name)),
      source: k.where === 'account' ? l.library : l.shiros,
    })),
  ]
  const pick = offer?.pick && choices.some((c) => c.id === offer.pick) ? offer.pick : ''
  return {
    steps: [{ id: STYLE_STEP, title: l.title, description: l.description }],
    ask: [
      {
        id: STYLE_STEP,
        question: l.question,
        type: 'choice',
        step: STYLE_STEP,
        into: STYLE_STEP,
        choices,
        default: pick || choices[0]!.id,
      },
    ],
  }
}

/**
 * Two other styles for the book (Write two others): unlike the ones the writer saw, each with its
 * rules and the book's first lines in it.
 */
export async function proposeStyles(
  m: ModelHandle,
  o: {
    material: Material
    reading: Reading
    language: string
    /** The styles already shown, by name. */
    avoid: string[]
    /** What the writer said of the book on the steps (its logline), for the samples. */
    about?: string
  },
  signal?: AbortSignal,
): Promise<WrittenStyle[] | null> {
  return propose(
    m,
    {
      name: 'styles',
      role: START_ROLE,
      parts: materialParts(o.material),
      prompt: [
        'Now help the writer choose how their new book reads.',
        `A ${o.reading.fiction ? 'fiction' : 'non-fiction'} book${o.reading.genre ? ` (${o.reading.genre})` : ''}.`,
        o.about?.trim() ? `The book in a sentence: ${o.about.trim()}` : '',
        `Write two styles that would suit this book, each unlike these and unlike each other: ${o.avoid.join('; ') || 'none yet'}. Each a name of 2 to 4 words, a line of what makes it in at most 8 words, its rules and a sample.`,
        STYLE_RULES([]).split(' samples:')[0]!,
        `Write in ${o.language}.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: {
        type: 'object',
        properties: { styles: WRITTEN_SCHEMA },
        required: ['styles'],
        additionalProperties: false,
      },
      read: (v) => {
        const r = readWrittenStyles((v as Record<string, unknown> | null)?.styles)
        return r.length ? r : null
      },
      maxTokens: 1500,
      temperature: 0.8,
      effort: 'low',
    },
    signal,
  )
}
