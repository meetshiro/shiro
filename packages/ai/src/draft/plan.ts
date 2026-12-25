import { sceneInfo, unwritten } from '@shiro/core'
import { beatCalls, beatsOf } from '../actions/runner'
import { entryText, isHidden, outline, textOf, type Book } from '../agent/book'
import { projectCard } from '../agent/context'
import type { ModelHandle } from '../agent/harness'
import { skillText, type Skill } from '../agent/skills'
import { writtenIn } from '../agent/spelling'
import { structuredCall } from '../agent/structured'
import { tokens } from '../agent/text'
import { voiceIsFor, voicesFor, voiceSkillName } from '../agent/voice'
import type { Usage } from '../types'
import {
  firstWords,
  isCollection,
  isFiction,
  ledgerBlock,
  ledgerView,
  outlineBlock,
  payoffsIn,
  type Payoff,
  type PayoffAt,
  type StoryLedger,
} from './engine'

/**
 * The draft engine's next level (docs/start-with-ai, "The first draft"): a setups and payoffs plan
 * tied to the beats, each character's way of talking from their voice skill, the taste check after
 * the first chapter written into the book's voice skill, and what the whole draft will take.
 */

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const lines = (s: string) =>
  s
    .split('\n')
    .map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)

// ---------------------------------------------------------------- setups and payoffs

/** Scenes Shiro may plan in: shown to it, with no text of the writer's yet. */
function openScenes(b: Book) {
  return b.vault.scenes().filter((s) => !isHidden(b, s.id))
}

/**
 * Each scene's number, as the book's outline numbers it in the same call (`outlineBlock`): a scene
 * hidden from Shiro keeps its number there, so the plan counts it too and both say the same scene.
 */
function sceneNumbers(b: Book): Map<string, number> {
  return new Map(outline(b).map((r) => [r.id, r.n]))
}

/** How many setups a book of `n` scenes to draft gets: one for about every four scenes. */
export function payoffCount(n: number): number {
  return n < 3 ? 0 : Math.min(10, Math.max(2, Math.round(n / 4)))
}

interface PlannedRow {
  what?: unknown
  pays?: unknown
  setup_scene?: unknown
  setup_beat?: unknown
  payoff_scene?: unknown
  payoff_beat?: unknown
}

/**
 * The setups and payoffs plan: one call over the outline with every scene's beats, numbered. Each
 * setup is planted in a beat of an early scene and pays off in a beat of a later one; only scenes
 * still to draft take either end. An empty list when there is too little to plan.
 */
