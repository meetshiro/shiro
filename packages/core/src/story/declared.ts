import { parseFile } from '../vault/frontmatter'
import type { Vault } from '../vault/vault'
import type { VaultFs } from '../vault/fs'
import { parseCheck, type CheckDef } from './checks'
import type { StoryData } from './data'
import { parseFactType, type FactType } from './facts'
import { LEDGER_DIR, liveReadings, parseScopeName, type Reading } from './ledger'

/**
 * What a project or a series declares in `.shiro/actions/` (docs/analysis 7.1, 12, 13.2): the fact
 * types of its trackers, and its checks, from a tracker's `checks` or a file of kind `check`. The
 * tracker kind itself (its prompt and editor) comes later; its declarations are read now.
 */
export interface Declarations {
  types: FactType[]
  /** Raw checks, read against the story with `checksOf`. */
  checks: { from: string; raw: Record<string, unknown>; prefix?: string }[]
}

export const ACTIONS_DIR = '.shiro/actions'

export function declarationsOf(files: Record<string, string>): Declarations {
  const out: Declarations = { types: [], checks: [] }
  for (const [name, text] of Object.entries(files)) {
    if (!name.endsWith('.md') || name.endsWith('.fr.md') || name.endsWith('.prompt.md')) continue
    let data: Record<string, unknown>
    try {
      data = parseFile(text).data
    } catch {
      continue
    }
    if (data.kind === 'tracker') {
      const id = typeof data.id === 'string' ? data.id : name.replace(/\.md$/, '')
      for (const t of Array.isArray(data.facts) ? data.facts : []) {
        const ft = parseFactType(t, name)
        if (ft) out.types.push(ft)
      }
      for (const c of Array.isArray(data.checks) ? data.checks : [])
        if (c && typeof c === 'object')
          out.checks.push({ from: name, raw: c as Record<string, unknown>, prefix: id })
    } else if (data.kind === 'check') out.checks.push({ from: name, raw: data })
  }
  return out
}

/** A tracker as a picker lists it: its id, its title, and its title in Shiro's other languages. */
type TrackerTitle = {
  id: string
  title: string
  titleFr?: string
  titleDe?: string
  titleEs?: string
  titleHi?: string
  titleJa?: string
}

/** The trackers among action files, for a picker: by id, with their titles. */
export function trackersIn(files: Record<string, string>): TrackerTitle[] {
  const out: TrackerTitle[] = []
  for (const [name, text] of Object.entries(files)) {
    let data: Record<string, unknown>
    try {
      data = parseFile(text).data
    } catch {
      continue
    }
    if (data.kind !== 'tracker') continue
    const id = typeof data.id === 'string' ? data.id : name.replace(/\.md$/, '')
    out.push({
      id,
      title: typeof data.title === 'string' ? data.title : id,
      ...(typeof data.title_fr === 'string' ? { titleFr: data.title_fr } : {}),
      ...(typeof data.title_de === 'string' ? { titleDe: data.title_de } : {}),
      ...(typeof data.title_es === 'string' ? { titleEs: data.title_es } : {}),
      ...(typeof data.title_hi === 'string' ? { titleHi: data.title_hi } : {}),
      ...(typeof data.title_ja === 'string' ? { titleJa: data.title_ja } : {}),
    })
  }
  return out
}

export async function readDeclarations(fs: VaultFs): Promise<Declarations> {
  if (!(await fs.exists(ACTIONS_DIR).catch(() => false))) return { types: [], checks: [] }
  const files: Record<string, string> = {}
  for (const e of await fs.list(ACTIONS_DIR))
    if (e.kind === 'file' && e.name.endsWith('.md'))
      files[e.name] = await fs.read(`${ACTIONS_DIR}/${e.name}`)
  return declarationsOf(files)
}

/** The checks declared, read against the story; ones that do not parse are named. */
export function checksOf(
  decl: Declarations,
  d: StoryData,
): { checks: CheckDef[]; problems: string[] } {
  const checks: CheckDef[] = []
  const problems: string[] = []
  for (const c of decl.checks) {
    const def = parseCheck(c.raw, { from: c.from, ...(c.prefix ? { idPrefix: c.prefix } : {}), d })
    if (def) checks.push(def)
    else problems.push(c.from)
  }
  return { checks, problems }
}

/** A book's live readings, by scene: found and kept, never rejected ones or stubs (5.4). */
export async function vaultReadings(vault: Vault): Promise<Map<string, Reading[]>> {
  const out = new Map<string, Reading[]>()
  const list = await vault.fs.list(LEDGER_DIR).catch(() => [])
  for (const e of list) {
    if (e.kind !== 'file' || !e.name.endsWith('.json')) continue
    const scope = e.name.slice(0, -5)
    if (parseScopeName(scope)?.kind !== 'scene') continue
    out.set(scope, liveReadings(await vault.ledger.read(scope)))
  }
  return out
}
