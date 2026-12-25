<script setup lang="ts">
import { langOf } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { LEGAL_PAGES } from '../../legal'

// "By signing in, you agree to the Terms and Privacy Policy", under the main button of the ways in
// (the sign-in page and the signed-out Profile), quieter than the line above it. Under Create
// account it says "By creating an account".
const props = defineProps<{ mode?: 'join' | 'return' }>()
const { t, locale } = useI18n()
const backend = useBackend()

const LEGAL = computed(() => LEGAL_PAGES[langOf(locale.value)])
/** In the desktop and phone shells a link opens the system browser, not the app's own window. */
function openExternal(e: MouseEvent) {
  if (!backend.openExternal) return
  e.preventDefault()
  backend.openExternal((e.currentTarget as HTMLAnchorElement).href)
}
</script>

<template>
  <i18n-t
    :keypath="
      props.mode === 'join' ? 'settings.account.page.legalJoin' : 'settings.account.page.legal'
    "
    tag="p"
    class="legal"
    scope="global"
  >
    <template #terms>
      <a :href="LEGAL.terms" target="_blank" rel="noopener" @click="openExternal">{{
        t('settings.account.page.terms')
      }}</a>
    </template>
    <template #privacy>
      <a :href="LEGAL.privacy" target="_blank" rel="noopener" @click="openExternal">{{
        t('settings.account.page.privacy')
      }}</a>
    </template>
  </i18n-t>
</template>

<style scoped>
.legal {
  margin: -4px 0 0;
  font: var(--type-ui-meta);
  font-style: italic;
  color: var(--ink-muted);
  text-align: center;
}
.legal a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);
  text-underline-offset: 3px;
}
.legal a:hover {
  color: var(--ink);
}
</style>
