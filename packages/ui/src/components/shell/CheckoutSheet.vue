<script setup lang="ts">
import { ExternalLink } from 'lucide-vue-next'
import { DialogContent, DialogDescription, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCheckoutStore } from '../../stores/checkout'
import BrandArt from '../base/BrandArt.vue'

// While Stripe's page is open in the browser (payment experience, question 1): a sheet painted
// like the tips' cards, dusk over still water, the ensō drawing itself as the low sun and the
// heron waiting in the shallows. It says where to finish and that nothing is charged until then,
// offers the page again, and closes on Cancel or Escape. It gives way to the thank you by itself.
// In the web app the writer is already in a browser, so it speaks of Stripe's tab instead.
// A modal dialog of its own, drawn at the end of the page: over You or Extras, where a payment
// usually starts, it is the layer screen readers and the keyboard find, and Escape closes it
// first, never the dialog under it.
const { t } = useI18n()
const checkout = useCheckoutStore()
const w = computed(() => checkout.waiting)
const say = (key: 'title' | 'body' | 'status') =>
  t(checkout.inBrowser ? `pay.wait.tab.${key}` : `pay.wait.${key}`)
const again = ref<HTMLButtonElement | null>(null)
watch(w, async (now) => {
  if (!now) return
  await nextTick()
  again.value?.focus()
})
</script>

<template>
  <DialogRoot :open="!!w" @update:open="(open) => open || checkout.stop()">
    <DialogPortal>
      <Transition name="sheet">
        <DialogContent
          v-if="w"
          force-mount
          class="veil"
          data-testid="checkout-sheet"
          @open-auto-focus.prevent
        >
          <div class="card">
            <div class="scene" aria-hidden="true">
              <svg class="art" viewBox="0 0 400 168" preserveAspectRatio="xMidYMax slice">
                <g class="stars">
                  <circle cx="36" cy="22" r="0.9" />
                  <circle cx="92" cy="12" r="0.7" />
                  <circle cx="300" cy="18" r="0.9" />
                  <circle cx="352" cy="40" r="0.7" />
                  <circle cx="250" cy="8" r="0.6" />
                </g>
                <path class="far" d="M0 104c46-10 92-12 140-6s96 4 140-2 86-4 120 2V118H0Z" />
                <rect class="water" x="0" y="112" width="400" height="56" />
                <g class="glints">
                  <rect x="170" y="122" width="60" height="1.6" rx="0.8" />
                  <rect x="180" y="130" width="40" height="1.4" rx="0.7" />
                  <rect x="188" y="138" width="24" height="1.2" rx="0.6" />
                  <rect x="300" y="150" width="20" height="1.2" rx="0.6" />
                  <rect x="60" y="146" width="28" height="1.2" rx="0.6" />
                </g>
              </svg>
              <!-- The low sun is the ensō, drawn again and again until the payment is in. -->
              <span class="sun"><BrandArt name="thinking" /></span>
              <span class="heron"><BrandArt name="heron-waiting" /></span>
            </div>
            <div class="body">
              <span class="kicker">{{ t('pay.wait.kicker', { name: w.name }) }}</span>
              <DialogTitle as="h2" class="title">{{ say('title') }}</DialogTitle>
              <DialogDescription as="div" class="lines">
                <p>{{ say('body') }}</p>
                <p>{{ t('pay.wait.safe') }}</p>
              </DialogDescription>
              <p class="status" role="status">
                <span class="dot" aria-hidden="true" />{{ say('status') }}
              </p>
              <!-- The way forward on the right, Cancel on its left. -->
              <div class="acts">
                <button
                  type="button"
                  class="ghost"
                  data-testid="checkout-cancel"
                  @click="checkout.stop()"
                >
                  {{ t('pay.wait.cancel') }}
                </button>
                <button
                  ref="again"
                  type="button"
                  class="go"
                  data-testid="checkout-again"
                  @click="checkout.reopen()"
                >
                  {{ t('pay.wait.again') }}
                  <ExternalLink :size="14" :stroke-width="1.8" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Transition>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.veil {
  position: fixed;
  inset: 0;
  z-index: 95;
  display: grid;
  place-items: center;
  padding: 16px;
  background: var(--scrim);
}
.card {
  --hi: var(--tip-indigo-hi);
  --lo: var(--tip-indigo-lo);
  --dusk: var(--tip-plum-hi);
  --glow: var(--tip-ochre-hi);
  --on: var(--on-tip-indigo);
  --light: var(--tip-ochre-light);
  --muted: color-mix(in srgb, var(--on) 74%, transparent);
  --rule: color-mix(in srgb, var(--on) 16%, transparent);
  position: relative;
  width: min(400px, 100%);
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--lo);
  box-shadow:
    0 0 0 1px rgb(0 0 0 / 0.22),
    var(--shadow-float);
  color: var(--on);
}
.scene {
  position: relative;
  height: 168px;
  background:
    radial-gradient(
      150px 90px at 50% 104px,
      color-mix(in srgb, var(--light) 42%, transparent),
      transparent 72%
    ),
    linear-gradient(180deg, var(--hi) 0%, var(--dusk) 52%, var(--glow) 100%);
}
.art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.stars {
  fill: rgb(255 255 255 / 0.7);
}
.far {
  fill: color-mix(in srgb, var(--dusk) 45%, var(--lo));
}
.water {
  fill: var(--lo);
}
.glints {
  fill: var(--light);
  opacity: 0.5;
  animation: checkout-glint 3.2s ease-in-out infinite alternate;
}
@keyframes checkout-glint {
  to {
    opacity: 0.2;
    translate: 3px 0;
  }
}
.sun {
  position: absolute;
  left: 50%;
  top: 40px;
  width: 68px;
  height: 68px;
  translate: -50% 0;
  color: var(--light);
  filter: drop-shadow(0 0 14px color-mix(in srgb, var(--light) 60%, transparent));
}
.heron {
  position: absolute;
  right: 44px;
  bottom: 34px;
  width: 64px;
  height: 64px;
  color: color-mix(in srgb, var(--lo) 86%, black);
}
.sun :deep(.art),
.heron :deep(.art) {
  width: 100%;
  height: 100%;
}

