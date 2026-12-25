import type { SettingsPlace } from '../composables/useOpenSettings'
import type { DictationError } from '.'

/**
 * Where a dictation problem that is set up in Settings is fixed, for the button beside it: a
 * speech model is downloaded on Local models' Speech to text card, and Editor's Dictation card says
 * which recognisers this device has. The others (the microphone refused or missing, a failure)
 * are not fixed in Shiro.
 */
export const DICTATION_FIX: Readonly<
  Partial<Record<DictationError | (string & {}), SettingsPlace>>
> = {
  'no-model': { section: 'models', show: 'speech' },
  unavailable: { section: 'editor', show: 'dictation' },
}
