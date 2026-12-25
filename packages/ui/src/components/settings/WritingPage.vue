<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useProjectRole } from '../../composables/useProjectRole'
import { WRITE_VIEWS, useWriteView, type WriteView } from '../../composables/useWriteView'

// Publish › Project › Writing: how Write shows this book, one scene at a time, its chapter or the
// whole book as one text. Kept in the book's `project.json`, so co-writers share it; "Your setting"
// leaves it to what each writer chose in Settings › Editor.
const { t } = useI18n()
const router = useRouter()
const writeView = useWriteView()
const role = useProjectRole()
const editable = role.full

const options: (WriteView | null)[] = [null, ...WRITE_VIEWS]
const label = (v: WriteView | null) =>
  v ? t(`settings.editor.viewValues.${v}`) : t('publish.writing.mine')
</script>

<template>
  <div class="writing" data-testid="writing-settings">
    <p class="intro">{{ t('publish.writing.hint') }}</p>
    <div class="row">
      <div>
        <b>{{ t('publish.writing.view') }}</b>
        <small>
          {{
            t('publish.writing.mineHint', {
              value: t(`settings.editor.viewValues.${writeView.mine.value}`),
            })
          }}
          <button
            type="button"
            class="link"
            @click="router.push({ name: 'settings', params: { section: 'editor' } })"
          >
            {{ t('publish.writing.change') }}
          </button>
        </small>
      </div>
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('publish.writing.view')">
        <button
          v-for="v in options"
          :key="v ?? 'mine'"
          type="button"
          role="radio"
          :aria-checked="writeView.book.value === v"
          :class="{ on: writeView.book.value === v }"
          :disabled="!editable"
          @click="writeView.setBook(v)"
        >
          {{ label(v) }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.intro {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.shiro-segmented button:focus-visible,
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
