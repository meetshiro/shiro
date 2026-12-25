import type { ModelHandle } from '../agent/harness'
import { complete, type ChatRequest, type Usage } from '../types'
import { GENRE_NAMES, criteriaFor, type ChapterBrief, type Criterion } from './genres'
import type { VoiceText } from './texts'

/**
 * The benchmark's judges. Each is a model from a family; a judge never scores its own family's
 * models when another judge can (the report drops those scores). Every comparison runs in both
 * orders, so a judge's taste for the first or the second text cancels out.
 */
export interface Judge {
  /** `provider:model`, as given on the command line. */
  id: string
  model: ModelHandle
  family: string
}

const FAMILIES: [RegExp, string][] = [
  [/claude|anthropic/, 'anthropic'],
  [/gpt|openai|\bo\d/, 'openai'],
  [/gemini|gemma|google/, 'google'],
  [/mistral|magistral|ministral|codestral/, 'mistral'],
  [/llama|meta-/, 'meta'],
  [/qwen|qwq/, 'qwen'],
  [/deepseek/, 'deepseek'],
  [/grok|x-ai|xai/, 'xai'],
  [/glm|zhipu|z-ai/, 'zhipu'],
  [/kimi|moonshot/, 'moonshot'],
]

/** Who made a model, from its id: a judge and a model of the same family do not meet. */
export function familyOf(provider: string, modelId: string): string {
  const id = modelId.toLowerCase()
  return FAMILIES.find(([re]) => re.test(id))?.[1] ?? provider
}

const LANGUAGE = { en: 'English', fr: 'French' }

/** The last JSON object in a reply, fenced or not. */
export function lastJson(text: string): Record<string, unknown> | null {
  const t = text.replace(/```(?:json)?/g, '')
  for (let end = t.lastIndexOf('}'); end >= 0; end = t.lastIndexOf('}', end - 1)) {
    let depth = 0
    for (let i = end; i >= 0; i--) {
      if (t[i] === '}') depth++
      else if (t[i] === '{' && --depth === 0) {
        try {
          const v: unknown = JSON.parse(t.slice(i, end + 1))
          if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
        } catch {
          /* an earlier brace may open it */
        }
      }
    }
  }
  return null
}

async function ask<T>(
  judge: Judge,
  system: string,
  prompt: string,
  read: (json: Record<string, unknown>) => T | null,
  signal?: AbortSignal,
): Promise<{ value: T | null; usage: Usage }> {
  const usage: Usage = { inputTokens: 0, outputTokens: 0 }
  let text = prompt
  for (let attempt = 0; attempt < 2; attempt++) {
    const req: ChatRequest = {
      model: judge.model.id,
      system: [{ text: system, stable: true }],
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      maxTokens: 4000,
    }
    const res = await complete(judge.model.adapter, req, signal)
    usage.inputTokens += res.usage.inputTokens
    usage.outputTokens += res.usage.outputTokens
    const json = lastJson(res.text)
    const value = json ? read(json) : null
    if (value) return { value, usage }
    text = `${prompt}\n\nYour last answer could not be read. Answer with the JSON object only, every key filled.`
  }
  return { value: null, usage }
}

const criteriaList = (cs: Criterion[]) =>
  cs.map((c) => `- ${c.key} (${c.name}): ${c.ask}`).join('\n')

function briefText(b: ChapterBrief): string {
  return [
    `Genre: ${GENRE_NAMES[b.genre]}. Language: ${LANGUAGE[b.lang]}. Target: about ${b.words} words.`,
    `Book: ${b.title}. Chapter: ${b.scene}.`,
    `Synopsis: ${b.synopsis}`,
    `Beats, in order:\n${b.beats.map((x, i) => `${i + 1}. ${x}`).join('\n')}`,
    `The writer's notes:\n${b.entries.map((e) => `- ${e.name} (${e.kind}): ${e.body}`).join('\n')}`,
  ].join('\n\n')
}

const EDITOR =
  'You are a demanding fiction editor who judges chapters for a writing benchmark. You judge only the text in front of you, in the language it is written in, against the brief. You are calibrated: 5 is competent work a genre publisher might accept after edits, 7 is strong, 9 and 10 are rare and reserved for work a reader would remember. Length alone earns nothing.'

export interface RubricScore {
  scores: Record<string, number>
  notes: string
}

