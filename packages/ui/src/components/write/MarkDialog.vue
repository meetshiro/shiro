<script setup lang="ts">
import { langOf } from '@shiro/core'
import { markColor, markName } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStoryStore } from '../../stores/story'

// Mark as… (docs/analysis 14.1): the passage is a mistaken belief, a lie, a dream… Each kind says
// what checks it keeps off. The mark is a reading in the ledger, never in the Markdown.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ scene: string; quote: string; writer?: string }>()
const emit = defineEmits<{ done: [message: string] }>()
const { t, te, locale } = useI18n()
const story = useStoryStore()

const lang = computed(() => langOf(locale.value))
const kinds = computed(() => story.markKinds)
const kind = ref('')
const error = ref('')
watch(open, (o) => {
  if (!o) return
  kind.value = kinds.value[0]?.id ?? ''
  error.value = ''
})

/** What a kind keeps off, in words. */
function exempts(list: string[]): string {
  if (!list.length) return t('write.mark.exemptsNone')
  return list
    .map((x) => (te(`write.mark.exempt.${x}`) ? t(`write.mark.exempt.${x}`) : x))
    .join(', ')
}

async function save() {
  const k = kinds.value.find((x) => x.id === kind.value)
  if (!k) {
    error.value = t('write.mark.need')
    return
  }
  const ok = await story
    .addMark({
      scene: props.scene,
      kind: k.id,
      quote: props.quote,
      ...(props.writer ? { writer: props.writer } : {}),
    })
    .catch(() => false)
  if (!ok) {
    error.value = t('values.failed')
    return
  }
  open.value = false
  emit('done', t('write.mark.done', { kind: markName(k, lang.value) }))
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{ t('write.mark.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">
          <q>{{ quote }}</q>
        </DialogDescription>
        <form class="marks" @submit.prevent="save">
          <fieldset class="kinds">
            <legend class="sr-only">{{ t('write.mark.kind') }}</legend>
            <label v-for="k in kinds" :key="k.id" class="kind" :data-mark-kind="k.id">
              <input v-model="kind" type="radio" name="mark-kind" :value="k.id" />
              <span class="name">
                <span
                  class="sample"
                  :class="`line-${k.line}`"
                  :style="{ '--story-mark': markColor(k) }"
                  aria-hidden="true"
                  >Abc</span
                >
                {{ markName(k, lang) }}
              </span>
              <span class="what">{{ exempts(k.exempts) }}</span>
            </label>
          </fieldset>
          <p v-if="error" class="err" role="alert">{{ error }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary">{{ t('write.mark.save') }}</button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.marks {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.kinds {
  margin: 0;
  padding: 0;
  border: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.kind {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 8px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.kind:hover {
  background: var(--hover);
}
.kind input {
  grid-row: span 2;
  margin: 3px 0 0;
}
.name {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.what {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.sample {
  text-decoration-line: underline;
  text-decoration-color: var(--story-mark);
  text-decoration-thickness: 2px;
  text-underline-offset: 4px;
}
.sample.line-dotted {
  text-decoration-style: dotted;
}
.sample.line-dashed {
  text-decoration-style: dashed;
}
.sample.line-wavy {
  text-decoration-style: wavy;
}
.err {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
