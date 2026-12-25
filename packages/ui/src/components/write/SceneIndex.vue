<script setup lang="ts">
import { footnotes, issuesInOrder, markersIn, suggestions } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRovingList } from '../../composables/useRovingList'

// In this scene (or this view): its headings, its notes, the spots flagged to come back to, the
// spelling and grammar issues, and the suggestions waiting. Each opens its place in the text.
// For long chapters and non-fiction, and for a revision pass done from the keyboard.
const props = defineProps<{ editor: Editor }>()
const emit = defineEmits<{ close: []; note: [pos: number] }>()
const { t } = useI18n()
const list = ref<HTMLElement>()
useRovingList(list, '.item')

const doc = shallowRef(props.editor.state)
let timer: ReturnType<typeof setTimeout> | undefined
const refresh = () => {
  clearTimeout(timer)
  timer = setTimeout(() => (doc.value = props.editor.state), 300)
}
onMounted(() => props.editor.on('transaction', refresh))
onBeforeUnmount(() => {
  clearTimeout(timer)
  props.editor.off('transaction', refresh)
})

const headings = computed(() => {
  const out: { pos: number; level: number; text: string }[] = []
  doc.value.doc.descendants((n, pos) => {
    if (n.type.name === 'heading')
      out.push({ pos, level: Number(n.attrs.level), text: n.textContent || '…' })
    return !n.isTextblock
  })
  return out
})
const notes = computed(() => footnotes(doc.value.doc))
const markers = computed(() => markersIn(doc.value))
const issues = computed(() => issuesInOrder(doc.value))
const changes = computed(() => suggestions(doc.value.doc))

function go(pos: number, to?: number) {
  props.editor
    .chain()
    .focus()
    .setTextSelection(to !== undefined ? { from: pos, to } : pos + 1)
    .scrollIntoView()
    .run()
}
const short = (s: string) => (s.length > 80 ? `${s.slice(0, 80)}…` : s)
// One list needs no island: only several do.
const several = computed(
  () => [headings, notes, markers, changes, issues].filter((list) => list.value.length).length > 1,
)
const island = computed(() => (several.value ? 'shiro-island compact' : undefined))
</script>

<template>
  <aside
    ref="list"
    class="scene-index"
    :aria-label="t('sceneIndex.label')"
    data-testid="scene-index"
  >
    <header>
      <b>{{ t('sceneIndex.label') }}</b>
      <button type="button" class="icon" :aria-label="t('write.close')" @click="emit('close')">
        <X :size="16" aria-hidden="true" />
      </button>
    </header>
    <p
      v-if="
        !headings.length && !notes.length && !markers.length && !issues.length && !changes.length
      "
      class="empty"
    >
      {{ t('sceneIndex.empty') }}
    </p>
    <div :class="{ 'shiro-islands': several }">
      <section v-if="headings.length" :class="island">
        <h3 class="t-section-title">{{ t('sceneIndex.headings') }}</h3>
        <button
          v-for="h in headings"
          :key="h.pos"
          type="button"
          class="item"
          :style="{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }"
          @click="go(h.pos)"
        >
          {{ short(h.text) }}
        </button>
      </section>
      <section v-if="notes.length" :class="island">
        <h3 class="t-section-title">{{ t('sceneIndex.notes', { n: notes.length }) }}</h3>
        <button
          v-for="f in notes"
          :key="f.pos"
          type="button"
          class="item"
          @click="emit('note', f.pos)"
        >
          <span class="n">{{ f.n }}</span> {{ short(f.text.replace(/[*_]/g, '')) || '…' }}
        </button>
      </section>
      <section v-if="markers.length" :class="island">
        <h3 class="t-section-title">{{ t('sceneIndex.markers', { n: markers.length }) }}</h3>
        <button
          v-for="m in markers"
          :key="m.from"
          type="button"
          class="item"
          @click="go(m.from, m.to)"
        >
          <span v-if="m.kind === 'tk'" class="kind">TK</span>
          <span v-else class="dot" :data-color="m.color" aria-hidden="true" />
          <span v-if="m.color" class="sr-only">{{ t(`markers.colors.${m.color}`) }}</span>
          {{ short(m.text) }}
        </button>
      </section>
      <section v-if="changes.length" :class="island">
        <h3 class="t-section-title">{{ t('sceneIndex.suggestions', { n: changes.length }) }}</h3>
        <button
          v-for="c in changes"
          :key="c.from"
          type="button"
          class="item"
          @click="go(c.from, c.to)"
        >
          <span class="kind">{{ t(`suggestions.kind.${c.kind}`) }}</span> {{ short(c.text) }}
        </button>
      </section>
      <section v-if="issues.length" :class="island">
        <h3 class="t-section-title">{{ t('sceneIndex.issues', { n: issues.length }) }}</h3>
        <button
          v-for="i in issues.slice(0, 200)"
          :key="`${i.kind}${i.from}`"
          type="button"
          class="item"
          @click="go(i.from, i.to)"
        >
          <span class="kind">{{
            i.kind === 'spelling' ? t('sceneIndex.spelling') : t('sceneIndex.grammar')
          }}</span>
          {{ i.kind === 'spelling' ? i.text : short(i.text) }}
        </button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.scene-index {
  position: fixed;
  z-index: 35;
  top: calc(env(safe-area-inset-top, 0px) + 64px);
  right: 16px;
  bottom: 16px;
  width: min(300px, calc(100 * var(--vw) - 32px));
  overflow-y: auto;
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.t-section-title {
  margin-bottom: 6px;
}
.item {
  display: block;
  width: calc(100% + 16px);
  margin: 0 -8px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.item:hover,
.item:focus-visible {
  background: var(--hover);
}
.n,
.kind {
  color: var(--ink-muted);
}
.icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
}
.empty {
  color: var(--ink-muted);
}
.dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 2px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--label-ochre) 70%, transparent);
}
.dot[data-color='green'] {
  background: color-mix(in srgb, var(--label-moss) 70%, transparent);
}
.dot[data-color='blue'] {
  background: color-mix(in srgb, var(--label-indigo) 70%, transparent);
}
.dot[data-color='red'] {
  background: color-mix(in srgb, var(--label-vermilion) 70%, transparent);
}
.dot[data-color='purple'] {
  background: color-mix(in srgb, var(--label-plum) 70%, transparent);
}
</style>
