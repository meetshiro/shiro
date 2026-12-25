<script setup lang="ts">
// The interface language picker, the same as the meetshiro.com footer's: the current language's
// flag and own name in a pill, opening the app's menu (.shiro-menu) with every language by its flag
// and its own name only, so a writer finds theirs whatever language the app is in. The chosen one
// carries the menu's ink dot. It opens downward from a settings row, and upward when there is no
// room below (reka flips it); at the foot of a page (the sign-in page) it opens upward first.
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { LOCALES, type Locale } from '../../i18n/locale'
import LanguageFlag from './LanguageFlag.vue'

const props = withDefaults(
  defineProps<{ modelValue: Locale; label: string; side?: 'top' | 'bottom' }>(),
  { side: 'bottom' },
)
const emit = defineEmits<{ 'update:modelValue': [Locale] }>()

const own: Record<Locale, string> = {
  en: 'English',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  hi: 'हिन्दी',
  ja: '日本語',
}

function pick(v: unknown) {
  if ((LOCALES as readonly unknown[]).includes(v) && v !== props.modelValue)
    emit('update:modelValue', v as Locale)
}
</script>

<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger class="lang-pill" :aria-label="`${label}: ${own[modelValue]}`">
      <LanguageFlag :lang="modelValue" />
      <span :lang="modelValue">{{ own[modelValue] }}</span>
      <svg
        class="chev"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        aria-hidden="true"
      >
        <path d="M4.5 6l3.5 3.5 3.5-3.5" />
      </svg>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="shiro-menu lang-menu"
        :side="side"
        align="end"
        :side-offset="6"
        :collision-padding="12"
        :aria-label="label"
      >
        <DropdownMenuRadioGroup :model-value="modelValue" @update:model-value="pick">
          <DropdownMenuRadioItem
            v-for="l in LOCALES"
            :key="l"
            :value="l"
            :lang="l"
            :data-lang="l"
            class="shiro-menu-item lang-item"
          >
            <LanguageFlag :lang="l" />
            <span>{{ own[l] }}</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.lang-pill {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
  user-select: none;
  transition:
    color var(--dur-slide) var(--ease),
    background var(--dur-slide) var(--ease);
}
.lang-pill:hover,
.lang-pill[data-state='open'] {
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 10%, transparent);
}
.lang-pill:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.chev {
  width: 11px;
  height: 11px;
  opacity: 0.7;
  transition: rotate var(--dur-slide) var(--ease);
}
.lang-pill[data-state='open'] .chev {
  rotate: 180deg;
}
@media (prefers-reduced-motion: reduce) {
  .lang-pill,
  .chev {
    transition: none;
  }
}
</style>

<style>
/* The menu is portalled, so its rows are styled here: flag, name, then the ink dot at the end. */
.lang-menu {
  min-width: 176px;
}
.lang-menu .lang-item {
  justify-content: flex-start;
  gap: 10px;
  min-height: 34px;
}
.lang-menu .lang-item[data-state='checked']::after {
  margin-left: auto;
}
</style>