export async function planPayoffs(
  m: ModelHandle,
  b: Book,
  l: StoryLedger,
  signal?: AbortSignal,
): Promise<{ payoffs: Payoff[]; usage: Usage } | null> {
  const scenes = openScenes(b)
  const empty = scenes.filter((s) => unwritten(textOf(b, s.id)))
  const count = payoffCount(empty.length)
  if (!count) return { payoffs: [], usage: { inputTokens: 0, outputTokens: 0 } }
  const numbers = sceneNumbers(b)
  const rows = scenes.map((s) => {
    const info = sceneInfo(s)
    const beats = beatsOf(s.meta.beats)
    const written = !unwritten(textOf(b, s.id))
    return [
      `${numbers.get(s.id)}. ${s.title}${written ? ' (written already: plant or pay off nothing here)' : ''}${info.synopsis ? `: ${info.synopsis.replace(/\s+/g, ' ')}` : ''}`,
      ...beats.map((x, k) => `   beat ${k + 1}: ${x}`),
    ].join('\n')
  })
  const text = [
    `The scenes, numbered as in the outline, each with its beats:\n${rows.join('\n')}`,
    (isFiction(b)
      ? `Plan about ${count} setups and payoffs for this book, in ${writtenIn(b.vault.project)}: something planted early (an object, a skill, a line of dialogue, a fear, a rule of the world, a detail of a place) that pays off later and makes the later moment land. Choose payoffs the outline already needs (a turn, a rescue, a reveal, a choice) and give each one the setup it lacks.`
      : `Plan about ${count} setups and payoffs for this book, in ${writtenIn(b.vault.project)}: something introduced early (an example, a question, a term, a promise to the reader, a story left open) that a later section comes back to and completes, so the book holds together. Choose payoffs the outline already needs (a method applied, a question answered, an example revisited) and give each one the setup it lacks.`) +
      (isCollection(b)
        ? ' The book is a collection of pieces that stand alone: a setup and its payoff are always in the same piece (the same chapter).'
        : '') +
      ` Spread them across the book; a payoff comes at least two scenes after its setup. For each: what (what is planted, one short sentence), pays (how it pays off, one short sentence), setup_scene and payoff_scene (scene numbers), setup_beat and payoff_beat (the beat number in that scene where it happens, 0 when the scene has no beats).`,
  ].join('\n\n')
  const r = await structuredCall<{ payoffs?: PlannedRow[] }>(
    m,
    {
      system: [
        {
          text: isFiction(b)
            ? 'You are Shiro, a novelist’s story editor. You plan what a book plants early so its later moments are earned, never a twist from nowhere.'
            : 'You are Shiro, a writer’s editor. You plan what a book introduces early so its later sections land, never a point from nowhere.',
          stable: true,
          label: 'instructions',
        },
        { text: projectCard(b), stable: true, label: 'project' },
        { text: outlineBlock(b), stable: true, label: 'project' },
        ...(ledgerBlock(b, l, ledgerView(m))
          ? [{ text: ledgerBlock(b, l, ledgerView(m)), stable: true, label: 'memory' as const }]
          : []),
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      maxTokens: 2500,
    },
    {
      name: 'payoffs',
      schema: {
        type: 'object',
        properties: {
          payoffs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                what: { type: 'string' },
                pays: { type: 'string' },
                setup_scene: { type: 'integer' },
                setup_beat: { type: 'integer' },
                payoff_scene: { type: 'integer' },
                payoff_beat: { type: 'integer' },
              },
              required: [
                'what',
                'pays',
                'setup_scene',
                'setup_beat',
                'payoff_scene',
                'payoff_beat',
              ],
            },
          },
        },
        required: ['payoffs'],
      },
    },
    (v) =>
      Array.isArray((v as { payoffs?: unknown })?.payoffs) ? null : 'payoffs must be a list.',
    signal,
  )
  if (!r.value) return null
  return { payoffs: readPlan(b, r.value.payoffs ?? []), usage: r.usage }
}

/** The model's rows as a plan: scenes in range, both ends still to draft, beats where they are. */
export function readPlan(b: Book, rows: PlannedRow[]): Payoff[] {
  const scenes = openScenes(b)
  const numbers = sceneNumbers(b)
  const at = (n: unknown, beat: unknown): PayoffAt | null => {
    const i = Number(n)
    const s = Number.isInteger(i) ? scenes.find((x) => numbers.get(x.id) === i) : undefined
    if (!s || !unwritten(textOf(b, s.id))) return null
    const beats = beatsOf(s.meta.beats)
    if (!beats.length) return { scene: s.id, beat: 0, text: '' }
    const k = Math.min(Math.max(1, Math.round(Number(beat)) || 1), beats.length) - 1
    return { scene: s.id, beat: k, text: beats[k]! }
  }
  const order = (id: string) => scenes.findIndex((s) => s.id === id)
  const out: Payoff[] = []
  for (const x of rows) {
    const what = typeof x.what === 'string' ? x.what.trim() : ''
    const pays = typeof x.pays === 'string' ? x.pays.trim() : ''
    const setup = at(x.setup_scene, x.setup_beat)
    const payoff = at(x.payoff_scene, x.payoff_beat)
    if (!what || !pays || !setup || !payoff) continue
    if (order(setup.scene) >= order(payoff.scene)) continue
    // In a collection each piece stands alone: nothing planted in one pays off in another.
    if (
      isCollection(b) &&
      b.vault.chapterOf(setup.scene)?.id !== b.vault.chapterOf(payoff.scene)?.id
    )
      continue
    out.push({ id: `p${out.length + 1}`, what, pays, setup, payoff })
  }
  return out
}

