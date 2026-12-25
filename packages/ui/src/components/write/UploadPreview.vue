<script setup lang="ts">
import { countNodes, type ImportNode } from '@shiro/core'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { uploadAsk } from '../../composables/useWriteUpload'
import ShiroSelect from '../base/ShiroSelect.vue'

// What an upload into the book will make, before it does (useWriteUpload; internal
// docs/specs/2026-11-22-write-new.md): what the files hold, how a Word file splits (and on which line a
// scene breaks), the binder it makes, where it goes, and what is left out. Add to book, or Cancel.
const { t, n } = useI18n()
const ask = computed(() => uploadAsk.value)
const open = computed({
  get: () => !!ask.value,
  set: (o: boolean) => {
    if (!o) ask.value?.answer(false)
  },
})

const counts = computed(() => {
  const all = (ask.value?.plans ?? []).flatMap((p) => p.manuscript)
  return countNodes(all)
})
/** A file of scenes only, of several files, or dropped on a part, is a chapter named after it. */
const wrapped = computed(
  () =>
    !!ask.value &&
    ask.value.place.as === 'tree' &&
    (ask.value.plans.length > 1 || !!ask.value.place.wrap),
)
/** The binder it makes, two levels deep, as Home's import shows it. */
const tree = computed(() => {
  const out: { title: string; kind: ImportNode['kind']; depth: number; more?: number }[] = []
  const a = ask.value
  if (!a) return out
  const rows = (nodes: ImportNode[], depth: number) => {
    for (const top of nodes) {
      out.push({ title: top.title, kind: top.kind, depth })
      if (depth > 0) continue
      const kids = top.children.slice(0, 6)
      for (const c of kids) out.push({ title: c.title, kind: c.kind, depth: depth + 1 })
      if (top.children.length > kids.length)
        out.push({
          title: '',
          kind: 'scene',
          depth: depth + 1,
          more: top.children.length - kids.length,
        })
    }
  }
  for (const p of a.plans) {
    const hasFolders = p.manuscript.some((x) => x.kind === 'folder')
    if (wrapped.value && !hasFolders) {
      out.push({ title: p.title, kind: 'folder', depth: 0 })
      rows(p.manuscript, 1)
    } else rows(p.manuscript, 0)
  }
  return out.slice(0, 80)
})
const word = computed(() => ask.value?.kinds.includes('docx'))
const text = computed(() => ask.value?.kinds.some((k) => k === 'text' || k === 'markdown'))
const scenesOnly = computed(
  () =>
    ask.value?.place.as === 'scenes' &&
    ask.value.plans.some((p) => p.manuscript.some((x) => x.kind === 'folder')),
)
const report = computed(() => {
  const by = new Map<string, number>()
  for (const p of ask.value?.plans ?? [])
    for (const r of p.report) by.set(r.key, (by.get(r.key) ?? 0) + (r.count ?? 1))
  return [...by].map(([key, count]) => t(`import.reportItems.${key}`, { n: count }, count))
})

