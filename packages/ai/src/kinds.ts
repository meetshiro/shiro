import { HOSTED_MODELS, pickOf, plainId, type ModelPick } from './catalogue'
import type { ModelRef } from './providers'

/**
 * Kinds of model (docs/ai/payers.md): an action asks for a kind, best, everyday or fast, and each
 * payer fills it with what it has. Shiro Cloud's fast model is GPT-6 Luna; a writer with only an
 * Anthropic key gets Claude Haiku for the same jobs, never an error and never their big model.
 */

/** The same model whichever route names it: OpenRouter writes `anthropic/claude-sonnet-5.5`. */
const bare = plainId

/** The kind of a model Shiro has measured, whichever route it comes by. */
export function kindOf(ref: ModelRef): ModelPick | undefined {
  if (ref.provider === 'shiro') return HOSTED_MODELS.find((m) => m.id === ref.modelId)?.pick
  return pickOf(ref.provider, ref.modelId)?.pick
}

/** Kinds to try in turn when the one asked for is missing: cheaper first for fast work. */
const NEAREST: Record<ModelPick, ModelPick[]> = {
  fast: ['fast', 'everyday', 'best'],
  everyday: ['everyday', 'best', 'fast'],
  best: ['best', 'everyday', 'fast'],
}

/**
 * The model among `options` that best stands in for `want`: the same model if a payer offers it,
 * else one of the same kind, else the nearest kind. Models Shiro has not measured are left out:
 * nothing says what they are for. Order in `options` breaks ties.
 */
export function fillKind(
  want: { kind: ModelPick; modelId?: string },
  options: ModelRef[],
): ModelRef | null {
  if (want.modelId) {
    const same = options.find((o) => bare(o.modelId) === bare(want.modelId!))
    if (same) return same
  }
  for (const kind of NEAREST[want.kind]) {
    const hit = options.find((o) => kindOf(o) === kind)
    if (hit) return hit
  }
  return null
}
