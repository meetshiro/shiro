import { boardGaps, fieldsOf, sceneInfo, type Gap } from '@shiro/core'
import { complete } from '../types'
import { isHidden, outline, type Book } from './book'
import type { ModelHandle } from './harness'

/**
 * Suggested scenes on the Board (docs/board, "Gaps"): the scenes the outline seems to be missing,
 * each placed after a scene, from the book's outline and the gaps the Board found. Nothing is
 * written: each suggestion waits as a dashed card until the writer adds it or lets it go. Scenes
 * hidden from Shiro are left out of what the model reads, and are never a place to suggest one.
 */

export interface SuggestedScene {
  /** The scene it goes after. */
  after: string
  title: string
  synopsis: string
  /** Why the book wants it, in a sentence. */
  why: string
}

export const SUGGESTIONS_SCHEMA = {
  type: 'object',
  properties: {
    scenes: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          after: { type: 'integer', description: 'The number of the scene it comes after.' },
          title: { type: 'string' },
          synopsis: { type: 'string' },
          why: { type: 'string' },
        },
        required: ['after', 'title', 'synopsis', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['scenes'],
  additionalProperties: false,
} as const

/** At most this many suggestions at once, and this many scenes of outline read. */
export const MAX_SUGGESTIONS = 3
const MAX_ROWS = 200
const TITLE_MAX = 80
const SYNOPSIS_MAX = 400
const WHY_MAX = 200

const LANGUAGES = {
  en: 'English',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  hi: 'Hindi',
  ja: 'Japanese',
} as const

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const clean = (x: unknown) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '')

/** A gap as the model reads it, with scene numbers for the scenes it covers. */
function gapLine(g: Gap, num: (id: string) => number): string {
  const span = `scenes ${num(g.scenes[0]!)} to ${num(g.scenes[g.scenes.length - 1]!)}`
  switch (g.kind) {
    case 'away':
      return `${g.who} is in none of ${span}.`
    case 'pov':
      return `None of ${span} is told from ${g.who}'s point of view.`
    case 'flat':
      return `Tension stays low across ${span}.`
    case 'still':
      return `Nothing turns across ${span}: the value at stake ends where it started.`
  }
}

/** What the model reads: the outline (visible scenes only) and the gaps found in it. */
export function suggestionsContext(b: Book, min = 2): { text: string; ids: string[] } | null {
  const rows = outline(b).filter((r) => !r.hidden)
  if (rows.length < min) return null
  const shown = rows.slice(0, MAX_ROWS)
  const ids = shown.map((r) => r.id)
  const num = (id: string) => ids.indexOf(id) + 1
  const visible = b.vault.scenes().filter((s) => !isHidden(b, s.id))
  const gaps = boardGaps(visible, fieldsOf(b.vault)).filter((g) =>
    g.scenes.every((id) => ids.includes(id)),
  )
  const lines = shown.map((r, i) => {
    const info = sceneInfo(b.vault.node(r.id)!)
    const bits = [
      r.chapter && `chapter "${r.chapter}"`,
      r.pov && `POV ${r.pov}`,
      info.cast.length && `with ${info.cast.join(', ')}`,
      ...r.fields,
    ].filter(Boolean)
    return `${i + 1}. ${r.title}${bits.length ? ` (${bits.join('; ')})` : ''}${
      r.synopsis ? `: ${cut(r.synopsis.replace(/\s+/g, ' '), 300)}` : ''
    }`
  })
  return {
    ids,
    text: [
      `Book: ${b.vault.project.title}`,
      `Its outline, ${rows.length} scenes in reading order:`,
      lines.join('\n'),
      gaps.length
        ? `What the Board noticed:\n${gaps.map((g) => `- ${gapLine(g, num)}`).join('\n')}`
        : 'The Board noticed no gap.',
    ].join('\n\n'),
  }
}

