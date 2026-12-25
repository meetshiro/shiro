<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatMoney } from '@shiro/core'
import { useBackend } from '../../backend/types'
import { homeNook, KIND_COLOR, type ExtraItem } from '../../extras/catalogue'
import { useOpenExtras } from '../../extras/open'
import { useExtrasStore } from '../../stores/extras'
import { whenIdle } from '../../composables/whenIdle'
import ExtrasCover from '../extras/ExtrasCover.vue'

// Home, under Today (docs/extras.md, "On Home"): one banner, one nook. A nook to buy when Shiro
// sells one the writer does not hold, else the week's window nook. No panel, no shelves, no cards:
// the rest of Extras is one click away on the rail. Like Extras itself it shows only what is on
// this device, or listings already read this session: Home never reads the network for it.
const { t } = useI18n()
const extras = useExtrasStore()
const backend = useBackend()
const openExtras = useOpenExtras()

// The window changes on Monday; Home reads the day once, when it opens.
const now = new Date()
// What the nook shows is picked from everything Shiro has, its templates among them (some 120
// files to read): Home shows the books first, and the nook once the app has a quiet moment.
const settled = ref(false)
let wait: ReturnType<typeof setTimeout> | undefined
// A little after Home shows: a writer who opens a book straight away never waits for it.
onMounted(() => (wait = setTimeout(() => whenIdle(() => (settled.value = true)), 1500)))
onBeforeUnmount(() => clearTimeout(wait))
const nook = computed(() =>
  settled.value ? homeNook(extras.items, extras.context, now, !!backend.store) : null,
)
const kicker = computed(() => {
  const x = nook.value
  if (!x?.offer || x.owned) return t('extras.window.kicker')
  if (x.offer.included) return t('home.extras.forSale', { price: t('extras.inCloud') })
  const price = formatMoney(x.offer.prices[extras.currency], extras.currency, extras.locale)
  return t('home.extras.forSale', { price: t('extras.once', { price }) })
})

const linkId = (x: ExtraItem) => x.listing?.id ?? x.key
function show(x: ExtraItem) {
  openExtras(x.tab, linkId(x))
}
function tryOn(x: ExtraItem) {
  extras.pendingTry = x.key
  openExtras('retreats', linkId(x))
}
</script>

<template>
  <article
    v-if="nook"
    class="home-extras"
    :style="{ '--kind': KIND_COLOR[nook.tab] }"
    data-testid="home-extras"
  >
    <ExtrasCover :item="nook" class="pic" />
    <span class="veil" aria-hidden="true" />
    <!-- The whole banner opens the nook's page in Extras; the button sits above it. -->
    <button
      type="button"
      class="hit"
      :aria-label="t('home.open', { title: nook.title })"
      data-testid="home-extras-open"
      @click="show(nook)"
    />
    <div class="words">
      <p class="kicker">{{ kicker }}</p>
      <h2 class="name">{{ nook.title }}</h2>
    </div>
    <button
      v-if="extras.tryable(nook)"
      type="button"
      class="act"
      data-testid="home-extras-try"
      @click="tryOn(nook)"
    >
      {{ t('extras.window.try') }}
    </button>
    <button v-else type="button" class="act" data-testid="home-extras-inside" @click="show(nook)">
      {{ t('extras.window.open') }}
    </button>
  </article>
</template>

<style scoped>
/* The nook's own scene, the kind's colour on the top edge; nothing around it. */
.home-extras {
  position: relative;
  min-width: 0;
  height: 200px;
  border-radius: var(--radius-card);
  overflow: hidden;
  color: var(--focus-dusk-ink);
}
.home-extras::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  z-index: 1;
  height: 3px;
  background: var(--kind);
  pointer-events: none;
}
.pic {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, rgb(10 12 18 / 0.66), transparent 70%);
  pointer-events: none;
}
.hit {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.hit:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
  border-radius: inherit;
}
.words {
  position: absolute;
  left: 16px;
  right: 140px;
  bottom: 14px;
  pointer-events: none;
}
.kicker {
  margin: 0;
  font: var(--type-ui-meta);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.88;
}
.name {
  margin: 2px 0 0;
  font: 500 28px/32px var(--font-serif);
  text-wrap: balance;
}
.act {
  position: absolute;
  right: 14px;
  bottom: 14px;
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body-strong);
  cursor: pointer;
}
.act:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* A narrow column: the name gets the width, the button goes under it. */
@media (max-width: 479px) {
  .home-extras {
    height: 220px;
  }
  .veil {
    background: linear-gradient(0deg, rgb(10 12 18 / 0.78), transparent 80%);
  }
  .words {
    right: 16px;
    bottom: 60px;
  }
  .act {
    left: 16px;
    right: auto;
  }
}
</style>
