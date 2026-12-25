import {
  Check,
  CirclePause,
  Dot,
  LoaderCircle,
  Lock,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-vue-next'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SaveState } from './useSceneSession'
import { useSlowly } from './useSlowly'

/**
 * The save state of the text open in Write, for the icon at the right of the sheet's
 * header (and the corner in focus). Write publishes it (and how to try a failed save again); the
 * header only reads it. Null when no text is open in Write.
 */
const state = shallowRef<SaveState | null>(null)
const retry = shallowRef<(() => void) | null>(null)
/** When a change was last written; opening a scene is not a save. */
const savedAt = shallowRef<Date | null>(null)

export function useSaveStatus() {
  return {
    state,
    retry,
    savedAt,
    publish(s: SaveState | null, again?: () => void) {
      const before = state.value
      if (s === 'saved' && (before === 'saving' || before === 'dirty' || before === 'error'))
        savedAt.value = new Date()
      state.value = s
      retry.value = s === null ? null : (again ?? retry.value)
    },
  }
}

export const SAVE_ICONS: Record<SaveState, LucideIcon> = {
  saved: Check,
  dirty: Dot,
  saving: LoaderCircle,
  error: TriangleAlert,
  paused: CirclePause,
  blocked: Lock,
}
/** States that need the writer: their word stays in sight. */
export const LOUD_SAVE_STATES: SaveState[] = ['error', 'paused', 'blocked']

/**
 * What the save icon shows and what its tooltip says, the same in the header and in focus. A save
 * is a few milliseconds on disk, so "Saving" only shows when one takes longer than half a second.
 */
export function useSaveView() {
  const { t, locale } = useI18n()
  const slowSave = useSlowly(() => state.value === 'saving', 500)
  const shown = computed<SaveState | null>(() => {
    const s = state.value
    if (s === 'saving' && !slowSave.value) return 'dirty'
    return s
  })
  const label = computed(() => (shown.value ? t(`write.saveStatus.label.${shown.value}`) : ''))
  const hint = computed(() => (shown.value ? t(`write.saveStatus.hint.${shown.value}`) : ''))
  const when = computed(() =>
    shown.value === 'saved' && savedAt.value
      ? t('write.saveStatus.at', {
          time: new Intl.DateTimeFormat(locale.value, { timeStyle: 'short' }).format(savedAt.value),
        })
      : undefined,
  )
  const loud = computed(() => !!shown.value && LOUD_SAVE_STATES.includes(shown.value))
  const clickable = computed(() => shown.value === 'error' && !!retry.value)
  return { shown, label, hint, when, loud, clickable }
}
