<script setup lang="ts">
import { countWords, plainProse, unicodeToKruti } from '@shiro/core'
import { useLocalStorage } from '@vueuse/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'

// Copy a Hindi scene or chapter: plain text for a serial site, or Kruti Dev for a press or a paper
// that still sets its pages in it. Made on this device; nothing is sent.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ scene: string | null }>()
const emit = defineEmits<{ say: [message: string] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()

/** Fewer words than this make a short part on a serial site. */
const SHORT_PART = 600
const as = useLocalStorage<'unicode' | 'kruti'>('shiro.hindi-copy', 'unicode')
const part = useLocalStorage<'scene' | 'chapter'>('shiro.site-part', 'chapter')
const chapter = computed(() =>
  props.scene ? (workspace.vault?.chapterOf(props.scene) ?? null) : null,
)
const source = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!open.value || !v || !props.scene) return ''
  const ids =
    part.value === 'chapter' && chapter.value
      ? v.scenes(chapter.value).map((s) => s.id)
      : [props.scene]
  return ids
    .map((id) => plainProse(v.bodyOf(id)).trim().replace(/\n+/g, '\n\n'))
    .filter(Boolean)
    .join('\n\n* * *\n\n')
})
const words = computed(() => countWords(source.value.replace(/\* \* \*/g, '')))
const text = computed(() => (as.value === 'kruti' ? unicodeToKruti(source.value) : source.value))
async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    emit('say', t(as.value === 'kruti' ? 'hindi.copy.copiedKruti' : 'hindi.copy.copied'))
    open.value = false
  } catch {
    emit('say', t('write.copyFailed'))
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog hindi-copy" data-testid="hindi-copy">
        <DialogTitle class="shiro-dialog-title">{{ t('hindi.copy.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{ t('hindi.copy.about') }}</DialogDescription>
        <div class="fields">
          <label for="hindi-copy-part">{{ t('japanese.site.part') }}</label>
          <ShiroSelect id="hindi-copy-part" v-model="part">
            <option value="scene">{{ t('japanese.site.scene') }}</option>
            <option v-if="chapter" value="chapter">{{ t('japanese.site.chapter') }}</option>
          </ShiroSelect>
          <label for="hindi-copy-as">{{ t('hindi.copy.as') }}</label>
          <ShiroSelect id="hindi-copy-as" v-model="as" data-testid="hindi-copy-as">
            <option value="unicode">{{ t('hindi.copy.unicode') }}</option>
            <option value="kruti">{{ t('hindi.copy.kruti') }}</option>
          </ShiroSelect>
        </div>
        <p v-if="as === 'kruti'" class="note" role="status">{{ t('hindi.copy.krutiHint') }}</p>
        <p v-else-if="source && words < SHORT_PART" class="note" role="status">
          {{ t('hindi.copy.short', { max: n(SHORT_PART) }) }}
        </p>
        <textarea
          v-if="source"
          class="shiro-input text"
          readonly
          :lang="as === 'kruti' ? undefined : 'hi'"
          rows="9"
          :value="text"
          :aria-label="t('japanese.site.preview')"
          data-testid="hindi-copy-text"
        />
        <p v-else class="quiet">{{ t('japanese.site.nothing') }}</p>
        <div class="foot">
          <span class="quiet">{{ t('hindi.copy.words', { n: n(words) }, words) }}</span>
          <DialogClose class="shiro-button">{{ t('scene.cancel') }}</DialogClose>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="!source"
            data-testid="hindi-copy-go"
            @click="copy"
          >
            {{ t('japanese.site.copy') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.hindi-copy {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.fields {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: center;
  gap: 8px 16px;
  margin: 12px 0;
  font: var(--type-ui-body);
}
.note {
  margin: 0 0 12px;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-meta);
}
.text {
  width: 100%;
  resize: vertical;
}
.quiet {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.foot .quiet {
  margin-right: auto;
}
</style>
