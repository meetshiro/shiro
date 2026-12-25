<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { answerCrash, crashReports } from '../../crash/reports'
import { useAttentionClaim } from '../../stores/attention'
import { useUpdatesStore } from '../../stores/updates'
import Marked from '../base/Marked.vue'
import TipArt from './TipArt.vue'

// Something broke and the choice on this device is to ask (the desktop app's default, Settings ›
// Privacy): a card in the page's bottom left corner, on the tip card's layout (painted in rain, as
// the card-declined notice), asks whether the crash
// report may go. It never takes the focus or stands in the way of the writing. "Don't ask again"
// makes the answer the choice from now on. A new version is said first: it may be the fix.
const { t } = useI18n()
const updates = useUpdatesStore()
const remember = ref(false)

const visible = computed(() => crashReports.waiting.length > 0 && !updates.visible)
useAttentionClaim('crash', 'needed', visible)

function answer(yes: boolean) {
  answerCrash(yes, remember.value)
  remember.value = false
}
</script>

<template>
  <Transition name="crash">
    <section
      v-if="visible"
      class="crash tip-paint"
      data-scene="rain"
      aria-labelledby="crash-title"
      data-testid="crash-card"
    >
      <TipArt class="art" scene="rain" />
      <div class="body">
        <div class="meta">
          <span>{{ t('crash.meta') }}</span>
        </div>
        <b id="crash-title" class="title">{{ t('crash.title') }}</b>
        <p class="text"><Marked :text="t('crash.body')" /></p>
        <label class="remember">
          <input v-model="remember" type="checkbox" data-testid="crash-remember" />
          {{ t('crash.remember') }}
        </label>
        <!-- The tip card's footer: the quiet way out at the start, the filled button last. -->
        <div class="acts">
          <button type="button" class="off" data-testid="crash-dont-send" @click="answer(false)">
            {{ t('crash.dontSend') }}
          </button>
          <span class="gap" />
          <button type="button" class="go" data-testid="crash-send" @click="answer(true)">
            {{ t('crash.send') }}
          </button>
        </div>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
/* The window's bottom left corner (--corner-left, base.css), on the tip card's layout. */
.crash {
  position: fixed;
  left: var(--corner-left);
  bottom: var(--corner-bottom);
  z-index: 38;
  width: min(344px, calc(100 * var(--vw) - 32px));
  overflow: hidden;
  border-radius: var(--radius-card);
}
.art {
  height: 88px;
}
.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding: 2px 18px 14px;
}
.meta {
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}
.title {
  font: 500 21px/25px var(--font-serif);
  text-wrap: balance;
}
.text {
  margin: 0;
  font: var(--type-ui-body);
  line-height: 21px;
  color: var(--muted);
}
.remember {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-meta);
  color: var(--muted);
  cursor: pointer;
}
.remember input {
  accent-color: var(--btn);
}
.acts {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--rule);
}
.gap {
  flex: 1;
}
.off {
  height: 34px;
  margin-left: -6px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--faint);
  font: var(--type-ui-caption);
  white-space: nowrap;
  cursor: pointer;
}
.off:hover {
  color: var(--on);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.go {
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--btn);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.3);
  color: var(--btn-ink);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
.go:hover {
  background: color-mix(in srgb, var(--btn) 80%, white);
}
.off:focus-visible,
.go:focus-visible {
  outline: 2px solid var(--on);
  outline-offset: 2px;
}
.crash-enter-active,
.crash-leave-active {
  transition:
    opacity var(--dur-press) var(--ease),
    transform var(--dur-press) var(--ease);
}
.crash-enter-from,
.crash-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
@media (prefers-reduced-motion: reduce) {
  .crash-enter-active,
  .crash-leave-active {
    transition: none;
  }
}
</style>
