<script setup lang="ts">
import { LABEL_COLORS, type LabelColor } from '@shiro/core'
import { Check, Pencil, X } from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useKeywordEdit } from '../../composables/useKeywordEdit'

// A keyword on a scene or a Notebook entry. Its pen and its × show while the pointer is on it (or
// keyboard focus is in it, and always on touch screens): the pen opens a small card to rename the
// keyword and change its colour for the whole project, the × takes it off this one.
const props = defineProps<{ name: string; color: LabelColor; readOnly?: boolean }>()
const emit = defineEmits<{ remove: [] }>()
const { t } = useI18n()
const uid = useId()
const kw = useKeywordEdit()

const open = ref(false)
const draft = ref(props.name)
const error = ref('')
const busy = ref(false)

watch(open, async (o) => {
  if (!o) return
  draft.value = props.name
  error.value = ''
  await nextTick()
  const el = document.getElementById(`${uid}-name`) as HTMLInputElement | null
  el?.focus()
  el?.select()
})

async function save(color: LabelColor = props.color) {
  const to = draft.value.trim()
  if (!to) {
    error.value = t('values.empty')
    return false
  }
  if (kw.taken(to, props.name)) {
    error.value = t('values.taken', { name: to })
    return false
  }
  if (to === props.name && color === props.color) return true
  busy.value = true
  error.value = ''
  try {
    return await kw.edit(props.name, to, color)
  } catch {
    error.value = t('values.failed')
    return false
  } finally {
    busy.value = false
  }
}
async function submit() {
  if (await save()) open.value = false
}
/** Closing the card keeps a name typed in it, unless it cannot be used. */
async function onOpen(o: boolean) {
  if (o) return void (open.value = true)
  if (draft.value.trim() !== props.name && !(await save())) {
    draft.value = props.name
  }
  open.value = false
}
</script>

<template>
  <PopoverRoot :open="open" @update:open="onOpen">
    <PopoverAnchor as-child>
      <span
        class="kw"
        :class="{ editing: open }"
        :style="{ '--tone': `var(--label-${color})` }"
        :data-keyword="name"
      >
        <span class="kw-name">{{ name }}</span>
        <span v-if="!readOnly" class="kw-acts">
          <button
            type="button"
            class="kw-btn kw-pen"
            :aria-label="t('scene.editKeyword', { name })"
            :title="t('scene.editKeyword', { name })"
            :aria-expanded="open"
            data-testid="keyword-edit"
            @click="open = !open"
          >
            <Pencil :size="12" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="kw-btn kw-x"
            :aria-label="t('scene.removeKeyword', { name })"
            :title="t('scene.removeKeyword', { name })"
            data-testid="keyword-remove"
            @click="emit('remove')"
          >
            <X :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </span>
      </span>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="kw-card shiro-menu"
        side="bottom"
        align="start"
        :side-offset="6"
        :collision-padding="12"
        data-testid="keyword-card"
        @keydown.esc.stop="open = false"
      >
        <form class="kw-form" @submit.prevent="submit">
          <label class="kw-lbl" :for="`${uid}-name`">{{ t('scene.keywordName') }}</label>
          <input
            :id="`${uid}-name`"
            v-model="draft"
            class="shiro-input"
            :disabled="busy"
            autocomplete="off"
          />
          <span :id="`${uid}-colour`" class="kw-lbl">{{ t('scene.keywordColour') }}</span>
          <div class="kw-swatches" role="radiogroup" :aria-labelledby="`${uid}-colour`">
            <button
              v-for="c in LABEL_COLORS"
              :key="c"
              type="button"
              role="radio"
              class="kw-swatch"
              :aria-checked="c === color"
              :aria-label="t(`values.colours.${c}`)"
              :title="t(`values.colours.${c}`)"
              :data-colour="c"
              :disabled="busy"
              :style="{ '--tone': `var(--label-${c})` }"
              @click="save(c)"
            >
              <Check v-if="c === color" :size="12" :stroke-width="2.4" aria-hidden="true" />
            </button>
          </div>
          <p class="kw-note">{{ t('scene.keywordEverywhere') }}</p>
          <p v-if="error" class="kw-err" role="alert">{{ error }}</p>
        </form>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.kw {
  position: relative;
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--tone, var(--ink-faint)) 16%, transparent);
  font: var(--type-ui-body);
  line-height: 20px;
  color: var(--ink);
}
.kw-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/*
 * The pen and the × float at the chip's end while it is pointed at or focused in, over what
 * follows, so the row never reflows (a chip at the end of a line would otherwise wrap and flicker).
 */
.kw-acts {
  position: absolute;
  top: 50%;
  left: calc(100% - 6px);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  padding: 1px;
  border-radius: var(--radius-sm);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    0 1px 4px rgb(0 0 0 / 0.08);
  opacity: 0;
  pointer-events: none;
  transform: translateY(-50%);
  transition: opacity 0.12s ease;
}
/* A bridge, so the pointer can travel from the name to the buttons. */
.kw-acts::before {
  content: '';
  position: absolute;
  inset: -4px -4px -4px -8px;
  z-index: -1;
}
.kw:hover .kw-acts,
.kw:focus-within .kw-acts,
.kw.editing .kw-acts {
  opacity: 1;
  pointer-events: auto;
}
@media (hover: none) {
  .kw:has(.kw-acts) {
    padding-right: 2px;
  }
  .kw-acts {
    position: static;
    margin-left: 2px;
    padding: 0;
    background: none;
    box-shadow: none;
    opacity: 1;
    pointer-events: auto;
    transform: none;
  }
}
.kw-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
}
.kw-btn:hover,
.kw-btn[aria-expanded='true'] {
  background: var(--hover);
  color: var(--ink);
}
.kw-card {
  width: 232px;
  padding: 12px;
}
.kw-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.kw-lbl {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.kw-lbl + .shiro-input {
  margin-bottom: 6px;
}
.kw-swatches {
  display: flex;
  gap: 6px;
}
.kw-swatch {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--tone);
  color: var(--paper);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--ink) 8%, transparent) inset;
}
.kw-swatch:hover {
  outline: 2px solid color-mix(in srgb, var(--tone) 40%, transparent);
  outline-offset: 1px;
}
.kw-swatch[aria-checked='true'] {
  outline: 2px solid var(--tone);
  outline-offset: 2px;
}
.kw-note {
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.kw-err {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
</style>
