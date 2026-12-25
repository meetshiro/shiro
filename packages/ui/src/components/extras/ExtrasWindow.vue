<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { KIND_COLOR, type ExtraItem } from '../../extras/catalogue'
import BrandArt from '../base/BrandArt.vue'
import ExtrasCover from './ExtrasCover.vue'

// Discover's shop front (1A, 4A): the week's window, up to seven free items that change each
// Monday, one shown large at a time; the next one beside it; and the heron who keeps the shop
// (6a), fishing at the window's edge with one line about what is in it. Nothing counts down.
const props = defineProps<{ slides: ExtraItem[]; tryable: (x: ExtraItem) => boolean }>()
const emit = defineEmits<{ open: [x: ExtraItem]; try: [x: ExtraItem] }>()
const { t } = useI18n()

const at = ref(0)
watch(
  () => props.slides.map((x) => x.key).join(),
  () => (at.value = 0),
)
const shown = computed(() => props.slides[at.value] ?? props.slides[0]!)
const next = computed(() =>
  props.slides.length > 1 ? props.slides[(at.value + 1) % props.slides.length]! : null,
)
const line = computed(() =>
  t(shown.value.kind === 'retreat' ? 'extras.keeper.nook' : 'extras.keeper.other', {
    title: shown.value.title,
  }),
)
</script>

