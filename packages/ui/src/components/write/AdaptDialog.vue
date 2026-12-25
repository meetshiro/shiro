<script setup lang="ts">
import { CLOSENESS, type Closeness } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAdaptStore } from '../../stores/adapt'
import ConfirmDialog from '../base/ConfirmDialog.vue'

// Adapt (docs/script, "Adapt"): how close to the prose, and the first time whether the script is a
// screenplay or a stage play. Then Ask Shiro does it with the adapt tool: one scene at once, a
// chapter or the book through a step outline the writer edits first.
const { t } = useI18n()
const adapt = useAdaptStore()

const open = computed({
  get: () => !!adapt.asking,
  set: (v) => {
    if (!v) adapt.asking = null
  },
})
const closeness = ref<Closeness>('balanced')
const format = ref<'screenplay' | 'stage-play'>('screenplay')
watch(open, (o) => {
  if (!o) return
  closeness.value = adapt.lastCloseness
  format.value = adapt.link?.format ?? 'screenplay'
})

const scope = computed(() => adapt.asking)
const into = computed(() => adapt.link?.format ?? format.value)
const title = computed(() =>
  scope.value
    ? t(`adapt.title.${scope.value.kind}`, {
        title: scope.value.title,
        format: t(`adapt.formats.${into.value}`),
      })
    : '',
)
const message = computed(() => {
  const s = scope.value
  if (!s) return ''
  const how = t(s.kind === 'scene' ? 'adapt.how.scene' : 'adapt.how.outline')
  const where = adapt.link
    ? t('adapt.where.linked', { title: adapt.link.title })
    : t('adapt.where.new')
  return `${how} ${where}`
})

function go() {
  const s = scope.value
  if (!s) return
  void adapt.run({
    closeness: closeness.value,
    text: t(`adapt.prompt.${s.kind}`, {
      title: s.title,
      format: t(`adapt.formats.${into.value}`),
      closeness: t(`adapt.closenessWord.${closeness.value}`),
    }),
  })
}
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    :title="title"
    :message="message"
    :action="t('adapt.go')"
    data-testid="adapt-dialog"
    @confirm="go"
  >
    <div class="adapt-form">
      <template v-if="!adapt.link">
        <span id="adapt-format" class="label">{{ t('adapt.formatLabel') }}</span>
        <div class="shiro-segmented" role="radiogroup" aria-labelledby="adapt-format">
          <button
            v-for="f in ['screenplay', 'stage-play'] as const"
            :key="f"
            type="button"
            role="radio"
            :aria-checked="format === f"
            :data-testid="`adapt-format-${f}`"
            @click="format = f"
          >
            {{ t(`adapt.formats.${f}`) }}
          </button>
        </div>
      </template>
      <span id="adapt-closeness" class="label">{{ t('adapt.closenessLabel') }}</span>
      <div class="shiro-segmented" role="radiogroup" aria-labelledby="adapt-closeness">
        <button
          v-for="c in CLOSENESS"
          :key="c"
          type="button"
          role="radio"
          :aria-checked="closeness === c"
          :data-testid="`adapt-closeness-${c}`"
          @click="closeness = c"
        >
          {{ t(`adapt.closeness.${c}`) }}
        </button>
      </div>
      <p class="hint">{{ t(`adapt.closenessHint.${closeness}`) }}</p>
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.adapt-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 0 16px;
}
.label {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.label:not(:first-child) {
  margin-top: 8px;
}
.hint {
  margin: 0;
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
</style>
