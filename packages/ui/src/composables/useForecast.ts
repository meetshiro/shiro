import { forecast, localDay } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRhythmStore } from '../stores/rhythm'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * Where the open book is heading at the writer's recent pace, and how to say it: Board, the goal
 * popover and Publish > Goals read the same forecast, so they never disagree.
 */
export function useForecast() {
  const { t, n, d } = useI18n()
  const workspace = useWorkspaceStore()
  const rhythm = useRhythmStore()
  const f = computed(() =>
    forecast(
      workspace.goals,
      workspace.vault?.words ?? 0,
      workspace.days,
      localDay(),
      rhythm.rhythm,
    ),
  )
  const date = (iso: string) => d(new Date(`${iso}T12:00:00`), 'day')
  /** 'ahead' (on track) or 'behind', with a deadline and a pace; null otherwise. */
  const status = computed<'ahead' | 'behind' | null>(() => {
    const a = f.value?.ahead
    return a === null || a === undefined ? null : a >= 0 ? 'ahead' : 'behind'
  })
  /** "On track, 3 days ahead" or "Behind, 12 days late at this pace". */
  const statusText = computed(() => {
    const a = f.value?.ahead
    if (a === null || a === undefined) return ''
    if (a >= 0) return a ? t('progress.ahead', { n: a }, a) : t('progress.onTrack')
    return t('progress.behind', { n: -a }, -a)
  })
  /** One sentence on where the book is heading. */
  const line = computed(() => {
    const x = f.value
    if (!x) return ''
    const target = workspace.goals.target ?? 0
    if ((workspace.vault?.words ?? 0) >= target) return t('progress.reached')
    if (!x.finish) return t('progress.noPace')
    return t(x.unit === 'session' ? 'rhythm.forecast.finish' : 'progress.finish', {
      pace: n(x.pace, 'count'),
      date: date(x.finish),
    })
  })
  return { forecast: f, status, statusText, line, date }
}