/** The beat a plan's end falls on now: by its words, else where it was, else the last. */
export function beatIndex(at: PayoffAt, beats: string[]): number {
  if (!beats.length) return 0
  if (at.text) {
    const i = beats.findIndex((x) => same(x, at.text))
    if (i >= 0) return i
  }
  return Math.min(at.beat, beats.length - 1)
}

/**
 * What a scene's draft is told of the plan: every setup and payoff it holds, beat by beat, and
 * the line each beat gets while it is written.
 */
export function payoffNotes(
  b: Book,
  l: StoryLedger,
  id: string,
): { text: string; beats: Record<number, string> } {
  const node = b.vault.node(id)
  const due = payoffsIn(l, id)
  if (!node || !due.length) return { text: '', beats: {} }
  const beats = beatsOf(node.meta.beats)
  const title = (sid: string) => b.vault.node(sid)?.title ?? ''
  const byBeat: Record<number, string[]> = {}
  const all: string[] = []
  for (const p of due) {
    const plant = p.setup.scene === id
    const end = plant ? p.setup : p.payoff
    const k = beatIndex(end, beats)
    const line = plant
      ? `Plant this, lightly, so a reader could pass over it: ${p.what} (it pays off later, in "${title(p.payoff.scene)}": ${p.pays})`
      : `Pay this off, so it lands: ${p.pays} (planted in "${title(p.setup.scene)}": ${p.what}${p.planted === false ? '; that draft may have missed it, so make it clear here' : ''})`
    all.push(beats.length ? `- Beat ${k + 1}: ${line}` : `- ${line}`)
    ;(byBeat[k] ??= []).push(line)
  }
  return {
    text: `Setups and payoffs this scene holds (the plan the whole book is drafted to):\n${all.join('\n')}`,
    beats: beats.length
      ? Object.fromEntries(
          Object.entries(byBeat).map(([k, v]) => [Number(k), `In this beat: ${v.join(' ')}`]),
        )
      : {},
  }
}

/** A plan end's place for the writer: the scene's title and its beat. */
export function payoffPlace(b: Book, at: PayoffAt): { title: string; beat: number } {
  const node = b.vault.node(at.scene)
  return {
    title: node?.title ?? '',
    beat: node ? beatIndex(at, beatsOf(node.meta.beats)) + 1 : 0,
  }
}

// ---------------------------------------------------------------- character voices

/** Headings a voice skill's dialogue section goes by, in Shiro's languages. */
const TALKS =
  /^#{1,4}\s*(?:how\b.*\b(?:talks|speaks)|dialogue|speech|comment\b.*\bparle|dialogues|wie\b.*\bspricht|dialog|cómo habla|diálogos?)\b/i

