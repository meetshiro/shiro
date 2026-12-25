import { isRun, liveReadings, quoteIndex, type LedgerFile, type RunRecord } from '@shiro/core'
import { hashOf } from './stale'

/**
 * Where a scene's beats are, as Shiro last read them (the `beat-places` analyzer): the writer's
 * beats stay in front matter, and which of them the text carries, and where each starts, is a
 * reading in the scene's ledger. Readings from before the beats last changed say nothing, since
 * their numbers may name other beats now.
 */

export const BEAT_PLACES = 'beat-places'

/** The declared inputs of an analyzer that reads only the scene's beats, as `inputsHash` gives. */
export const beatsInputs = (beats: string[]) =>
  hashOf([hashOf(JSON.stringify(beats.filter((x) => x.trim())))].join('\u0002'))

export interface BeatStart {
  /** The beat's place in the list, from 0. */
  index: number
  /** The words its passage starts with. */
  quote: string
  /** Where in the text, for the order. */
  at: number
}

export interface BeatPlaces {
  /** Shiro read the scene with these beats; false while it has not, or since they changed. */
  current: boolean
  /** By beat index; a beat with no place is not written yet. */
  places: Map<number, BeatStart>
}

/** The places Shiro found for the scene's beats, kept only while their quotes are in the text. */
export function beatPlaces(file: LedgerFile, beats: string[], text: string): BeatPlaces {
  const places = new Map<number, BeatStart>()
  const run = file.readings.find((x): x is RunRecord => isRun(x) && x.by === BEAT_PLACES)
  const listed = beats.map((b, i) => ({ b, i })).filter((x) => x.b.trim())
  if (!run || !run.ok || run.inputs !== beatsInputs(beats)) return { current: false, places }
  for (const r of liveReadings(file)) {
    if (r.by !== BEAT_PLACES || r.key !== 'beat' || typeof r.value !== 'number') continue
    const beat = listed[r.value - 1]
    const at = quoteIndex(text, r.quote)
    if (!beat || at < 0 || places.has(beat.i)) continue
    places.set(beat.i, { index: beat.i, quote: r.quote!, at })
  }
  return { current: true, places }
}
