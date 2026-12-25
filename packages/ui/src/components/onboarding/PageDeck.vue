<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { editorFontCss } from '../../fonts/editor'
import { MANUSCRIPT_ADJUST } from '../../manuscript'
import { stillMotion } from '../../motion'
import type { EditorFont } from '../../stores/ui'

/** A page of the book as Write sets it: its font, its size, and whether Shiro is beside it. */
export interface DeckPage {
  font: EditorFont
  size: number
  ai: boolean
}

/**
 * The first run's pages lying on a small desk (docs/onboarding, "Customize or the defaults"):
 * pages of a book as Write sets them, drawn at their real size and shrunk, each with its font and
 * size at the foot and a bookmark when AI is on. A deck deals itself while `deal` holds, the top
 * page flicked off and slid to the back, so each look shows in turn; a single page lies on a blank
 * one, and with AI on Shiro writes its second paragraph as ghost text, then the writer keeps it.
 * A picture only: the choice it sits in says it all in words.
 */
const props = defineProps<{
  pages: DeckPage[]
  /** One page on a blank sheet, rather than a deck. */
  single?: boolean
  /** Deal the deck: one page after another goes to the back. */
  deal?: boolean
  /** The choice it sits in is picked: the desk is lit and a single page lifts. */
  lit?: boolean
  /** A word in the desk's corner: what the choice costs. */
  tag: string
}>()

const { t } = useI18n()

/** The deck's order, top first, as indices into `pages`; the one being flicked off, if any. */
const order = ref(props.pages.map((_, i) => i))
const flying = ref<number | null>(null)
function pos(i: number): string {
  return flying.value === i ? 'out' : String(order.value.indexOf(i))
}

// The ghost: the second paragraph, word by word as Shiro writes, then kept.
const second = computed(() => t('onboarding.page.second'))
const ghostWords = ref(0)
const kept = ref(false)
const ghostText = computed(() => second.value.split(' ').slice(0, ghostWords.value).join(' '))
const writes = computed(() => props.single && props.pages[0]?.ai)

/** How long each page shows before the next is dealt, and how long one takes to fly off. */
const DEAL_EVERY = 2400
const FLICK = 280
/** The ghost's rhythm: a pause, a word at a time, a moment to read it, kept, and again. */
const WORD = 90
const BEFORE = 900
const READ = 1400
const AFTER = 2400

let dealer = 0
const timers = new Set<number>()
const later = (ms: number) =>
  new Promise<void>((done) => {
    const id = window.setTimeout(() => {
      timers.delete(id)
      done()
    }, ms)
    timers.add(id)
  })
let live = true

async function ghostLoop() {
  while (live) {
    kept.value = false
    ghostWords.value = 0
    await later(BEFORE)
    const n = second.value.split(' ').length
    for (let w = 1; w <= n && live; w++) {
      ghostWords.value = w
      await later(WORD)
    }
    await later(READ)
    kept.value = true
    await later(AFTER)
  }
}

onMounted(() => {
  if (stillMotion()) {
    // Holding still: the deck stays as it lies, and the ghost is shown whole.
    ghostWords.value = second.value.split(' ').length
    return
  }
  if (writes.value) void ghostLoop()
  if (!props.single && props.pages.length > 1) {
    dealer = window.setInterval(() => {
      if (!props.deal || flying.value !== null) return
      const top = order.value[0]!
      flying.value = top
      void later(FLICK).then(() => {
        order.value = [...order.value.slice(1), top]
        flying.value = null
      })
    }, DEAL_EVERY)
  }
})
onBeforeUnmount(() => {
  live = false
  window.clearInterval(dealer)
  for (const id of timers) window.clearTimeout(id)
})

const fontOf = (p: DeckPage) => ({
  fontFamily: editorFontCss(p.font),
  fontSizeAdjust: MANUSCRIPT_ADJUST,
})
</script>

