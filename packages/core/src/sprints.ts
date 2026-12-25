import { localDay, ownWords, type DayStats } from './vault/vault'

/** A finished writing sprint, kept in `.shiro/stats/sprints.json`. */
export interface Sprint {
  /** When it started, as an ISO date and time. */
  at: string
  /** Minutes planned. */
  minutes: number
  /** Seconds actually spent writing, pauses left out. */
  seconds: number
  /** Words written: added minus removed, never below zero. */
  words: number
  /** The word target, when one was set. */
  target?: number
  /** The scene it was started on, from the Board or Write. */
  scene?: string
  /** What the writer left for next time: where they stopped, what comes next. */
  note?: string
  /** Words written in each minute of writing, pauses left out; missing in older sprints. */
  perMinute?: number[]
}

/** The last note left on a scene after a sprint, with when. Null when there is none. */
export function lastNote(sprints: Sprint[], scene: string): { note: string; at: string } | null {
  for (let i = sprints.length - 1; i >= 0; i--) {
    const s = sprints[i]!
    if (s.scene === scene && s.note?.trim()) return { note: s.note.trim(), at: s.at }
  }
  return null
}

/** The last note left after any sprint, with its scene. */
export function latestNote(sprints: Sprint[]): { note: string; at: string; scene: string } | null {
  for (let i = sprints.length - 1; i >= 0; i--) {
    const s = sprints[i]!
    if (s.scene && s.note?.trim()) return { note: s.note.trim(), at: s.at, scene: s.scene }
  }
  return null
}

/** The day's tally when a sprint starts, so its words can be told from the rest of the day's. */
export interface SprintBase {
  day: string
  added: number
  removed: number
  /** Words from Shiro so far that day; missing in a sprint saved before they were counted. */
  ai?: number
}

export function sprintBase(days: Record<string, DayStats>, day: string): SprintBase {
  const d = days[day]
  return { day, added: d?.added ?? 0, removed: d?.removed ?? 0, ai: d?.ai ?? 0 }
}

/**
 * The writer's own words since `base` was taken, from the same daily tally as the goal ring, so a
 * sprint that runs past midnight counts both days. Words accepted from Shiro are not the writer's,
 * and cutting never takes words off: a sprint spent revising is not a sprint of nothing.
 */
export function sprintWords(days: Record<string, DayStats>, base: SprintBase): number {
  let own = -ownWords(base)
  for (const [day, s] of Object.entries(days)) if (day >= base.day) own += ownWords(s)
  return Math.max(0, own)
}

/** Words a minute, rounded; zero for a sprint shorter than a few seconds. */
export function sprintPace(words: number, seconds: number): number {
  return seconds >= 10 ? Math.round((60 * words) / seconds) : 0
}

export interface SprintTotals {
  count: number
  words: number
  minutes: number
  /** Words a minute over all of them. */
  pace: number
  /** The sprint with the most words. */
  best: Sprint | null
}

/** Totals for the sprints started on or after `from` (YYYY-MM-DD, local). */
export function sprintTotals(sprints: Sprint[], from = ''): SprintTotals {
  let count = 0
  let words = 0
  let seconds = 0
  let best: Sprint | null = null
  for (const s of sprints) {
    if (localDay(new Date(s.at)) < from) continue
    count++
    words += s.words
    seconds += s.seconds
    if (!best || s.words > best.words) best = s
  }
  return { count, words, minutes: Math.round(seconds / 60), pace: sprintPace(words, seconds), best }
}

/** Sprints across projects, the most recent first. */
export function mergeSprints<T extends Sprint>(all: T[][]): T[] {
  return all.flat().sort((a, b) => b.at.localeCompare(a.at))
}

/**
 * The writer's usual pace in words a minute: over their last twenty sprints of five minutes or
 * more. Null until there are three, so one odd sprint does not set it.
 */
export function usualPace(sprints: Sprint[]): number | null {
  const real = sprints.filter((s) => s.seconds >= 300).slice(-20)
  if (real.length < 3) return null
  const words = real.reduce((a, s) => a + s.words, 0)
  const seconds = real.reduce((a, s) => a + s.seconds, 0)
  return sprintPace(words, seconds) || null
}

/** A word target for a sprint of `minutes` at `pace`, rounded to fifty and never under fifty. */
export function suggestTarget(pace: number, minutes: number): number {
  return Math.max(50, Math.round((pace * minutes) / 50) * 50)
}

/**
 * Words written in each minute, from the running count taken at the end of each minute (`marks`)
 * and the count at the end (`total`). A minute spent cutting is a minute of nothing, never less.
 */
export function minuteCounts(marks: number[], total: number): number[] {
  const out: number[] = []
  let prev = 0
  for (const m of [...marks, total]) {
    out.push(Math.max(0, m - prev))
    prev = Math.max(prev, m)
  }
  return out
}

/** The minute with the most words, counted from 0; null when nothing was written. */
export function bestMinute(perMinute: number[]): { index: number; words: number } | null {
  let best: { index: number; words: number } | null = null
  perMinute.forEach((words, index) => {
    if (words > 0 && (!best || words > best.words)) best = { index, words }
  })
  return best
}

/** When the target was reached, in seconds of writing; null when it was not. */
export function reachedAt(perMinute: number[], target: number): number | null {
  if (target <= 0) return null
  let sum = 0
  for (let i = 0; i < perMinute.length; i++) {
    const w = perMinute[i]!
    if (w > 0 && sum + w >= target) return Math.round((i + (target - sum) / w) * 60)
    sum += w
  }
  return null
}

/**
 * The last sentence of a scene's Markdown, as plain text, to show the writer where they stopped.
 * Markup, comments and suggestions are left out; a long sentence keeps its end.
 */
export function lastSentence(markdown: string, max = 160): string {
  const text = markdown
    .replace(/\{>>[\s\S]*?<<\}/g, '')
    .replace(/\{--[\s\S]*?--\}/g, '')
    .replace(/\{~~([\s\S]*?)~>([\s\S]*?)~~\}/g, '$2')
    .replace(/\{(\+\+|==)([\s\S]*?)(\+\+|==)\}/g, '$2')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  const parts = text.match(/[^.!?…]+(?:[.!?…]+["'”’»)]*|$)/g) ?? [text]
  const last =
    parts
      .map((x) => x.trim())
      .filter(Boolean)
      .at(-1) ?? ''
  return last.length > max ? `…${last.slice(last.length - max + 1).trimStart()}` : last
}

/** One day of the week strip: its date and the words of each sprint started that day. */
export interface SprintDay {
  day: string
  words: number[]
}

/** The seven days up to `today` (YYYY-MM-DD, local), oldest first, with that day's sprints. */
export function sprintWeek(sprints: Sprint[], today: string): SprintDay[] {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  const days: SprintDay[] = []
  for (let i = 6; i >= 0; i--) days.push({ day: localDay(new Date(y, m - 1, d - i)), words: [] })
  const byDay = new Map(days.map((x) => [x.day, x]))
  for (const s of sprints) byDay.get(localDay(new Date(s.at)))?.words.push(s.words)
  return days
}
