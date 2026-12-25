import { splitLanded } from '@shiro/editor'

/** An edit Shiro made in a scene: the passage as it was (empty for words added) and as it is. */
export interface Landed {
  scene: string
  old: string
  new: string
  at: number
  /** An outside agent's name, when it wrote it rather than Shiro. */
  by?: string
  /** The edit this is a paragraph of (`landedParts`): its paragraphs are found in their order. */
  group?: string
  /**
   * Its wash was shown already, before the app reloaded: marked again hoverable only. (Within one
   * load, the editor knows which it washed.)
   */
  seen?: boolean
}

/** An outside agent's change stays to be marked this long, until a scene with its words opens. */
export const AGENT_LANDED_MS = 30 * 60_000

let groups = 0
/**
 * An edit as the editor marks it: a paragraph a mark (editor `splitLanded`). A whole scene written
 * by an agent was one mark over all of it, with one Undo for the whole scene.
 */
export function landedParts(
  scene: string,
  old: string,
  next: string,
  at: number,
  by?: string,
): Landed[] {
  const parts = splitLanded(old, next)
  const group = parts.length > 1 ? `${scene}:${at}:${++groups}` : undefined
  return parts.map((p) => ({
    scene,
    old: p.old,
    new: p.new,
    at,
    ...(by ? { by } : {}),
    ...(group ? { group } : {}),
  }))
}

const KEY = 'shiro.landed.'
const store = (): Storage | null => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/**
 * Keeps an outside agent's changes in a book for this session (the tab or window): the app
 * reloaded, they are marked again when their scene opens, hoverable with Undo, for as long as
 * they would have been.
 */
export function keepLanded(project: string, list: readonly Landed[]) {
  const s = store()
  if (!s) return
  const t = Date.now()
  const kept = list.filter((l) => l.by && t - l.at < AGENT_LANDED_MS).map(({ seen: _, ...l }) => l)
  try {
    if (kept.length) s.setItem(KEY + project, JSON.stringify(kept))
    else s.removeItem(KEY + project)
  } catch {
    // A full storage: the marks go with the reload, as before.
  }
}

/** An outside agent's changes kept for the book this session, their wash already shown. */
export function keptLanded(project: string): Landed[] {
  const s = store()
  if (!s) return []
  let raw: unknown
  try {
    raw = JSON.parse(s.getItem(KEY + project) ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const t = Date.now()
  const out: Landed[] = []
  for (const x of raw as Partial<Landed>[]) {
    if (
      !x ||
      typeof x.scene !== 'string' ||
      typeof x.old !== 'string' ||
      typeof x.new !== 'string' ||
      typeof x.at !== 'number' ||
      typeof x.by !== 'string' ||
      !(t - x.at < AGENT_LANDED_MS)
    )
      continue
    out.push({
      scene: x.scene,
      old: x.old,
      new: x.new,
      at: x.at,
      by: x.by,
      ...(typeof x.group === 'string' ? { group: x.group } : {}),
      seen: true,
    })
  }
  return out
}

/** The shortest a step of an agent's words is on screen: shorter, it no longer reads as writing. */
export const PLAY_STEP_MS = 110

/**
 * An agent's edit in the steps it is written in over `ms`: a sentence a step, or several when
 * there are more sentences than steps of `PLAY_STEP_MS` fit. A long scene went a sentence at a
 * time at least 60 ms apart whatever time it had, so its words landed while still being written
 * and the rest of the scene popped in at once.
 */
export function playSteps(text: string, ms: number): string[] {
  const sentences = (text.match(/[^.!?…\n]+(?:[.!?…]+[»”"’)]*\s*|\n+|$)/g) ?? [text]).filter(
    Boolean,
  )
  if (!sentences.length) return [text]
  const steps = Math.max(1, Math.min(sentences.length, Math.floor(ms / PLAY_STEP_MS)))
  const out: string[] = []
  for (let s = 1; s <= steps; s++)
    out.push(sentences.slice(0, Math.round((s * sentences.length) / steps)).join(''))
  return out
}
