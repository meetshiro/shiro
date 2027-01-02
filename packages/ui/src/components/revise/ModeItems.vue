<script setup lang="ts">
import { BookOpen, FilePen, Palette, PenLine } from 'lucide-vue-next'
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWriteWay, type WriteWay } from '../../composables/useWriteWay'
import { usePlatform } from '../../platform'
import { usePassesStore } from '../../stores/passes'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore } from '../../stores/ui'

// The ways of working, as rows of a menu: ModeMenu's own under the text, and the scene's ⋯ on a phone.
const { t } = useI18n()
const passes = usePassesStore()
const ui = useUiStore()
const shortcuts = useShortcutsStore()
const platform = usePlatform()
const { way, ways, pick } = useWriteWay()

const icons = { draft: PenLine, suggest: FilePen, revise: Palette, read: BookOpen }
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
const keys = (id: string) => shortcuts.show(id, platform.mac)
</script>

<template>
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
</template>

<style scoped>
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
