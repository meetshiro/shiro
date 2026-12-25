<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'

// Structure, a part of the book's panel: the book's structure, its acts as tracks (as on the
// Board's progress), and under each act its beats with the scene that carries each one.
const emit = defineEmits<{ open: [scene: string] }>()
const { t, n } = useI18n()
const structures = useStructuresStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const book = computed(() => structures.book)
const progress = computed(() => structures.progress)
const layout = computed(() => structures.layout)

const parts = computed(() => {
  const p = progress.value?.parts ?? []
  const l = layout.value
  return p.map((x, i) => {
    const pc = Math.round(x.done * 100)
    const state =
      pc >= 100
        ? t('progress.done')
        : pc === 0
          ? t('progress.notStarted')
          : x.empty
            ? t('progress.partEmpty', { percent: pc, n: x.empty }, x.empty)
            : t('progress.part', { percent: pc })
    const beats = (l?.parts[i]?.items ?? [])
      .filter((it): it is { beat: string } => 'beat' in it)
      .map((it) => {
        const place = l?.beats.find((b) => b.beat.name === it.beat)
        const scene = place?.scene ?? null
        return {
          name: it.beat,
          scene,
          title: scene ? (workspace.vault?.node(scene)?.title ?? '') : '',
        }
      })
    return { ...x, pc, state, beats }
  })
})

function settings() {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section: 'structure' },
  })
}
</script>

<template>
  <div class="book-structure" data-testid="book-structure">
    <template v-if="book">
      <p class="lead">
        <b>{{ book.name }}</b>
        <span v-if="progress?.target" class="faint">
          ·
          {{
            t('progress.words', {
              words: n(progress.words, 'count'),
              target: n(progress.target, 'count'),
            })
          }}</span
        >
      </p>
      <section v-for="x in parts" :key="x.name" class="act" data-testid="book-structure-part">
        <div class="act-head">
          <b>{{ x.name }}</b>
          <span class="faint">{{ x.state }}</span>
        </div>
        <span
          class="track"
          role="progressbar"
          :aria-label="`${x.name}: ${x.state}`"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="x.pc"
          ><i :style="{ width: `${x.pc}%` }"
        /></span>
        <ul v-if="x.beats.length" class="beats">
          <li v-for="b in x.beats" :key="b.name">
            <span class="beat">{{ b.name }}</span>
            <button v-if="b.scene" type="button" class="link" @click="emit('open', b.scene)">
              {{ b.title || t('write.untitled') }}
            </button>
            <span v-else class="faint">{{ t('bookPage.structure.unplaced') }}</span>
          </li>
        </ul>
      </section>
    </template>
    <p v-else class="muted">{{ t('bookPage.structure.none') }}</p>
    <button type="button" class="shiro-button" @click="settings">
      {{ book ? t('bookPage.structure.change') : t('bookPage.structure.choose') }}
    </button>
  </div>
</template>

<style scoped>
.book-structure {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-4);
  font: var(--type-ui-body);
}
.book-structure > .shiro-button {
  align-self: flex-start;
}
.lead {
  margin: 0;
}
.lead b,
.act-head b {
  font-weight: 500;
}
.faint {
  color: var(--ink-faint);
}
.muted {
  margin: 0;
  color: var(--ink-muted);
}
.act {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.act-head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
}
.track {
  display: block;
  height: 6px;
  border-radius: 3px;
  background: var(--sheet-sunken);
  overflow: hidden;
}
.track i {
  display: block;
  height: 100%;
  background: var(--ink);
}
.beats {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}
.beats li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-2);
  align-items: baseline;
  min-height: 26px;
}
.beat {
  color: var(--ink-muted);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: start;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.link:hover {
  text-decoration-color: currentColor;
}
</style>
