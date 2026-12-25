import {
  activePass,
  bookProgress,
  passProgress,
  sceneInfo,
  scenePass,
  typeOf,
  type BinderNode,
} from '@shiro/core'
import { complete } from '../types'
import { isHidden, type Book } from './book'
import type { ModelHandle } from './harness'
import { STARTER_MAX } from './starters'

/**
 * The new chat's opening (docs/new-chat): each time a project opens, the Opening a project model
 * reads a summary of the book (its outline and where the writer is, never the text) and answers
 * with the phase, a one-line headline and three or four things to ask Shiro. Code checks the
 * answer: a suggestion about anything the summary does not name is dropped.
 */

export type Phase = 'empty' | 'outlining' | 'drafting' | 'revising'
export const PHASES: readonly Phase[] = ['empty', 'outlining', 'drafting', 'revising']

export interface OpeningScene {
  id: string
  chapter: string | null
  title: string
  words: number
  aim: number | null
  status: string | null
  synopsis: string
  /** The scene's step in the active pass, when one is active. */
  pass?: 'todo' | 'doing' | 'done' | 'skip'
}

export interface OpeningSummary {
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  book: {
    title: string
    kind: string
    words: number
    target: number | null
    today: { goal: number; written: number } | null
    /** The writer's run in their rhythm (docs/goals): days in a row, or held weeks in a row. */
    run: { n: number; unit: 'days' | 'weeks' }
    /** The last day before today with words written: its date (YYYY-MM-DD) and words. */
    lastSession: { day: string; words: number } | null
    pass: { id: string; name: string; done: number; of: number } | null
    /** The scene opened last, by id. */
    lastScene: string | null
  }
  scenes: OpeningScene[]
}

/** What the app knows beyond the vault: today's words, the run, the scene opened last. */
export interface OpeningState {
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  today?: { goal: number; written: number }
  run?: { n: number; unit: 'days' | 'weeks' }
  lastSession?: { day: string; words: number } | null
  lastScene?: string | null
}

export interface OpeningSuggestion {
  text: string
  why: string
  /** What it is about: a scene id, `pass:<id>`, `goal` or `book`. */
  about: string
}

export interface Opening {
  phase: Phase
  headline: string
  suggestions: OpeningSuggestion[]
}

/** A synopsis is cut to this many characters. */
export const SYNOPSIS_CHARS = 300
/** Past this many scenes, those furthest from the last one opened keep their title and words. */
export const FULL_SCENES = 400
export const WHY_MAX = 60
export const HEADLINE_MAX = 60
/** The panel shows at most this many. */
export const OPENING_MAX = 4

const head = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

/** Each scene's chapter: the folder it sits in, by scene id. */
function chapters(root: BinderNode): Map<string, string> {
  const out = new Map<string, string>()
  const walk = (n: BinderNode, folder: string | null) => {
    for (const c of n.children) {
      if (c.kind === 'folder') walk(c, c.title)
      else if (folder) out.set(c.id, folder)
    }
  }
  walk(root, null)
  return out
}

/** The summary the model reads. No scene text, and nothing hidden from Shiro. */
export function openingSummary(b: Book, s: OpeningState): OpeningSummary {
  const v = b.vault
  const scenes = v.scenes().filter((n) => !isHidden(b, n.id))
  const progress = bookProgress(v, b.structures?.book ?? null)
  const pass = activePass(v.project)
  const inChapter = chapters(v.manuscript)
  const last = s.lastScene && scenes.some((n) => n.id === s.lastScene) ? s.lastScene : null
  const at = last ? scenes.findIndex((n) => n.id === last) : 0
  // The scenes nearest the one opened last are read whole; the others keep their title and words.
  const near = new Set(
    scenes
      .map((n, i) => ({ id: n.id, d: Math.abs(i - at) }))
      .sort((a, z) => a.d - z.d)
      .slice(0, FULL_SCENES)
      .map((x) => x.id),
  )
  const out: OpeningScene[] = scenes.map((n) => {
    const info = sceneInfo(n)
    const whole = near.has(n.id)
    return {
      id: n.id,
      chapter: inChapter.get(n.id) ?? null,
      title: n.title,
      words: n.words,
      aim: progress.aims[n.id] ?? null,
      status: whole ? info.status : null,
      synopsis: whole ? head(info.synopsis.trim().replace(/\s+/g, ' '), SYNOPSIS_CHARS) : '',
      ...(pass && whole ? { pass: scenePass(n, pass.id).step } : {}),
    }
  })
  const pp = pass ? passProgress(v, pass) : null
  return {
    language: s.language,
    book: {
      title: v.project.title,
      kind: typeOf(v.project),
      words: scenes.reduce((a, n) => a + n.words, 0),
      target: progress.target,
      today: s.today && s.today.goal > 0 ? s.today : null,
      run: s.run ?? { n: 0, unit: 'days' },
      lastSession: s.lastSession ?? null,
      pass:
        pass && pp
          ? { id: `pass:${pass.id}`, name: pass.name, done: pp.done + pp.skip, of: pp.total }
          : null,
      lastScene: last,
    },
    scenes: out,
  }
}

