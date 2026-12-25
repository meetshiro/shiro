import { currentSearch } from './catalogue'
import type { ModelRef } from './providers'

/**
 * Models as chains (Settings › Models, decided on 2026-11-12): each category of work
 * has a model and up to three fallbacks, from any source (Shiro, the writer's keys, this
 * computer). Everything that runs on a model is an action (`uses.ts`); an action can be set apart
 * on a model of its own, and its fallbacks stay the category's. A category left alone runs on a
 * chain Shiro builds from the writer's sources (`buildChain`).
 */
export type Category = 'write' | 'ask' | 'behind'
export const CATEGORIES: Category[] = ['write', 'ask', 'behind']

/** A model and its fallbacks: never more than this. */
export const MAX_CHAIN = 4

export interface ModelSettings {
  /** Each category's chain, first model first. Missing: Shiro builds it from the sources. */
  chains: Partial<Record<Category, ModelRef[]>>
  /**
   * A category's first model when its fallbacks are still built from the sources: what a writer
   * chose before chains, or as "Make default" in the picker.
   */
  leads?: Partial<Record<Category, ModelRef>>
  /** Actions set apart on a model of their own, by key (`shiro/chat`, `com.meetshiro.core/tighter`). */
  actions?: Record<string, ModelRef>
  /** The search model (docs/search): its own choice, among search models only. */
  search?: ModelRef
}

/** One model per entry, in order, at most `MAX_CHAIN`. */
export function dedupeChain(refs: (ModelRef | null | undefined)[]): ModelRef[] {
  const out: ModelRef[] = []
  for (const r of refs) {
    if (r && !out.some((o) => sameRef(o, r))) out.push(r)
    if (out.length === MAX_CHAIN) break
  }
  return out
}

/**
 * The chain an action runs on from the saved settings alone: its own model first when it is set
 * apart, then its category's chain. Empty when the category was never edited: the store fills it
 * with `buildChain`.
 */
export function savedChain(
  use: { key: string; category: Category },
  account: ModelSettings,
): ModelRef[] {
  const c = use.category
  return dedupeChain([account.actions?.[use.key], ...(account.chains[c] ?? [account.leads?.[c]])])
}

/**
 * Models chosen per task before everything became an action: the tasks that were one feature
 * move to its built-in action; the rest follow their category again.
 */
const TASK_ACTIONS: Record<string, string> = {
  chat: 'shiro/chat',
  title: 'shiro/titles',
  suggest: 'shiro/suggestions',
  open: 'shiro/opening',
  picture: 'shiro/picture-names',
}

/**
 * Saved settings from before: the main model leads the Write and Ask chains, the small model the
 * one behind the scenes, with fallbacks built from the sources; the search model and the tasks
 * that were one feature keep their model. From when a switch chose between one model and one per
 * task, the tasks' own models were hidden and unused: they must not start applying now.
 */
export function migrateModelSettings(
  saved:
    | (Partial<ModelSettings> & {
        oneModel?: boolean
        main?: ModelRef | null
        quick?: ModelRef | null
        perTask?: Partial<Record<string, ModelRef>>
      })
    | undefined,
): ModelSettings {
  const { oneModel, main, quick, perTask, ...rest } = saved ?? {}
  const chains: ModelSettings['chains'] = {}
  for (const c of CATEGORIES) {
    const saved = rest.chains?.[c]
    if (Array.isArray(saved)) chains[c] = dedupeChain(saved)
  }
  const leads: ModelSettings['leads'] = {}
  for (const c of CATEGORIES) {
    const lead = rest.leads?.[c] ?? (c === 'behind' ? quick : main)
    if (lead && !chains[c]) leads[c] = lead
  }
  const actions: Record<string, ModelRef> = {}
  if (oneModel !== true)
    for (const [task, key] of Object.entries(TASK_ACTIONS)) {
      const r = perTask?.[task]
      if (r) actions[key] = r
    }
  Object.assign(actions, rest.actions ?? {})
  const chosen = rest.search ?? perTask?.embeddings
  const search = chosen ? currentSearch(chosen) : chosen
  return {
    chains,
    ...(Object.keys(leads).length ? { leads } : {}),
    ...(Object.keys(actions).length ? { actions } : {}),
    ...(search ? { search } : {}),
  }
}

export function sameRef(a: ModelRef | null | undefined, b: ModelRef | null | undefined): boolean {
  return !!a && !!b && a.route === b.route && a.provider === b.provider && a.modelId === b.modelId
}

export function refKey(r: ModelRef): string {
  return `${r.provider}:${r.modelId}`
}
