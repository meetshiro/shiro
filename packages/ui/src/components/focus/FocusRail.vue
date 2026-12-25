<script setup lang="ts">
import { Image, Music, Timer, Type } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSprintStore } from '../../stores/sprint'
import FocusChooser from './FocusChooser.vue'
import type { FocusSection } from '../../focus/page'
import FocusControls from './FocusControls.vue'

// A small tab of the page's own glass on its edge (docs/focus/README.md): the shortcuts to what a
// writer changes mid-session, the type, the sound, the backdrop and a sprint. Each opens one short
// menu; everything else is in the ensō. It shows with the pointer near the page and goes while the
// writer types.
const props = defineProps<{ side: 'left' | 'right'; near: boolean }>()
const { t } = useI18n()
const sprint = useSprintStore()

type Quick = 'type' | 'sound' | 'backdrop' | 'sprint'
const BUTTONS: { name: Quick; sections: FocusSection[]; icon: Component; label: string }[] = [
  { name: 'type', sections: ['font', 'size'], icon: Type, label: 'focusPanel.type' },
  { name: 'sound', sections: ['sound'], icon: Music, label: 'focusPanel.sound' },
  { name: 'backdrop', sections: ['backdrop'], icon: Image, label: 'focusPanel.backdrop' },
  { name: 'sprint', sections: ['sprint'], icon: Timer, label: 'focusPanel.sprintGoal' },
]
const open = ref<Quick | null>(null)
const choosing = ref(false)
function choose() {
  open.value = null
  choosing.value = true
}
/** A running sprint fills round its button, and stays faintly while the writer types. */
const run = computed(() => (sprint.here ? sprint.run : null))
const filled = computed(() =>
  run.value && run.value.length ? Math.min(1, 1 - sprint.left / run.value.length) : 0,
)
defineExpose({ open })
</script>

<template>
  <div
    class="focus-tab"
    :class="[props.side, { near: props.near, held: !!open, sprinting: !!run }]"
    role="toolbar"
    aria-orientation="vertical"
    :aria-label="t('focusPanel.quick')"
    data-testid="focus-tab"
  >
    <PopoverRoot
      v-for="b in BUTTONS"
      :key="b.name"
      :open="open === b.name"
      @update:open="open = $event ? b.name : open === b.name ? null : open"
    >
      <PopoverTrigger
        class="tab-button"
        :aria-label="t(b.label)"
        :title="t(b.label)"
        :data-testid="`focus-tab-${b.name}`"
      >
        <component :is="b.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
        <svg
          v-if="b.name === 'sprint' && run"
          class="sprint-arc"
          viewBox="0 0 36 36"
          aria-hidden="true"
          data-testid="focus-sprint-ring"
        >
          <circle
            cx="18"
            cy="18"
            r="15"
            pathLength="100"
            transform="rotate(-90 18 18)"
            :stroke-dasharray="`${(filled * 100).toFixed(2)} 100`"
          />
        </svg>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          class="focus-pop-shell"
          :side="props.side"
          align="start"
          :side-offset="10"
          :collision-padding="16"
          :aria-label="t(b.label)"
          data-testid="focus-panel"
        >
          <FocusControls
            :sections="b.sections"
            :part="b.name"
            :testid="`focus-pop-${b.name}`"
            @choose="choose"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div>
  <FocusChooser v-if="choosing" @close="choosing = false" />
</template>

<style scoped>
/* The tab sits on the page's edge, in the page's own glass, as if cut from the same sheet. */
.focus-tab {
  position: absolute;
  z-index: 4;
  top: calc(var(--fp-top) + 28px);
  left: var(--fp-rail-left);
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px 4px;
  background: var(--fp-tab, var(--fp-tint));
  backdrop-filter: blur(var(--fp-blur, 18px));
  -webkit-backdrop-filter: blur(var(--fp-blur, 18px));
  box-shadow:
    0 0 0 1px var(--fp-edge),
    var(--shadow-float);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.3s var(--ease);
}
.focus-tab.right {
  border-radius: 0 var(--fp-radius, 10px) var(--fp-radius, 10px) 0;
  clip-path: inset(-24px -24px -24px 0);
}
.focus-tab.left {
  border-radius: var(--fp-radius, 10px) 0 0 var(--fp-radius, 10px);
  clip-path: inset(-24px 0 -24px -24px);
}
.focus-tab.near,
.focus-tab.held,
.focus-tab:focus-within {
  opacity: 1;
  pointer-events: auto;
}
.typing .focus-tab:not(.held) {
  opacity: 0;
  pointer-events: none;
}
.typing .focus-tab.sprinting:not(.held) {
  opacity: 0.4;
}
.tab-button {
  position: relative;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: calc(var(--fp-radius, 10px) * 0.7);
  background: transparent;
  color: var(--fp-tab-ink, var(--ink));
  cursor: pointer;
  transition: background 0.15s var(--ease);
}
.tab-button:hover,
.tab-button[data-state='open'] {
  background: color-mix(in srgb, var(--fp-tab-ink, var(--ink)) 9%, transparent);
}
.tab-button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.sprint-arc {
  position: absolute;
  inset: -2px;
  width: 36px;
  height: 36px;
  pointer-events: none;
}
.sprint-arc circle {
  fill: none;
  stroke: var(--ink-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
}
@media (prefers-reduced-motion: reduce) {
  .focus-tab,
  .tab-button {
    transition: none;
  }
}
</style>

<style>
/* The menu's own box is the panel inside it; the shell only places it. */
.focus-pop-shell {
  z-index: 30;
}
.focus-pop-shell > .focus-pop {
  width: 300px;
}
.focus-pop-shell > .focus-pop[data-name='type'],
.focus-pop-shell > .focus-pop[data-name='backdrop'],
.focus-pop-shell > .focus-pop[data-name='nook'],
.focus-pop-shell > .focus-pop[data-name='sprint'],
.focus-pop-shell > .focus-pop[data-name='writing'] {
  width: 360px;
}
/* Room for four keystroke tiles across, each name whole. */
.focus-pop-shell > .focus-pop[data-name='sound'] {
  width: 340px;
}
</style>
