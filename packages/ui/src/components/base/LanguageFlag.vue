<script setup lang="ts">
// A language's flag, small and rounded, drawn inline: emoji flags don't show on Windows. The same
// flags as the meetshiro.com footer. English takes the Union Jack, as Shiro's English is
// British-leaning; each flag's colours are its own, so they sit outside the theme tokens on purpose.
import type { Locale } from '../../i18n/locale'

defineProps<{ lang: Locale }>()
</script>

<template>
  <svg class="flag" viewBox="0 0 24 18" aria-hidden="true">
    <g v-if="lang === 'en'">
      <rect width="24" height="18" fill="#012169" />
      <path d="M0 0l24 18M24 0L0 18" stroke="#fff" stroke-width="3.6" />
      <path d="M0 0l24 18M24 0L0 18" stroke="#c8102e" stroke-width="1.2" />
      <path d="M12 0v18M0 9h24" stroke="#fff" stroke-width="5" />
      <path d="M12 0v18M0 9h24" stroke="#c8102e" stroke-width="3" />
    </g>
    <g v-else-if="lang === 'fr'">
      <rect width="8" height="18" fill="#002654" />
      <rect x="8" width="8" height="18" fill="#fff" />
      <rect x="16" width="8" height="18" fill="#ce1126" />
    </g>
    <g v-else-if="lang === 'de'">
      <rect width="24" height="6" fill="#000" />
      <rect y="6" width="24" height="6" fill="#dd0000" />
      <rect y="12" width="24" height="6" fill="#ffce00" />
    </g>
    <g v-else-if="lang === 'es'">
      <rect width="24" height="18" fill="#aa151b" />
      <rect y="4.5" width="24" height="9" fill="#f1bf00" />
    </g>
    <g v-else-if="lang === 'hi'">
      <rect width="24" height="6" fill="#ff9933" />
      <rect y="6" width="24" height="6" fill="#fff" />
      <rect y="12" width="24" height="6" fill="#138808" />
      <circle cx="12" cy="9" r="2.2" fill="none" stroke="#000080" stroke-width="0.6" />
      <circle cx="12" cy="9" r="0.5" fill="#000080" />
    </g>
    <g v-else-if="lang === 'ja'">
      <rect width="24" height="18" fill="#fff" />
      <circle cx="12" cy="9" r="5.4" fill="#bc002d" />
    </g>
    <rect class="rim" x="0.25" y="0.25" width="23.5" height="17.5" rx="2.6" fill="none" />
  </svg>
</template>

<style scoped>
.flag {
  flex: none;
  width: 20px;
  height: 15px;
  border-radius: 3px;
  overflow: hidden;
}
/* A hairline so the white of France and Japan and the black of Germany hold their edge on Paper and Ink. */
.rim {
  stroke: color-mix(in srgb, var(--ink) 18%, transparent);
  stroke-width: 0.5;
}
</style>
