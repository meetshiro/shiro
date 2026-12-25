import { isSetupIcon, type SetupIcon } from '@shiro/core'
import { CLOUD_DEFAULTS, FALLBACK_MODEL } from './cloud'
import type { ModelRef } from './providers'
import { CATEGORIES, dedupeChain, type Category, type ModelSettings } from './routing'
import type { ModelUse } from './uses'

/**
 * AI Setups (decided on 2026-11-16, picks 1A 2B 3B 4A 5A 6A 7A 8A 9B 10A 11B): each
 * book runs on one setup, a named set of the three model chains. Shiro ships three, Local, Balanced
 * and Best; the writer renames, duplicates and deletes them. A setup left alone is built from the
 * writer's sources, so it follows new keys, downloads and catalogue picks. Actions set apart and the
 * search model stay shared by every setup.
 *
 * A setup's kind is what it promises: `local` is a lock (only models on this computer run, on every
 * device and for every co-author, since the book keeps the kind beside the setup's id); `best` asks
 * for the strongest model of each source where the writing happens; `balanced` is Shiro's everyday
 * pick, as before setups; `light` (2026-12-02) asks for the cheapest model of each source
 * everywhere, Claude Haiku on Shiro Cloud and with an Anthropic key.
 */
export type SetupKind = 'local' | 'light' | 'balanced' | 'best'
/** Shiro's own setups, in the order they are shown: from the lightest on credits to the dearest. */
export const SETUP_KINDS: SetupKind[] = ['local', 'light', 'balanced', 'best']
/** The setups Shiro shipped first: a list saved before `known` was kept has seen these. */
const FIRST_KINDS: SetupKind[] = ['local', 'balanced', 'best']

export interface Setup {
  /** `local`, `balanced` and `best` for Shiro's own; a random id for the writer's. */
  id: string
  kind: SetupKind
  /** The writer's name for it. Shiro's own have none until renamed: their name is translated. */
  name?: string
  /** The writer's icon for it. Missing: its kind's (`SETUP_KIND_ICON`). */
  icon?: SetupIcon
  /** Each category's chain once edited. Missing: built from the sources. */
  chains: Partial<Record<Category, ModelRef[]>>
  /** A category's first model when its fallbacks are still built (the chat's pick, "Make default"). */
  leads?: Partial<Record<Category, ModelRef>>
}

/** Shiro's own setups, as they ship. */
export function shiroSetups(): Setup[] {
  return SETUP_KINDS.map((kind) => ({ id: kind, kind, chains: {} }))
}

export function isShiroSetup(s: Pick<Setup, 'id'>): boolean {
  return (SETUP_KINDS as string[]).includes(s.id)
}

/** Whether a setup is still as Shiro builds it: nothing edited, nothing led. */
export function isUntouched(s: Setup): boolean {
  return !CATEGORIES.some((c) => s.chains[c]) && !Object.values(s.leads ?? {}).some((r) => !!r)
}

/** A setup's chains as the routing reads them, with the shared parts of the settings. */
export function setupSettings(
  s: Setup,
  shared: Pick<ModelSettings, 'actions' | 'search'>,
): ModelSettings {
  return {
    chains: s.chains,
    ...(s.leads && Object.keys(s.leads).length ? { leads: s.leads } : {}),
    ...(shared.actions ? { actions: shared.actions } : {}),
    ...(shared.search ? { search: shared.search } : {}),
  }
}

/** Only the models a setup may hold: a Local setup holds models on this computer only. */
export function setupAllows(kind: SetupKind, r: ModelRef): boolean {
  return kind !== 'local' || r.route === 'local'
}

/**
 * What an action asks of its sources under a setup: Best asks for the strongest model wherever the
 * writing and asking happen (Shiro's own pick there is the Max model), and leaves the small jobs
 * behind the scenes on small models.
 */
export function useUnder(kind: SetupKind, u: ModelUse): ModelUse {
  // Light: the fast kind of each source for everything, Shiro's lighter model on Cloud.
  // Small jobs already run on the fast kind, as in every setup.
  if (kind === 'light') {
    if (u.size === 'fast') return u
    const { own: _own, ...rest } = u
    void _own
    return { ...rest, size: 'fast', cloud: FALLBACK_MODEL }
  }
  if (kind !== 'best' || u.size !== 'everyday') return u
  return { ...u, size: 'best', cloud: CLOUD_DEFAULTS.max }
}

/**
 * Saved setups, or Shiro's own. `known` is the Shiro setups the saved list was already offered
 * (`AccountAiSetups.known`): one Shiro ships after that is added in its place, one the writer
 * deleted is not.
 */
export function loadSetups(saved: unknown, known?: readonly string[]): Setup[] {
  const list = Array.isArray(saved) ? (saved as Partial<Setup>[]) : []
  const out: Setup[] = []
  for (const s of list) {
    if (!s || typeof s.id !== 'string' || !SETUP_KINDS.includes(s.kind as SetupKind)) continue
    if (out.some((o) => o.id === s.id)) continue
    const chains: Setup['chains'] = {}
    for (const c of CATEGORIES) {
      const ch = s.chains?.[c]
      if (Array.isArray(ch)) chains[c] = dedupeChain(ch).filter((r) => setupAllows(s.kind!, r))
    }
    const leads: Setup['leads'] = {}
    for (const c of CATEGORIES) {
      const l = s.leads?.[c]
      if (l && !chains[c] && setupAllows(s.kind!, l)) leads[c] = l
    }
    out.push({
      id: s.id,
      kind: s.kind as SetupKind,
      ...(typeof s.name === 'string' && s.name.trim() ? { name: s.name.trim() } : {}),
      ...(isSetupIcon(s.icon) ? { icon: s.icon } : {}),
      chains,
      ...(Object.keys(leads).length ? { leads } : {}),
    })
  }
  if (!out.length) return shiroSetups()
  const seen = known ?? FIRST_KINDS
  for (const kind of SETUP_KINDS) {
    if (seen.includes(kind) || out.some((s) => s.id === kind)) continue
    insertShiro(out, { id: kind, kind, chains: {} })
  }
  return out
}

/** Puts one of Shiro's setups back in its place among the others: after the kinds before it. */
export function insertShiro(list: Setup[], s: Setup): void {
  const after = SETUP_KINDS.slice(SETUP_KINDS.indexOf(s.kind) + 1)
  const at = list.findIndex((x) => isShiroSetup(x) && after.includes(x.kind))
  if (at < 0) list.push(s)
  else list.splice(at, 0, s)
}

/**
 * The setup a writer's first book starts on (pick 8A): Balanced with hosted AI or a key, Local with
 * only models on this computer, Balanced on Shiro's free allowance when there is nothing yet.
 */
export function firstKind(sources: { hosted: boolean; keys: boolean; local: boolean }): SetupKind {
  if (sources.hosted || sources.keys) return 'balanced'
  return sources.local ? 'local' : 'balanced'
}

/** A setup by id, else the first of the same kind, else Balanced, else the first there is. */
export function findSetup(
  setups: Setup[],
  id: string | null | undefined,
  kind?: SetupKind | null,
): Setup | null {
  return (
    (id ? setups.find((s) => s.id === id) : undefined) ??
    (kind
      ? (setups.find((s) => s.id === kind) ?? setups.find((s) => s.kind === kind))
      : undefined) ??
    setups.find((s) => s.id === 'balanced') ??
    setups[0] ??
    null
  )
}

/** A new id for a writer's setup. */
export function newSetupId(taken: string[]): string {
  for (;;) {
    const id = `s-${Math.random().toString(36).slice(2, 8)}`
    if (!taken.includes(id)) return id
  }
}
