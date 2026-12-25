<script setup lang="ts">
import { sourceRuns } from '@shiro/core'
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

// Text Shiro proposed, editable, with whose words it is made of (docs/start-with-ai, "The
// writer's words and Shiro's"): the writer's shaded, Shiro's with a dotted underline. A textarea
// over a mirror that draws the marks, as the chat's composer draws its mentions.
const props = defineProps<{
  modelValue: string
  /** The writer's braindump and files' text, which the marks are read against. */
  material: string
  label: string
  rows?: number
  readonly?: boolean
  /** Shiro's answer to take with Tab while the text is empty, shown greyed. */
  placeholder?: string
  /** Shown greyed when there is no placeholder: a plain prompt, never taken with Tab. */
  prompt?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [text: string] }>()

/** Keeps the mirror's last line as tall as the textarea's. */
const ZWSP = '\u200b'
const runs = computed(() => sourceRuns(props.modelValue, props.material))
const area = ref<HTMLTextAreaElement>()
const mirror = ref<HTMLDivElement>()

/** The textarea grows with its text, so the mirror under it always lines up. */
function fit() {
  const el = area.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
watch(
  () => props.modelValue,
  () => void nextTick(fit),
)
onMounted(fit)

const { t } = useI18n()
const hintId = `marked-tab-${useId()}`
const tabHint = computed(() => !props.modelValue && !!props.placeholder && !props.readonly)
/** Empty, Tab takes Shiro's placeholder as the answer, as a setup field does (SetupField). */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Tab' || e.shiftKey || e.isComposing || props.modelValue || !props.placeholder)
    return
  e.preventDefault()
  emit('update:modelValue', props.placeholder)
}
</script>

<template>
  <div class="marked">
    <div ref="mirror" class="mirror" aria-hidden="true">
      <span v-for="(r, i) in runs" :key="i" :class="r.from">{{ r.text }}</span
      ><span>{{ ZWSP }}</span>
    </div>
    <textarea
      ref="area"
      class="input"
      :value="modelValue"
      :aria-label="label"
      :rows="rows ?? 3"
      :readonly="readonly"
      :placeholder="placeholder || prompt"
      :aria-describedby="tabHint ? hintId : undefined"
      spellcheck="true"
      @keydown="onKey"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
    <!-- Said with the field, so a screen reader hears what Tab does. -->
    <span v-if="tabHint" :id="hintId" class="hint">
      <kbd>Tab</kbd>
      {{ t('home.create.setup.tabShiro') }}
    </span>
  </div>
</template>

<style scoped>
.marked {
  position: relative;
}
.mirror,
.input {
  margin: 0;
  padding: 0;
  border: 0;
  font: 400 16px/26px var(--font-serif);
  letter-spacing: normal;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.mirror {
  position: absolute;
  inset: 0;
  color: transparent;
  pointer-events: none;
}
.mirror .writer {
  border-radius: 3px;
  background: color-mix(in srgb, var(--ai) 14%, transparent);
}
.mirror .shiro {
  text-decoration: underline dotted color-mix(in srgb, var(--ai) 70%, transparent);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 4px;
}
.input {
  position: relative;
  display: block;
  width: 100%;
  min-height: 52px;
  resize: none;
  overflow: hidden;
  background: transparent;
  color: var(--ink);
  outline: none;
}
.input::placeholder {
  color: var(--ink-faint);
}
/* As a setup field's: only while focused, never on a touch screen, which has no Tab key. */
.hint {
  position: absolute;
  right: 0;
  bottom: 0;
  display: none;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  pointer-events: none;
}
.marked:focus-within .hint {
  display: inline-flex;
}
@media (hover: none) and (pointer: coarse) {
  .marked .hint {
    display: none !important;
  }
}
kbd {
  font: inherit;
  padding: 0 5px;
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
</style>
