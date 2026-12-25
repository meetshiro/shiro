import { findingId, type ContinuityFinding } from '@shiro/core'
import { complete } from '../types'
import { entryText, textOf, type Book } from './book'
import { worldLayer } from './context'
import type { ModelHandle } from './harness'
import { findAll } from './text'

/**
 * Shiro's continuity pass (spec section 8, Continuity checks): reads the book against the World
 * as of this book and the summaries of earlier books, and reports contradictions, impossible
 * timing and POV or tense drift. Every finding quotes its passage; a quote that is not in the
 * scene drops the finding.
 */

export const CONTINUITY_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          message: { type: 'string' },
          scene: { type: 'string' },
          quote: { type: 'string' },
          other_scene: { type: 'string' },
          other_quote: { type: 'string' },
        },
        required: ['message', 'scene', 'quote', 'other_scene', 'other_quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['findings'],
  additionalProperties: false,
} as const

interface Raw {
  findings?: {
    message: string
    scene: string
    quote: string
    other_scene?: string
    other_quote?: string
  }[]
}

const BUDGET = 60_000

export function checkFindings(b: Book, raw: Raw): ContinuityFinding[] {
  const scenes = new Map(b.vault.scenes().map((s) => [s.id, s]))
  const quoted = (scene: string | undefined, quote: string | undefined) =>
    !!scene && !!quote?.trim() && scenes.has(scene) && findAll(textOf(b, scene), quote).length > 0
  const out: ContinuityFinding[] = []
  for (const f of raw.findings ?? []) {
    if (!f.message?.trim() || !quoted(f.scene, f.quote)) continue
    const passages = [{ scene: f.scene, title: scenes.get(f.scene)!.title, quote: f.quote.trim() }]
    if (quoted(f.other_scene, f.other_quote))
      passages.push({
        scene: f.other_scene!,
        title: scenes.get(f.other_scene!)!.title,
        quote: f.other_quote!.trim(),
      })
    out.push({
      id: findingId('text', ...passages.map((p) => `${p.scene}:${p.quote}`)),
      kind: 'text',
      message: f.message.trim(),
      passages,
    })
  }
  return out
}

/** One scene as the check reads it. */
interface Part {
  id: string
  title: string
  time: unknown
  body: string
}

/**
 * Checks the scenes in `focus` (every scene when it is empty or left out). The model reads at
 * most BUDGET characters at a time: the focus first, then as many other scenes as still fit,
 * the nearest earlier ones first, to check it against. A focus longer than that is checked in
 * several passes, so a late chapter, or the end of a long book, is always read.
 */
export async function checkContinuity(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
  focus?: readonly string[],
): Promise<ContinuityFinding[] | null> {
  const all: Part[] = []
  for (const s of b.vault.scenes()) {
    const body = textOf(b, s.id).trim()
    if (body) all.push({ id: s.id, title: s.title, time: s.meta.story_time, body })
  }
  const wanted = focus?.length ? new Set(focus) : null
  const targets = all.filter((p) => !wanted || wanted.has(p.id))
  // Consecutive focus scenes, as many as fit in one pass; a scene longer than a pass is cut.
  const passes: Part[][] = []
  let size = BUDGET
  for (const p of targets) {
    const part = p.body.length > BUDGET ? { ...p, body: p.body.slice(0, BUDGET) } : p
    if (size + part.body.length > BUDGET) {
      passes.push([])
      size = 0
    }
    passes[passes.length - 1]!.push(part)
    size += part.body.length
  }
  const out = new Map<string, ContinuityFinding>()
  for (const pass of passes) {
    if (signal?.aborted) return null
    const found = await checkPass(m, b, all, pass, signal)
    if (!found) return null
    for (const f of found) out.set(f.id, f)
  }
  return [...out.values()]
}

async function checkPass(
  m: ModelHandle,
  b: Book,
  all: Part[],
  pass: Part[],
  signal?: AbortSignal,
): Promise<ContinuityFinding[] | null> {
  const ids = new Set(pass.map((p) => p.id))
  let left = BUDGET - pass.reduce((n, p) => n + p.body.length, 0)
  // The rest of the budget goes to other scenes: those between the pass's own, then earlier
  // ones nearest first, then later ones.
  const index = new Map(all.map((p, k) => [p.id, k]))
  const first = index.get(pass[0]!.id)!
  const last = index.get(pass[pass.length - 1]!.id)!
  const others = [
    ...all.slice(first, last + 1),
    ...all.slice(0, first).reverse(),
    ...all.slice(last + 1),
  ].filter((p) => !ids.has(p.id))
  const context = new Set<string>()
  for (const p of others) {
    if (p.body.length > left) continue
    left -= p.body.length
    context.add(p.id)
  }
  const parts = all
    .map((p) => (ids.has(p.id) ? pass.find((x) => x.id === p.id)! : context.has(p.id) ? p : null))
    .filter((p): p is Part => !!p)
    .map(
      (p) =>
        `[${p.id}] ${p.title}${typeof p.time === 'string' ? ` (story time: ${p.time})` : ''}\n${p.body}`,
    )
  const text = parts.join('\n\n')
  const world = worldLayer(b, text, 24)
  const earlier = (b.earlier ?? [])
    .filter((e) => e.summary)
    .map((e) => `Book ${e.book}, "${e.title}": ${e.summary.slice(0, 1500)}`)
  const prompt = [
    b.book && b.series ? `Book ${b.book} of the series "${b.series.name}".` : '',
    earlier.length ? `Earlier books:\n${earlier.join('\n')}` : '',
    world.length
      ? `World entries, as of this book:\n${world.map((e) => entryText(b, e, false)).join('\n\n')}`
      : '',
    `The book, scene by scene with ids:\n${text}`,
    context.size
      ? `Check only these scenes: ${[...ids].join(', ')}. The other scenes are there to check them against.`
      : '',
    'Find continuity errors: a fact that contradicts the World or an earlier scene or book (eye colour, ages, names, who knows what), travel or timing the story does not allow, a character who cannot be there, and POV or tense that drifts inside a scene. Quote the exact sentence and give its scene id; when it contradicts another passage of this book, give that scene and sentence too, else leave them empty. Report only real errors, not style.',
  ]
    .filter(Boolean)
    .join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You check a novel for continuity errors. Answer with JSON only.' }],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.1,
      maxTokens: 1500,
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'continuity',
              schema: CONTINUITY_SCHEMA as unknown as Record<string, unknown>,
            },
          }
        : {}),
    },
    signal,
  )
  try {
    const found = checkFindings(b, JSON.parse(res.text.replace(/^```(?:json)?|```$/g, '').trim()))
    // A finding belongs to this pass when one of its passages is in a scene it checks.
    return found.filter((f) => f.passages.some((p) => ids.has(p.scene)))
  } catch {
    return null
  }
}
