import {
  canvasItems,
  typeOf,
  type CanvasItem,
  type CanvasNode,
  type CanvasScope,
  type JsonCanvas,
} from '@shiro/core'
import { complete } from '../types'
import { HIDDEN_TITLE, isHidden, outline, textOf, type Book } from './book'
import type { ModelHandle } from './harness'
import { writtenIn } from './spelling'

/**
 * Whiteboards for Shiro: what a card stands for in words, and "Brainstorm around this card",
 * which proposes a few short notes to place around it. Proposals wait on the whiteboard until the
 * writer keeps or discards them.
 */

export function canvasScope(b: Book): CanvasScope {
  return { vault: b.vault, world: b.world, ...(b.canvasPrefix ? { prefix: b.canvasPrefix } : {}) }
}

/** A card as Shiro reads it: its kind, its name, and up to `max` characters of what it says. */
export function cardText(b: Book, n: CanvasNode, item: CanvasItem, max = 400): string {
  const clip = (s: string) => {
    const t = s.replace(/\s+/g, ' ').trim()
    return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t
  }
  if (item.kind === 'doc') {
    // A card for a scene or note hidden from Shiro: that it is there, nothing more.
    if (isHidden(b, item.node.id)) return `${item.node.kind} ${HIDDEN_TITLE}`
    const syn = typeof item.node.meta.synopsis === 'string' ? item.node.meta.synopsis : ''
    const text = syn || textOf(b, item.node.id)
    return `${item.node.kind} "${item.node.title}"${text ? `: ${clip(text)}` : ''}`
  }
  if (item.kind === 'entry')
    return `${item.entry.kind} "${item.entry.name}"${item.entry.body.trim() ? `: ${clip(item.entry.body)}` : ''}`
  if (n.type === 'text') return `note: ${clip(n.text) || '(empty)'}`
  if (n.type === 'group') return `group "${n.label ?? ''}"`
  if (n.type === 'link') return `link ${n.url}`
  if (item.kind === 'image') return `image ${item.path}`
  return n.type === 'file' ? `file ${n.file}` : item.kind
}

export const BRAINSTORM_SCHEMA = {
  type: 'object',
  properties: {
    ideas: { type: 'array', maxItems: 6, items: { type: 'string' } },
  },
  required: ['ideas'],
  additionalProperties: false,
} as const

/** Characters of the book's outline sent with a brainstorm. */
const OUTLINE_BUDGET = 6000

/**
 * A few ideas around one card: what could happen, a question to answer, a complication, a
 * connection to another thread. Short, one per note, in the book's language.
 */
export async function brainstormAround(
  m: ModelHandle,
  b: Book,
  canvas: JsonCanvas,
  nodeId: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const n = canvas.nodes.find((x) => x.id === nodeId)
  if (!n) return []
  const items = canvasItems(canvas, canvasScope(b))
  const describe = (x: CanvasNode) => cardText(b, x, items.get(x.id)!)
  const byId = new Map(canvas.nodes.map((x) => [x.id, x]))
  const linked = canvas.edges.flatMap((e) => {
    if (e.fromNode === nodeId && byId.has(e.toNode))
      return [`→ ${describe(byId.get(e.toNode)!)}${e.label ? ` (${e.label})` : ''}`]
    if (e.toNode === nodeId && byId.has(e.fromNode))
      return [`← ${describe(byId.get(e.fromNode)!)}${e.label ? ` (${e.label})` : ''}`]
    return []
  })
  let left = OUTLINE_BUDGET
  const rows: string[] = []
  for (const r of outline(b)) {
    if (r.hidden) continue
    const line = `${r.n}. ${r.chapter ? `[${r.chapter}] ` : ''}${r.title}${r.synopsis ? `: ${r.synopsis}` : ''}`
    if (line.length > left) break
    left -= line.length
    rows.push(line)
  }
  // A Carnet is pages, not a book: no outline, and ideas rather than plot (docs/specs/2026-12-06-carnet.md).
  const carnet = typeOf(b.vault.project) === 'carnet'
  const prompt = [
    carnet
      ? `The Carnet "${b.vault.project.title}": the writer's pages in folders, not a book.`
      : `The book "${b.vault.project.title}" (${typeOf(b.vault.project)}), its outline:`,
    carnet ? '' : rows.join('\n') || '(no scenes yet)',
    `On the writer's whiteboard, the card to brainstorm around:\n${describe(n)}`,
    linked.length ? `Cards linked to it by arrows:\n${linked.join('\n')}` : '',
    carnet
      ? `Give 4 short ideas around this card, each one note on the whiteboard of at most 30 words: a next step, a question, an example, a link to another idea. Be concrete and specific. Do not repeat what the cards already say. Write in ${writtenIn(b.vault.project)}.`
      : `Give 4 short ideas around this card, each one note on the whiteboard of at most 30 words: what could happen next or before, a complication, a question the story should answer, a link to another character or thread. Be concrete and specific to this book. Do not repeat what the cards already say. Write in ${writtenIn(b.vault.project)}.`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [
        {
          text: `You help ${carnet ? 'a writer' : 'a novelist'} brainstorm on a whiteboard. Answer with JSON only.`,
        },
      ],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.8,
      maxTokens: 800,
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'brainstorm',
              schema: BRAINSTORM_SCHEMA as unknown as Record<string, unknown>,
            },
          }
        : {}),
    },
    signal,
  )
  let raw: { ideas?: unknown }
  try {
    raw = JSON.parse(res.text.replace(/^```(?:json)?|```$/g, '').trim()) as { ideas?: unknown }
  } catch {
    return []
  }
  const seen = new Set<string>()
  const out: string[] = []
  for (const idea of Array.isArray(raw.ideas) ? raw.ideas : []) {
    if (typeof idea !== 'string') continue
    const t = idea.trim().slice(0, 300)
    const key = t.toLowerCase()
    if (!t || seen.has(key)) continue
    seen.add(key)
    out.push(t)
    if (out.length === 5) break
  }
  return out
}
