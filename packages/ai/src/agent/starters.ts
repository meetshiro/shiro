import { typeOf } from '@shiro/core'
import { complete } from '../types'
import { isHidden, textOf, visibleEntries, type Book } from './book'
import type { Focus } from './context'
import type { Turn } from './conversation'
import type { ModelHandle } from './harness'

/**
 * Conversation starters for the Shiro panel: two or three short questions the writer might ask
 * next, written by the suggestions model. Before the conversation starts they come from what the
 * writer is looking at; once Shiro has answered, they follow up on that answer: the writer's last
 * message, Shiro's reply and the text it changed. Nothing is sent to Shiro until the writer
 * clicks one; with no model, the panel keeps its own before a conversation, and none after.
 */

export interface StarterContext {
  focus: Focus
  /** The revision pass the writer is in, in Revise. */
  pass?: string
  /** The conversation so far; only its last turns are read. */
  turns?: Turn[]
  /** The language the starters are written in: the interface's, like the panel around them. */
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

export const STARTERS_SCHEMA = {
  type: 'object',
  properties: {
    starters: { type: 'array', items: { type: 'string' }, maxItems: 3 },
  },
  required: ['starters'],
  additionalProperties: false,
} as const

/** A starter fits on one line of the panel. */
export const STARTER_MAX = 60
/** How much of the open scene the model reads: its end, where the writer is. */
const SCENE_CHARS = 6000
const ENTRY_CHARS = 1500
const TURN_CHARS = 600
/** The last exchange is read whole, or nearly: the follow-ups are about it. */
const ASKED_CHARS = 1500
const REPLY_CHARS = 3000
const CHANGE_CHARS = 1200
/** Around a follow-up, the scene matters less than the exchange: only its end is read. */
const FOLLOW_SCENE_CHARS = 1500

const LANGUAGES = {
  en: 'English',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  hi: 'Hindi',
  ja: 'Japanese',
} as const

const tail = (s: string, n: number) => (s.length > n ? `…${s.slice(-n)}` : s)
const head = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

type Spoken = Extract<Turn, { type: 'user' | 'assistant' }>
const spoken = (turns: Turn[] | undefined): Spoken[] =>
  (turns ?? []).filter((t): t is Spoken => t.type === 'user' || t.type === 'assistant')

/**
 * Shiro's last reply, when the conversation ends on one that said or did something: the starters
 * then follow up on it instead of starting over from the view.
 */
export function lastReply(turns: Turn[] | undefined): Extract<Turn, { type: 'assistant' }> | null {
  const t = spoken(turns).at(-1)
  if (!t || t.type !== 'assistant' || t.error) return null
  return t.text.trim() || t.changes?.ops.length ? t : null
}

/** What Shiro's reply did to the text, in a few lines, leaving out scenes hidden from Shiro. */
function changesOf(b: Book, t: Extract<Turn, { type: 'assistant' }>): string[] {
  const cs = t.changes
  if (!cs) return []
  const undone = cs.state === 'undone' || cs.state === 'rejected'
  const out: string[] = []
  for (const [i, op] of cs.ops.entries()) {
    if (out.length === 3) break
    if ('scene' in op && op.scene && isHidden(b, op.scene)) continue
    const state = cs.opState[i]
    if (state === 'rejected' || state === 'stale') continue
    const waiting = state === 'waiting' ? ' (proposed, not applied yet)' : ''
    if (op.kind === 'text')
      out.push(
        `In the scene "${op.title}"${waiting}, Shiro replaced:\n${head(op.old.trim(), 400) || '(nothing)'}\nwith:\n${head(op.new.trim(), CHANGE_CHARS)}`,
      )
    else if (op.kind === 'insert')
      out.push(
        `In the scene "${op.title}"${waiting}, Shiro added:\n${head(op.text.trim(), CHANGE_CHARS)}`,
      )
    else if (op.kind === 'create-scene') out.push(`Shiro made a new scene, "${op.title}".`)
    else if (op.kind === 'rename') out.push(`Shiro renamed "${op.before}" to "${op.after}".`)
  }
  if (out.length && undone) out.push('The writer then undid these changes.')
  return out
}

/** What the model sees, or null when there is nothing to suggest from. */
export function startersContext(b: Book, c: StarterContext): string | null {
  return lastReply(c.turns) ? followUpContext(b, c) : viewContext(b, c)
}

/** The project, as the context's first line: a book and its type, or a Carnet. */
function projectLine(b: Book): string {
  const t = typeOf(b.vault.project)
  return t === 'carnet'
    ? `Carnet: ${b.vault.project.title} (the writer's pages in folders, not a book)`
    : `Book: ${b.vault.project.title} (${t})`
}

/** What the writer reads in the notebook: a World entry, or a Carnet's page. */
function readingLine(b: Book, e: { name: string; kind: string }): string {
  if (typeOf(b.vault.project) !== 'carnet')
    return `The writer is reading the World entry "${e.name}" (${e.kind}).`
  return e.kind === 'custom'
    ? `The writer is reading the page "${e.name}".`
    : `The writer is reading the page "${e.name}" (${e.kind}).`
}

/** After a reply: the last exchange first, with the view as background. */
function followUpContext(b: Book, c: StarterContext): string | null {
  const reply = lastReply(c.turns)!
  const turns = spoken(c.turns)
  const asked = turns.at(-2)
  const f = c.focus
  const parts: string[] = [projectLine(b)]
  if (f.view === 'write') {
    const n = b.vault.node(f.scene)
    if (n && !isHidden(b, f.scene)) {
      parts.push(`The writer is in Write, on the scene "${n.title}".`)
      if (c.pass) parts.push(`They are revising, in the pass "${c.pass}".`)
      // The changed text says where they are; without a change, the scene's end does.
      if (!reply.changes?.ops.length) {
        const text = textOf(b, f.scene).trim()
        if (text) parts.push(`The end of the scene:\n${tail(text, FOLLOW_SCENE_CHARS)}`)
      }
    }
  } else if (f.view === 'board') parts.push("The writer is on the Board, the book's outline.")
  else if (f.view === 'world') {
    const e = f.entry ? visibleEntries(b, { pages: true }).find((x) => x.id === f.entry) : undefined
    if (e) parts.push(readingLine(b, e))
  }
  const before = turns
    .slice(0, asked?.type === 'user' ? -2 : -1)
    .slice(-4)
    .map((t) => `${t.type === 'user' ? 'Writer' : 'Shiro'}: ${head(t.text.trim(), 300)}`)
    .filter((l) => !l.endsWith(': '))
  if (before.length) parts.push(`Earlier in the conversation:\n${before.join('\n')}`)
  const last: string[] = []
  if (asked?.type === 'user' && asked.text.trim())
    last.push(`The writer asked:\n${head(asked.text.trim(), ASKED_CHARS)}`)
  if (reply.text.trim()) last.push(`Shiro answered:\n${head(reply.text.trim(), REPLY_CHARS)}`)
  last.push(...changesOf(b, reply))
  parts.push(`The last exchange, which the suggestions follow up on:\n\n${last.join('\n\n')}`)
  return parts.join('\n\n')
}

/** Before a reply: what the writer is looking at. */
function viewContext(b: Book, c: StarterContext): string | null {
  const f = c.focus
  const parts: string[] = [projectLine(b)]
  if (f.view === 'write') {
    const n = b.vault.node(f.scene)
    // A scene hidden from Shiro is not read, not even its title.
    if (!n || isHidden(b, f.scene)) return null
    const text = textOf(b, f.scene).trim()
    parts.push(`The writer is in Write, on the scene "${n.title}".`)
    if (c.pass) parts.push(`They are revising, in the pass "${c.pass}".`)
    if (f.selection) parts.push(`They selected:\n${head(f.selection, 800)}`)
    parts.push(text ? `The scene so far:\n${tail(text, SCENE_CHARS)}` : 'The scene is still empty.')
  } else if (f.view === 'board') {
    const scenes = b.vault.scenes().filter((s) => !isHidden(b, s.id))
    parts.push(
      `The writer is on the Board, the book's outline, ${scenes.length} scenes:`,
      scenes
        .slice(0, 60)
        .map((s) => `- ${s.title}`)
        .join('\n'),
    )
  } else if (f.view === 'world') {
    const e = f.entry ? visibleEntries(b, { pages: true }).find((x) => x.id === f.entry) : undefined
    if (!e) return null
    parts.push(
      readingLine(b, e),
      e.body.trim() ? head(e.body.trim(), ENTRY_CHARS) : 'The entry is still empty.',
    )
  } else return null
  const recent = (c.turns ?? [])
    .filter((t) => t.type === 'user' || t.type === 'assistant')
    .slice(-4)
    .map((t) => `${t.type === 'user' ? 'Writer' : 'Shiro'}: ${head(t.text.trim(), TURN_CHARS)}`)
    .filter((l) => !l.endsWith(': '))
  if (recent.length) parts.push(`The conversation so far:\n${recent.join('\n')}`)
  return parts.join('\n\n')
}

/** Keeps short, distinct, one-line questions. */
export function checkStarters(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { starters?: unknown }).starters)
      ? (raw as { starters: unknown[] }).starters
      : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const x of list) {
    if (typeof x !== 'string') continue
    const s = x
      .replace(/\s+/g, ' ')
      .replace(/^[-*\d.)\s"“«]+|["”»\s]+$/g, '')
      .trim()
      // A line wrapped whole in Japanese brackets loses them; a title in 「」 inside it stays.
      .replace(/^「([^「」]*)」$/, '$1')
    if (!s || s.length > STARTER_MAX || seen.has(s.toLowerCase())) continue
    seen.add(s.toLowerCase())
    out.push(s)
    if (out.length === 3) break
  }
  return out
}