.body {
  display: grid;
  gap: 10px;
  padding: 16px 22px 18px;
}
.kicker {
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}
.title {
  margin: 0;
  font: 500 23px/28px var(--font-serif);
  text-wrap: balance;
}
.lines {
  display: grid;
  gap: 6px;
  font: var(--type-ui-body);
  line-height: 21px;
  color: var(--muted);
}
.lines p {
  margin: 0;
}
.status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 2px 0 0;
  font: var(--type-ui-caption);
  color: var(--muted);
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--light);
  animation: checkout-dot 1.6s ease-in-out infinite;
}
@keyframes checkout-dot {
  50% {
    opacity: 0.25;
    scale: 0.7;
  }
}
.acts {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 6px;
  padding-top: 14px;
  border-top: 1px solid var(--rule);
}
.go {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 16px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--on);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.3);
  color: var(--lo);
  font: var(--type-ui-body-strong);
  cursor: pointer;
}
.go:hover {
  background: color-mix(in srgb, var(--on) 86%, var(--light));
}
.ghost {
  height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--muted);
  font: var(--type-ui-body-strong);
  cursor: pointer;
}
.ghost:hover {
  background: color-mix(in srgb, var(--on) 9%, transparent);
  color: var(--on);
}
.go:focus-visible,
.ghost:focus-visible {
  outline: 2px solid var(--on);
  outline-offset: 2px;
}

.sheet-enter-active,
.sheet-leave-active {
  transition: opacity var(--dur-slide) var(--ease);
}
.sheet-enter-active .card {
  transition:
    translate var(--dur-moment) var(--ease-out),
    scale var(--dur-moment) var(--ease-out);
}
.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}
.sheet-enter-from .card {
  translate: 0 14px;
  scale: 0.98;
}
@media (prefers-reduced-motion: reduce) {
  .glints,
  .dot {
    animation: none;
  }
  .sheet-enter-active .card {
    transition: none;
  }
}
</style>
