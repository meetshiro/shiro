/**
 * AI Setups as the writer's account keeps them (docs/ai/setups.md, pick 11B): the setups follow the
 * writer to every device they sign in on. Only names and model references: never a key, never a
 * word of a book. The app reads them into its AI store; the server keeps them as sent once they
 * pass `cleanAiSetups`. A model a device does not have (a download, a key) is passed over there.
 */
export type AiSetupKind = 'local' | 'light' | 'balanced' | 'best'
export type AiSetupCategory = 'write' | 'ask' | 'behind'

/**
 * The icon a setup can show (picks 2026-11-25: icon only, in ink). Shiro's three start on their
 * kind's (`SETUP_KIND_ICON`); a setup copied from one takes its icon. Kept with the setup in the
 * account, so it follows the writer like its name.
 */
export const SETUP_ICONS = [
  'laptop',
  'scale',
  'gem',
  'sparkles',
  'feather',
  'pen-line',
  'leaf',
  'moon',
  'flame',
  'zap',
  'shield',
  'coffee',
  'star',
  'mountain',
  'compass',
  'lightbulb',
] as const
export type SetupIcon = (typeof SETUP_ICONS)[number]
/** The icon a setup shows until the writer picks one. */
export const SETUP_KIND_ICON: Record<AiSetupKind, SetupIcon> = {
  local: 'laptop',
  light: 'feather',
  balanced: 'scale',
  best: 'gem',
}
export function isSetupIcon(v: unknown): v is SetupIcon {
  return (SETUP_ICONS as readonly unknown[]).includes(v)
}

export interface AiSetupModel {
  route: 'cloud' | 'key' | 'local'
  provider: string
  modelId: string
}

export interface AccountAiSetup {
  id: string
  kind: AiSetupKind
  name?: string
  icon?: SetupIcon
  chains: Partial<Record<AiSetupCategory, AiSetupModel[]>>
  leads?: Partial<Record<AiSetupCategory, AiSetupModel>>
}

export interface AccountAiSetups {
  setups: AccountAiSetup[]
  /** The setup the next new book starts on. */
  last?: string
  /**
   * Shiro's own setups this list has already been offered (`local`, `light`, ...). One Shiro ships
   * later is added to a list that has not seen it; one the writer deleted stays deleted. Missing:
   * the first three, Local, Balanced and Best.
   */
  known?: string[]
}

const KINDS: AiSetupKind[] = ['local', 'light', 'balanced', 'best']
const CATEGORIES: AiSetupCategory[] = ['write', 'ask', 'behind']
/** More than anyone needs, and few enough to keep the account small. */
export const MAX_AI_SETUPS = 24
const ID = /^[a-z0-9-]{1,40}$/

function model(raw: unknown): AiSetupModel | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.route !== 'cloud' && r.route !== 'key' && r.route !== 'local') return null
  if (typeof r.provider !== 'string' || !/^[a-z0-9-]{1,40}$/.test(r.provider)) return null
  if (typeof r.modelId !== 'string' || !r.modelId || r.modelId.length > 300) return null
  return { route: r.route, provider: r.provider, modelId: r.modelId }
}

/** The setups as sent, kept to their shape, or null when they are not setups at all. */
export function cleanAiSetups(raw: unknown): AccountAiSetups | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.setups)) return null
  const setups: AccountAiSetup[] = []
  for (const x of r.setups.slice(0, MAX_AI_SETUPS)) {
    if (!x || typeof x !== 'object') return null
    const s = x as Record<string, unknown>
    if (typeof s.id !== 'string' || !ID.test(s.id)) return null
    if (!KINDS.includes(s.kind as AiSetupKind)) return null
    if (setups.some((o) => o.id === s.id)) continue
    const chains: AccountAiSetup['chains'] = {}
    const leads: NonNullable<AccountAiSetup['leads']> = {}
    const rc = (s.chains ?? {}) as Record<string, unknown>
    const rl = (s.leads ?? {}) as Record<string, unknown>
    for (const c of CATEGORIES) {
      const ch = rc[c]
      if (Array.isArray(ch)) {
        const ms = ch.slice(0, 4).map(model)
        if (ms.some((m) => !m)) return null
        chains[c] = ms as AiSetupModel[]
      }
      if (rl[c] !== undefined) {
        const m = model(rl[c])
        if (!m) return null
        leads[c] = m
      }
    }
    const name = typeof s.name === 'string' ? s.name.trim().slice(0, 80) : ''
    // An icon this build does not know (a newer app's) is dropped, not refused: the setup syncs.
    const icon = isSetupIcon(s.icon) ? s.icon : undefined
    setups.push({
      id: s.id,
      kind: s.kind as AiSetupKind,
      ...(name ? { name } : {}),
      ...(icon ? { icon } : {}),
      chains,
      ...(Object.keys(leads).length ? { leads } : {}),
    })
  }
  const last = typeof r.last === 'string' && ID.test(r.last) ? r.last : undefined
  const known = Array.isArray(r.known)
    ? [...new Set(r.known.filter((k): k is string => typeof k === 'string' && ID.test(k)))].slice(
        0,
        MAX_AI_SETUPS,
      )
    : undefined
  return { setups, ...(last ? { last } : {}), ...(known ? { known } : {}) }
}
