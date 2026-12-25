<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { kbOf, type Dictionary } from '../../dictionaries/store'
import type { Lookup, Sense } from '../../thesaurus'
import { pageRect, pageWindow } from '../../uiZoom'
import DictionaryDownload from './DictionaryDownload.vue'

/**
 * The thesaurus for one word: its meanings, each with its definition, synonyms, opposites and
 * related words. Choosing a word replaces the one in the text. Arrow keys move through the words,
 * Escape closes.
 */
const props = defineProps<{
  /** Where the word is, in the page's own pixels: the editor reads it through uiZoom. */
  x: number
  y: number
  word: string
  /** null while looking up; a message key when there is nothing to show. */
  result: Lookup | null | 'none' | 'unavailable' | 'failed' | 'missing'
  /** The thesaurus to download, when its language's is not on this device. */
  offer?: Dictionary | null
}>()
const emit = defineEmits<{ replace: [word: string]; close: [] }>()
const { t, n } = useI18n()

/** Words shown per list before "Show all". */
const SHOWN = 12
/** Meanings shown before "Show all meanings": the commonest come first. */
const SENSES = 8

const el = ref<HTMLElement>()
const opened = ref(new Set<string>())
const allSenses = ref(false)
const lookup = computed(() => (typeof props.result === 'object' ? props.result : null))
const senses = computed(() =>
  allSenses.value ? (lookup.value?.senses ?? []) : (lookup.value?.senses.slice(0, SENSES) ?? []),
)
const message = computed(() =>
  typeof props.result === 'string' && props.result !== 'missing'
    ? t(`write.thesaurus.${props.result}`, { word: props.word })
    : null,
)

const posOf = (s: Sense) => s.pos.map((p) => t(`write.thesaurus.pos.${p}`)).join(', ')
const groupLabel = (s: Sense) => [posOf(s), s.definition].filter(Boolean).join(': ')
function shown(key: string, words: string[]) {
  return opened.value.has(key) ? words : words.slice(0, SHOWN)
}
async function more(key: string) {
  const at = items().length
  opened.value = new Set([...opened.value, key])
  await nextTick()
  items()[at - 1]?.focus()
}
/** Shows every meaning; focus goes to the first word of the first one that was hidden. */
async function moreSenses() {
  const before = el.value?.querySelectorAll('.sense').length ?? 0
  allSenses.value = true
  await nextTick()
  const next = el.value?.querySelectorAll('.sense')[before]
  ;(next?.querySelector<HTMLElement>('button') ?? items().at(-1))?.focus()
}

function items() {
  return [...(el.value?.querySelectorAll<HTMLElement>('button') ?? [])]
}
function onKey(e: KeyboardEvent) {
  const all = items()
  const i = all.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Escape') emit('close')
  else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') all[(i + 1) % all.length]?.focus()
  else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
    all[(i - 1 + all.length) % all.length]?.focus()
  else if (e.key === 'Home') all[0]?.focus()
  else if (e.key === 'End') all[all.length - 1]?.focus()
  else if (e.key === 'Tab') {
    // Focus stays in the menu until it closes.
    all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
  } else return
  e.preventDefault()
}

// Kept on screen: a word near the right or bottom edge opens the menu to its left or above.
const place = ref({ left: props.x, top: props.y + 4 })
async function fit() {
  await nextTick()
  const box = el.value ? pageRect(el.value) : null
  if (!box) return
  const { width: w, height: h } = pageWindow()
  place.value = {
    left: Math.max(8, Math.min(props.x, w - box.width - 8)),
    top: props.y + 4 + box.height > h ? Math.max(8, props.y - box.height - 28) : props.y + 4,
  }
}
async function focusFirst() {
  await nextTick()
  ;(items()[0] ?? el.value)?.focus()
}
onMounted(() => {
  void fit()
  void focusFirst()
})
watch(
  () => props.result,
  () => {
    opened.value = new Set()
    allSenses.value = false
    void fit()
    void focusFirst()
  },
)
</script>

