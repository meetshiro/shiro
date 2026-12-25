/**
 * The cloud lease (docs/analysis section 10.5): in a cloud project one device reads at a time.
 * It holds a lease in the project's awareness (the presence co-editing already shares), renewed
 * every minute while it runs, and another device whose writer may edit takes it over when it
 * lapses. Each device keeps, for every claim it sees, when it last saw it renewed by its own
 * clock, so devices whose clocks disagree still agree on who holds it.
 */

/** A claim renewed this often. */
export const LEASE_RENEW_MS = 60_000
/** A claim not renewed for this long has lapsed. */
export const LEASE_TTL_MS = 150_000
/** A device that opens the project listens this long for a claim before making its own. */
export const LEASE_LISTEN_MS = 3_000

export interface LeaseClaim {
  /** The awareness client id of the device. */
  client: number
  /** The claim's counter: it moves at each renewal. */
  n: number
}

/** What a device remembers of the claims it sees. */
export class LeaseView {
  private seen = new Map<number, { n: number; at: number }>()

  /** Takes in the claims now in awareness, at this device's time. */
  observe(claims: LeaseClaim[], now: number): void {
    const present = new Set(claims.map((c) => c.client))
    for (const c of claims) {
      const was = this.seen.get(c.client)
      if (!was || was.n !== c.n) this.seen.set(c.client, { n: c.n, at: now })
    }
    for (const k of [...this.seen.keys()]) if (!present.has(k)) this.seen.delete(k)
  }

  /** Clients whose claims are fresh. */
  fresh(now: number): number[] {
    return [...this.seen.entries()].filter(([, s]) => now - s.at < LEASE_TTL_MS).map(([k]) => k)
  }

  /**
   * Who holds the lease: of the fresh claims, the lowest client id, so two devices that claim at
   * once agree on one. Null when nobody holds it.
   */
  holder(now: number): number | null {
    const f = this.fresh(now)
    return f.length ? Math.min(...f) : null
  }
}

/**
 * What this device does: `run` when it holds the lease, `claim` when nobody does and it may read,
 * `wait` when another device holds it. A device that may not read (its writer cannot edit, or it
 * has no model the policy allows) never claims, and gives the lease up.
 */
export function leaseStep(
  view: LeaseView,
  me: number,
  mayRead: boolean,
  claiming: boolean,
  now: number,
): 'run' | 'claim' | 'wait' | 'release' {
  if (!mayRead) return claiming ? 'release' : 'wait'
  const h = view.holder(now)
  if (h === me) return 'run'
  if (h === null) return 'claim'
  return claiming ? 'release' : 'wait'
}