/** Keeps suggestions that name a scene of the outline, short and distinct. */
export function checkSuggestions(raw: unknown, ids: string[]): SuggestedScene[] {
  const list =
    raw && typeof raw === 'object' && Array.isArray((raw as { scenes?: unknown }).scenes)
      ? (raw as { scenes: unknown[] }).scenes
      : []
  const out: SuggestedScene[] = []
  const seen = new Set<string>()
  for (const x of list) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const n = typeof o.after === 'number' ? o.after : Number.parseInt(String(o.after), 10)
    const after = Number.isInteger(n) ? ids[n - 1] : undefined
    const title = cut(
      clean(o.title)
        .replace(/^["“«]+|["”»]+$/g, '')
        .replace(/^「([^「」]*)」$/, '$1'),
      TITLE_MAX,
    )
    if (!after || !title || seen.has(title.toLowerCase())) continue
    seen.add(title.toLowerCase())
    out.push({
      after,
      title,
      synopsis: cut(clean(o.synopsis), SYNOPSIS_MAX),
      why: cut(clean(o.why), WHY_MAX),
    })
    if (out.length === MAX_SUGGESTIONS) break
  }
  return out
}

/**
 * Up to three scenes the outline seems to miss, or none when there is too little to read. Throws
 * when the reply is not JSON.
 */
export async function suggestScenes(
  m: ModelHandle,
  b: Book,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  signal?: AbortSignal,
  opts: { chapter?: string } = {},
): Promise<SuggestedScene[]> {
  const ctx = suggestionsContext(b, opts.chapter ? 1 : 2)
  if (!ctx) return []
  // What happens next in one chapter (docs/board, "Nudges"): scenes after its last one.
  const inChapter = opts.chapter ? chapterScenes(b, opts.chapter, ctx.ids) : null
  if (opts.chapter && !inChapter?.length) return []
  const chapterTitle = opts.chapter ? (b.vault.node(opts.chapter)?.title ?? '') : ''
  const ask = inChapter
    ? `Suggest up to ${MAX_SUGGESTIONS} scenes for what happens next in the chapter "${chapterTitle}" (scenes ${ctx.ids.indexOf(inChapter[0]!) + 1} to ${ctx.ids.indexOf(inChapter[inChapter.length - 1]!) + 1}), in order, carrying on from its last scene toward where the book is going. The first goes after scene ${ctx.ids.indexOf(inChapter[inChapter.length - 1]!) + 1}; each next one goes after that same scene number too. Give each a short title, a synopsis of two sentences at most in the outline's own manner, and one sentence on why it comes next. Write them in ${LANGUAGES[language]}. Suggest, never write the scene itself.`
    : `Suggest up to ${MAX_SUGGESTIONS} scenes this outline seems to be missing: a bridge where the story jumps, a scene that brings back someone who is away too long, a turn where too many scenes in a row change nothing. Start from what the Board noticed when it noticed something. Each goes after one scene of the outline, by its number. Give each a short title, a synopsis of two sentences at most in the outline's own manner, and one sentence on why the book needs it. Write them in ${LANGUAGES[language]}. Suggest, never write the scene itself.`
  const prompt = [
    ctx.text,
    ask,
    'Answer with JSON only: {"scenes": [{"after": 3, "title": "…", "synopsis": "…", "why": "…"}]}.',
  ].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [
        {
          text: "You are a story editor reading a novelist's outline. You point out the scenes it is missing, briefly. Answer with JSON only.",
        },
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.7,
      maxTokens: 900,
      effort: 'low',
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'suggested_scenes',
              schema: SUGGESTIONS_SCHEMA as unknown as Record<string, unknown>,
            },
          }
        : {}),
    },
    signal,
  )
  const text = res.text.replace(/^[^[{]*/, '').replace(/[^\]}]*$/, '')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error(`Suggested scenes: the reply is not JSON (${res.text.length} characters)`)
  }
  const got = checkSuggestions(raw, ctx.ids)
  if (!inChapter) return got
  // Next in the chapter: each goes after its last scene, in the order they came.
  const last = inChapter[inChapter.length - 1]!
  return got.filter((s) => inChapter.includes(s.after)).map((s) => ({ ...s, after: last }))
}

/** The chapter's scenes the model reads, in reading order. */
function chapterScenes(b: Book, chapter: string, ids: string[]): string[] {
  return ids.filter((id) => b.vault.chapterOf(id)?.id === chapter)
}
