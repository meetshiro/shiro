<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useUiStore, type ThemeChoice } from '../../stores/ui'

// Paper, Ink or System, as one switch whose thumb is a little window on the sky: a pale morning
// with the sun up for Paper, night with the moon and stars for Ink, and for System the dusk in
// between, the sun going down as the moon comes up. Moving the thumb moves the sky with it: the sun
// sets, the moon rises, the stars come out. Used in Settings › Appearance and in the account menu.
const props = defineProps<{ compact?: boolean }>()
const { t } = useI18n()
const ui = useUiStore()

const CHOICES: ThemeChoice[] = ['paper', 'ink', 'system']
const index = computed(() => CHOICES.indexOf(ui.theme))
const buttons = ref<HTMLButtonElement[]>([])
const STARS: { x: number; y: number; d: number; dusk?: boolean }[] = [
  { x: 10, y: 30, d: 0, dusk: true },
  { x: 18, y: 70, d: 0.8 },
  { x: 34, y: 14, d: 1.6, dusk: true },
  { x: 60, y: 82, d: 0.4 },
  { x: 70, y: 16, d: 1.2 },
]

function pick(choice: ThemeChoice) {
  ui.theme = choice
}

function onKey(e: KeyboardEvent, i: number) {
  const step =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0
  if (!step) return
  e.preventDefault()
  const next = (i + step + CHOICES.length) % CHOICES.length
  pick(CHOICES[next]!)
  buttons.value[next]?.focus()
}
</script>

<template>
  <div
    class="theme-switch"
    :class="{ compact: props.compact }"
    :data-on="ui.theme"
    :style="{ '--i': index }"
    role="radiogroup"
    :aria-label="t('settings.appearance.theme')"
    data-testid="theme-switch"
  >
    <span class="thumb" aria-hidden="true">
      <span class="sky morning" />
      <span class="sky dusk" />
      <span class="sky night" />
      <span
        v-for="(s, n) in STARS"
        :key="n"
        class="star"
        :class="{ early: s.dusk }"
        :style="{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${s.d}s` }"
      />
      <span class="cloud" />
      <span class="sun" />
      <span class="moon" />
    </span>
    <button
      v-for="(c, i) in CHOICES"
      :key="c"
      ref="buttons"
      type="button"
      role="radio"
      :aria-checked="ui.theme === c"
      :tabindex="ui.theme === c ? 0 : -1"
      :data-theme-choice="c"
      @click="pick(c)"
      @keydown="onKey($event, i)"
    >
      {{ t(`settings.appearance.${c}`) }}
    </button>
  </div>
</template>

<style scoped>
.theme-switch {
  --pad: 3px;
  --sky-move: 520ms cubic-bezier(0.3, 1.25, 0.5, 1);
  --sky-light: 700ms var(--ease);
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 264px;
  max-width: 100%;
  padding: var(--pad);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  flex: none;
}
.theme-switch.compact {
  width: 100%;
}
.theme-switch button {
  position: relative;
  z-index: 2;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--dur-slide) var(--ease);
}
.theme-switch button:hover {
  color: var(--ink);
}
.theme-switch button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* The chosen word sits in the sky: dark on morning and dusk, pale under the night. */
.theme-switch button[aria-checked='true'] {
  font-weight: 500;
  color: rgb(28 30 44);
  text-shadow: 0 0 6px rgb(255 255 255 / 0.55);
}
.theme-switch[data-on='ink'] button[aria-checked='true'] {
  color: rgb(240 238 228);
  text-shadow: 0 0 6px rgb(10 14 40 / 0.7);
}

/* The thumb: a window on the sky, sliding with a little overshoot. */
.thumb {
  position: absolute;
  z-index: 1;
  top: var(--pad);
  bottom: var(--pad);
  left: var(--pad);
  width: calc((100% - 2 * var(--pad)) / 3);
  border-radius: var(--radius-pill);
  overflow: hidden;
  box-shadow:
    var(--shadow-card),
    inset 0 0 0 1px rgb(0 0 0 / 0.06);
  transform: translateX(calc(var(--i, 0) * 100%));
  transition: transform var(--sky-move);
}
/* Three skies laid over each other; the one for the choice fades in. */
.sky {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity var(--sky-light);
}
.sky.morning {
  opacity: 1;
  background: linear-gradient(rgb(196 222 246), rgb(236 242 246) 62%, rgb(252 240 214));
}
.sky.dusk {
  background: linear-gradient(rgb(150 140 206), rgb(232 170 176) 58%, rgb(250 200 150));
}
.sky.night {
  background: linear-gradient(rgb(16 22 52), rgb(36 44 96) 70%, rgb(58 60 118));
}
.theme-switch[data-on='system'] .sky.dusk,
.theme-switch[data-on='ink'] .sky.night {
  opacity: 1;
}

/* The sun: up on the left in the morning, low and red at dusk, gone under the edge at night. */
.sun {
  position: absolute;
  left: 7px;
  top: 50%;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(248 190 70);
  box-shadow:
    0 0 0 3px rgb(250 210 110 / 0.3),
    0 0 10px rgb(248 196 90 / 0.8);
  translate: 0 -50%;
  transition:
    top var(--sky-move),
    background var(--sky-light),
    box-shadow var(--sky-light);
}
.theme-switch[data-on='system'] .sun {
  top: 92%;
  background: rgb(244 128 76);
  box-shadow: 0 0 12px rgb(244 140 90 / 0.9);
}
.theme-switch[data-on='ink'] .sun {
  top: 170%;
}

/* The moon: a crescent on the right, coming up at dusk and high at night. */
.moon {
  position: absolute;
  right: 7px;
  top: 170%;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(238 234 216);
  box-shadow:
    inset -3px -1px 0 rgb(196 190 166),
    0 0 8px rgb(238 234 216 / 0.45);
  translate: 0 -50%;
  transition: top var(--sky-move) 80ms;
}
.theme-switch[data-on='system'] .moon {
  top: 30%;
}
.theme-switch[data-on='ink'] .moon {
  top: 50%;
}

/* The stars come out at night, a few at dusk, and twinkle. */
.star {
  position: absolute;
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: white;
  opacity: 0;
  transition: opacity var(--sky-light) 160ms;
}
.theme-switch[data-on='ink'] .star {
  opacity: 0.9;
  animation: sky-twinkle 2.4s ease-in-out infinite;
}
.theme-switch[data-on='system'] .star.early {
  opacity: 0.5;
}
@keyframes sky-twinkle {
  50% {
    opacity: 0.25;
  }
}

/* A small cloud drifts across the morning, and is gone by dusk. */
.cloud {
  position: absolute;
  left: 58%;
  top: 30%;
  width: 16px;
  height: 5px;
  border-radius: 5px;
  background: rgb(255 255 255 / 0.9);
  opacity: 0.85;
  transition:
    opacity var(--sky-light),
    left var(--sky-move);
}
.cloud::before {
  content: '';
  position: absolute;
  left: 4px;
  bottom: 2px;
  width: 8px;
  height: 7px;
  border-radius: 50%;
  background: inherit;
}
.theme-switch:not([data-on='paper']) .cloud {
  left: 90%;
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .thumb,
  .thumb *,
  .theme-switch button {
    transition: none;
    animation: none;
  }
}
</style>