<template>
  <section
    class="extras-window"
    data-testid="extras-window"
    :aria-label="t('extras.window.kicker')"
  >
    <div class="hero" :style="{ '--kind': KIND_COLOR[shown.tab] }">
      <Transition name="slide" mode="out-in">
        <ExtrasCover :key="shown.key" :item="shown" class="pic" />
      </Transition>
      <span class="veil" aria-hidden="true" />
      <p class="next">{{ t('extras.window.next') }}</p>
      <div class="words">
        <p class="kicker">{{ t('extras.window.kicker') }}</p>
        <h3 class="name" data-testid="extras-window-title">{{ shown.title }}</h3>
        <p v-if="shown.description" class="desc">{{ shown.description }}</p>
        <div class="acts">
          <button
            v-if="tryable(shown)"
            type="button"
            class="shiro-button lit"
            data-testid="extras-window-try"
            @click="emit('try', shown)"
          >
            {{ t('extras.window.try') }}
          </button>
          <button
            type="button"
            class="shiro-button"
            :class="tryable(shown) ? 'glass' : 'lit'"
            data-testid="extras-window-open"
            @click="emit('open', shown)"
          >
            {{ t('extras.window.open') }}
          </button>
        </div>
      </div>
      <div
        v-if="slides.length > 1"
        class="dots"
        role="group"
        :aria-label="t('extras.window.slides')"
      >
        <button
          v-for="(x, i) in slides"
          :key="x.key"
          type="button"
          class="dot"
          :aria-label="t('extras.window.slide', { title: x.title })"
          :aria-pressed="i === at"
          :data-testid="`extras-window-dot-${i}`"
          @click="at = i"
        />
      </div>
    </div>

    <div class="side">
      <button
        v-if="next"
        type="button"
        class="tile"
        :style="{ '--kind': KIND_COLOR[next.tab] }"
        :aria-label="t('extras.window.slide', { title: next.title })"
        data-testid="extras-window-next"
        @click="at = (at + 1) % slides.length"
      >
        <ExtrasCover :item="next" class="pic" />
        <span class="veil" aria-hidden="true" />
        <span class="tile-words">
          <span class="tile-name">{{ next.title }}</span>
          <span class="tile-kind">{{ t(`extras.kinds.${next.tab}`) }}</span>
        </span>
      </button>
      <div class="keeper" data-testid="extras-keeper">
        <p class="says">“{{ line }}”</p>
        <p class="who">{{ t('extras.keeper.who') }}</p>
        <BrandArt name="heron-waiting" class="heron" />
        <span class="ring one" aria-hidden="true" />
        <span class="ring two" aria-hidden="true" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.extras-window {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 290px;
  gap: var(--space-3);
}
.hero {
  position: relative;
  min-height: 340px;
  border-radius: var(--radius-lg);
  overflow: hidden;
  color: var(--focus-dusk-ink);
  isolation: isolate;
}
.pic {
  position: absolute;
  inset: 0;
  height: 100%;
}
.veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgb(10 12 18 / 0.62) 0%, rgb(10 12 18 / 0.2) 48%, transparent 72%),
    linear-gradient(0deg, rgb(10 12 18 / 0.35), transparent 40%);
}
.hero::after {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: var(--kind);
}
.next {
  position: absolute;
  top: var(--space-4);
  right: var(--space-4);
  margin: 0;
  font: var(--type-ui-meta);
  opacity: 0.85;
}
.words {
  position: absolute;
  left: var(--space-6, 28px);
  bottom: var(--space-6, 28px);
  max-width: min(400px, 60%);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.kicker {
  margin: 0;
  font: var(--type-ui-meta);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.85;
}
.name {
  margin: 0;
  font: 400 40px/44px var(--font-serif);
  text-wrap: balance;
}
.desc {
  margin: 0;
  font: var(--type-ui-body);
  opacity: 0.9;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.shiro-button.lit {
  background: var(--focus-glass);
  color: var(--focus-dusk-on-ink);
  border-color: transparent;
}
.shiro-button.glass {
  background: rgb(255 255 255 / 0.16);
  color: var(--focus-dusk-ink);
  border-color: transparent;
  backdrop-filter: blur(6px);
}
.dots {
  position: absolute;
  right: var(--space-4);
  bottom: var(--space-4);
  display: flex;
  gap: 6px;
}
.dot {
  width: 6px;
  height: 6px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: rgb(255 255 255 / 0.5);
  cursor: pointer;
  transition: width var(--dur-slide) var(--ease);
}
.dot[aria-pressed='true'] {
  width: 18px;
  background: var(--focus-glass);
}
.dot:focus-visible,
.tile:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.side {
  display: grid;
  grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-3);
  min-width: 0;
}
.tile {
  position: relative;
  padding: 0;
  border: 0;
  border-radius: var(--radius-lg);
  overflow: hidden;
  cursor: pointer;
  color: var(--focus-dusk-ink);
  text-align: left;
}
.tile::after {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: var(--kind);
}
.tile .veil {
  background: linear-gradient(180deg, transparent 40%, rgb(8 8 12 / 0.7));
}
.tile-words {
  position: absolute;
  left: var(--space-4);
  right: var(--space-4);
  bottom: var(--space-3);
  display: flex;
  flex-direction: column;
}
.tile-name {
  font: 400 20px/24px var(--font-serif);
}
.tile-kind {
  font: var(--type-ui-meta);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.85;
}
/* The heron keeps the shop: one line, and it fishes while it waits. */
.keeper {
  position: relative;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  padding: var(--space-4);
  overflow: hidden;
  min-height: 150px;
}
.says {
  position: relative;
  z-index: 1;
  margin: 0;
  max-width: 62%;
  font: 400 17px/22px var(--font-serif);
  color: var(--ink);
}
.who {
  position: relative;
  z-index: 1;
  margin: var(--space-2) 0 0;
  max-width: 60%;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.heron {
  position: absolute;
  right: -6px;
  bottom: 12px;
  width: 120px;
  height: 120px;
  color: var(--ink);
}
.ring {
  position: absolute;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
}
.ring.one {
  right: 6px;
  bottom: 8px;
  width: 104px;
  height: 14px;
}
.ring.two {
  right: 30px;
  bottom: 11px;
  width: 58px;
  height: 8px;
  opacity: 0.6;
}
.slide-enter-active,
.slide-leave-active {
  transition: opacity var(--dur-drawer) var(--ease);
}
.slide-enter-from,
.slide-leave-to {
  opacity: 0;
}
@media (max-width: 899px) {
  .extras-window {
    grid-template-columns: minmax(0, 1fr);
  }
  .side {
    grid-template-rows: none;
    grid-template-columns: 1fr 1fr;
    min-height: 160px;
  }
}
@media (max-width: 639px) {
  .hero {
    min-height: 300px;
  }
  .words {
    left: var(--space-4);
    bottom: var(--space-5);
    max-width: calc(100% - 2 * var(--space-4));
  }
  .name {
    font-size: 32px;
    line-height: 36px;
  }
  .side {
    grid-template-columns: minmax(0, 1fr);
  }
  .tile {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .slide-enter-active,
  .slide-leave-active,
  .dot {
    transition: none;
  }
}
</style>
