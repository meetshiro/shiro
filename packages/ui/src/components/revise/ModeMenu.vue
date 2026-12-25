<script setup lang="ts">
import { BookOpen, ChevronDown, FilePen, Palette, PenLine, X } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWriteWay, type WriteWay } from '../../composables/useWriteWay'
import { usePlatform } from '../../platform'
import { usePassesStore } from '../../stores/passes'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore } from '../../stores/ui'

// How the writer is working in Write. Writing as usual is one quiet word; any other way is a pill in
// that way's colour (Suggest moss like suggested text, Revise the pass's colour, Read slate) with ×
// to go back to writing, so a glance at the corner says which it is. During a pass the pill names the
// pass and how far this scene has got.
/** In the line under the text: the meta size, beside the word count. */
defineProps<{ compact?: boolean }>()
const { t } = useI18n()
const passes = usePassesStore()
const ui = useUiStore()
const shortcuts = useShortcutsStore()
const platform = usePlatform()
const { sceneId, way, ways, pick } = useWriteWay()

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

/** The way inside the running pass: reading, revising, or revising as suggestions. */
type PassWay = 'read' | 'revise' | 'reviseSuggest'
const passWay = computed<PassWay | ''>(() =>
  way.value === 'read'
    ? 'read'
    : way.value === 'revise'
      ? ui.suggesting
        ? 'reviseSuggest'
        : 'revise'
      : '',
)
const passWays = computed<PassWay[]>(() =>
  ways.value.includes('suggest') ? ['read', 'revise', 'reviseSuggest'] : ['read', 'revise'],
)
const passIcons = { read: BookOpen, revise: Palette, reviseSuggest: FilePen }
function pickPass(w: PassWay) {
  if (w === 'read') pick('read')
  else void passes.setSuggest(w === 'reviseSuggest')
}
const outside = computed(() => ways.value.filter((w) => w === 'draft' || w === 'suggest'))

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
const keys = (id: string) => shortcuts.show(id, platform.mac)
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
          <template v-if="passes.active">
            <DropdownMenuLabel class="mode-group">{{ passes.active.name }}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              :model-value="passWay"
              @update:model-value="(v) => pickPass(v as PassWay)"
            >
              <DropdownMenuRadioItem
                v-for="w in passWays"
                :key="w"
                class="shiro-menu-item mode-item"
                :value="w"
                :data-rv="w === 'reviseSuggest' ? 'moss' : passes.active.color"
                :data-testid="`pass-way-${w}`"
              >
                <component
                  :is="passIcons[w]"
                  class="mode-icon"
                  :size="16"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <span class="mode-text">
                  {{ t(`revise.posture.pass.${w}`) }}
                  <small>{{ t(`revise.posture.pass.${w}Hint`) }}</small>
                </span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuLabel class="mode-group">{{
              t('revise.posture.outside')
            }}</DropdownMenuLabel>
          </template>
          <DropdownMenuRadioGroup
            :model-value="way"
            @update:model-value="(v) => pick(v as WriteWay)"
          >
            <DropdownMenuRadioItem
              v-for="w in passes.active ? outside : ways"
              :key="w"
              class="shiro-menu-item mode-item"
              :value="w"
              :data-rv="colour(w)"
              :data-testid="`posture-${w}`"
            >
              <component
                :is="icons[w]"
                class="mode-icon"
                :size="16"
                :stroke-width="1.8"
                aria-hidden="true"
              />
              <span class="mode-text">
                {{ t(`revise.posture.${w}`) }}
                <small>{{ t(`revise.posture.${w}Hint`) }}</small>
              </span>
              <span v-if="w === 'suggest'" class="shiro-menu-hint">{{ keys('mode-suggest') }}</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <template v-if="passes.active">
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuItem
              class="shiro-menu-item"
              data-testid="pass-open"
              @select="ui.openSection('pass')"
              >{{ t('revise.openPass') }}</DropdownMenuItem
            >
          </template>
          <DropdownMenuLabel class="mode-keys">{{
            t('revise.posture.cycle', { keys: keys('mode-cycle') })
          }}</DropdownMenuLabel>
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
.mode-item {
  justify-content: flex-start;
  gap: 10px;
}
.mode-icon {
  flex: none;
  color: var(--rv, var(--ink-muted));
}
.mode-item:not([data-rv]) .mode-icon {
  color: var(--ink-muted);
}
.mode-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding-block: 3px;
}
.mode-text small {
  font: var(--type-ui-meta);
  font-size: 13px;
  line-height: 16px;
  color: var(--ink-faint);
}
.mode-item[data-state='checked'] {
  background: var(--sheet-sunken);
}
.mode-group {
  padding: 8px 10px 2px;
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.mode-keys {
  padding: 6px 10px 4px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
