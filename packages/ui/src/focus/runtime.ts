import { FocusAudio } from './audio'

// What focus keeps for the whole time the app is open: one sound engine (so music carries on
// where it was) and the session's clock for the colours' drift.

let audio: FocusAudio | null = null
export function focusAudio(): FocusAudio {
  return (audio ??= new FocusAudio())
}

const started = typeof performance !== 'undefined' ? performance.now() : Date.now()
/** Seconds since the app opened: scenes keep their place in the drift when focus closes and opens. */
export const sessionClock = {
  seconds: () =>
    ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started) / 1000,
}
