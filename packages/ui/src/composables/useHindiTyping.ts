import { HindiReader } from '@shiro/core'
import type { HindiKeys, HindiTypingOptions } from '@shiro/editor'
import { useLocalStorage } from '@vueuse/core'
import { shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

// Hindi typed on any keyboard (docs/hindi). The words Latin letters are read
// with are loaded the first time that way of typing is on, with the names of the book's World. A
// writer's own choices stay on this device.

export const HINDI_KEYS = ['off', 'phonetic', 'inscript', 'remington', 'gail'] as const

/** As many choices as are kept: the oldest go first. */
const KEPT = 2000

const reader = shallowRef<HindiReader | null>(null)
let loadedFor: string | null = null
let loading: Promise<void> | null = null

export function useHindiTyping() {
  const ui = useUiStore()
  const workspace = useWorkspaceStore()
  const { t } = useI18n()
  const choices = useLocalStorage<Record<string, string>>('shiro.hindi-choices', {})
  const last = useLocalStorage<HindiKeys>('shiro.hindi-last', 'phonetic')

  function load(): Promise<void> {
    const book = workspace.vault?.project.id ?? ''
    if (reader.value && loadedFor === book) return Promise.resolve()
    loading ??= import('@shiro/core/hindi-words')
      .then(({ HINDI_WORDS }) => {
        const r = new HindiReader(HINDI_WORDS.split(' '))
        // The book's own names, as they are written there.
        for (const e of workspace.world?.list() ?? [])
          r.learn([e.name, ...e.aliases].flatMap((x) => x.split(/[\s-]+/)))
        for (const [typed, word] of Object.entries(choices.value)) r.choose(typed, word)
        loadedFor = book
        reader.value = r
      })
      .finally(() => (loading = null))
    return loading
  }

  /** Loads the words while this way of typing is on, for a book in Hindi. */
  function follow(on: () => boolean) {
    watch(
      () => on() && ui.editor.hindiKeys === 'phonetic' && (workspace.vault?.project.id ?? ''),
      (yes) => {
        if (yes !== false) void load().catch(() => undefined)
      },
      { immediate: true },
    )
  }

  const options: HindiTypingOptions = {
    keys: () => ui.editor.hindiKeys,
    reader: () => reader.value,
    onChoose(typed, word) {
      const key = typed.toLowerCase()
      // Only a choice against the order offered is one to remember.
      if (reader.value?.read(typed, 1)[0] === word && !choices.value[key]) return
      const rest = Object.entries(choices.value).filter(([k]) => k !== key)
      choices.value = Object.fromEntries([...rest.slice(1 - KEPT), [key, word]])
      reader.value?.choose(typed, word)
    },
    labels: () => ({ words: t('hindi.words'), keep: t('hindi.keep') }),
  }

  function set(keys: HindiKeys) {
    if (keys !== 'off') last.value = keys
    ui.setEditor({ hindiKeys: keys })
  }
  /** On with the way last used, or off. */
  function toggle(): HindiKeys {
    set(ui.editor.hindiKeys === 'off' ? last.value : 'off')
    return ui.editor.hindiKeys
  }
  return { options, follow, set, toggle }
}
