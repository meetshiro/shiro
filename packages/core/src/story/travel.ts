import { linkTarget } from '../meta'
import { dayLength } from '../timeline'
import {
  childMap,
  travelBetween,
  type MapBoard,
  type MapPin,
  type TravelLeg,
  type TravelSpeeds,
} from '../world/maps'
import { factsOf, lookups, type StoryData, type StoryScene } from './data'

/**
 * Journeys and travel times (docs/analysis 19.2): where a character is, scene by scene, from the
 * `located` derived fact, and whether the time between two places is enough to get there.
 */

export interface JourneyStep {
  scene: StoryScene
  /** The place's entry id. */
  place: string
}

/** A character's places in reading order across the series, a step for each change of place. */
export function journey(d: StoryData, who: string): JourneyStep[] {
  const l = lookups(d)
  const order = l.order('reading')
  const steps = factsOf(d, 'located')
    .filter((f) => f.subject === who && f.scene)
    .map((f) => ({ scene: l.scene.get(f.scene!), place: String(f.value).replace(/^entry:/, '') }))
    .filter((x): x is JourneyStep => !!x.scene)
    .sort((a, b) => (order.rank(a.scene.id) ?? 0) - (order.rank(b.scene.id) ?? 0))
  return steps.filter((s, i) => i === 0 || steps[i - 1]!.place !== s.place)
}

/**
 * The entry a place is pinned as: the place itself, else the nearest place it is inside
 * (`parent`), so the inn is where its town is pinned. Null when none of them is on a map.
 */
export function pinnedAs(d: StoryData, place: string, maps: readonly MapBoard[]): string | null {
  const l = lookups(d)
  const pinned = new Set(maps.flatMap((b) => b.map?.pins.map((p) => p.entry) ?? []))
  let cur = l.entry.get(place)
  for (let i = 0; cur && i < 8; i++) {
    if (pinned.has(cur.id)) return cur.id
    const up = cur.data.parent
    cur = typeof up === 'string' ? (l.byName(linkTarget(up) ?? up) ?? undefined) : undefined
  }
  return null
}

/**
 * Where a step of a journey is on the maps, seen from one of them (19.2): a pin on this map, the
 * pin of a map inside it that holds the place (the town for an inn on the town's own map), or
 * else a pin on another map, for Journeys that go from map to map.
 */
export function placeOnMaps(
  d: StoryData,
  place: string,
  boards: readonly MapBoard[],
  here: MapBoard,
): { board: MapBoard; pin: MapPin; here: boolean } | null {
  const on = (b: MapBoard) => {
    const as = pinnedAs(d, place, [b])
    return as ? (b.map?.pins.find((p) => p.entry === as) ?? null) : null
  }
  const mine = on(here)
  if (mine) return { board: here, pin: mine, here: true }
  for (const pin of here.map?.pins ?? []) {
    const inner = childMap(boards, here.id, pin.id)
    if (inner && on(inner)) return { board: here, pin, here: true }
  }
  for (const b of boards) {
    if (b.id === here.id || !b.map) continue
    const pin = on(b)
    if (pin) return { board: b, pin, here: false }
  }
  return null
}

export interface TooFar {
  who: string
  a: JourneyStep
  b: JourneyStep
  /** The time between the two scenes, in days, as written. */
  days: number
  leg: TravelLeg
}

/**
 * Each time someone is at two places too far apart for the story time between (the
 * `travel-time` check). Within each book, in story time; the time between counts a whole day for
 * a later scene dated without a time, since it may fall at the end of that day.
 */
export function tooFar(d: StoryData, speeds: TravelSpeeds = d.travel ?? {}): TooFar[] {
  const maps = d.maps ?? []
  if (!maps.length || !Object.keys(speeds).length) return []
  const l = lookups(d)
  const cal = dayLength(d.index.calendar)
  const out: TooFar[] = []
  const all = factsOf(d, 'located')
  for (const who of d.entries) {
    if (who.kind !== 'character') continue
    const located = all.filter((f) => f.subject === who.id && f.scene)
    if (!located.length) continue
    for (const b of d.books) {
      const steps = located
        .map((f) => ({
          scene: l.scene.get(f.scene!)!,
          place: String(f.value).replace(/^entry:/, ''),
          t: l.time(f.scene!),
        }))
        .filter((x) => x.scene?.book === b.id && x.t)
        .sort((x, y) => x.t!.start - y.t!.start)
      for (let i = 1; i < steps.length; i++) {
        const p = steps[i - 1]!
        const s = steps[i]!
        if (p.t!.kind !== s.t!.kind) continue
        const day = s.t!.kind === 'calendar' ? cal : 1440
        const from = pinnedAs(d, p.place, maps)
        const to = pinnedAs(d, s.place, maps)
        if (!from || !to || from === to) continue
        const gap = s.t!.start - p.t!.start
        if (gap <= 0) continue
        const slack = s.t!.timed || s.t!.part ? 0 : day
        const leg = travelBetween(maps, from, to, speeds)
        if (!leg) continue
        if (leg.days * day > gap + slack + 1e-6)
          out.push({ who: who.id, a: p, b: s, days: gap / day, leg })
      }
    }
  }
  return out
}
