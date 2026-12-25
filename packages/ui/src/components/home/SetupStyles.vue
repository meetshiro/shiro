<script setup lang="ts">
import { STYLE_DESCRIBE, styleSkillOf } from '@shiro/ai'
import type { SetupQuestion } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AiMark from '../base/AiMark.vue'

/**
 * With AI's style question (docs/start-with-ai, "How it reads"): each answer a card with the
 * book's first lines written in it, so the writer picks by reading. The writer's pages, Shiro's
 * two styles and Shiro's own come first; the library's and Shiro's style skills wait under More
 * styles. Under the cards, a style in the writer's own words, and Write two others.
 */
const props = defineProps<{
  q: SetupQuestion
  picked: string
  /** The described style's words. */
  own: string
  labelledby: string
  testid: string
  /** Shiro is writing two others. */
  busy?: boolean
}>()
const emit = defineEmits<{ pick: [id: string]; own: [text: string]; others: [] }>()
const { t } = useI18n()

const isSkill = (id: string) => !!styleSkillOf(id)
const more = ref(false)
watch(
  () => props.picked,
  (p) => {
    if (isSkill(p)) more.value = true
  },
  { immediate: true },
)
const shown = computed(() => props.q.choices.filter((c) => !isSkill(c.id) || more.value))
const hidden = computed(() => props.q.choices.filter((c) => isSkill(c.id)).length)

/**
 * The line in the writer's words. Taking the focus with words in it picks it, as its own words,
 * and never as a pick of the card already picked, which goes on: a click back into the line to
 * change a word stays on the step.
 */
const text = ref(props.own)
watch(
  () => props.own,
  (v) => {
    if (v !== text.value) text.value = v
  },
)
function describe() {
  const v = text.value.trim()
  // Emptied: the words kept before go too, never the style's words unseen.
  if (!v) return void (props.own && emit('own', ''))
  emit('own', v)
}

/** Arrows move along the cards, as in any radio group. */
function arrows(e: KeyboardEvent) {
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=radio]')]
  const i = all.indexOf(e.target as HTMLElement)
  if (i < 0) return
  const d =
    e.key === 'ArrowDown' || e.key === 'ArrowRight'
      ? 1
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
        ? -1
        : 0
  if (!d) return
  e.preventDefault()
  all[(i + d + all.length) % all.length]?.focus()
}
</script>

<template>
  <div class="styles" :data-testid="testid">
    <div class="cards" role="radiogroup" :aria-labelledby="labelledby" @keydown="arrows">
      <button
        v-for="c in shown"
        :key="c.id"
        type="button"
        role="radio"
        class="card"
        :aria-checked="picked === c.id"
        :data-testid="`${testid}-${c.id}`"
        @click="emit('pick', c.id)"
      >
        <span class="head">
          <span class="name">{{ c.label }}</span>
          <span v-if="c.id === q.default" class="pick">{{ t('start.style.pick') }}</span>
        </span>
        <span v-if="c.description" class="line">{{ c.description }}</span>
        <span v-if="c.sample" class="sample">{{ c.sample }}</span>
        <span v-if="c.source" class="source">{{ c.source }}</span>
      </button>
    </div>
    <label
      class="describe"
      :class="{ picked: picked === STYLE_DESCRIBE }"
      :data-testid="`${testid}-describe`"
    >
      <span class="sr-only">{{ t('start.style.describe') }}</span>
      <input
        v-model="text"
        type="text"
        data-aside
        :placeholder="t('start.style.describePlaceholder')"
        @focus="text.trim() && describe()"
        @keydown.enter.prevent="describe"
        @blur="describe"
      />
    </label>
    <div class="more">
      <button
        v-if="hidden && !more"
        type="button"
        class="link"
        :data-testid="`${testid}-more`"
        @click="more = true"
      >
        {{ t('start.style.more', { n: hidden }) }}
      </button>
      <button
        type="button"
        class="link"
        :disabled="busy"
        :data-testid="`${testid}-others`"
        @click="emit('others')"
      >
        <AiMark :busy="busy" :size="13" />
        {{ t('start.style.others') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.styles {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: min(760px, 100%);
  margin: 0 auto;
}
.cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}
.card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  background: var(--lift);
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-lg, 12px);
  padding: var(--space-3) var(--space-4);
  cursor: pointer;
}
.card:hover {
  border-color: var(--field-edge-hover);
}
.card[aria-checked='true'] {
  border-color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--ink);
}
.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}
.name {
  font: var(--type-ui-body-strong, 600 14px/1.4 var(--font-ui));
}
.pick {
  flex: none;
  font: var(--type-ui-caption);
  padding: 0 8px;
  border-radius: 999px;
  background: var(--ai-soft);
  color: var(--ai);
}
.line,
.source {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.source {
  color: var(--ink-faint);
  margin-top: var(--space-2);
}
.sample {
  margin-top: var(--space-2);
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 15px;
  line-height: 1.5;
  color: var(--ink);
}
.describe input {
  width: 100%;
  padding: var(--space-2) var(--space-4);
  border: 1px dashed var(--field-edge);
  border-radius: var(--radius-lg, 12px);
  background: transparent;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 14px;
  color: var(--ink);
}
.describe input:focus {
  outline: none;
  border-style: solid;
  border-color: var(--focus, var(--ink-muted));
}
.describe.picked input {
  border-style: solid;
  border-color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--ink);
}
.more {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: var(--space-4);
}
.link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: none;
  padding: 0;
  font: var(--type-ui-caption);
  color: var(--ai);
  cursor: pointer;
}
.link:disabled {
  opacity: 0.6;
  cursor: default;
}
@media (max-width: 600px) {
  .cards {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
