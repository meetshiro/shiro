<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ExtraAction } from '../../extras/actions'
import type { ExtraItem } from '../../extras/catalogue'
import { useFocusStore } from '../../stores/focus'
import FocusAmbience from '../focus/FocusAmbience.vue'
import ExtrasCover from './ExtrasCover.vue'

// "Try it now" (7A): the nook fills Extras behind a scratch page the writer can type on. The
// scene answers the typing as it does in focus (a ripple at the end of a sentence). Nothing is
// added, chosen or saved: the page's words go when it closes, and the writer's own nook stays
// theirs. A nook not yet on this device shows its cover instead of its live scene.
const props = defineProps<{ item: ExtraItem; actions: ExtraAction[]; busy?: string }>()
const emit = defineEmits<{ back: [] }>()
const { t } = useI18n()
const focus = useFocusStore()

const here = computed(() => focus.collections.some((c) => c.id === props.item.id))
const before = focus.preview
onMounted(() => {
  if (here.value) focus.preview = props.item.id
  page.value?.focus()
})
onBeforeUnmount(() => {
  focus.preview = before
})
const light = ref(true)
const page = ref<HTMLTextAreaElement>()
const main = computed(() => props.actions.find((a) => a.primary && !a.done) ?? null)
</script>

<template>
  <div class="extras-trial" :class="{ light }" data-testid="extras-trial">
    <FocusAmbience v-if="here" quiet class="scene" @tone="light = $event" />
    <ExtrasCover v-else :item="item" class="scene" />
    <div class="sheet">
      <p class="heading">{{ t('extras.trial.page') }}</p>
      <textarea
        ref="page"
        class="page"
        data-focus-keys
        data-testid="extras-trial-page"
        spellcheck="false"
        :aria-label="t('extras.trial.page')"
        :placeholder="t('extras.trial.placeholder')"
      />
    </div>
    <div class="bar">
      <ExtrasCover :item="item" class="thumb" />
      <div class="say">
        <p class="label">{{ t('extras.trial.label', { title: item.title }) }}</p>
        <p class="hint">{{ t('extras.trial.hint') }}</p>
      </div>
      <button type="button" class="shiro-button glass" @click="emit('back')">
        {{ t('extras.trial.back') }}
      </button>
      <span v-if="busy" class="busy" role="status">{{ busy }}</span>
      <button
        v-else-if="main"
        type="button"
        class="shiro-button lit"
        :disabled="!!main.blocked"
        :title="main.blocked"
        :data-testid="`extras-trial-${main.id}`"
        @click="main.run?.()"
      >
        {{ main.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.extras-trial {
  position: absolute;
  inset: 0;
  z-index: 5;
  overflow: hidden;
  border-radius: inherit;
  color: var(--focus-dusk-ink);
  background: var(--focus-dusk);
}
.scene {
  position: absolute;
  inset: 0;
  height: 100%;
}
/* The scratch page: glass over the scene, set like the focus page. */
.sheet {
  position: absolute;
  left: 50%;
  top: 40px;
  bottom: 104px;
  width: min(560px, calc(100% - 32px));
  translate: -50% 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-6) var(--space-4);
  border-radius: var(--radius-card);
  background: rgb(14 16 30 / 0.5);
  border: 1px solid rgb(255 255 255 / 0.22);
  backdrop-filter: blur(4px);
}
.extras-trial:not(.light) .sheet {
  background: color-mix(in srgb, var(--focus-paper) 72%, transparent);
  color: var(--focus-dusk-on-ink);
  border-color: rgb(0 0 0 / 0.08);
}
.heading {
  margin: 0;
  font: 400 28px/34px var(--font-serif);
}
.page {
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: 400 18px/30px var(--font-serif);
  resize: none;
  outline: none;
}
.page::placeholder {
  color: inherit;
  opacity: 0.55;
}
.bar {
  position: absolute;
  left: var(--space-5);
  right: var(--space-5);
  bottom: var(--space-5);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-card);
  background: rgb(10 12 24 / 0.6);
  backdrop-filter: blur(10px);
}
.thumb {
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: var(--radius-md);
}
.say {
  flex: 1;
  min-width: 0;
}
.say p {
  margin: 0;
}
.label {
  font: var(--type-ui-body-strong);
}
.hint {
  font: var(--type-ui-meta);
  opacity: 0.8;
}
.busy {
  font: var(--type-ui-body);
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
}
.shiro-button:focus-visible {
  outline: 2px solid var(--focus-glass);
  outline-offset: 2px;
}
@media (max-width: 639px) {
  .bar {
    flex-wrap: wrap;
    left: var(--space-3);
    right: var(--space-3);
    bottom: var(--space-3);
  }
  .sheet {
    bottom: 150px;
    padding: var(--space-5) var(--space-4);
  }
}
</style>
