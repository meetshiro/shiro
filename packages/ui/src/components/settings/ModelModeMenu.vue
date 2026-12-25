<script setup lang="ts">
import { isMeasured, profileOf, type Harness, type ProviderId } from '@shiro/ai'
import { SlidersHorizontal } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import IconButton from '../base/IconButton.vue'

// How Shiro drives one model (docs/ai, section 7.3): with its tools, so the model
// changes the book itself, or answering only, the Guided way meant for small models. Shiro tests a
// model its catalogue does not know once it is on; the writer can test again, or choose.
const props = defineProps<{ provider: ProviderId; modelId: string; name: string }>()
const { t, d } = useI18n()
const ai = useAiStore()

const key = computed(() => `${props.provider}:${props.modelId}`)
const check = computed(() => ai.checks[key.value])
const known = computed(() => isMeasured(props.provider, props.modelId))
const testing = computed(() => ai.testing.includes(key.value))
const harness = computed<Harness>(() => {
  void ai.checks
  return profileOf(props.provider, props.modelId).harness
})
const chosen = computed(() => check.value?.by === 'writer')

/** What Shiro knows of the model, in a sentence under the choice. */
const status = computed(() => {
  if (testing.value) return t('settings.ai.keys.models.mode.testing')
  const c = check.value
  if (c?.tools !== undefined)
    return t(
      c.tools ? 'settings.ai.keys.models.mode.testedYes' : 'settings.ai.keys.models.mode.testedNo',
      {
        date: d(new Date(c.at), 'short'),
      },
    )
  if (c?.error) return t('settings.ai.keys.models.mode.failed')
  if (known.value) return t('settings.ai.keys.models.mode.known')
  return t('settings.ai.keys.models.mode.untested')
})

function choose(h: Harness) {
  ai.setModelMode(props.provider, props.modelId, h)
}
function test() {
  void ai.testModel(props.provider, props.modelId, true).catch(() => {})
}
</script>

<template>
  <PopoverRoot>
    <PopoverTrigger as-child>
      <IconButton
        :label="t('settings.ai.keys.models.mode.button', { name })"
        :size="28"
        data-testid="model-mode"
      >
        <SlidersHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="shiro-menu model-run"
        side="bottom"
        align="end"
        :side-offset="6"
        :aria-label="t('settings.ai.keys.models.mode.title', { name })"
      >
        <p class="model-run-head">{{ t('settings.ai.keys.models.mode.title', { name }) }}</p>
        <div role="radiogroup" class="model-run-choices">
          <button
            v-for="h in ['agent', 'guided'] as const"
            :key="h"
            type="button"
            role="radio"
            class="model-run-choice"
            :aria-checked="harness === h"
            :data-testid="`model-mode-${h}`"
            @click="choose(h)"
          >
            <b>{{ t(`settings.ai.keys.models.mode.${h}`) }}</b>
            <span>{{ t(`settings.ai.keys.models.mode.${h}Hint`) }}</span>
          </button>
        </div>
        <p class="model-run-status" role="status" data-testid="model-mode-status">
          {{ status }}
        </p>
        <div class="model-run-acts">
          <button
            v-if="!known"
            type="button"
            class="shiro-button small"
            :disabled="testing"
            data-testid="model-mode-test"
            @click="test"
          >
            {{ t('settings.ai.keys.models.mode.test') }}
          </button>
          <button
            v-if="chosen"
            type="button"
            class="shiro-button quiet small"
            data-testid="model-mode-auto"
            @click="ai.setModelMode(provider, modelId, null)"
          >
            {{ t('settings.ai.keys.models.mode.auto') }}
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style>
/* Not scoped, so every class here must be this menu's own: as .model-mode it once turned the chat's
   model pill (ModelModePill) into a column, hiding the model's name. */
.model-run {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 300px;
  padding: 10px;
}
.model-run-head {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.model-run-choices {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.model-run-choice {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.model-run-choice span {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.model-run-choice[aria-checked='true'] {
  border-color: var(--ink);
}
.model-run-status {
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.model-run-acts {
  display: flex;
  gap: 6px;
}
.model-run-acts:empty {
  display: none;
}
</style>
