import { ACCENTS } from '@shiro/core'
import { computed, ref } from 'vue'
import { MOODS, type Collection, type Mood } from '../focus/collection'
import { useFocusStore } from '../stores/focus'
import { useUiStore } from '../stores/ui'

/**
 * The nooks a search and a mood leave (docs/focus/README.md), for the full-screen chooser and the
 * ensō's column: both list every nook the same way.
 */
export function useNookFilter() {
  const focus = useFocusStore()
  const ui = useUiStore()
  const dark = computed(
    () =>
      ui.theme === 'ink' ||
      (ui.theme === 'system' && !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches),
  )
  const query = ref('')
  const filter = ref<'all' | 'recent' | Mood>('all')
  /** The moods some nook here carries, in Shiro's order. */
  const moods = computed(() =>
    MOODS.filter((m) => focus.collections.some((c) => c.moods?.includes(m))),
  )
  const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase()
  const shown = computed<Collection[]>(() => {
    const q = fold(query.value.trim())
    let list = focus.collections
    if (filter.value === 'recent') {
      const order = focus.prefs.recents
      list = list
        .filter((c) => order.includes(c.id))
        .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    } else if (filter.value !== 'all') {
      const m = filter.value
      list = list.filter((c) => c.moods?.includes(m))
    }
    if (q)
      list = list.filter((c) =>
        [c.name.en, c.name.fr, c.description.en, c.description.fr].some(
          (s) => s && fold(s).includes(q),
        ),
      )
    return list
  })
  /** No search and no mood: the plain page is offered after the nooks. */
  const plainShown = computed(() => filter.value === 'all' && !query.value.trim())
  /** The backdrop a nook was left on, else its first. */
  const sceneOf = (c: Collection) =>
    c.scenes.find((s) => s.id === focus.prefs.scenes[c.id]) ?? c.scenes[0] ?? null
  return { dark, query, filter, moods, shown, plainShown, sceneOf }
}
