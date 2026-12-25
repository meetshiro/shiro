import type { Vault, VaultFs } from '@shiro/core'
import { PROVENANCE_FILE, type Origin } from './changes'
import { countWords, normalise } from './text'
import type { GeneratedMedia } from '../images'

/**
 * The AI use report (AI System section 10): how much AI-generated and AI-assisted text is still in
 * the book, read from the provenance log against the current text. A passage counts as kept when
 * its sentences are still there word for word, as edited when most of its wording survives, and
 * as gone otherwise. Generated text stays generated however much it was edited, as KDP asks.
 */

export interface ProvenanceLine {
  at: string
  scene: string
  origin: Origin
  words: number
  text: string
  model: string
  skills: string[]
  /** The change set, or null for text accepted in the editor. */
  change: string | null
  /** Kept as an alternative of the scene, not in the book. */
  alternative?: string
  /** Written into a translation of the book (translate.ts), not the original. */
  lang?: string
}

export interface OriginTally {
  /** Words still in the book, unchanged. */
  kept: number
  /** Words still in the book that the writer has changed since. */
  edited: number
}

export interface SceneUse {
  id: string
  title: string
  words: number
  generated: number
  assisted: number
}

/** KDP's question for text: how much, and how much it was edited. */
export interface KdpTextAnswer {
  extent: 'none' | 'some' | 'entire'
  editing: 'minimal' | 'extensive' | null
}

export interface AiUseReport {
  at: string
  words: number
  generated: OriginTally
  assisted: OriginTally
  models: { name: string; words: number }[]
  skills: string[]
  scenes: SceneUse[]
  kdp: KdpTextAnswer
  /** The value for the KDP checklist's AI question. */
  aiUse: 'none' | 'assisted' | 'generated'
  /** Images made with Shiro that are still in the World or the book. */
  images: GeneratedMedia[]
}

/** Above this share of the book, KDP's answer is "entire work". */
export const ENTIRE_SHARE = 0.9
/** Above this share of generated words changed, the editing counts as extensive. */
export const EXTENSIVE_SHARE = 0.5

export function readProvenance(vault: Vault): Promise<ProvenanceLine[]> {
  return readProvenanceFrom(vault.fs)
}

/** The provenance log of a project not open, from its files. */
export async function readProvenanceFrom(fs: VaultFs): Promise<ProvenanceLine[]> {
  if (!(await fs.exists(PROVENANCE_FILE))) return []
  const out: ProvenanceLine[] = []
  for (const line of (await fs.read(PROVENANCE_FILE)).split('\n')) {
    if (!line.trim()) continue
    try {
      const p = JSON.parse(line) as ProvenanceLine
      // Translations have their own count (Publish › Translations): the original's report is
      // about the original.
      if (p.lang) continue
      if (p.scene && p.text && (p.origin === 'generated' || p.origin === 'assisted')) out.push(p)
    } catch {
      // A torn line from a crash is skipped; the rest of the log still counts.
    }
  }
  return out
}

const norm = (s: string) => normalise(s).text.toLowerCase().replace(/\s+/g, ' ').trim()

function sentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => countWords(s) > 0)
}

function trigrams(s: string): string[] {
  const w = norm(s).match(/[\p{L}\p{M}\p{N}'-]+/gu) ?? []
  const out: string[] = []
  for (let i = 0; i + 2 < w.length; i++) out.push(`${w[i]} ${w[i + 1]} ${w[i + 2]}`)
  return out
}

export async function aiUseReport(
  vault: Vault,
  now = new Date(),
  images: GeneratedMedia[] = [],
): Promise<AiUseReport> {
  const log = await readProvenance(vault)
  const scenes = vault.scenes()
  const bodies = new Map<string, { text: string; grams: Set<string> }>()
  for (const s of scenes) {
    const body = (await vault.readScene(s.id)).body
    bodies.set(s.id, { text: norm(body), grams: new Set(trigrams(body)) })
  }

  const tally = { generated: { kept: 0, edited: 0 }, assisted: { kept: 0, edited: 0 } }
  const perScene = new Map<string, { generated: number; assisted: number }>()
  const models = new Map<string, number>()
  const skills = new Set<string>()
  // A sentence counts once, under the first origin that claims it, generated first.
  const claimed = new Set<string>()
  const ordered = [
    ...log.filter((l) => l.origin === 'generated'),
    ...log.filter((l) => l.origin === 'assisted'),
  ]
  for (const l of ordered) {
    const b = bodies.get(l.scene)
    if (!b) continue
    let still = 0
    for (const s of sentences(l.text)) {
      const n = norm(s)
      const key = `${l.scene}\u0000${n}`
      if (claimed.has(key)) continue
      const words = countWords(s)
      if (b.text.includes(n)) {
        tally[l.origin].kept += words
      } else {
        const g = trigrams(s)
        if (!g.length || g.filter((x) => b.grams.has(x)).length / g.length < 0.5) continue
        tally[l.origin].edited += words
      }
      claimed.add(key)
      still += words
    }
    if (!still) continue
    const row = perScene.get(l.scene) ?? { generated: 0, assisted: 0 }
    row[l.origin] += still
    perScene.set(l.scene, row)
    models.set(l.model, (models.get(l.model) ?? 0) + still)
    for (const k of l.skills ?? []) skills.add(k)
  }

  const words = scenes.reduce((n, s) => n + s.words, 0)
  const gen = tally.generated.kept + tally.generated.edited
  const share = words ? gen / words : 0
  const kdp: KdpTextAnswer = gen
    ? {
        extent: share >= ENTIRE_SHARE ? 'entire' : 'some',
        editing: tally.generated.edited / gen >= EXTENSIVE_SHARE ? 'extensive' : 'minimal',
      }
    : { extent: 'none', editing: null }
  const assisted = tally.assisted.kept + tally.assisted.edited
  return {
    at: now.toISOString(),
    words,
    generated: tally.generated,
    assisted: tally.assisted,
    models: [...models].map(([name, w]) => ({ name, words: w })).sort((a, b) => b.words - a.words),
    skills: [...skills].sort(),
    scenes: scenes
      .filter((s) => perScene.has(s.id))
      .map((s) => ({ id: s.id, title: s.title, words: s.words, ...perScene.get(s.id)! })),
    kdp,
    aiUse: gen ? 'generated' : assisted ? 'assisted' : 'none',
    images,
  }
}
