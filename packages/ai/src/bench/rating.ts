/**
 * Ratings from pairwise verdicts (Bradley-Terry): each match gives the first player a share of the
 * win, 0 to 1, so a narrow verdict moves a rating less than a crushing one. Ratings are on the Elo
 * scale, centred on 1500: 400 points apart, the stronger wins about 91% of the shares.
 */
export interface Match {
  a: string
  b: string
  /** How much of the match `a` won, 0 to 1. */
  share: number
}

const ELO = 400 / Math.log(10)

export function fitRatings(matches: Match[], rounds = 3000): Record<string, number> {
  const players = [...new Set(matches.flatMap((m) => [m.a, m.b]))]
  const r = new Map(players.map((p) => [p, 0]))
  const degree = new Map(players.map((p) => [p, 0]))
  for (const m of matches) {
    degree.set(m.a, degree.get(m.a)! + 1)
    degree.set(m.b, degree.get(m.b)! + 1)
  }
  // A light pull towards the middle keeps an unbeaten player finite.
  const prior = 0.01
  for (let round = 0; round < rounds; round++) {
    const grad = new Map(players.map((p) => [p, -prior * r.get(p)!]))
    for (const m of matches) {
      const p = 1 / (1 + Math.exp(r.get(m.b)! - r.get(m.a)!))
      grad.set(m.a, grad.get(m.a)! + (m.share - p))
      grad.set(m.b, grad.get(m.b)! - (m.share - p))
    }
    for (const p of players) r.set(p, r.get(p)! + (2 * grad.get(p)!) / (degree.get(p)! + 1))
  }
  const mean = players.reduce((s, p) => s + r.get(p)!, 0) / (players.length || 1)
  return Object.fromEntries(players.map((p) => [p, Math.round(1500 + (r.get(p)! - mean) * ELO)]))
}

/**
 * Who meets whom: each player against the `k` players just above it by a first score, so a few
 * matches separate neighbours, where a rating needs them most.
 */
export function neighbourPairs(scores: Record<string, number>, k = 2): [string, string][] {
  const order = Object.entries(scores)
    .sort((x, y) => y[1] - x[1])
    .map(([p]) => p)
  const pairs: [string, string][] = []
  order.forEach((p, i) => {
    for (let j = Math.max(0, i - k); j < i; j++) pairs.push([order[j]!, p])
  })
  return pairs
}

export function allPairs(players: string[]): [string, string][] {
  const pairs: [string, string][] = []
  players.forEach((p, i) => players.slice(i + 1).forEach((q) => pairs.push([p, q])))
  return pairs
}
