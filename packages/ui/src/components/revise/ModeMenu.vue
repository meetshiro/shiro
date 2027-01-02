<script setup lang="ts">
import { BookOpen, ChevronDown, FilePen, Palette, PenLine, X } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWriteWay, type WriteWay } from '../../composables/useWriteWay'
import { usePassesStore } from '../../stores/passes'
import { useUiStore } from '../../stores/ui'
import ModeItems from './ModeItems.vue'

// How the writer is working in Write. Writing as usual is one quiet word; any other way is a pill in
// that way's colour (Suggest moss like suggested text, Revise the pass's colour, Read slate) with ×
// to go back to writing, so a glance at the corner says which it is. During a pass the pill names the
// pass and how far this scene has got.
/** In the line under the text: the meta size, beside the word count. */
defineProps<{ compact?: boolean }>()
const { t } = useI18n()
const passes = usePassesStore()
const ui = useUiStore()
const { sceneId, way, pick } = useWriteWay()

const icons = { draft: PenLine, suggest: FilePen, revise: Palette, read: BookOpen }
const lit = computed(() => way.value !== 'draft')
/** The colour of a way; Revise, and Read during a pass, take the active pass's. */
const colour = (w: WriteWay) =>
  w === 'suggest'
    ? 'moss'
    : w === 'read'
      ? (passes.active?.color ?? 'slate')
      : w === 'revise'
        ? (passes.active?.color ?? 'ochre')
        : undefined

/** The pass and where the writer is in it: reading, suggesting, or the checks ticked here. */
const pill = computed(() => {
  const p = passes.active
  if (!p) return null
  if (way.value === 'read')
    return t('revise.pillWay', { name: p.name, way: t('revise.posture.state.read') })
  if (way.value !== 'revise') return null
  if (ui.suggesting)
    return t('revise.pillWay', { name: p.name, way: t('revise.posture.state.suggest') })
  const id = sceneId.value
  if (!id || !p.checklist.length) return t('revise.pillPlain', { name: p.name })
  const done = passes.stepOf(id, p.id).checks.filter((c) => c < p.checklist.length).length
  return t('revise.pill', { name: p.name, done, total: p.checklist.length })
})
</script>

<template>
  <span
    class="mode-wrap"
    :class="{ lit, compact }"
    :data-rv="colour(way)"
    :data-way="way"
    data-testid="mode-pill"
  >
    <DropdownMenuRoot>
      <DropdownMenuTrigger
        class="mode"
        :aria-label="t('revise.posture.label')"
        :title="lit ? t(`revise.posture.${way}Hint`) : undefined"
        data-testid="mode-menu"
      >
        <template v-if="pill">
          <span class="sw" aria-hidden="true" />
          <span class="word" data-testid="pass-pill">{{ pill }}</span>
        </template>
        <template v-else>
          <component
            :is="icons[way]"
            :size="compact && !lit ? 12 : 14"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <span class="word">{{
            lit ? t(`revise.posture.state.${way}`) : t(`revise.posture.${way}`)
          }}</span>
        </template>
        <ChevronDown v-if="!lit" :size="14" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu way-menu" align="end" :side-offset="6">
          <ModeItems />
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <button
      v-if="lit"
      type="button"
      class="back"
      :aria-label="t('revise.posture.back')"
      :title="t('revise.posture.back')"
      data-testid="mode-back"
      @click="pick('draft')"
    >
      <X :size="12" :stroke-width="2" aria-hidden="true" />
    </button>
  </span>
</template>

<style scoped>
.mode-wrap {
  --rv: var(--label-slate);
  display: inline-flex;
  align-items: center;
  min-width: 0;
  border-radius: var(--radius-pill);
}
.mode {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
}
.compact:not(.lit) .mode {
  height: 28px;
  padding: 0 7px;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
}
.mode:hover,
.mode[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.mode:focus-visible,
.back:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
/* Any way but writing: a pill in the way's colour, the word strong, × at its end. */
.mode-wrap.lit {
  /* On a phone the pass's name shortens before it pushes the count out. */
  max-width: 55cqw;
  height: 28px;
  padding-right: 4px;
  background: color-mix(in srgb, var(--rv) 14%, var(--sheet));
  color: color-mix(in srgb, var(--rv) 82%, var(--ink));
}
.lit .mode {
  height: 28px;
  padding: 0 4px 0 11px;
  border-radius: var(--radius-pill);
  color: inherit;
  font: var(--type-ui-body-strong);
  font-size: 13px;
}
.lit .mode:hover,
.lit .mode[data-state='open'] {
  background: transparent;
  color: inherit;
}
.word {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.back {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  opacity: 0.75;
  cursor: pointer;
}
.back:hover {
  opacity: 1;
  background: color-mix(in srgb, var(--rv) 20%, transparent);
}
.sw {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rv);
}
[data-rv='vermilion'] {
  --rv: var(--label-vermilion);
}
[data-rv='ochre'] {
  --rv: var(--label-ochre);
}
[data-rv='moss'] {
  --rv: var(--label-moss);
}
[data-rv='indigo'] {
  --rv: var(--label-indigo);
}
[data-rv='plum'] {
  --rv: var(--label-plum);
}
[data-rv='slate'] {
  --rv: var(--label-slate);
}
.way-menu {
  width: 360px;
  max-width: calc(100 * var(--vw) - 32px);
}
</style>