/** The part of a voice skill about how its character talks: its dialogue section, else its rules. */
export function speechOf(s: Skill): string {
  const rows = s.body.split('\n')
  const at = rows.findIndex((r) => TALKS.test(r.trim()))
  if (at >= 0) {
    const rest = rows.slice(at + 1)
    const end = rest.findIndex((r) => /^#{1,4}\s/.test(r.trim()))
    return (end >= 0 ? rest.slice(0, end) : rest).join('\n').trim()
  }
  return s.short.trim() || firstWords(s.body, 120)
}

/** The voice skill a character has, the project's first. */
function voiceOf(skills: Skill[], name: string, b: Book): Skill | undefined {
  const own = skills.filter(
    (s) => s.kind === 'voice' && s.pov?.length && voiceIsFor(s, name, b.world),
  )
  return own.find((s) => s.where === 'project') ?? own[0]
}

/**
 * How the people in a scene talk, from their voice skills (the POV voices a writer learns or
 * Shiro drafts): their dialogue only, so every one of them sounds like themselves. The point of
 * view character's voice reaches the scene whole, through the runner; the book's voice goes under
 * it when the two differ.
 */
export function castVoices(skills: Skill[], b: Book, id: string): string {
  const node = b.vault.node(id)
  if (!node) return ''
  const info = sceneInfo(node)
  const parts: string[] = []
  const said = new Set<Skill>()
  for (const name of [info.pov, ...info.cast].filter((x): x is string => !!x?.trim())) {
    const s = voiceOf(skills, name, b)
    if (!s || said.has(s)) continue
    said.add(s)
    const speech = speechOf(s)
    if (speech) parts.push(`${b.world?.find(name)?.name ?? name}:\n${speech}`)
  }
  const out: string[] = []
  if (parts.length)
    out.push(
      `How the people in this scene talk (their dialogue: words, rhythm, what they never say). Keep each one distinct.\n\n${parts.join('\n\n')}`,
    )
  if (info.pov) {
    const pov = voicesFor(skills, info.pov, b.world)
    const book = voicesFor(skills, null, b.world)
    if (book.length && pov.length && !pov.some((v) => book.includes(v)))
      out.push(
        `The book's own voice still holds under the point of view character's:\n${book.map((v) => skillText(v, false)).join('\n\n')}`,
      )
  }
  return out.join('\n\n')
}

/** The book's main characters: points of view, then whoever is in two scenes or more. */
export function mainCast(b: Book, ids: string[], max = 6): string[] {
  const count = new Map<string, { name: string; n: number; pov: boolean }>()
  for (const id of ids) {
    const node = b.vault.node(id)
    if (!node) continue
    const info = sceneInfo(node)
    for (const raw of [info.pov, ...info.cast]) {
      if (!raw?.trim()) continue
      const name = b.world?.find(raw)?.name ?? raw.trim()
      const row = count.get(name.toLowerCase()) ?? { name, n: 0, pov: false }
      row.n++
      if (raw === info.pov) row.pov = true
      count.set(name.toLowerCase(), row)
    }
  }
  return [...count.values()]
    .filter((r) => r.pov || r.n >= 2)
    .sort((a, b) => Number(b.pov) - Number(a.pov) || b.n - a.n)
    .slice(0, max)
    .map((r) => r.name)
}

/** The heading of a character voice's dialogue section, in the book's language. */
const TALKS_HEADING: Record<Lang, (n: string) => string> = {
  en: (n) => `How ${n} talks`,
  fr: (n) => `Comment ${n} parle`,
  de: (n) => `Wie ${n} spricht`,
  es: (n) => `Cómo habla ${n}`,
  hi: (n) => `${n} की बोलचाल`,
  ja: (n) => `${n}の話し方`,
}

/** A character's voice as a POV voice skill: how they talk, and lines that sound like them. */
export function characterVoiceSkill(
  name: string,
  talks: string,
  said: string[],
  lang: Lang,
): Omit<Skill, 'where'> {
  const heard = said.filter(Boolean).slice(0, 3)
  const rules = lines(talks)
  return {
    name: voiceSkillName(name),
    title: name,
    description: `Use for ${name}: how they talk in dialogue, and the voice of scenes told from their point of view.`,
    kind: 'voice',
    languages: [lang],
    short: rules
      .slice(0, 5)
      .map((r) => `- ${r}`)
      .join('\n'),
    body: `## ${TALKS_HEADING[lang](name)}\n\n${rules.map((r) => `- ${r}`).join('\n')}${
      heard.length ? `\n\n${heard.map((x) => `> ${x}`).join('\n')}` : ''
    }`,
    pov: [name],
  }
}

/**
 * Each main character's way of talking, from the book's card, outline and World entries: one
 * call, for the characters without a voice skill yet. The writer finds them as POV voices.
 */
export async function draftVoices(
  m: ModelHandle,
  b: Book,
  names: string[],
  signal?: AbortSignal,
): Promise<{ voices: { name: string; talks: string; lines: string[] }[]; usage: Usage } | null> {
  if (!names.length) return { voices: [], usage: { inputTokens: 0, outputTokens: 0 } }
  const known = names
    .map((n) => {
      const e = b.world?.find(n)
      return e ? `${n}:\n${firstWords(entryText(b, e, false), 250)}` : `${n}: (no World entry)`
    })
    .join('\n\n')
  const text = [
    `The characters:\n${known}`,
    `For each of these characters, write how they talk, in ${writtenIn(b.vault.project)}, so no two sound alike: talks (4 to 6 short rules, one per line: the words they reach for and avoid, sentence length and rhythm, how formal, what they never say aloud, a habit of speech; concrete, never "speaks naturally") and lines (2 short lines of dialogue that could only be theirs, new, not from the book).`,
  ].join('\n\n')
  const r = await structuredCall<{
    voices?: { name?: unknown; talks?: unknown; lines?: unknown }[]
  }>(
    m,
    {
      system: [
        {
          text: 'You are Shiro, a novelist’s story editor. You give every character a voice of their own, so a reader knows who speaks without the tag.',
          stable: true,
          label: 'instructions',
        },
        { text: projectCard(b), stable: true, label: 'project' },
        { text: outlineBlock(b), stable: true, label: 'project' },
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      maxTokens: 2000,
    },
    {
      name: 'voices',
      schema: {
        type: 'object',
        properties: {
          voices: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                talks: { type: 'string' },
                lines: { type: 'array', items: { type: 'string' } },
              },
              required: ['name', 'talks', 'lines'],
            },
          },
        },
        required: ['voices'],
      },
    },
    (v) => (Array.isArray((v as { voices?: unknown })?.voices) ? null : 'voices must be a list.'),
    signal,
  )
  if (!r.value) return null
  const voices = (r.value.voices ?? []).flatMap((v) => {
    const name = names.find((n) => typeof v.name === 'string' && same(n, v.name))
    const talks = typeof v.talks === 'string' ? v.talks.trim() : ''
    return name && talks
      ? [{ name, talks, lines: Array.isArray(v.lines) ? v.lines.map(String).filter(Boolean) : [] }]
      : []
  })
  return { voices, usage: r.usage }
}

