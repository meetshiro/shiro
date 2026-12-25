<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useFooterFit } from '../../composables/footerFit'
import { holdTip, lightTip, partsOf } from '../../onboarding/tipLight'
import type { Notice } from '../../stores/notices'
import Marked from '../base/Marked.vue'
import TipArt from './TipArt.vue'

// A tip's card in the notice stack (docs/onboarding, Tips): a scene painted for the place the tip
// is about, as the Practice Deck's night presents the gift, then the place, the title, a few lines
// with the keys they name, and what to do. The chevron folds it into its ribbon; the quiet button
// at the start turns tips off. The scenes keep their colours in Paper and Ink, as the deck's box does.
// Resting the pointer on the card (or focus in it) lights the part it is about under the tour's
// wash (TipLight); when that part is somewhere else, Show me goes there and lights it a moment.
const props = defineProps<{ notice: Notice }>()
const emit = defineEmits<{ act: []; fold: []; off: [] }>()
const { t } = useI18n()

/** "⌘ Shift F" as one cap per key. */
const caps = (keys: string) => keys.split(' ').filter(Boolean)
const tip = () => props.notice.tip!

/** The part is out of sight and Show me can go where it is. */
const away = ref(false)
function look() {
  const { light, go } = tip()
  away.value = !!light && !!go && !go.here() && !partsOf(light).length
}
const route = useRoute()
let looking: ReturnType<typeof setTimeout> | undefined
// Places settle a moment after the route changes (a lens lays itself out).
watch(
  () => route.fullPath,
  () => {
    clearTimeout(looking)
    looking = setTimeout(look, 500)
  },
)
onMounted(look)

const over = ref(false)
function rest(on: boolean) {
  over.value = on
  lightTip(tip().light, on)
}
function showMe() {
  const { light, go } = tip()
  if (!light || !go) return
  go.run()
  away.value = false
  void holdTip(light).then(look)
}
onBeforeUnmount(() => {
  clearTimeout(looking)
  if (over.value) lightTip(undefined, false)
})

const acts = ref<HTMLElement | null>(null)
const stacked = useFooterFit(acts, () => [
  props.notice.text,
  props.notice.action?.label,
  away.value,
])
</script>

<template>
  <div
    class="tip-card tip-paint"
    :data-scene="tip().scene"
    role="status"
    data-testid="tip-card"
    @keydown.escape.stop="emit('fold')"
    @pointerenter="rest(true)"
    @pointerleave="rest(false)"
    @focusin="rest(true)"
    @focusout="rest(false)"
  >
    <TipArt class="art" :scene="tip().scene" />

    <button type="button" class="fold" :aria-label="t('tips.fold')" @click="emit('fold')">
      <ChevronDown :size="14" :stroke-width="2" aria-hidden="true" />
    </button>

    <div class="body">
      <div class="meta">
        <span>{{ notice.eyebrow ?? t('tips.place', { place: tip().place }) }}</span>
      </div>
      <p class="title">{{ notice.text }}</p>
      <div class="lines">
        <p v-for="(para, i) in tip().body" :key="i">
          <template v-for="(piece, j) in para" :key="j">
            <span v-if="'keys' in piece" class="keys"
              ><kbd v-for="(k, m) in caps(piece.keys)" :key="m">{{ k }}</kbd></span
            >
            <Marked v-else :text="piece.text" />
          </template>
        </p>
      </div>
      <!-- As on every corner card: a quiet way out alone at the start, the filled one last. One
           tip a time, so no Next tip: folding is the chevron on the art; closing is Got it. -->
      <div ref="acts" class="acts" :class="{ stacked }">
        <button type="button" class="off" data-testid="tips-off" @click="emit('off')">
          {{ tip().off.label }}
        </button>
        <span class="gap" />
        <button
          v-if="away && tip().go"
          type="button"
          class="show"
          data-testid="tip-show-me"
          @click="showMe"
        >
          {{ tip().go!.label }}
        </button>
        <button type="button" class="go" data-testid="notice-action" @click="emit('act')">
          {{ notice.action?.label ?? t('tips.gotIt') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tip-card {
  position: relative;
  width: 344px;
  max-width: 100%;
  overflow: hidden;
  border-radius: var(--radius-card);
  pointer-events: auto;
}

.art {
  height: 88px;
}

.fold {
  position: absolute;
  top: 10px;
  right: 10px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--lo) 50%, transparent);
  color: var(--on);
  cursor: pointer;
}
.fold:hover {
  background: color-mix(in srgb, var(--lo) 75%, transparent);
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding: 2px 18px 14px;
}
.meta {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}
.title {
  margin: 0;
  font: 500 21px/25px var(--font-serif);
  text-wrap: balance;
}
.lines {
  display: grid;
  gap: 7px;
  font: var(--type-ui-body);
  line-height: 21px;
  color: var(--muted);
}
.lines p {
  margin: 0;
}
.keys {
  white-space: nowrap;
}
kbd {
  display: inline-block;
  min-width: 20px;
  margin: 0 1px;
  padding: 3px 5px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--on) 10%, transparent);
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--on) 26%, transparent),
    inset 0 -2px 0 color-mix(in srgb, var(--on) 18%, transparent);
  color: var(--on);
  font: 600 12px/1 var(--font-sans);
  text-align: center;
  vertical-align: 1px;
}

.acts {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--rule);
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
.tip-card[data-scene='day'] .go:hover {
  background: color-mix(in srgb, var(--btn) 88%, black);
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
.gap {
  flex: 1;
}
/* Show me: the muted button left of the filled one, as on every corner card. */
.show {
  height: 34px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--on);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
.show:hover {
  background: color-mix(in srgb, var(--on) 10%, transparent);
}
.acts.stacked {
  flex-wrap: wrap;
  justify-content: flex-end;
}
.acts.stacked .off {
  order: 1;
  flex-basis: 100%;
  text-align: left;
}
.acts.stacked .gap {
  display: none;
}
.fold:focus-visible,
.show:focus-visible,
.go:focus-visible,
.off:focus-visible {
  outline: 2px solid var(--on);
  outline-offset: 2px;
}
</style>
