import type { Goals } from './goals'
import type { Sprint } from './sprints'
import { join, type VaultFs } from './vault/fs'
import { META_DIR, Vault, type DayStats, type ProjectFile, type VaultSummary } from './vault/vault'

/**
 * What Home shows about a project without opening it: summary cache, daily words, sprints and
 * goals.
 */
export interface ProjectActivity {
  summary: VaultSummary | null
  days: Record<string, DayStats>
  sprints: Sprint[]
  goals: Goals
  createdAt?: string
}

export async function readActivity(fs: VaultFs): Promise<ProjectActivity> {
  const json = async <T>(p: string, fallback: T): Promise<T> => {
    try {
      return (await fs.exists(p)) ? (JSON.parse(await fs.read(p)) as T) : fallback
    } catch {
      return fallback
    }
  }
  const project = await json<Partial<ProjectFile>>(join(META_DIR, 'project.json'), {})
  return {
    summary: await Vault.readSummary(fs),
    days: await json<Record<string, DayStats>>(join(META_DIR, 'stats', 'days.json'), {}),
    sprints: await json<Sprint[]>(join(META_DIR, 'stats', 'sprints.json'), []),
    goals: project.goals ?? {},
    createdAt: project.createdAt,
  }
}

/** Adds daily words across projects. */
export function mergeDays(all: Record<string, DayStats>[]): Record<string, DayStats> {
  const out: Record<string, DayStats> = {}
  for (const days of all)
    for (const [d, s] of Object.entries(days)) {
      const o = (out[d] ??= { added: 0, removed: 0 })
      o.added += s.added
      o.removed += s.removed
      if (s.ai) o.ai = (o.ai ?? 0) + s.ai
      if (s.hours) {
        const h = (o.hours ??= Array<number>(24).fill(0))
        s.hours.forEach((n, i) => (h[i] = (h[i] ?? 0) + n))
      }
    }
  return out
}

/**
 * On track when the words written are at least where a straight line from the project's start to
 * the deadline says they should be today.
 */
export function onTrack(
  goals: Goals,
  words: number,
  createdAt: string | undefined,
  today: string,
): boolean {
  if (!goals.target || !goals.deadline) return true
  const start = new Date(`${(createdAt ?? today).slice(0, 10)}T12:00:00`).getTime()
  const end = new Date(`${goals.deadline}T12:00:00`).getTime()
  const now = new Date(`${today}T12:00:00`).getTime()
  if (end <= start) return words >= goals.target
  const expected = goals.target * Math.min(1, Math.max(0, (now - start) / (end - start)))
  return words >= expected
}
