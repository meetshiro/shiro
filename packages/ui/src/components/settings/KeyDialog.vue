<script setup lang="ts">
import { KEY_HELP, PROVIDERS, type ProviderId } from '@shiro/ai'
import { ArrowUpRight, CircleAlert } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import KeyField from './KeyField.vue'

// Replaces a saved key, or gives the custom provider one. The new key is checked with the provider
// first, and the old one stays saved until it passes, so a wrong paste never leaves the writer
// without a key. Only the old key's last four characters are ever shown.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ id: ProviderId; name: string; tail?: string; replacing: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const ai = useAiStore()
const backend = useBackend()

const key = ref('')
const saving = ref(false)
const problem = ref<'refused' | 'unreachable' | null>(null)
const field = ref<InstanceType<typeof KeyField> | null>(null)
const help = computed(() => KEY_HELP[props.id])
watch(open, (o) => {
  if (!o) return
  key.value = ''
  problem.value = null
  void nextTick(() => field.value?.focus())
})
watch(key, () => (problem.value = null))

function visit(url: string) {
  if (backend.openExternal) backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

async function save(anyway = false) {
  if (!key.value.trim() || saving.value) return
  saving.value = true
  try {
    if (!anyway) {
      const check = await ai.checkKey(props.id, key.value)
      if (!check.ok) {
        problem.value = check.why
        return
      }
    }
    await ai.setKey(props.id, key.value)
    open.value = false
    emit('saved')
    if (PROVIDERS[props.id].listsModels) await ai.discover([props.id])
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog key-dialog" data-testid="key-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          replacing
            ? t('settings.ai.keys.replaceTitle', { name })
            : t('settings.ai.keys.addTitle', { name })
        }}</DialogTitle>
        <DialogDescription v-if="replacing && tail" class="shiro-dialog-text lead">
          {{ t('settings.ai.keys.replaceText', { tail }) }}
        </DialogDescription>
        <form novalidate @submit.prevent="save()">
          <label class="shiro-field">
            {{ t('settings.ai.keys.newKey') }}
            <KeyField
              ref="field"
              v-model="key"
              :placeholder="help?.placeholder || t('settings.ai.keys.pasteHere')"
              :label="`${name} ${t('settings.ai.keys.key')}`"
              :bad="problem === 'refused'"
            />
          </label>
          <p v-if="problem" class="problem" role="alert" data-testid="key-problem">
            <CircleAlert :size="14" :stroke-width="1.8" aria-hidden="true" />
            <span>
              {{
                problem === 'refused'
                  ? t('settings.ai.keys.refused', { name: PROVIDERS[id].name })
                  : t('settings.ai.keys.unreachable', { name: PROVIDERS[id].name })
              }}
              <a
                v-if="problem === 'refused' && help"
                :href="help.url"
                class="out"
                @click.prevent="visit(help.url)"
                >{{ t('settings.ai.keys.copyAgain', { place: help.place })
                }}<ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true"
              /></a>
            </span>
          </p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('settings.ai.keys.cancel')
            }}</DialogClose>
            <button
              v-if="problem === 'unreachable'"
              type="button"
              class="shiro-button"
              :disabled="saving"
              @click="save(true)"
            >
              {{ t('settings.ai.keys.saveAnyway') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="saving || !key.trim()"
              data-testid="key-dialog-save"
            >
              {{
                saving
                  ? t('settings.ai.keys.checking')
                  : replacing
                    ? t('settings.ai.keys.replaceGo')
                    : t('settings.ai.keys.save')
              }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.key-dialog {
  width: min(440px, calc(100 * var(--vw) - 32px));
}
.lead {
  margin: calc(var(--space-4) * -0.5) 0 var(--space-4);
}
.shiro-field {
  margin-bottom: 0;
}
.problem {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.problem svg {
  flex: none;
  margin-top: 2px;
}
.out {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
