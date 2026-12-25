import { LOCAL_MODELS, looksLikeEmbedding } from './catalogue'
import { fillKind } from './kinds'
import type { ModelRef } from './providers'
import { dedupeChain, MAX_CHAIN } from './routing'
import { cloudPick, type ModelUse } from './uses'

/**
 * Chains Shiro builds from the writer's sources (Settings › Models, pick 5A on 2026-11-12): the model
 * Shiro would use for the action, then the same model on the writer's key, then the closest model on
 * this computer. Small jobs start with the payer of the writer's own first model and never borrow
 * Shiro's credits when that model is the writer's own.
 */

type Route = ModelRef['route']

const localModel = (r: ModelRef) =>
  LOCAL_MODELS.find((m) => m.id === r.modelId || m.files.some((f) => f.file === r.modelId))

/** A local model meant for titles, tags and summaries, not for drafting. */
export function isSmallModel(r: ModelRef): boolean {
  const tier = localModel(r)?.tier
  return tier === 'tiny' || tier === 'starter'
}

/** The local model closest to what an action wants: small for small jobs, the best prose otherwise. */
function closestLocal(use: ModelUse, locals: ModelRef[]): ModelRef | null {
  if (!locals.length) return null
  const fast = use.size === 'fast'
  const prose = (r: ModelRef) => localModel(r)?.profile.prose.en ?? 0
  const ranked = [...locals].sort((a, b) => {
    const small = Number(isSmallModel(b)) - Number(isSmallModel(a))
    if (small) return fast ? small : -small
    return fast ? prose(a) - prose(b) : prose(b) - prose(a)
  })
  return ranked[0] ?? null
}

export interface BuildOptions {
  /**
   * The model the writer leads with: the chain falls back to the same model by other payers first.
   * It is not part of the result; the caller puts it first.
   */
  lead?: ModelRef | null
  /** The payer the writer leads with, tried first. For small jobs, a writer's own payer drops Shiro. */
  payer?: ModelRef['route'] | null
  /** Only models that pass, e.g. models that see images for naming pictures. */
  can?: (r: ModelRef) => boolean
}

/**
 * The fallbacks for an action from the models the writer can use now (`refs`, any source), at most
 * four, one per payer. Empty when nothing fits.
 */
export function buildChain(use: ModelUse, refs: ModelRef[], opts: BuildOptions = {}): ModelRef[] {
  const usable = refs.filter((r) => !looksLikeEmbedding(r.modelId) && (opts.can?.(r) ?? true))
  const want = { kind: use.size, modelId: cloudPick(use) }
  const payer = opts.payer ?? opts.lead?.route ?? null
  let order: Route[] = ['cloud', 'key', 'local']
  if (payer) {
    order = [payer, ...order.filter((r) => r !== payer)]
    // A writer who leads with their own key or their computer pays nothing to Shiro for small jobs.
    if (use.category === 'behind' && payer !== 'cloud') order = order.filter((r) => r !== 'cloud')
  }
  const steps: ModelRef[] = []
  const lead = opts.lead && (opts.can?.(opts.lead) ?? true) ? opts.lead : null
  for (const route of order) {
    const of = usable.filter((r) => r.route === route)
    if (route === 'local') {
      const near = closestLocal(use, of)
      if (near) steps.push(near)
      continue
    }
    // The same model as the step before, by another payer, before Shiro's own pick for the task.
    const prev = steps.at(-1) ?? lead
    const hit = prev ? fillKind({ kind: want.kind, modelId: prev.modelId }, of) : fillKind(want, of)
    if (hit) steps.push(hit)
  }
  return dedupeChain(steps).slice(0, MAX_CHAIN)
}

/** Why a run moved on to the next model of its chain (pick 3A: only before a reply starts). */
export type FallbackWhy =
  | 'credits'
  | 'key'
  | 'rate'
  | 'busy'
  | 'offline'
  | 'missing'
  | 'unready'
  | 'locked'
  // Shiro's free allowance does not run it: Max, or a model that comes with a plan.
  | 'plan'
  | 'other'

/** A run that moved on: the quiet line under the reply and in the AI history (pick 4A). */
export interface Fallback {
  from: ModelRef
  to: ModelRef
  why: FallbackWhy
}
