<script setup lang="ts">
import { Search } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore } from '../../stores/ui'

// The one search, at the foot of the rail above the account: the same spot in every lens and on
// Home, clear of the lenses' own tools in the sheet's header. On the phone, with no rail, it sits in the top bar
// beside the account. It opens Cmd+K, which finds scenes, notes, World or Research entries, comments,
// markers, Shiro's conversations and passages by meaning, or, on Home, the projects. The Board, the
// World and Shiro's panel keep no search of their own.
const props = defineProps<{ home?: boolean }>()
const { t } = useI18n()
const ui = useUiStore()
const platform = usePlatform()
const shortcuts = useShortcutsStore()

const label = computed(() => (props.home ? t('home.searchProjects') : t('shell.search')))
const title = computed(() => {
  const keys = shortcuts.show('palette', platform.mac)
  if (!keys) return label.value
  return props.home ? t('home.searchShortcut', { keys }) : t('shell.searchShortcut', { keys })
})
</script>

<template>
  <button
    type="button"
    class="search-button"
    :title="title"
    :aria-label="label"
    aria-haspopup="dialog"
    data-testid="project-search"
    @click="ui.paletteOpen = true"
  >
    <Search :size="16" :stroke-width="1.8" aria-hidden="true" />
  </button>
</template>

<style scoped>
.search-button {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--rail-fg);
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.search-button:hover {
  background: var(--hover);
  color: var(--ink);
}
.search-button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
