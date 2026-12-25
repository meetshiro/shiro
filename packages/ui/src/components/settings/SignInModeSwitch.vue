<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import type { SignInMode } from '../../composables/useSignInMode'
import { useAccountStore } from '../../stores/account'

// The switch between creating an account and signing in, on its own pane of glass under the ways
// in: the sign-in page and the signed-out Profile. It steps aside while the browser is awaited.
defineProps<{ mode: SignInMode }>()
defineEmits<{ toggle: [] }>()

const { t } = useI18n()
const account = useAccountStore()

/** Words on their way out are no longer read, so the switch names only the new mode. */
function quiet(el: Element) {
  el.setAttribute('aria-hidden', 'true')
}
</script>

<template>
  <Transition name="rise">
    <button
      v-if="!account.waiting"
      type="button"
      class="swap"
      data-testid="sign-in-mode"
      @click="$emit('toggle')"
    >
      <Transition name="slide" @before-leave="quiet">
        <span :key="mode" class="swap-words">
          <span class="ask">{{
            mode === 'join'
              ? t('settings.account.page.haveAccount')
              : t('settings.account.page.newHere')
          }}</span>
          <span class="go">
            {{
              mode === 'join'
                ? t('settings.account.page.toReturn')
                : t('settings.account.page.toJoin')
            }}
            <ChevronRight class="chevron" :size="16" :stroke-width="1.8" aria-hidden="true" />
          </span>
        </span>
      </Transition>
    </button>
  </Transition>
</template>

<style scoped>
.swap {
  width: min(440px, 100%);
  min-height: 52px;
  box-sizing: border-box;
  display: grid;
  align-items: center;
  padding: 0 20px;
  border: 0;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--sheet) 84%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
  backdrop-filter: blur(18px) saturate(1.1);
  box-shadow: var(--shadow-panel);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: center;
  cursor: pointer;
}
.swap-words {
  grid-area: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.swap:hover .go {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.go {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.chevron {
  transition: transform var(--dur-slide) var(--ease);
}
.swap:hover .chevron,
.swap:focus-visible .chevron {
  transform: translateX(2px);
}
/* The switch's words slide along the way its arrow points. */
.slide-enter-active {
  transition:
    opacity var(--dur-drawer) var(--ease),
    transform var(--dur-drawer) var(--ease),
    filter var(--dur-drawer) var(--ease);
  transition-delay: 40ms;
}
.slide-leave-active {
  transition:
    opacity var(--dur-slide) var(--ease),
    transform var(--dur-slide) var(--ease),
    filter var(--dur-slide) var(--ease);
}
.slide-enter-from {
  opacity: 0;
  transform: translateX(16px);
  filter: blur(3px);
}
.slide-leave-to {
  opacity: 0;
  transform: translateX(-16px);
  filter: blur(3px);
}
/* The switch comes back once the wait for the browser is over; it leaves at once. */
.rise-enter-active {
  transition:
    opacity var(--dur-drawer) var(--ease),
    transform var(--dur-drawer) var(--ease);
}
.rise-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.rise-leave-active {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .chevron {
    transition: none;
  }
  .swap:hover .chevron,
  .swap:focus-visible .chevron {
    transform: none;
  }
  .slide-enter-active {
    transition-delay: 0s;
  }
  .slide-enter-from,
  .slide-leave-to,
  .rise-enter-from {
    transform: none;
    filter: none;
  }
}
</style>
