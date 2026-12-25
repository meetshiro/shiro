import { netWords, type DayStats } from '@shiro/core'
import { useI18n } from 'vue-i18n'

/**
 * How a day's words split: the writer's own (the headline number elsewhere), Shiro's, the words
 * cut, and the final change to the book. Empty when the day is all the writer's own new words.
 */
export function useDaySplit() {
  const { t, n } = useI18n()
  return (s: DayStats | undefined): string => {
    if (!s || (!s.ai && !s.removed)) return ''
    const net = netWords(s)
    const parts = [
      ...(s.ai ? [t('goals.fromShiro', { n: n(s.ai, 'count') })] : []),
      ...(s.removed ? [t('goals.cut', { n: n(s.removed, 'count') })] : []),
      t('goals.final', { n: `${net < 0 ? '−' : '+'}${n(Math.abs(net), 'count')}` }),
    ]
    return parts.join(' · ')
  }
}