/** The main characters still without a voice of their own. */
export function voicesToDraft(skills: Skill[], b: Book, ids: string[]): string[] {
  return mainCast(b, ids).filter((n) => !voiceOf(skills, n, b))
}

// ---------------------------------------------------------------- the taste check

/** The heading the taste check's rules go under in the book's voice skill. */
export const TASTE_HEADING: Record<Lang, string> = {
  en: 'After the first chapter',
  fr: 'Après le premier chapitre',
  de: 'Nach dem ersten Kapitel',
  es: 'Después del primer capítulo',
  hi: 'पहले अध्याय के बाद',
  ja: '第1章を読んだあとで',
}

/**
 * What the writer said after reading the first chapter, as rules a draft can follow: one small
 * call, given a page of the chapter. Without a model, the writer's own lines are the rules.
 */
export async function tasteRules(
  m: ModelHandle | null,
  b: Book,
  notes: string,
  chapter: string,
  signal?: AbortSignal,
): Promise<{ rules: string[]; usage: Usage }> {
  const own = lines(notes)
  if (!m || !own.length) return { rules: own, usage: { inputTokens: 0, outputTokens: 0 } }
  const r = await structuredCall<{ rules?: unknown }>(
    m,
    {
      system: [
        {
          text: 'You are Shiro, a novelist’s story editor. You turn what a writer says about a draft into rules the next drafts can follow.',
          stable: true,
          label: 'instructions',
        },
      ],
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `A page of the first chapter as drafted:\n<<<\n${firstWords(chapter, 700)}\n>>>\n\nWhat the writer said after reading it:\n<<<\n${notes.trim()}\n>>>\n\nTurn what they said into 2 to 8 rules for drafting the rest of the book, in ${writtenIn(b.vault.project)}: each one short, concrete and in the imperative ("Keep sentences under 20 words in action scenes"), keeping everything they asked for and adding nothing they did not.`,
            },
          ],
        },
      ],
      maxTokens: 700,
    },
    {
      name: 'taste',
      schema: {
        type: 'object',
        properties: { rules: { type: 'array', items: { type: 'string' } } },
        required: ['rules'],
      },
    },
    (v) => (Array.isArray((v as { rules?: unknown })?.rules) ? null : 'rules must be a list.'),
    signal,
  ).catch(() => null)
  const rules = Array.isArray(r?.value?.rules)
    ? (r.value.rules as unknown[])
        .map(String)
        .map((x) => x.trim())
        .filter(Boolean)
    : []
  return {
    rules: rules.length ? rules.slice(0, 8) : own,
    usage: r?.usage ?? { inputTokens: 0, outputTokens: 0 },
  }
}

/** A comment the writer made on the first draft, as the steering call reads it. */
export interface DraftComment {
  id: string
  /** The passage it is on. */
  quote: string
  /** What the writer wrote. */
  text: string
}