/**
 * Two or three starters, or an empty list when there is nothing to suggest from. Throws when the
 * model's reply gives fewer than two usable ones.
 */
export async function suggestStarters(
  m: ModelHandle,
  b: Book,
  c: StarterContext,
  signal?: AbortSignal,
): Promise<string[]> {
  const ctx = startersContext(b, c)
  if (!ctx) return []
  const how = `Write them in ${LANGUAGES[c.language]}, as the writer would say them, each under ${STARTER_MAX} characters, without a question mark at the end.`
  const ask = lastReply(c.turns)
    ? [
        `Suggest three short follow-ups the writer could send to Shiro next, to carry on from Shiro's last answer. Take up what the answer offers or asks, if anything; push the change it just made further, or another way; or question a choice it made. Each one is about this exchange, never a general question about the scene or the book, and never asks again for what was just done. ${how} Name the character, moment or line each one is about.`,
      ]
    : [
        `Suggest three short questions or requests the writer could send to Shiro next, about what they are looking at now. ${how} Make them specific to this text: name a character, a place or a moment from it when that helps. Never offer to write the book for them.`,
      ]
  const prompt = [ctx, ...ask, 'Answer with JSON only: {"starters": ["…", "…", "…"]}.'].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [
        {
          text: `You suggest what a ${typeOf(b.vault.project) === 'carnet' ? '' : 'fiction '}writer might ask their writing assistant next. Answer with JSON only.`,
        },
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.8,
      maxTokens: 300,
      effort: 'low',
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'starters',
              schema: STARTERS_SCHEMA as unknown as Record<string, unknown>,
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
    throw new Error(`Starters: the reply is not JSON (${res.text.length} characters)`)
  }
  const list = checkStarters(raw)
  if (list.length < 2) throw new Error(`Starters: ${list.length} usable in the reply`)
  return list
}