/** The phase the summary points to, given to the model as a hint and kept when it answers badly. */
export function phaseHint(s: OpeningSummary): Phase {
  const sc = s.scenes
  if (!sc.length || sc.every((n) => !n.words && !n.synopsis)) return 'empty'
  if (s.book.pass) return 'revising'
  const prose = sc.filter((n) => n.words > 0).length
  const outlined = sc.filter((n) => n.synopsis).length
  if (outlined > sc.length / 2 && prose < sc.length * 0.3) return 'outlining'
  return 'drafting'
}

/** The ids a suggestion may be about. */
export function openingIds(s: OpeningSummary): Set<string> {
  const ids = new Set<string>(['book', ...s.scenes.map((n) => n.id)])
  if (s.book.pass) ids.add(s.book.pass.id)
  if (s.book.today) ids.add('goal')
  return ids
}

const clean = (x: unknown) =>
  typeof x === 'string'
    ? x
        .replace(/\s+/g, ' ')
        // List marks and quotes go; a number that starts the line ("640 words") stays.
        .replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, '')
        .replace(/^["“«\s]+|["”»\s]+$/g, '')
        .replace(/^「([^「」]*)」$/, '$1')
        .trim()
    : ''

/** Keeps a valid phase, a one-line headline and short, distinct suggestions about known things. */
export function checkOpening(raw: unknown, s: OpeningSummary): Opening | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { phase?: unknown; headline?: unknown; suggestions?: unknown }
  const phase = PHASES.includes(r.phase as Phase) ? (r.phase as Phase) : phaseHint(s)
  const headline = clean(r.headline)
  if (!headline || headline.length > HEADLINE_MAX) return null
  const ids = openingIds(s)
  const seen = new Set<string>()
  const suggestions: OpeningSuggestion[] = []
  for (const x of Array.isArray(r.suggestions) ? r.suggestions : []) {
    if (!x || typeof x !== 'object') continue
    const o = x as { text?: unknown; why?: unknown; about?: unknown }
    const text = clean(o.text)
    const why = clean(o.why)
    const about = typeof o.about === 'string' ? o.about.trim() : ''
    if (!text || text.length > STARTER_MAX || !ids.has(about)) continue
    if (why.length > WHY_MAX) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    suggestions.push({ text, why, about })
    if (suggestions.length === OPENING_MAX) break
  }
  if (suggestions.length < 2) return null
  return { phase, headline, suggestions }
}

export const OPENING_SCHEMA = {
  type: 'object',
  properties: {
    phase: { type: 'string', enum: [...PHASES] },
    headline: { type: 'string' },
    suggestions: {
      type: 'array',
      maxItems: OPENING_MAX,
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          why: { type: 'string' },
          about: { type: 'string' },
        },
        required: ['text', 'why', 'about'],
        additionalProperties: false,
      },
    },
  },
  required: ['phase', 'headline', 'suggestions'],
  additionalProperties: false,
} as const

const LANGUAGES = {
  en: 'English',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  hi: 'Hindi',
  ja: 'Japanese',
} as const

/** The prompt, built from the summary alone. */
export function openingPrompt(s: OpeningSummary): string {
  const lang = LANGUAGES[s.language]
  return [
    'The writer just opened their book in Shiro, their writing app. Here is a summary of it: its outline and where they are, never its text.',
    JSON.stringify(s),
    `Hints for the phase: an active pass means revising; no scene with words or a synopsis means empty; most scenes with a synopsis but under about a third with words means outlining; otherwise drafting. The hint for this book is "${phaseHint(s)}". Weigh it, do not just copy it.`,
    `Write, in ${lang}:`,
    `- "headline": one short line (under ${HEADLINE_MAX} characters) on where the book stands today, as a friend who knows it would say it. No greeting, no question.`,
    `- "suggestions": three or four things the writer could send to Shiro now, each under ${STARTER_MAX} characters, as the writer would say them. Each is about one thing in the summary, named in "about" by its id: a scene id, the pass id, "goal" or "book". Name the scene, the character or the pass. Never a general question, never an offer to write the book for them.`,
    `- "why": for each, under ${WHY_MAX} characters, the fact from the summary it comes from (words, aim, status, synopsis, pass).`,
    '- "phase": empty, outlining, drafting or revising.',
    'Answer with JSON only: {"phase": "…", "headline": "…", "suggestions": [{"text": "…", "why": "…", "about": "…"}]}.',
  ].join('\n\n')
}

/** The opening, checked. Throws when the reply is unusable. */
export async function suggestOpening(
  m: ModelHandle,
  s: OpeningSummary,
  signal?: AbortSignal,
): Promise<Opening> {
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [
        {
          text: 'You help a fiction or non-fiction writer pick up their book where they are. Answer with JSON only.',
        },
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text: openingPrompt(s) }] }],
      temperature: 0.7,
      maxTokens: 500,
      effort: 'low',
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'opening',
              schema: OPENING_SCHEMA as unknown as Record<string, unknown>,
            },
          }
        : {}),
    },
    signal,
  )
  const text = res.text.replace(/^[^{]*/, '').replace(/[^}]*$/, '')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error(`Opening: the reply is not JSON (${res.text.length} characters)`)
  }
  const o = checkOpening(raw, s)
  if (!o) throw new Error('Opening: the reply has no usable headline or fewer than two suggestions')
  return o
}

/** A short, stable hash of the summary: the same summary reuses the saved opening. */
export function openingHash(s: OpeningSummary): string {
  const str = JSON.stringify(s)
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}