<template>
  <Teleport to="body">
    <div class="thesaurus-backdrop" @mousedown="emit('close')" />
    <div
      ref="el"
      class="shiro-menu thesaurus-menu"
      role="dialog"
      tabindex="-1"
      :aria-label="t('write.thesaurus.title', { word })"
      data-testid="thesaurus-menu"
      :style="{ left: `${place.left}px`, top: `${place.top}px` }"
      @keydown="onKey"
    >
      <header class="head">
        <b>{{ word }}</b>
        <span v-if="lookup && lookup.entry !== word.toLowerCase()" class="note">{{
          t('write.thesaurus.entry', { entry: lookup.entry })
        }}</span>
      </header>
      <p v-if="result === null" class="note" role="status">{{ t('states.loading') }}</p>
      <p v-else-if="message" class="note" role="status">{{ message }}</p>
      <p v-else-if="result === 'missing' && offer" class="note offer" role="status">
        <DictionaryDownload
          :dictionary="offer"
          :needed="
            t('write.thesaurus.needed', {
              name: t(`settings.editor.dictionaryNames.${offer.id}`),
              size: n(kbOf(offer)),
            })
          "
        />
      </p>
      <section
        v-for="(s, i) in senses"
        :key="i"
        class="sense"
        role="group"
        :aria-label="groupLabel(s)"
      >
        <p v-if="s.pos.length || s.definition" class="meaning" aria-hidden="true">
          <i v-if="s.pos.length">{{ posOf(s) }}</i>
          <span v-if="s.definition">{{ s.definition }}</span>
        </p>
        <p v-if="s.example" class="example" aria-hidden="true">
          {{ t('write.thesaurus.example', { text: s.example }) }}
        </p>
        <template
          v-for="list in [
            { key: 'synonyms', words: s.synonyms },
            { key: 'opposite', words: s.antonyms },
            { key: 'related', words: s.related },
          ]"
          :key="list.key"
        >
          <div
            v-if="list.words.length"
            class="words"
            role="group"
            :aria-label="t(`write.thesaurus.${list.key}`)"
          >
            <span v-if="list.key !== 'synonyms'" class="label" aria-hidden="true">{{
              t(`write.thesaurus.${list.key}`)
            }}</span>
            <button
              v-for="w in shown(`${i}-${list.key}`, list.words)"
              :key="w"
              type="button"
              class="word"
              :aria-label="t('write.thesaurus.replace', { word: w })"
              @click="emit('replace', w)"
            >
              {{ w }}
            </button>
            <button
              v-if="list.words.length > SHOWN && !opened.has(`${i}-${list.key}`)"
              type="button"
              class="word more"
              @click="more(`${i}-${list.key}`)"
            >
              {{ t('write.thesaurus.more', { n: list.words.length }) }}
            </button>
          </div>
        </template>
      </section>
      <button
        v-if="!allSenses && lookup && lookup.senses.length > SENSES"
        type="button"
        class="word more more-senses"
        @click="moreSenses"
      >
        {{ t('write.thesaurus.moreMeanings', { n: lookup.senses.length }) }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.thesaurus-backdrop {
  position: fixed;
  inset: 0;
  z-index: 49;
}
.thesaurus-menu {
  position: fixed;
  z-index: 50;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: min(360px, calc(100 * var(--vw) - 16px));
  max-height: min(60 * var(--vh), 480px);
  overflow-y: auto;
  outline: none;
}
.head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 10px 2px;
  font: var(--type-ui-body-strong);
}
.note {
  margin: 0;
  padding: 2px 10px 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.head .note {
  padding: 0;
}
.offer button {
  display: block;
  margin-top: 6px;
  min-height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.offer button:hover,
.offer button:focus-visible {
  background: var(--hover);
}
.sense {
  padding: 6px 0 4px;
}
.sense:first-of-type {
  border-top: 0;
}
.meaning,
.example {
  margin: 0;
  padding: 0 10px 4px;
  font: var(--type-ui-body);
}
.meaning i {
  margin-right: 6px;
  color: var(--ink-muted);
}
.example {
  color: var(--ink-muted);
  font-style: italic;
}
.words {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 4px;
  padding: 2px 6px;
}
.label {
  padding: 0 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.word {
  min-height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.word:hover,
.word:focus-visible {
  background: var(--hover);
}
.word:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.more {
  color: var(--ink-muted);
}
.more-senses {
  align-self: flex-start;
  margin: 2px 6px 4px;
}
</style>
