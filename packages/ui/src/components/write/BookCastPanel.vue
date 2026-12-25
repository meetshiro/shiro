<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppearances } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'

// Cast & places, a part of the book's panel: the World's people and places, by how many of this
// book's scenes name them, most first; those the text never names come last, faint. A name opens
// its entry in World.
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const router = useRouter()
const { appearanceOf } = useAppearances()

interface CastGroup {
  id: 'people' | 'places'
  rows: { id: string; name: string; scenes: number }[]
}
const groups = computed<CastGroup[]>(() => {
  void workspace.worldVersion
  const all = workspace.world?.list() ?? []
  const of = (kinds: string[]) =>
    all
      .filter((e) => kinds.includes(e.kind))
      .map((e) => ({ id: e.id, name: e.name, scenes: appearanceOf(e.id).inThisBook.length }))
      .sort((a, b) => b.scenes - a.scenes || a.name.localeCompare(b.name))
  return [
    { id: 'people' as const, rows: of(['character']) },
    { id: 'places' as const, rows: of(['place']) },
  ].filter((g) => g.rows.length)
})

function open(id: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'world' },
    query: { entry: id },
  })
}
</script>

<template>
  <div class="book-cast" data-testid="book-cast">
    <p v-if="!groups.length" class="muted">{{ t('bookPage.cast.none') }}</p>
    <section v-for="g in groups" :key="g.id" class="grp">
      <h3 class="ghead">{{ t(`bookPage.cast.${g.id}`) }}</h3>
      <ul class="list">
        <li v-for="r in g.rows" :key="r.id">
          <button
            type="button"
            class="who"
            :class="{ quiet: !r.scenes }"
            data-testid="book-cast-row"
            @click="open(r.id)"
          >
            <span class="name">{{ r.name }}</span>
            <span class="count">{{
              r.scenes
                ? t('bookPage.cast.scenes', { n: n(r.scenes) }, r.scenes)
                : t('bookPage.cast.unnamed')
            }}</span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.book-cast {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  font: var(--type-ui-body);
}
.muted {
  margin: 0;
  color: var(--ink-muted);
}
.ghead {
  margin: 0 0 var(--space-1);
  color: var(--ink-muted);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.who {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  width: calc(100% + 16px);
  min-height: 30px;
  margin: 0 -8px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.who:hover {
  background: var(--hover);
}
.who:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.count {
  flex: none;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.who.quiet .name,
.who.quiet .count {
  color: var(--ink-faint);
}
</style>
