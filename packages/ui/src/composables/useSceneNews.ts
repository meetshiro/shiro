import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { agentBrand } from '../components/write/agentBrand'
import { useAgentNewsStore } from '../stores/agentNews'
import { useUiStore } from '../stores/ui'
import type { BeatChanges } from './agentNews'

/** The plan's details, which live in the drawer's Notes; the others are in its details. */
const IN_NOTES = new Set(['beats', 'synopsis', 'tips'])

/** "2 new, 1 changed, 1 removed": what an agent did to a scene's beats, counted. */
export function useBeatCounts() {
  const { t, n, locale } = useI18n()
  return (c: BeatChanges | null) => {
    if (!c) return ''
    const parts = (['added', 'changed', 'removed'] as const)
      .filter((k) => c[k] > 0)
      .map((k) => t(`beatsCard.agent.${k}`, { n: n(c[k]) }, c[k]))
    return new Intl.ListFormat(locale.value, { type: 'unit', style: 'short' }).format(parts)
  }
}

/**
 * What an outside agent made or changed in one scene that the writer has not looked at yet, in
 * the words a small mark takes (a Board card, the drawer's button): who, in whose colour, and
 * what, short and whole.
 */
export function useSceneNews(scene: () => string | null | undefined) {
  const { t, locale } = useI18n()
  const store = useAgentNewsStore()
  const item = computed(() => store.of(scene()))
  const by = computed(() => item.value?.by || t('alternatives.anAgent'))
  const tone = computed(() => (item.value ? agentBrand(by.value).tone : undefined))
  const list = (names: string[], type: 'conjunction' | 'unit') =>
    new Intl.ListFormat(locale.value, { type, style: type === 'unit' ? 'short' : 'long' }).format(
      names,
    )
  /** The details it changed, by the names the drawer gives them, a short one with its value. */
  const details = computed(() => {
    const i = item.value
    return i ? i.details.map((k) => store.detailWords(i.scene, k)) : []
  })
  /** What is new, in a few words: "Synopsis, Beats", "Text", "New take". */
  const what = computed(() => {
    const i = item.value
    if (!i) return ''
    const parts: string[] = []
    if (i.alts.length) parts.push(t('agentNews.mark.take', { n: i.alts.length }, i.alts.length))
    if (i.text) parts.push(t('agentNews.mark.text'))
    if (details.value.length) parts.push(list(details.value, 'unit'))
    return parts.join(' · ')
  })
  /** The same as a sentence, for a tooltip and a screen reader. */
  const line = computed(() => {
    const i = item.value
    if (!i) return ''
    const parts: string[] = []
    if (i.alts.length)
      parts.push(
        i.alts.length === 1
          ? t('agentNews.dot.take', { by: by.value, name: i.alts[0]!.name })
          : t('agentNews.dot.takes', { by: by.value, n: i.alts.length }),
      )
    if (i.text) parts.push(t('agentNews.dot.changed', { by: by.value }))
    if (details.value.length)
      parts.push(
        t('agentNews.changedDetails', {
          by: by.value,
          details: list(details.value, 'conjunction'),
        }),
      )
    return parts.join(' · ')
  })
  /** Opens the drawer where the changed details are: Notes for the plan, else the details. */
  const ui = useUiStore()
  function show() {
    const keys = item.value?.details ?? []
    if (keys.length && keys.every((k) => IN_NOTES.has(k))) ui.openSection('notes')
    else {
      ui.scenePage = true
      ui.sceneSection = null
    }
  }
  return { item, by, tone, details, what, line, show }
}
