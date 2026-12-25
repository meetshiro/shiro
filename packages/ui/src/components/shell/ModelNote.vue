<script setup lang="ts">
/**
 * Why Shiro's model cannot run right now, and the one thing that fixes it. Not an error: nothing
 * failed, and it says so by being quiet. It shows for as long as that is true, where the writer
 * would use the model, instead of a message about what just happened.
 */
import { KeyRound } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { requestSecretAccess } from '../../secrets/gate'
import { useAiStore } from '../../stores/ai'
import SettingsNote from './SettingsNote.vue'

const props = defineProps<{
  /** Left out: said by what stopped the action that shows this. */
  kind?: 'locked' | 'noModel'
  /** There is a message waiting: allowing access also sends it. */
  send?: boolean
  /** Where the writer is about to use the model: it has to be seen, not come across. */
  boxed?: boolean
  /** What the model would have done, said in place of "talk to Shiro". */
  text?: string
}>()
const emit = defineEmits<{ allowed: []; settings: [] }>()

const { t } = useI18n()
const ai = useAiStore()

// An action stopped by the keychain shows this until it runs again. Once the keychain opens, there
// is nothing left to say, and "choose a model" would be wrong.
const startedLocked = ai.locked
const shown = computed(() => {
  if (props.kind) return props.kind
  if (ai.locked) return 'locked'
  return startedLocked ? null : 'noModel'
})

async function allow() {
  if ((await requestSecretAccess()) === 'ok') emit('allowed')
}
</script>

<template>
  <span
    v-if="shown === 'locked'"
    class="model-note"
    :class="{ boxed }"
    role="status"
    data-testid="model-note"
  >
    <KeyRound :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="say">{{ t('secrets.locked') }}</span>
    <button type="button" :class="boxed ? 'shiro-button small primary' : 'act'" @click="allow">
      {{ send ? t('secrets.allowSend') : t('secrets.allow') }}
    </button>
  </span>
  <SettingsNote
    v-else-if="shown === 'noModel'"
    :text="text ?? t('shiro.chooseModel')"
    :place="{ section: 'tasks' }"
    :boxed="boxed"
    data-testid="model-note"
    @settings="emit('settings')"
  />
</template>

<style scoped>
.model-note {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 2px 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.model-note svg {
  flex: none;
  margin-top: 2px;
}
.model-note.boxed {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 10px;
  padding: 10px 12px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--warning) 10%, var(--sheet));
  color: var(--ink);
  font: var(--type-ui-body);
}
.model-note.boxed svg {
  margin-top: 3px;
}
.model-note.boxed .say {
  text-wrap: pretty;
}
.model-note.boxed button {
  grid-column: 2;
  justify-self: start;
}
.say {
  flex: 1 1 12em;
}
.act {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}
</style>
