<script setup lang="ts">
import { metreOf, verseLine } from '@shiro/core'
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

// The matras of a verse, syllable by syllable: what each weighs is shown, and the poet's ear has
// the last word, since a line may be read lighter or heavier than it is written. Nothing changes
// in the text.
const emit = defineEmits<{ back: [] }>()
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ lines: string[] }>()
const { t, n } = useI18n()
const flipped = ref<Set<number>[]>([])
watch(
  () => props.lines,
  (l) => (flipped.value = l.map(() => new Set<number>())),
  { immediate: true },
)
const verse = computed(() => props.lines.map((l, i) => verseLine(l, flipped.value[i])))
const metre = computed(() => metreOf(verse.value))
/** The lines that weigh other than most do. */
const usual = computed(() => {
  const counts = new Map<number, number>()
  for (const l of verse.value) counts.set(l.matras, (counts.get(l.matras) ?? 0) + 1)
  const [most, times] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  return times > 1 ? most : null
})
function flip(line: number, at: number) {
  const next = new Set(flipped.value[line])
  if (!next.delete(at)) next.add(at)
  flipped.value = flipped.value.map((s, i) => (i === line ? next : s))
}
const sum = (parts: number[]) => parts.map((p) => n(p)).join(' + ')
/** Closed, the caret is back in the text, ready to write. */
function back(e: Event) {
  e.preventDefault()
  emit('back')
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog verse" data-testid="hindi-verse" @close-auto-focus="back">
        <DialogTitle class="shiro-dialog-title">{{ t('hindi.verse.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('hindi.verse.about')
        }}</DialogDescription>
        <p class="metre" role="status" data-testid="hindi-metre">
          {{ metre ? t(`hindi.verse.metres.${metre}`) : t('hindi.verse.none') }}
        </p>
        <ol class="lines">
          <li
            v-for="(l, i) in verse"
            :key="i"
            :class="{ off: usual !== null && l.matras !== usual }"
          >
            <span class="syllables">
              <button
                v-for="(s, j) in l.syllables"
                :key="j"
                type="button"
                :class="{ long: s.weight === 2, own: flipped[i]?.has(j) }"
                :aria-pressed="!!flipped[i]?.has(j)"
                :aria-label="
                  t(s.weight === 2 ? 'hindi.verse.long' : 'hindi.verse.short', { text: s.text })
                "
                @click="flip(i, j)"
              >
                <span lang="hi">{{ s.text }}</span>
                <small aria-hidden="true">{{ s.weight === 2 ? 'S' : 'I' }}</small>
              </button>
            </span>
            <span class="count" :data-testid="`hindi-matras-${i}`">
              {{ t('hindi.verse.count', { n: n(l.matras) }, l.matras) }}
              <small v-if="l.parts.length > 1">{{ sum(l.parts) }}</small>
            </span>
          </li>
        </ol>
        <div class="foot">
          <DialogClose class="shiro-button primary">{{ t('hindi.done') }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.verse {
  width: min(680px, calc(100 * var(--vw) - 32px));
}
.metre {
  margin: 12px 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.lines {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: calc(50 * var(--vh));
  overflow-y: auto;
}
.lines li {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  border-top: 1px solid var(--line);
}
.syllables {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 2px;
}
.syllables button {
  display: grid;
  justify-items: center;
  min-width: 24px;
  padding: 2px 5px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  line-height: 1.6;
  cursor: pointer;
}
.syllables button:hover,
.syllables .long {
  background: var(--sheet-sunken);
}
.syllables .own {
  outline: 1px solid var(--ink-muted);
  outline-offset: -1px;
}
.syllables small {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.count {
  flex: none;
  text-align: right;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.count small {
  display: block;
}
.off .count {
  color: var(--ink);
  font-weight: 600;
}
.foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
