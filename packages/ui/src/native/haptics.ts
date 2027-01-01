import type { HapticKind, NativeApp } from './types'

// A tap felt in the hand (the iPhone and iPad app): where something happens, never while typing.
// Reached from anywhere, a drop handler included, so the app keeps the native parts here as it
// starts (App.vue). Nothing anywhere else.

let native: NativeApp | null = null

/** What App.vue hands over from the backend as it starts. */
export function useNativeHaptics(app: NativeApp | undefined) {
  native = app ?? null
}

export function haptic(kind: HapticKind) {
  try {
    native?.haptic(kind)
  } catch {
    // A tap that cannot be felt is nothing to stop for.
  }
}