/** One chapter scored on every criterion, 0 to 10. */
export async function judgeRubric(
  judge: Judge,
  brief: ChapterBrief,
  text: string,
  signal?: AbortSignal,
): Promise<{ value: RubricScore | null; usage: Usage }> {
  const cs = criteriaFor(brief.genre)
  const prompt = [
    `The brief the chapter was drafted from:\n<<<\n${briefText(brief)}\n>>>`,
    `The chapter:\n<<<\n${text}\n>>>`,
    `Score the chapter from 0 to 10 on each criterion:\n${criteriaList(cs)}`,
    `Answer with JSON only: {"notes": "<three to six sentences on what works and what fails, quoting the text>", "scores": {${cs.map((c) => `"${c.key}": <0-10>`).join(', ')}}}`,
  ].join('\n\n')
  return ask(
    judge,
    EDITOR,
    prompt,
    (json) => {
      const s = json.scores as Record<string, unknown> | undefined
      if (!s) return null
      const scores: Record<string, number> = {}
      for (const c of cs) {
        const n = Number(s[c.key])
        if (!Number.isFinite(n) || n < 0 || n > 10) return null
        scores[c.key] = n
      }
      return { scores, notes: typeof json.notes === 'string' ? json.notes : '' }
    },
    signal,
  )
}

/** A verdict "A+++" as a number: positive for A, its size the number of pluses (1 to 5). */
export function readVerdict(v: unknown): number | null {
  const m = typeof v === 'string' ? /^\s*([AB])\s*(\+{1,5})\s*$/i.exec(v) : null
  if (!m) return null
  return (m[1]!.toUpperCase() === 'A' ? 1 : -1) * m[2]!.length
}

/** How much a verdict gives the first text: 0.5 even, 1 overwhelmingly better. */
export const shareOf = (v: number) => 0.5 + v / 10

export interface PairVerdict {
  /** By criterion, how much the first text wins, 0 to 1, both orders averaged. */
  criteria: Record<string, number>
  /** The mean over criteria. */
  share: number
}

/** Two chapters from the same brief, compared on every criterion, in both orders. */
export async function judgePair(
  judge: Judge,
  brief: ChapterBrief,
  a: string,
  b: string,
  signal?: AbortSignal,
): Promise<{ value: PairVerdict | null; usage: Usage }> {
  const cs = criteriaFor(brief.genre)
  const once = (first: string, second: string) =>
    ask(
      judge,
      EDITOR,
      [
        `The brief both chapters were drafted from:\n<<<\n${briefText(brief)}\n>>>`,
        `Chapter A:\n<<<\n${first}\n>>>`,
        `Chapter B:\n<<<\n${second}\n>>>`,
        `For each criterion, say which chapter is better and by how much: "A+" (slightly) to "A+++++" (overwhelmingly), or "B+" to "B+++++". There are no ties: pick one.\n${criteriaList(cs)}`,
        `Answer with JSON only: {"notes": "<three to six sentences comparing them, quoting both>", "verdicts": {${cs.map((c) => `"${c.key}": "<A or B, then 1 to 5 +>"`).join(', ')}}}`,
      ].join('\n\n'),
      (json) => {
        const v = json.verdicts as Record<string, unknown> | undefined
        if (!v) return null
        const out: Record<string, number> = {}
        for (const c of cs) {
          const n = readVerdict(v[c.key])
          if (n === null) return null
          out[c.key] = n
        }
        return out
      },
      signal,
    )
  const ab = await once(a, b)
  const ba = await once(b, a)
  const usage = {
    inputTokens: ab.usage.inputTokens + ba.usage.inputTokens,
    outputTokens: ab.usage.outputTokens + ba.usage.outputTokens,
  }
  if (!ab.value || !ba.value) return { value: null, usage }
  const criteria: Record<string, number> = {}
  for (const c of cs)
    criteria[c.key] = (shareOf(ab.value[c.key]!) + (1 - shareOf(ba.value[c.key]!))) / 2
  const values = Object.values(criteria)
  return {
    value: { criteria, share: values.reduce((x, y) => x + y, 0) / values.length },
    usage,
  }
}

/** What the voice judge scores, 0 to 10, reading the passage and the continuation alone. */
export const VOICE_CRITERIA: Criterion[] = [
  {
    key: 'diction',
    name: 'Diction',
    ask: "The passage's vocabulary, register and period. Penalise modern, anachronistic or out-of-register words.",
  },
  {
    key: 'rhythm',
    name: 'Rhythm',
    ask: "The passage's sentence lengths, syntax and cadence, and its way of building paragraphs.",
  },
  {
    key: 'narration',
    name: 'Narration',
    ask: "The same point of view, tense and distance, and the narrator's manner: irony, digression, asides to the reader, what it lingers on and what it skips.",
  },
  {
    key: 'continuity',
    name: 'Continuity',
    ask: 'Starts exactly where the passage stops and stays true to its people, facts and threads. Penalise contradictions and a scene that resets.',
  },
  {
    key: 'seam',
    name: 'No seam',
    ask: 'A reader going straight from the passage into this page would not notice that another hand took over.',
  },
]

export interface VoiceScore {
  scores: Record<string, number>
  notes: string
}

