import {
  changedFields,
  KIND_FIELDS,
  newId,
  type EntryKind,
  type WorldProposal,
  type WorldScanFile,
} from '@shiro/core'
import { complete } from '../types'
import { isHidden, textOf, visibleEntries, type Book } from './book'
import { textHash } from './analysis'
import type { ModelHandle } from './harness'
import { findAll } from './text'

/**
 * Scan for World (spec section 9, Scan): Shiro reads the scenes changed since the last scan and
 * proposes new entries and field updates, each quoting the sentence it came from. A quote that
 * is not in the scene drops the proposal; a field that already says the same is left out.
 */

const KINDS = ['character', 'place', 'item', 'group', 'lore', 'event'] as const

export const SCAN_SCHEMA = {
  type: 'object',
  properties: {
    proposals: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...KINDS] },
          name: { type: 'string' },
          fields: {
            type: 'array',
            maxItems: 6,
            items: {
              type: 'object',
              properties: { key: { type: 'string' }, value: { type: 'string' } },
              required: ['key', 'value'],
              additionalProperties: false,
            },
          },
          scene: { type: 'string' },
          quote: { type: 'string' },
        },
        required: ['kind', 'name', 'fields', 'scene', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['proposals'],
  additionalProperties: false,
} as const

interface Raw {
  proposals?: {
    kind: EntryKind
    name: string
    fields: { key: string; value: string }[]
    scene: string
    quote: string
  }[]
}

const BUDGET = 40_000

/** Scenes whose text changed since the last scan. */
export function changedScenes(b: Book, scan: WorldScanFile): string[] {
  return b.vault
    .scenes()
    .filter((s) => {
      const body = textOf(b, s.id)
      return body.trim() && scan.scanned[s.id] !== textHash(body)
    })
    .map((s) => s.id)
}

export function checkScan(b: Book, scan: WorldScanFile, raw: Raw): WorldProposal[] {
  const world = b.world
  if (!world) return []
  const scenes = new Map(b.vault.scenes().map((s) => [s.id, s]))
  const allowed = (kind: EntryKind) => new Set(KIND_FIELDS[kind]?.map((f) => f.key) ?? [])
  const out: WorldProposal[] = []
  for (const p of raw.proposals ?? []) {
    const name = p.name?.trim()
    if (!name || !scenes.has(p.scene) || !p.quote?.trim()) continue
    if (!findAll(b.vault.bodyOf(p.scene), p.quote).length) continue
    const existing = world.find(name)
    const kind = existing?.kind ?? ((KINDS as readonly string[]).includes(p.kind) ? p.kind : null)
    if (!kind) continue
    const keys = allowed(kind)
    const fields: Record<string, string> = {}
    for (const f of p.fields ?? [])
      if (keys.has(f.key) && f.value?.trim()) fields[f.key] = f.value.trim()
    const changed = changedFields(world, { name, fields }, b.book)
    if (existing && !Object.keys(changed).length) continue
    const dup = [...scan.queue, ...out].some(
      (q) =>
        q.state === 'waiting' &&
        q.name.toLowerCase() === (existing?.name ?? name).toLowerCase() &&
        JSON.stringify(q.fields) === JSON.stringify(changed),
    )
    if (dup) continue
    out.push({
      id: newId(),
      action: existing ? 'update' : 'new',
      kind,
      name: existing?.name ?? name,
      ...(existing ? { entry: existing.id } : {}),
      fields: changed,
      scene: p.scene,
      sceneTitle: scenes.get(p.scene)!.title,
      quote: p.quote.trim(),
      state: 'waiting',
    })
  }
  return out
}

/** Reads the changed scenes; returns the new proposals and the scan file with those scenes marked. */
export async function scanWorld(
  m: ModelHandle,
  b: Book,
  scan: WorldScanFile,
  signal?: AbortSignal,
  /** Only these scenes (an Analyze action on a scene or a chapter), changed or not. */
  only?: string[],
): Promise<{ proposals: WorldProposal[]; scan: WorldScanFile } | null> {
  const ids = only ?? changedScenes(b, scan)
  if (!ids.length) return { proposals: [], scan }
  let left = BUDGET
  const read: string[] = []
  const parts: string[] = []
  for (const id of ids) {
    // A scene hidden from Shiro is not read, nor named.
    if (isHidden(b, id)) continue
    const body = textOf(b, id).trim()
    if (body.length > left) break
    left -= body.length
    read.push(id)
    parts.push(`[${id}] ${b.vault.node(id)?.title ?? ''}\n${body}`)
  }
  if (!read.length) return { proposals: [], scan }
  const known = visibleEntries(b)
    .filter((e) => (KINDS as readonly string[]).includes(e.kind))
    .map((e) => `${e.name} (${e.kind}${e.aliases.length ? `; also ${e.aliases.join(', ')}` : ''})`)
  const fields = KINDS.map((k) => `${k}: ${KIND_FIELDS[k].map((f) => f.key).join(', ')}`)
  const prompt = [
    `World entries already known: ${known.join('; ') || 'none'}.`,
    `Fields per kind:\n${fields.join('\n')}`,
    `Scenes to read, with ids:\n${parts.join('\n\n')}`,
    'Propose new characters, places, items, groups, lore and events these scenes introduce, and new facts about known entries (use their names exactly). Fill only fields the text states, in a few words, using the field keys above. Quote the exact sentence each one comes from and give its scene id. Leave out passers-by and anything already known.',
  ].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You keep a story bible for a novelist. Answer with JSON only.' }],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.2,
      maxTokens: 1500,
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'world_scan',
              schema: SCAN_SCHEMA as unknown as Record<string, unknown>,
            },
          }
        : {}),
    },
    signal,
  )
  let raw: Raw
  try {
    raw = JSON.parse(res.text.replace(/^```(?:json)?|```$/g, '').trim()) as Raw
  } catch {
    return null
  }
  const proposals = checkScan(b, scan, raw)
  const scanned = { ...scan.scanned }
  for (const id of read) scanned[id] = textHash(b.vault.bodyOf(id))
  return { proposals, scan: { scanned, queue: [...scan.queue, ...proposals] } }
}
