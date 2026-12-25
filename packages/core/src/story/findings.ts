import { CONTINUITY_FILE, findingId, readContinuity, type ContinuityFinding } from '../continuity'
import { FINDINGS_FILE } from '../sync/roles'
import type { VaultFs } from '../vault/fs'

/**
 * Findings (docs/analysis section 13.1): one open shape for what every check finds, rule, AI or
 * plugin. `.shiro/findings.json` holds what the writer dismissed (with who and when), what a
 * commenter proposed to dismiss, the last results of AI checks, and each check's switch and
 * severity in this project. It is held by finding id (5.2). The old `.shiro/continuity.json` is
 * read once: its dismissals and its AI findings carry over with their ids.
 */

export type Severity = 'error' | 'warning' | 'note'
export const SEVERITIES: readonly Severity[] = ['error', 'warning', 'note']

export interface FindingPassage {
  scene: string
  title: string
  quote?: string
}

export interface Finding {
  /** Stable: `findingId(check, …what it is about)`, so a dismissal holds. */
  id: string
  check: string
  severity: Severity
  /** In the project's language. */
  message: string
  passages: FindingPassage[]
  /** Entries it is about, by id. */
  subjects?: string[]
  /** Ids of found readings it rests on, offered for Keep or Reject. */
  restsOn?: string[]
  data?: Record<string, unknown>
  by: 'rule' | 'ai' | `plugin:${string}`
}

export const FINDINGS_VERSION = 1

export interface Dismissal {
  by?: string
  when?: string
}

export interface CheckPrefs {
  on?: boolean
  severity?: Severity
  /** The check ran out of time; not run again until it is edited (13.4). */
  tooSlow?: string
}

export interface FindingsFile {
  v: number
  dismissed: Record<string, Dismissal>
  /** A commenter's proposals to dismiss, which an editor accepts. */
  proposed: Record<string, Dismissal>
  /** The last results of AI checks, by check id. */
  results: Record<string, { when?: string; findings: Finding[] }>
  /** Each check's switch and severity in this project. */
  checks: Record<string, CheckPrefs>
  [k: string]: unknown
}

export const emptyFindings = (): FindingsFile => ({
  v: FINDINGS_VERSION,
  dismissed: {},
  proposed: {},
  results: {},
  checks: {},
})

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

export function parseFindings(text: string | null): FindingsFile {
  let j: Record<string, unknown>
  try {
    j = obj(JSON.parse(text ?? ''))
  } catch {
    j = {}
  }
  const f = emptyFindings()
  for (const [k, v] of Object.entries(j)) if (!(k in f)) f[k] = v
  for (const [id, d] of Object.entries(obj(j.dismissed))) f.dismissed[id] = obj(d) as Dismissal
  for (const [id, d] of Object.entries(obj(j.proposed))) f.proposed[id] = obj(d) as Dismissal
  for (const [id, r] of Object.entries(obj(j.results))) {
    const list = Array.isArray(obj(r).findings) ? (obj(r).findings as unknown[]) : []
    f.results[id] = {
      ...(typeof obj(r).when === 'string' ? { when: obj(r).when as string } : {}),
      findings: list.filter(
        (x): x is Finding => !!x && typeof x === 'object' && typeof (x as Finding).id === 'string',
      ),
    }
  }
  for (const [id, p] of Object.entries(obj(j.checks))) {
    const o = obj(p)
    f.checks[id] = {
      ...(typeof o.on === 'boolean' ? { on: o.on } : {}),
      ...(SEVERITIES.includes(o.severity as Severity) ? { severity: o.severity as Severity } : {}),
      ...(typeof o.tooSlow === 'string' ? { tooSlow: o.tooSlow } : {}),
    }
  }
  return f
}

export const serializeFindings = (f: FindingsFile) => `${JSON.stringify(f, null, 2)}\n`

/** A finding of today's AI pass in the new shape, with its id. */
export function fromContinuity(c: ContinuityFinding): Finding {
  return {
    id: c.id,
    check:
      c.kind === 'text'
        ? 'continuity-text'
        : c.kind === 'place'
          ? 'one-place'
          : c.kind === 'death'
            ? 'not-after-death'
            : 'only-up',
    severity: 'warning',
    message: c.kind === 'text' ? c.message : '',
    passages: c.passages,
    by: c.kind === 'text' ? 'ai' : 'rule',
  }
}

/**
 * Reads `.shiro/findings.json`, and the first time, `.shiro/continuity.json` into it: its
 * dismissals and its AI findings keep their ids, so what the writer dismissed stays dismissed.
 */
export async function readFindings(fs: VaultFs): Promise<{ file: FindingsFile; moved: boolean }> {
  if (await fs.exists(FINDINGS_FILE))
    return { file: parseFindings(await fs.read(FINDINGS_FILE)), moved: false }
  const file = emptyFindings()
  if (!(await fs.exists(CONTINUITY_FILE))) return { file, moved: false }
  const old = readContinuity(await fs.read(CONTINUITY_FILE))
  for (const id of old.dismissed) file.dismissed[id] = {}
  const text = old.found.filter((x) => x.kind === 'text').map(fromContinuity)
  if (text.length) file.results['continuity-text'] = { findings: text }
  return { file, moved: true }
}

export async function writeFindings(fs: VaultFs, f: FindingsFile): Promise<void> {
  await fs.mkdir('.shiro')
  await fs.write(FINDINGS_FILE, serializeFindings(f))
}

export { findingId }
