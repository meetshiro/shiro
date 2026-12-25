<script setup lang="ts">
/**
 * Why a With AI step stopped, said as Shiro says every AI failure (ShiroError): the cause in one
 * sentence, the place that fixes it, Try again, and the provider's own words under Details. No
 * model and a locked keychain are ModelNote's, as everywhere else; Shiro Cloud's credits are a
 * question its card asks, and the step waits for the answer: the same way on is offered here too,
 * beside Try again, for a card the sheet stood over or that was put away with Not now (SH1).
 */
import { useI18n } from 'vue-i18n'
import { useCreditStop } from '../../composables/useCreditStop'
import { useAiStore } from '../../stores/ai'
import { useStartStore } from '../../stores/start'
import ModelNote from '../shell/ModelNote.vue'
import ShiroError from '../shell/ShiroError.vue'

/**
 * `blank`: AI off says Start blank here too, where the sheet has no other way out beside it.
 * `off`: AI off said on a stage whose failure is not the start's (the outline, the beats, the draft).
 */
withDefaults(defineProps<{ retry?: boolean; blank?: boolean; off?: boolean }>(), { retry: true })
const emit = defineEmits<{ retry: []; blank: [] }>()
const { t } = useI18n()
const start = useStartStore()
const ai = useAiStore()
const credit = useCreditStop()

/** Turn AI on, from the sheet: everywhere, and for this book if it was off here. */
async function turnOn() {
  ai.reach = 'all'
  ai.reconsider()
  if (ai.project.off) await ai.setProject({ off: false })
}
</script>

<template>
  <div class="start-failure" data-testid="start-failure">
    <!-- AI off, or on in the chat only: checked before the model, so never "choose a model". -->
    <template v-if="off || start.failed === 'off'">
      <p class="waiting" role="status" data-testid="start-ai-off">{{ t('start.failed.aiOff') }}</p>
      <span class="ways">
        <button type="button" class="again" data-testid="start-ai-on" @click="turnOn">
          {{ t('start.failed.aiOn') }}
        </button>
        <button
          v-if="blank"
          type="button"
          class="again"
          data-testid="start-blank-off"
          @click="emit('blank')"
        >
          {{ t('start.startBlank') }}
        </button>
      </span>
    </template>
    <template v-else-if="start.failed === 'model'">
      <ModelNote kind="noModel" />
      <!-- The step runs by itself once a model is chosen; this is for one that just started. -->
      <button
        v-if="retry"
        type="button"
        class="again"
        data-testid="start-failure-again"
        @click="emit('retry')"
      >
        {{ t('shiro.errors.tryAgain') }}
      </button>
    </template>
    <ModelNote v-else-if="start.failed === 'locked'" kind="locked" @allowed="emit('retry')" />
    <template v-else-if="start.failed === 'credits'">
      <p class="waiting" role="status" data-testid="start-credits">{{ t('credit.waiting') }}</p>
      <!-- The credit card's own way on, and Try again: the stop may have cleared meanwhile. -->
      <span class="ways">
        <button
          v-if="credit.kind.value && credit.sells.value"
          type="button"
          class="again"
          data-testid="start-credit-go"
          :disabled="credit.buy.busy.value"
          @click="credit.primary()"
        >
          {{ credit.primaryLabel.value }}
        </button>
        <button
          type="button"
          class="again"
          data-testid="start-failure-again"
          @click="emit('retry')"
        >
          {{ t('shiro.errors.tryAgain') }}
        </button>
      </span>
    </template>
    <!-- Nothing the writer gave reaches this model: no call was sent, and Try again would refuse
         the same. The sheet's ways out follow (change what was given, or a blank book); choosing
         another model reads it again. -->
    <p
      v-else-if="start.failed === 'unread'"
      class="waiting"
      role="status"
      data-testid="start-unread"
    >
      {{
        t(
          start.unreadable === 'image'
            ? 'start.failed.unreadImage'
            : start.unreadable === 'window'
              ? 'start.failed.unreadWindow'
              : 'start.failed.unreadFiles',
        )
      }}
    </p>
    <ShiroError
      v-else-if="start.failed === 'none'"
      error=""
      :say="{ other: t('start.failedRetry.none') }"
      :retry="retry"
      @retry="emit('retry')"
    />
    <!-- The saved notes and answers could not be read: nothing was changed, Try again reads them. -->
    <ShiroError
      v-else-if="start.failed === 'unloaded'"
      :error="start.failure"
      :say="{ other: t('start.failedRetry.unloaded') }"
      :retry="retry"
      @retry="emit('retry')"
    />
    <ShiroError
      v-else-if="start.failed === 'error'"
      :error="start.failure"
      :say="{ tooLong: t('start.failed.tooLong'), other: t('start.failedRetry.error') }"
      :retry="retry"
      @retry="emit('retry')"
    />
  </div>
</template>

<style scoped>
.start-failure {
  max-width: 560px;
}
.again {
  display: block;
  margin-top: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ai);
  font: var(--type-ui-body);
  cursor: pointer;
}
.again:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ways {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.ways .again {
  display: inline-block;
}
.waiting {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
