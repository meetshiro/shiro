import { sceneInfo } from './meta'
import { structureLayout } from './structures/book'
import type { BookStructure } from './structures/parse'
import type { Vault } from './vault/vault'

/** One part of a book structure (an act), as the Board shows it. */
export interface PartProgress {
  name: string
  /** The share of the book it should hold, 0 to 100, from the structure. */
  planned: number
  words: number
  /** The words it should hold: its share of the book's target; null without a target. */
  aim: number | null
  scenes: number
  /** Scenes in it with no words yet. */
  empty: number
  /** How far along, 0 to 1: words against the aim with a target, else scenes started. */
  done: number
}

export interface BookProgress {
  words: number
  target: number | null
  /** The structure's parts, in order; empty when the book has no structure. */
  parts: PartProgress[]
  /** Each scene's aim in words, by id: its own target, else its share of its part. */
  aims: Record<string, number>
  /**
   * Where an aim that is a share comes from, by scene id: its part, the part's words and how many
   * scenes share them. A scene with its own target has none.
   */
  shares: Record<string, { part: string; words: number; scenes: number }>
}

/**
 * How much of the book exists, part by part. A scene's aim is its own `target` when it has one;
 * otherwise, with a book target and a structure, the scenes of a part share the part's words.
 * Without a structure no share is made up: the scenes written so far are rarely the whole book.
 * Without a target, a part is as far along as its scenes are started.
 */
export function bookProgress(v: Vault, s: BookStructure | null): BookProgress {
  const scenes = v.scenes()
  const t = v.project.goals?.target
  const target = typeof t === 'number' && t > 0 ? t : null
  const words = scenes.reduce((a, sc) => a + sc.words, 0)
  const aims: Record<string, number> = {}
  const shares: BookProgress['shares'] = {}
  const own = (id: string) => {
    const node = scenes.find((x) => x.id === id)
    const a = node ? sceneInfo(node).target : null
    return a && a > 0 ? a : null
  }
  const share = (ids: string[], total: number, part: string) => {
    // Scenes with their own target keep it; the others split what is left.
    const fixed = ids.reduce((a, id) => a + (own(id) ?? 0), 0)
    const rest = ids.filter((id) => own(id) === null)
    const left = Math.max(0, total - fixed)
    for (const id of ids) {
      const o = own(id)
      if (o !== null) aims[id] = o
      else if (rest.length) {
        aims[id] = Math.round(left / rest.length)
        shares[id] = { part, words: left, scenes: rest.length }
      }
    }
  }

  const parts: PartProgress[] = []
  if (s) {
    const layout = structureLayout(v, s)
    for (const p of layout.parts) {
      const ids = p.items.flatMap((x) => ('scene' in x ? [x.scene] : []))
      const mine = ids.map((id) => scenes.find((x) => x.id === id)!).filter(Boolean)
      const w = mine.reduce((a, sc) => a + sc.words, 0)
      const aim = target ? Math.round((p.aim / 100) * target) : null
      const started = mine.filter((sc) => sc.words > 0).length
      parts.push({
        name: p.part.name,
        planned: p.aim,
        words: w,
        aim,
        scenes: mine.length,
        empty: mine.length - started,
        done: aim ? Math.min(1, w / aim) : mine.length ? started / mine.length : 0,
      })
      if (aim) share(ids, aim, p.part.name)
    }
  }
  // Scenes with their own target and no share of a target still show it.
  for (const sc of scenes) if (!(sc.id in aims) && own(sc.id)) aims[sc.id] = own(sc.id)!
  return { words, target, parts, aims, shares }
}

/** A scene as `draftAims` weighs it. */
export interface AimedScene {
  id: string
  /** The words it holds now (a draft waiting for it counts). */
  words: number
  /** Its plan: its aim on the Board (`BookProgress.aims`), else none. */
  aim: number | null
  /** The writer's own target for it, kept whatever the book's length does. */
  own: number | null
}

/**
 * The least a scene still to draft is asked for, however far past its target the book is: one
 * call's worth, as the draft writes beats too short for a call of their own together. At 300, a
 * book of short scenes (a half-hour screenplay, 50 scenes of 200 words) could only overshoot.
 */
export const DRAFT_AIM_MIN = 150
/** How far a scene's aim moves off its plan to make up for the scenes before it. */
export const DRAFT_CATCH_UP = { least: 0.67, most: 1.5 } as const

const tens = (w: number) => Math.max(10, Math.round(w / 10) * 10)

/**
 * Each scene's aim for a draft that comes to the book's target (docs/start-with-ai, "Length in
 * words"). The Board's aims are each part's share split among its scenes: a part no scene opens
 * gives its share to none, and the plan falls short of the target. Here the plan is a weight: the
 * target, less the writer's own targets, is shared by the other scenes in proportion to their aims
 * (an even share without one), so the aims always add up to the target.
 *
 * Scenes in `todo` are still to write; the others count with the words they hold. What the written
 * scenes came to over or under their plan is made up by the scenes still to write, each at most
 * `DRAFT_CATCH_UP` off its plan and never under `DRAFT_AIM_MIN`. Without a target, the plan stands.
 * With every scene in `todo`, it is the plan alone.
 *
 * `pace`: what the run asked over what the model wrote for it. The scenes left are asked that much
 * more (or less), so a model that writes a steady 10% short writes what each needs; sharing the
 * shortfall alone made the asks rise through the book, and its last chapters half again as long.
 */
export function draftAims(
  target: number | null,
  scenes: AimedScene[],
  todo: Iterable<string>,
  pace = 1,
): Record<string, number> {
  const open = new Set(todo)
  const out: Record<string, number> = {}
  if (!target || target <= 0) {
    for (const s of scenes) {
      const a = s.own ?? s.aim
      if (open.has(s.id) && a && a > 0) out[s.id] = a
    }
    return out
  }
  const own = (s: AimedScene) => (s.own && s.own > 0 ? s.own : null)
  const free = scenes.filter((s) => own(s) === null)
  const aimed = free.flatMap((s) => (s.aim && s.aim > 0 ? [s.aim] : []))
  const usual = aimed.length ? aimed.reduce((a, b) => a + b, 0) / aimed.length : 1
  const weight = (s: AimedScene) => (s.aim && s.aim > 0 ? s.aim : usual)

  // The plan: what is left of the target after the writer's own targets, by weight.
  const fixed = scenes.reduce((a, s) => a + (own(s) ?? 0), 0)
  const all = free.reduce((a, s) => a + weight(s), 0)
  const pool = Math.max(target - fixed, free.length * DRAFT_AIM_MIN)
  const planned = (s: AimedScene) => (all ? (pool * weight(s)) / all : 0)

  // What the scenes still to write share: the target less what the others hold.
  const left = free.filter((s) => open.has(s.id))
  const held = scenes.reduce((a, s) => a + (open.has(s.id) ? (own(s) ?? 0) : s.words), 0)
  const share = left.reduce((a, s) => a + weight(s), 0)
  const rest = target - held
  for (const s of scenes) {
    if (!open.has(s.id)) continue
    const o = own(s)
    if (o !== null) {
      out[s.id] = o
      continue
    }
    const plan = planned(s)
    const even = share ? ((rest * weight(s)) / share) * pace : plan
    const w = Math.min(plan * DRAFT_CATCH_UP.most, Math.max(plan * DRAFT_CATCH_UP.least, even))
    out[s.id] = tens(Math.max(DRAFT_AIM_MIN, w))
  }
  return out
}