/**
 * Which of the writer's comments on the draft so far ask something of the rest of the book, not
 * only of their passage (docs/start-with-ai, "The first draft", pick 5A): each such comment as one
 * rule the scenes still to write keep. "She should sound more tired from here on" steers; "typo"
 * does not. One call for a chapter's comments.
 */
export async function steerRules(
  m: ModelHandle | null,
  b: Book,
  comments: DraftComment[],
  signal?: AbortSignal,
): Promise<{ notes: { comment: string; rule: string }[]; usage: Usage }> {
  const none = { notes: [], usage: { inputTokens: 0, outputTokens: 0 } }
  if (!m || !comments.length) return none
  const list = comments
    .map(
      (c, i) =>
        `${i + 1}. On “${firstWords(c.quote, 60)}”: ${c.text.replace(/@shiro\b/gi, '').trim()}`,
    )
    .join('\n')
  const r = await structuredCall<{ notes?: unknown }>(
    m,
    {
      system: [
        {
          text: 'You are Shiro, a novelist’s story editor. The writer is reading the first draft as you write it, and comments on it.',
          stable: true,
          label: 'instructions',
        },
      ],
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `The writer's comments on the draft so far:\n${list}\n\nWhich of them ask something of the rest of the book (how a character sounds or acts from now on, a thread to keep alive, a habit of the prose), and not only of the passage they are on? For each such comment, give its number and one short rule for writing the scenes still to come, in ${writtenIn(b.vault.project)}, in the imperative, keeping only what the writer asked. Leave out every comment that is only about its passage.`,
            },
          ],
        },
      ],
      maxTokens: 600,
    },
    {
      name: 'steer',
      schema: {
        type: 'object',
        properties: {
          notes: {
            type: 'array',
            items: {
              type: 'object',
              properties: { comment: { type: 'integer' }, rule: { type: 'string' } },
              required: ['comment', 'rule'],
            },
          },
        },
        required: ['notes'],
      },
    },
    (v) => (Array.isArray((v as { notes?: unknown })?.notes) ? null : 'notes must be a list.'),
    signal,
  ).catch(() => null)
  const raw = Array.isArray(r?.value?.notes) ? (r.value.notes as unknown[]) : []
  const notes = raw.flatMap((x) => {
    const o = x as { comment?: unknown; rule?: unknown } | null
    const c = typeof o?.comment === 'number' ? comments[o.comment - 1] : undefined
    const rule = typeof o?.rule === 'string' ? o.rule.trim() : ''
    return c && rule ? [{ comment: c.id, rule }] : []
  })
  return { notes, usage: r?.usage ?? { inputTokens: 0, outputTokens: 0 } }
}

