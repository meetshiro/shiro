import { newThread, sceneInfo, THREAD_KINDS, type Thread, type ThreadKind } from '@shiro/core'
import { complete } from '../types'
import { isHidden, textOf, type Book } from './book'
import type { ModelHandle } from './harness'
import { findAll } from './text'

/**
 * Thread finding (spec section 8, Series): Shiro reads the open book and proposes threads it
 * opens and payoffs of threads already tracked. Each one must quote the sentence it came from; a
 * quote that is not in the scene drops the proposal. Proposals wait for the writer.
 */

export const THREADS_SCHEMA = {
  type: 'object',
  properties: {
    opened: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          kind: { type: 'string', enum: [...THREAD_KINDS] },
          scene: { type: 'string' },
          quote: { type: 'string' },
        },
        required: ['name', 'kind', 'scene', 'quote'],
        additionalProperties: false,
      },
    },
    paid: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          thread: { type: 'string' },
          scene: { type: 'string' },
          quote: { type: 'string' },
        },
        required: ['thread', 'scene', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['opened', 'paid'],
  additionalProperties: false,
} as const

interface Raw {
  opened?: { name: string; kind: ThreadKind; scene: string; quote: string }[]
  paid?: { thread: string; scene: string; quote: string }[]
}

/** Characters of scene text sent in one request; past it, scenes go as synopses only. */
const BUDGET = 60_000

/** Applies a model's answer: new threads and payoffs, each checked against the scene text. */
export function checkThreads(b: Book, threads: Thread[], raw: Raw): Thread[] {
  const book = b.book ?? 1
  const scenes = new Map(b.vault.scenes().map((s) => [s.id, s]))
  const quoted = (scene: string, quote: string) =>
    !!quote.trim() && scenes.has(scene) && findAll(b.vault.bodyOf(scene), quote).length > 0
  const known = new Set(threads.map((t) => t.name.trim().toLowerCase()))
  const out = threads.map((t) => ({ ...t }))
  for (const p of raw.paid ?? []) {
    const t = out.find((x) => x.id === p.thread)
    if (!t || t.paid || t.proposed || !quoted(p.scene, p.quote)) continue
    if (t.opened.book > book) continue
    t.payoff = { book, scene: p.scene, title: scenes.get(p.scene)!.title, quote: p.quote.trim() }
  }
  for (const o of raw.opened ?? []) {
    const name = o.name?.trim()
    if (!name || known.has(name.toLowerCase()) || !quoted(o.scene, o.quote)) continue
    known.add(name.toLowerCase())
    const kind = (THREAD_KINDS as readonly string[]).includes(o.kind) ? o.kind : 'mystery'
    out.push(
      newThread(
        name,
        kind,
        { book, scene: o.scene, title: scenes.get(o.scene)!.title },
        {
          proposed: true,
          quote: o.quote.trim(),
        },
      ),
    )
  }
  return out
}

export async function findThreads(
  m: ModelHandle,
  b: Book,
  threads: Thread[],
  signal?: AbortSignal,
): Promise<Thread[] | null> {
  const book = b.book ?? 1
  let left = BUDGET
  const parts: string[] = []
  for (const s of b.vault.scenes()) {
    // A scene hidden from Shiro is not read, nor named.
    if (isHidden(b, s.id)) continue
    const body = textOf(b, s.id).trim()
    const syn = sceneInfo(s).synopsis
    const text = body.length <= left ? body : ''
    left -= text.length
    parts.push(
      `[${s.id}] ${s.title}${syn ? ` (${syn})` : ''}${text ? `\n${text}` : '\n(text left out)'}`,
    )
  }
  const tracked = threads
    .filter((t) => !t.proposed && !t.paid && t.opened.book <= book)
    .map((t) => `- ${t.id}: ${t.name} (${t.kind}, opened in book ${t.opened.book})`)
  const prompt = [
    `Book ${book}${b.series ? ` of ${b.series.name}` : ''}, scene by scene with ids:`,
    parts.join('\n\n'),
    tracked.length ? `Threads already open:\n${tracked.join('\n')}` : 'No threads are open yet.',
    'List threads this book opens (a mystery raised, a promise made, a relationship started) that a reader will expect to see resolved, and which open threads this book pays off. Give the scene id and the exact sentence. Leave out anything already listed, and anything settled in the same scene.',
  ].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You track story threads for a novelist. Answer with JSON only.' }],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.2,
      maxTokens: 1500,
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'threads',
              schema: THREADS_SCHEMA as unknown as Record<string, unknown>,
            },
          }
        : {}),
    },
    signal,
  )
  try {
    return checkThreads(b, threads, JSON.parse(res.text.replace(/^```(?:json)?|```$/g, '').trim()))
  } catch {
    return null
  }
}