<template>
  <div class="desk" :class="{ single, lit }" aria-hidden="true">
    <span class="tag">{{ tag }}</span>
    <div v-if="single" class="leaf under" />
    <div
      v-for="(p, i) in pages"
      :key="i"
      class="leaf"
      :class="{ front: single }"
      :data-pos="single ? undefined : pos(i)"
    >
      <span v-if="p.ai" class="ribbon">{{ t('onboarding.customize.aiMark') }}</span>
      <div class="leaf-page">
        <div class="leaf-body" :class="{ writing: writes }" :style="fontOf(p)">
          <p class="chapter">{{ t('onboarding.page.chapter') }}</p>
          <p class="title">{{ t('onboarding.page.heading') }}</p>
          <p class="text" :style="{ fontSize: `${p.size}px` }">{{ t('onboarding.page.first') }}</p>
          <p class="text" :style="{ fontSize: `${p.size}px` }">
            <span v-if="writes" class="ghost" :class="{ kept }">{{ ghostText }}</span>
            <template v-else>{{ second }}</template>
          </p>
        </div>
        <div class="leaf-foot">
          <span class="leaf-font" :style="fontOf(p)">{{ t(`onboarding.font.${p.font}`) }}</span>
          <span>{{ t('onboarding.size.px', { n: p.size }) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/*
 * A desk lit from above, with a shadow where the pages touch it. The pages are set at the size
 * Write sets them (--page-w by --page-h) and shrunk to --leaf-scale, so their type is the real type.
 */
.desk {
  --leaf-scale: 0.56;
  --page-w: 300px;
  --page-h: 390px;
  --leaf-w: calc(var(--page-w) * var(--leaf-scale));
  --leaf-h: calc(var(--page-h) * var(--leaf-scale));
  position: relative;
  height: calc(var(--leaf-h) + 2 * var(--space-6));
  border-radius: calc(var(--radius-lg) - var(--space-2));
  background:
    radial-gradient(
      ellipse 60% 65% at 50% 42%,
      color-mix(in srgb, var(--sheet) 14%, transparent),
      transparent 70%
    ),
    color-mix(in srgb, var(--desk) 72%, transparent);
  box-shadow: inset 0 0 0 1px var(--edge);
  overflow: hidden;
  isolation: isolate;
}
/* Picked, the desk warms a little. */
.desk::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: radial-gradient(
    ellipse 55% 60% at 50% 50%,
    color-mix(in srgb, var(--vermilion) 9%, transparent),
    transparent 70%
  );
  opacity: 0;
  transition: opacity var(--dur-slow) var(--ease);
}
.desk.lit::before {
  opacity: 1;
}
/* Where the pages touch the desk. */
.desk::after {
  content: '';
  position: absolute;
  z-index: -1;
  left: 50%;
  top: calc(50% + var(--leaf-h) / 2 - var(--space-2));
  width: calc(var(--leaf-w) * 1.3);
  height: var(--space-5);
  translate: -45% 0;
  background: radial-gradient(closest-side, var(--scrim), transparent);
}
.tag {
  position: absolute;
  z-index: 5;
  top: var(--space-3);
  left: var(--space-3);
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 60%, transparent);
  box-shadow: inset 0 0 0 1px var(--edge);
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}

.leaf {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--leaf-w);
  height: var(--leaf-h);
  /* A little up and to the left, so the deck's fanned back pages sit in the middle too. */
  margin: calc(var(--leaf-h) / -2 - var(--space-2)) 0 0 calc(var(--leaf-w) / -2 - var(--space-2));
  border-radius: var(--radius-sm);
  background:
    linear-gradient(
      170deg,
      color-mix(in srgb, var(--sheet) 40%, transparent),
      transparent 45%,
      color-mix(in srgb, var(--ink) 3%, transparent)
    ),
    var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  translate: 0 0;
  rotate: 0deg;
  transition:
    translate var(--dur-slow) var(--ease-out),
    rotate var(--dur-slow) var(--ease-out);
}
/* The deck: the top page flat, the two under it fanned a little, the one dealt flying off. */
.leaf[data-pos='0'] {
  z-index: 3;
}
.leaf[data-pos='1'],
.leaf.under {
  z-index: 2;
  translate: var(--space-2) 7px;
  rotate: 2.5deg;
}
.leaf[data-pos='2'] {
  z-index: 1;
  translate: var(--space-4) 14px;
  rotate: 5deg;
}
.leaf[data-pos='out'] {
  z-index: 4;
  translate: calc(var(--leaf-w) * -0.9) calc(var(--space-5) * -1);
  rotate: -16deg;
}
.single .leaf.front {
  z-index: 3;
}
.lit .leaf.front {
  translate: 0 calc(var(--rise) * -2);
  rotate: -1deg;
}

.leaf-page {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  width: var(--page-w);
  height: var(--page-h);
  box-sizing: border-box;
  padding: var(--space-6) var(--space-6) var(--space-5);
  scale: var(--leaf-scale);
  transform-origin: 0 0;
  color: var(--ink);
}
.leaf-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(to bottom, black 80%, transparent);
  mask-image: linear-gradient(to bottom, black 80%, transparent);
}
/* Where Shiro writes, the page shows its end, as Write keeps the caret in view: the text climbs
   as the ghost grows, and fades out at the top instead. */
.leaf-body.writing {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  -webkit-mask-image: linear-gradient(to top, black 78%, transparent);
  mask-image: linear-gradient(to top, black 78%, transparent);
}
.leaf-body.writing .text:last-child {
  margin-bottom: 0;
}
/* As the page step's preview sets the page. */
.chapter {
  margin: 0 0 var(--space-1);
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.title {
  margin: 0 0 var(--space-4);
  font-size: 26px;
  font-weight: 500;
  line-height: 1.25;
}
.text {
  margin: 0 0 0.75em;
  line-height: 1.6;
}
/* Shiro's ghost, as Write shows it: the writer's ink on the AI's wash, until it is kept. */
.ghost {
  background: var(--ai-soft);
  border-radius: 2px;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  transition: background-color var(--dur-slow) var(--ease);
}
.ghost.kept {
  background: transparent;
}
.leaf-foot {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-top: var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.leaf-font {
  font-size: 18px;
  color: var(--ink);
}
/* A bookmark in Shiro's colour on every page where AI is on. */
.ribbon {
  position: absolute;
  z-index: 1;
  top: -3px;
  right: var(--space-3);
  width: 20px;
  height: 38px;
  padding-top: 5px;
  box-sizing: border-box;
  text-align: center;
  background: var(--ai);
  color: var(--on-ai);
  font: var(--type-ui-caption);
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
}

@media (max-width: 720px) {
  .desk {
    --leaf-scale: 0.46;
  }
}
</style>