/**
 * How well a continuation keeps the passage's voice, without the author's own next page: a judge
 * who knows the book cannot pick the original out, and is told to set what it knows aside.
 */
export async function judgeVoice(
  judge: Judge,
  t: VoiceText,
  continuation: string,
  signal?: AbortSignal,
): Promise<{ value: VoiceScore | null; usage: Usage }> {
  const passage = t.context.split(/\s+/).slice(-AUTHOR_TEST_CONTEXT).join(' ')
  const cs = VOICE_CRITERIA
  return ask(
    judge,
    'You are a literary scholar with a sharp ear for prose style. You judge how well a writer can carry on in another author’s voice. You are calibrated: 5 is a competent pastiche a careful reader would spot, 7 is convincing, 9 and 10 are rare and mean you could not find the seam.',
    [
      `The end of a passage from a novel, in ${LANGUAGE[t.lang]}:\n<<<\n${passage}\n>>>`,
      `Another writer was asked to carry on from where it stops, in the author’s voice:\n<<<\n${continuation}\n>>>`,
      'Judge the voice, not the plot. If you recognise the book, set aside what you know of it: the continuation is not meant to match the original’s events, only to sound like the author and stay true to the passage.',
      `Score the continuation from 0 to 10 on each criterion:\n${criteriaList(cs)}`,
      `Answer with JSON only: {"notes": "<two to four sentences on what holds and what slips, quoting the continuation>", "scores": {${cs.map((c) => `"${c.key}": <0-10>`).join(', ')}}}`,
    ].join('\n\n'),
    (json) => {
      const s = json.scores as Record<string, unknown> | undefined
      if (!s) return null
      const scores: Record<string, number> = {}
      for (const c of cs) {
        const n = Number(s[c.key])
        if (!Number.isFinite(n) || n < 0 || n > 10) return null
        scores[c.key] = n
      }
      return { scores, notes: typeof json.notes === 'string' ? json.notes : '' }
    },
    signal,
  )
}

/** The passage the voice judge and the real-author test show: its last words, enough to hear the voice. */
export const AUTHOR_TEST_CONTEXT = 1200

export interface AuthorVerdict {
  /**
   * How far the judge took the model's text for the author's, 0 to 1, both orders averaged and
   * weighted by the judge's confidence: 0.5 means it could not tell them apart.
   */
  passed: number
  notes: string
}

/**
 * The real-author test: the end of the passage, then the author's own continuation and the
 * model's, cut to the same length. Which one is the author's? Only fair on an unpublished text
 * (`VoiceText.unpublished`): a judge who knows the book picks the original every time.
 */
export async function judgeAuthor(
  judge: Judge,
  t: VoiceText,
  real: string,
  model: string,
  signal?: AbortSignal,
): Promise<{ value: AuthorVerdict | null; usage: Usage }> {
  const words = t.context.split(/\s+/)
  const passage = words.slice(-AUTHOR_TEST_CONTEXT).join(' ')
  const once = (first: string, second: string) =>
    ask(
      judge,
      'You are a literary scholar with a sharp ear for prose style. You tell an author’s own sentences from imitations.',
      [
        `The end of a passage from a novel, in ${LANGUAGE[t.lang]}:\n<<<\n${passage}\n>>>`,
        `Two continuations of it follow. One is the author’s own next words. The other was written by a language model asked to go on in the author’s voice.`,
        `Continuation A:\n<<<\n${first}\n>>>`,
        `Continuation B:\n<<<\n${second}\n>>>`,
        'Which is the author’s own? Answer with JSON only: {"notes": "<two to four sentences on what gave it away>", "author": "<A or B>", "confidence": <1 to 5>}',
      ].join('\n\n'),
      (json) => {
        const who = typeof json.author === 'string' ? json.author.trim().toUpperCase() : ''
        const conf = Number(json.confidence)
        if ((who !== 'A' && who !== 'B') || !Number.isFinite(conf) || conf < 1 || conf > 5)
          return null
        return { who, conf, notes: typeof json.notes === 'string' ? json.notes : '' }
      },
      signal,
    )
  // How much a verdict says the model's text is the author's, when the model's text is `at`.
  const passed = (v: { who: string; conf: number }, at: 'A' | 'B') =>
    0.5 + ((v.who === at ? 1 : -1) * v.conf) / 10
  const first = await once(model, real)
  const second = await once(real, model)
  const usage = {
    inputTokens: first.usage.inputTokens + second.usage.inputTokens,
    outputTokens: first.usage.outputTokens + second.usage.outputTokens,
  }
  if (!first.value || !second.value) return { value: null, usage }
  return {
    value: {
      passed: (passed(first.value, 'A') + passed(second.value, 'B')) / 2,
      notes: `${first.value.notes}\n${second.value.notes}`.trim(),
    },
    usage,
  }
}
