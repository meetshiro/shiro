<script setup lang="ts">
import type { Lens } from '@shiro/core'
import { Inbox, Search } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForYouStore } from '../../stores/forYou'
import { useInboxStore } from '../../stores/inbox'
import { useUiStore } from '../../stores/ui'
import LensIcon from '../base/LensIcon.vue'

// The row of tabs at the foot of a phone's screen, where no browser bar is there (the installed app,
// the web app on the home screen): Write, Board, the World or Research lens, the Inbox, and the
// search in a round button of its own beside them, as iOS draws them. It is never there while
// writing: the shell leaves it out in Write and while the keyboard is up (picked 2026-11-16).
const props = defineProps<{
  lenses: Lens[]
  /** The lit tab; none on the book's page. */
  active: Lens | null
  label: (l: Lens) => string
}>()
const emit = defineEmits<{ go: [lens: Lens] }>()
const { t, n } = useI18n()
const ui = useUiStore()
const inbox = useInboxStore()
const forYou = useForYouStore()
const waiting = computed(() => forYou.count || inbox.count)
const order = computed(() => {
  const w = props.lenses.filter((l) => l === 'write')
  return [...w, ...props.lenses.filter((l) => l !== 'write')]
})
</script>

<template>
  <div class="phone-tabs" data-testid="phone-tabs">
    <nav class="bar" :aria-label="t('lens.label')">
      <button
        v-for="l in order"
        :key="l"
        type="button"
        :class="{ on: l === active && !inbox.open }"
        :aria-current="l === active ? 'page' : undefined"
        :data-lens="l"
        @click="emit('go', l)"
      >
        <LensIcon :name="l" :size="20" />
        <span>{{ label(l) }}</span>
      </button>
      <button
        type="button"
        :class="{ on: inbox.open }"
        :aria-pressed="inbox.open"
        data-lens="inbox"
        @click="inbox.open = !inbox.open"
      >
        <span class="icon">
          <Inbox :size="20" :stroke-width="1.6" aria-hidden="true" />
          <span v-if="waiting" class="count" :class="{ you: forYou.count }">{{ n(waiting) }}</span>
        </span>
        <span>{{ t('inbox.title') }}</span>
      </button>
    </nav>
    <button
      type="button"
      class="orb"
      :aria-label="t('shell.search')"
      data-testid="phone-tabs-search"
      @click="ui.paletteOpen = true"
    >
      <Search :size="20" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.phone-tabs {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 8;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 max(12px, env(safe-area-inset-right, 0px)) max(10px, env(safe-area-inset-bottom, 0px))
    max(12px, env(safe-area-inset-left, 0px));
  pointer-events: none;
}
.bar,
.orb {
  pointer-events: auto;
  background: color-mix(in srgb, var(--sheet) 86%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.4);
  backdrop-filter: blur(16px) saturate(1.4);
  box-shadow:
    0 0 0 0.5px var(--line-strong),
    var(--shadow-float);
}
.bar {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 2px;
  height: 58px;
  padding: 4px;
  border-radius: 999px;
}
.bar button {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-muted);
  font: 600 10px/1.2 var(--font-ui, system-ui, sans-serif);
  white-space: nowrap;
}
.bar button > span:last-child {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bar button.on {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.icon {
  position: relative;
  display: grid;
}
.count {
  position: absolute;
  top: -4px;
  left: 13px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--on-ink);
  font: 600 10px/16px var(--font-ui, system-ui, sans-serif);
  text-align: center;
}
.count.you {
  background: var(--vermilion);
}
.orb {
  flex: none;
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border: 0;
  border-radius: 50%;
  color: var(--ink-muted);
}
.bar button:focus-visible,
.orb:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
</style>