// Another split or scene break line reads the files again.
const marker = ref('')
watch(ask, (a) => (marker.value = a?.marker ?? ''))
function setSplit(s: 'headings' | 'pagebreaks' | 'marker') {
  if (!ask.value || ask.value.split === s) return
  ask.value.split = s
  void ask.value.reread()
}
function setMarker() {
  if (!ask.value || ask.value.marker === marker.value.trim()) return
  ask.value.marker = marker.value.trim()
  void ask.value.reread()
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent v-if="ask" class="shiro-dialog upload-preview" data-testid="upload-preview">
        <DialogTitle class="shiro-dialog-title">{{
          t('write.upload.title', { name: ask.name })
        }}</DialogTitle>
        <DialogDescription class="counts" data-testid="upload-counts">
          {{
            t('import.counts', {
              chapters: t('board.chapters', { n: counts.folders }, counts.folders),
              scenes: t('board.scenes', { n: counts.scenes }, counts.scenes),
              words: n(counts.words, 'count'),
            })
          }}
        </DialogDescription>

        <div v-if="word || text" class="split">
          <label v-if="word" class="shiro-field">
            {{ t('import.split') }}
            <ShiroSelect
              :model-value="ask.split"
              data-testid="upload-split"
              @update:model-value="(s: 'headings' | 'pagebreaks' | 'marker') => setSplit(s)"
            >
              <option
                v-for="s in ['headings', 'pagebreaks', 'marker'] as const"
                :key="s"
                :value="s"
              >
                {{ t(`import.splits.${s}`) }}
              </option>
            </ShiroSelect>
          </label>
          <label v-if="text || ask.split === 'marker'" class="shiro-field">
            {{ t('write.upload.marker') }}
            <input
              v-model="marker"
              type="text"
              class="shiro-input"
              placeholder="***"
              data-testid="upload-marker"
              @change="setMarker"
            />
          </label>
        </div>

        <ul class="tree" :aria-label="t('import.binder')" :aria-busy="ask.reading">
          <li v-for="(r, i) in tree" :key="i" :class="[r.kind, { sub: r.depth > 0 }]">
            {{ r.more ? t('import.more', { n: r.more }) : r.title || t('write.untitled') }}
          </li>
        </ul>

        <section v-if="ask.matches.length" class="pages">
          <h3 class="t-section-title">{{ t('write.upload.pages') }}</h3>
          <label v-for="m in ask.matches" :key="m.key" class="check">
            <input
              type="checkbox"
              :checked="!!ask.pages[m.key]"
              :data-testid="`upload-page-${m.kind}`"
              @change="
                (e: Event) =>
                  (ask!.pages[m.key] = (e.target as HTMLInputElement).checked ? m.kind : null)
              "
            />
            {{ t('write.upload.asPage', { title: m.title, page: m.label }) }}
          </label>
        </section>
        <p v-if="ask.images" class="muted" data-testid="upload-images">
          {{ t('write.upload.images', { n: ask.images }, ask.images) }}
        </p>
        <p v-if="ask.wholeBook" class="whole" data-testid="upload-whole-book">
          {{ t('write.upload.wholeBook') }}
          <button type="button" class="shiro-button quiet small" @click="ask.handOff()">
            {{ t('write.upload.newBook') }}
          </button>
        </p>
        <p class="where" data-testid="upload-where">
          {{ t('write.upload.where', { where: ask.place.where }) }}
        </p>
        <p v-if="scenesOnly" class="muted">{{ t('write.upload.asScenes') }}</p>
        <section v-if="report.length || ask.leftOut" class="left-out">
          <h3 class="t-section-title">{{ t('write.upload.leftOut') }}</h3>
          <p v-if="ask.leftOut" class="muted">{{ ask.leftOut }}</p>
          <ul v-if="report.length" class="report">
            <li v-for="r in report" :key="r">{{ r }}</li>
          </ul>
        </section>

        <div class="shiro-dialog-actions">
          <button type="button" class="shiro-button" @click="ask.answer(false)">
            {{ t('scene.cancel') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="upload-add"
            :disabled="ask.reading || !counts.scenes"
            @click="ask.answer(true)"
          >
            {{ t('write.upload.add') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.upload-preview {
  width: min(520px, calc(100 * var(--vw) - 32px));
}
.counts {
  margin: 0 0 12px;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.split {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 0 0 12px;
}
.split .shiro-field {
  flex: 1 1 180px;
  min-width: 0;
}
.tree {
  margin: 0 0 12px;
  padding: 8px 12px;
  max-height: 260px;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--edge);
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
}
.tree[aria-busy='true'] {
  opacity: 0.6;
}
.tree li {
  padding: 3px 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tree li.folder {
  font-weight: 500;
}
.tree li.sub {
  padding-left: 16px;
  color: var(--ink-muted);
}
.where {
  margin: 0 0 8px;
  font: var(--type-ui-body);
}
.muted {
  margin: 0 0 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.pages h3 {
  margin: 4px 0 6px;
}
.check {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 6px;
  font: var(--type-ui-body);
}
.whole {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  font: var(--type-ui-body);
}
.left-out h3 {
  margin: 12px 0 4px;
}
.report {
  margin: 0;
  padding-left: 18px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
