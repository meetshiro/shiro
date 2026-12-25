import type { Effort, Profile } from './catalogue'
import type { Adapter } from './types'

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

/**
 * The effort a model is sent for the one a call asks: the same when the model takes it, else the
 * nearest it does take (below first, then above), and none for a model that takes no effort at
 * all: one it does not know answers 400, which would fail a title or a suggestion on it.
 */
export function fitEffort(profile: Profile, want: Effort | undefined): Effort | undefined {
  const list = profile.effort
  if (!want || !list?.length) return undefined
  if (list.includes(want)) return want
  const at = EFFORTS.indexOf(want)
  const below = [...list].reverse().find((e) => EFFORTS.indexOf(e) < at)
  return below ?? list.find((e) => EFFORTS.indexOf(e) > at)
}

/** An adapter that sends each call the effort its model takes (`fitEffort`). */
export function withFitEffort(adapter: Adapter, profile: Profile): Adapter {
  return {
    stream(req, signal) {
      if (!req.effort) return adapter.stream(req, signal)
      const { effort: asked, ...rest } = req
      const effort = fitEffort(profile, asked)
      return adapter.stream(effort ? { ...rest, effort } : rest, signal)
    },
  }
}