/** A body with a `## heading` section replaced by `section` (added at the end when missing). */
function withSection(body: string, heading: string, section: string): string {
  const rows = body.trim().split('\n')
  const at = rows.findIndex((r) => same(r.replace(/^#{1,4}\s*/, ''), heading) && /^#/.test(r))
  const block = `## ${heading}\n\n${section}`
  if (at < 0) return `${body.trim()}${body.trim() ? '\n\n' : ''}${block}`
  const rest = rows.slice(at + 1)
  const end = rest.findIndex((r) => /^#{1,4}\s/.test(r))
  return [...rows.slice(0, at), block, ...(end >= 0 ? ['', ...rest.slice(end)] : [])]
    .join('\n')
    .trim()
}

/**
 * The book's voice skill with the taste check's rules in it: the voice the book already has (the
 * project's, else the writer's own from their library, copied in), or a new one. The skill stays
 * the one place the book's voice lives, and the writer edits the rules there.
 */
export function withTasteRules(
  base: Skill | null,
  rules: string[],
  o: { lang: Lang; title: string },
): Omit<Skill, 'where'> {
  const list = rules.map((r) => `- ${r}`).join('\n')
  const heading = TASTE_HEADING[o.lang]
  if (base) {
    const { where: _where, ...rest } = base
    void _where
    return {
      ...rest,
      body: withSection(base.body, heading, list),
      ...(base.short ? { short: withSection(base.short, heading, list) } : {}),
    }
  }
  return {
    name: 'book-voice',
    title: o.title,
    description: 'Use for every scene of this book: how it should read.',
    kind: 'voice',
    languages: [o.lang],
    short: list,
    body: `## ${heading}\n\n${list}`,
  }
}

// ---------------------------------------------------------------- time and cost

/** Words a beat gets without an aim, and a scene without beats. */
const BEAT_DEFAULT = 350
const SCENE_DEFAULT = 1500
/** Tokens a word takes, on average, across Shiro's languages. */
const TOKENS_PER_WORD = 1.35
/** About this share of the beat calls come back short and are asked once to go on, whole prompt and all. */
const GO_ON = 0.25
/** What a chapter's check reads: the chapter, and its neighbours up to its budget (60,000 characters). */
const CHECK_TOKENS = 15_000

export interface DraftEstimate {
  scenes: number
  words: number
  /** The drafting calls: one per beat (per scene without beats), and the beats asked to go on. */
  write: { calls: number; usage: Usage }
  /** Briefs, ledger notes, the plan and the voices, on the notes model. */
  notes: { calls: number; usage: Usage }
  /** The chapter checks, on the continuity model. */
  check: { calls: number; usage: Usage }
}

/**
 * What drafting these scenes will take, before it starts: their words (each scene's aim, else its
 * beats at their usual length), and the calls and tokens of the run, for time and cost up front.
 */
export function estimateDraft(
  b: Book,
  ids: string[],
  aims: Record<string, number | undefined> = {},
): DraftEstimate {
  const shared = tokens(outlineBlock(b)) + tokens(projectCard(b)) + 3000
  const write = { calls: 0, usage: { inputTokens: 0, outputTokens: 0, cachedTokens: 0 } }
  const notes = { calls: 0, usage: { inputTokens: 0, outputTokens: 0, cachedTokens: 0 } }
  const check = { calls: 0, usage: { inputTokens: 0, outputTokens: 0, cachedTokens: 0 } }
  let words = 0
  const chapters = new Set<string>()
  for (const id of ids) {
    const node = b.vault.node(id)
    if (!node) continue
    chapters.add(b.vault.chapterOf(id)?.id ?? '')
    // A scene with beats is written beat by beat, one beat too, and beats too short for a call of
    // their own together (`beatCalls`, as the draft does); one without beats, in one call.
    const planned = beatsOf(node.meta.beats).length
    const aim = aims[id]
    const beats = planned ? beatCalls(aim, planned).length : 1
    const w =
      aim && aim > 0
        ? planned
          ? Math.min(2500, Math.max(150, aim / beats)) * beats
          : Math.min(aim, 5000)
        : planned
          ? beats * BEAT_DEFAULT
          : SCENE_DEFAULT
    words += w
    const out = Math.round(w * TOKENS_PER_WORD)
    // Each beat reads the scene so far (up to 2,000 words) and the scene's context. The shared
    // layers are read back from the cache: part of the input, at the cache's price.
    // A beat that comes back short is asked again with the whole prompt: a share of them.
    const asked = planned ? beats * (1 + GO_ON) : beats
    write.calls += asked
    write.usage.outputTokens += out
    write.usage.cachedTokens += Math.round(shared * asked)
    write.usage.inputTokens += Math.round(
      asked * (3000 + shared) + Math.min(w / 2, 2000) * TOKENS_PER_WORD * asked,
    )
    // The brief before, the ledger after.
    notes.calls += 2
    notes.usage.cachedTokens += shared * 2
    notes.usage.inputTokens += 2500 + out + shared * 2
    notes.usage.outputTokens += 1100
  }
  // The plan and the voices once.
  notes.calls += 2
  notes.usage.inputTokens += 2 * shared
  notes.usage.outputTokens += 4500
  // One check per chapter, which fills its budget with the chapter and the scenes around it.
  check.calls += chapters.size
  check.usage.inputTokens += chapters.size * (CHECK_TOKENS + 3000)
  check.usage.outputTokens += chapters.size * 1500
  write.calls = Math.round(write.calls)
  return { scenes: ids.length, words: Math.round(words / 10) * 10, write, notes, check }
}
