<script setup lang="ts">
import {
  inverseOf,
  knowsLabel,
  parseRelationSentence,
  type MapEdge,
  type RelationLine,
  type RelationVocab,
} from '@shiro/core'
import { X } from 'lucide-vue-next'
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import EntryFace from './EntryFace.vue'
import LineSample from './LineSample.vue'
import type { RelationDraft } from './RelationForm.vue'
import type { Entry } from '@shiro/core'

// Focus's panel (docs/world/relationship-map.md): the person, each of their relationships as a
// sentence with its span and the scenes they share, and a field that reads a new one as a sentence.

export interface FocusRow {
  key: string
  edge: MapEdge
  /** "Daughter of", from the focused side. */
  label: string
  other: string
  otherName: string
  line: RelationLine
  span: string
  scenes: { id: string; title: string }[]
}

const props = defineProps<{
  entry: Entry
  face?: string
  meta: string
  rows: FocusRow[]
  people: { id: string; name: string; aliases: string[] }[]
  vocab: RelationVocab | null
}>()
const emit = defineEmits<{
  walk: [id: string]
  open: [id: string]
  remove: [edge: MapEdge]
  openScene: [id: string]
  quick: [draft: RelationDraft]
}>()
const { t } = useI18n()
const uid = useId()

const shown = ref(new Set<string>())
watch(
  () => props.entry.id,
  () => {
    shown.value = new Set()
    text.value = ''
  },
)
function toggle(key: string) {
  const next = new Set(shown.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  shown.value = next
}

const text = ref('')
const nameOf = (id: string | null) => props.people.find((p) => p.id === id)?.name ?? ''
const parsed = computed(() => parseRelationSentence(text.value, props.people, props.entry.id))
const preview = computed(() => {
  const p = parsed.value
  if (!p?.from || (!p.to && !p.newName)) return null
  const b = p.to ? nameOf(p.to) : p.newName!
  const back = inverseOf(props.vocab, p.kind)
  return {
    line: t('world.map.focus.preview', { a: nameOf(p.from), kind: p.kind, b }),
    back: back ? t('world.map.focus.previewBack', { a: nameOf(p.from), b, back }) : '',
    unknown: !knowsLabel(props.vocab, p.kind),
    newName: p.to ? '' : p.newName!,
  }
})
function submit() {
  const p = parsed.value
  if (!p?.from) return
  emit('quick', {
    from: p.from,
    to: p.to ?? '',
    kind: p.kind,
    ...(p.newName && !p.to ? { newName: p.newName } : {}),
  })
  text.value = ''
}
const first = computed(() => props.entry.name.split(/\s+/)[0] ?? props.entry.name)
</script>

<template>
  <aside class="panel" :aria-label="entry.name" data-testid="focus-panel">
    <header>
      <EntryFace :entry="entry" :url="face" class="big-face" />
      <div class="who">
        <h2>{{ entry.name }}</h2>
        <p>{{ meta }}</p>
      </div>
      <button type="button" class="shiro-button" @click="emit('open', entry.id)">
        {{ t('world.map.focus.open') }}
      </button>
    </header>
    <section>
      <h3 class="t-section-title">
        {{ t('world.map.relationships', { n: rows.length }, rows.length) }}
      </h3>
      <p v-if="!rows.length" class="none">{{ t('world.map.focus.noRelations') }}</p>
      <ul class="rows">
        <li v-for="r in rows" :key="r.key">
          <LineSample class="sw" :line="r.line" />
          <div class="text">
            <button
              type="button"
              class="walk"
              :aria-label="t('world.map.focus.walk', { name: r.otherName })"
              @click="emit('walk', r.other)"
            >
              {{ r.label }} <strong>{{ r.otherName }}</strong>
            </button>
            <span class="meta">
              <template v-if="r.span">{{ r.span }} · </template>
              <button
                v-if="r.scenes.length"
                type="button"
                class="link"
                :aria-expanded="shown.has(r.key)"
                @click="toggle(r.key)"
              >
                {{ t('world.map.together', { n: r.scenes.length }, r.scenes.length) }}
              </button>
              <template v-else>{{ t('world.map.together', { n: 0 }, 0) }}</template>
            </span>
            <ul v-if="shown.has(r.key)" class="scenes">
              <li v-for="s in r.scenes" :key="s.id">
                <button type="button" class="link" @click="emit('openScene', s.id)">
                  {{ s.title }}
                </button>
              </li>
            </ul>
          </div>
          <button
            type="button"
            class="remove"
            :aria-label="t('world.map.remove', { a: entry.name, b: r.otherName })"
            @click="emit('remove', r.edge)"
          >
            <X :size="14" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </section>
    <form class="quick" @submit.prevent="submit">
      <label :for="`${uid}-q`">{{ t('world.map.focus.quick') }}</label>
      <div class="line">
        <input
          :id="`${uid}-q`"
          v-model="text"
          class="shiro-input"
          :placeholder="t('world.map.focus.quickPlaceholder', { name: first })"
          data-testid="quick-relation"
        />
        <button type="submit" class="shiro-button primary" :disabled="!parsed?.from">
          {{ t('world.map.save') }}
        </button>
      </div>
      <p v-if="preview" class="preview" aria-live="polite">
        {{ preview.line }} {{ preview.back }}
        <template v-if="preview.newName">
          <br />{{ t('world.map.focus.newPerson', { name: preview.newName }) }}
        </template>
        <template v-if="preview.unknown">
          <br />{{ t('world.map.focus.unknownLabel', { label: parsed!.kind }) }}
        </template>
      </p>
    </form>
  </aside>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 20px;
  border-radius: var(--radius-lg);
  background: var(--panel);
  box-sizing: border-box;
  min-width: 0;
}
header {
  display: flex;
  align-items: center;
  gap: 12px;
}
.big-face {
  width: 52px;
  height: 52px;
  font: 500 20px var(--font-serif);
}
.who {
  flex: 1;
  min-width: 0;
}
.who h2 {
  margin: 0;
  font: var(--type-card-title);
  font-size: 24px;
  line-height: 28px;
  color: var(--ink);
}
.who p {
  margin: 2px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.rows,
.scenes {
  list-style: none;
  margin: 0;
  padding: 0;
}
.rows > li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 6px;
  border-radius: var(--radius-md);
}
.rows > li:hover {
  background: var(--sheet);
}
.sw {
  flex: none;
  margin-top: 8px;
}
.text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.walk {
  border: 0;
  padding: 0;
  background: none;
  text-align: left;
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.walk strong {
  font-weight: 600;
}
.walk:hover strong {
  text-decoration: underline;
}
.meta {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.link {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  color: var(--ai);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.scenes {
  margin-top: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font: var(--type-ui-meta);
}
.remove {
  flex: none;
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.remove:hover {
  background: var(--hover);
}
.quick {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: auto;
}
.quick label {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.quick .line {
  display: flex;
  gap: 8px;
}
.quick input {
  flex: 1;
  min-width: 0;
}
.preview {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
