import { complete } from '../types'
import type { Conversation } from './conversation'
import type { ModelHandle } from './harness'

/**
 * A conversation's title, written by the titles model after the writer's first message: a few
 * words on what it is about, in the language the writer wrote in. The provisional title (the
 * message itself, cut short) stays when there is no model or the reply is unusable, and a title
 * the writer gave is never replaced.
 */

/** A title fits the conversation list on one line. */
export const TITLE_MAX = 48

/** Keeps one short line, without quotes, a label or a final full stop. */
export function checkTitle(raw: string): string | null {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean)
  if (!line) return null
  const t = line
    .replace(/^(title|titre)\s*:\s*/i, '')
    .replace(/^["“«'*\s]+|["”»'*\s]+$/g, '')
    .replace(/\.$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t || t.length > TITLE_MAX) return null
  return t
}

export async function titleConversation(
  m: ModelHandle,
  c: Conversation,
  signal?: AbortSignal,
): Promise<string | null> {
  const first = c.turns.find((t) => t.type === 'user')
  if (!first || first.type !== 'user' || !first.text.trim()) return null
  const reply = c.turns.find((t) => t.type === 'assistant')
  const answer = reply?.type === 'assistant' ? reply.text.trim().slice(0, 800) : ''
  const prompt = [
    `The writer asked their writing assistant:\n${first.text.trim().slice(0, 1500)}`,
    answer ? `The assistant answered:\n${answer}` : '',
    `Name this conversation in 2 to 6 words, in the language the writer used, as a title in sentence case, under ${TITLE_MAX} characters. Name what it is about (a scene, a character, a question), not that it is a conversation. Answer with the title only.`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You name conversations. Answer with the title only.' }],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.3,
      maxTokens: 40,
      effort: 'low',
    },
    signal,
  )
  return checkTitle(res.text)
}

// ---------------------------------------------------------------- descriptions

/**
 * A chat's description (docs/new-chat, section 9.1): one line on what it is about, shown under its
 * title in the chat list. Written with the title after the writer's first message, and again when
 * the writer leaves a chat that has moved on since.
 */
export const DESCRIPTION_MAX = 90

/** Keeps one line, without quotes or a label. */
export function checkDescription(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean)
  if (!line) return null
  const d = line
    .replace(/^(description)\s*:\s*/i, '')
    .replace(/^["“«'*\s]+|["”»'*\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!d || d.length > DESCRIPTION_MAX) return null
  return d
}

const writerMessages = (c: Conversation) => c.turns.filter((t) => t.type === 'user').length

/** The chat so far, for the titles model: the latest turns, each cut short. */
function exchange(c: Conversation, turns = 8): string {
  return c.turns
    .filter((t) => t.type === 'user' || t.type === 'assistant')
    .slice(-turns)
    .map((t) => {
      const text = (t as { text: string }).text.trim().replace(/\s+/g, ' ')
      const cut = text.length > 500 ? `${text.slice(0, 500)}…` : text
      return `${t.type === 'user' ? 'Writer' : 'Assistant'}: ${cut}`
    })
    .filter((l) => !l.endsWith(': '))
    .join('\n')
}

const DESCRIBE = `In one line under ${DESCRIPTION_MAX} characters, in the language the writer used, say what this conversation is about and where it got to (a scene, a character, a choice made). No full stop, no "this conversation".`

function parse(text: string): Record<string, unknown> | null {
  const body = text.replace(/^[^{]*/, '').replace(/[^}]*$/, '')
  try {
    const o = JSON.parse(body) as unknown
    return o && typeof o === 'object' ? (o as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * The title and the description in one call, after the writer's first message. A reply that is
 * not JSON still gives its title, read as `titleConversation` reads one.
 */
export async function nameConversation(
  m: ModelHandle,
  c: Conversation,
  signal?: AbortSignal,
): Promise<{ title: string | null; description: string | null } | null> {
  const first = c.turns.find((t) => t.type === 'user')
  if (!first || first.type !== 'user' || !first.text.trim()) return null
  const prompt = [
    `The writer and their writing assistant:\n${exchange(c, 2)}`,
    `Name this conversation in 2 to 6 words, in the language the writer used, as a title in sentence case, under ${TITLE_MAX} characters. Name what it is about (a scene, a character, a question), not that it is a conversation.`,
    DESCRIBE,
    'Answer with JSON only: {"title": "…", "description": "…"}.',
  ].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You name conversations and describe them. Answer with JSON only.' }],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.3,
      maxTokens: 120,
      effort: 'low',
    },
    signal,
  )
  const o = parse(res.text)
  if (!o) return { title: checkTitle(res.text), description: null }
  return {
    title: typeof o.title === 'string' ? checkTitle(o.title) : null,
    description: checkDescription(o.description),
  }
}

/** A new description for a chat that moved on, or null. The title stays. */
export async function describeConversation(
  m: ModelHandle,
  c: Conversation,
  signal?: AbortSignal,
): Promise<string | null> {
  const text = exchange(c)
  if (!text) return null
  const prompt = [
    `The conversation "${c.title}", its latest turns:\n${text}`,
    DESCRIBE,
    'Answer with the line only.',
  ].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [
        {
          text: 'You name conversations and describe them in one line. Answer with the line only.',
        },
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.3,
      maxTokens: 80,
      effort: 'low',
    },
    signal,
  )
  return checkDescription(res.text)
}

/** Writer messages since the description before it is rewritten on leaving the chat. */
export const DESCRIBE_AFTER = 3

/** The chat moved on enough since its description to rewrite it. */
export function needsDescription(c: Conversation): boolean {
  if (c.kind === 'comment' || c.kind === 'setup' || !c.turns.length) return false
  const n = writerMessages(c)
  if (c.describedAt === undefined) return n > 0 && !c.description
  return n - c.describedAt >= DESCRIBE_AFTER
}

export { writerMessages }
