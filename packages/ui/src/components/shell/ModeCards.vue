<script setup lang="ts">
import { CircleCheck, Zap } from 'lucide-vue-next'
import { DropdownMenuItem } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStoreStore } from '../../stores/appStore'
import BrandArt from '../base/BrandArt.vue'

/**
 * The mode side of the model menu (picked 2026-11-22, replacing the heron slider): "how far Shiro
 * goes alone" as three rows, each with its mark and what it does. Since 2026-11-29 (option A) the
 * rows sit on a sheet of their own, so the chosen one is a tinted, outlined row rather than a card
 * lifted off the frame. Max's mark is the heron, in vermilion. The rows are menu items, so the
 * arrows and Enter reach them, and picking one keeps the menu open.
 */
type Mode = 'manual' | 'auto' | 'max'
const props = defineProps<{
  mode: Mode
  /** The model Max will run on when the chat model cannot, or null. */
  via: string | null
  /** The chat model's name, for the line that says why Max moves. */
  current: string
  /** No model the writer has can run Max: the Max row leads to what it needs. */
  blocked: boolean
}>()
const emit = defineEmits<{ pick: [m: Mode]; needs: [] }>()
const { t } = useI18n()
const shop = useAppStoreStore()

const MODES: Mode[] = ['manual', 'auto', 'max']

/** What the menu says under the rows when the chat model cannot run Max. */
const maxNote = computed(() =>
  props.blocked
    ? t(shop.offersPlans ? 'shiro.mode.maxNeeds' : 'shiro.mode.maxNeedsStore')
    : props.via && props.mode !== 'max'
      ? t('shiro.mode.maxVia', { model: props.via, current: props.current })
      : t('shiro.mode.maxModels'),
)

function pick(m: Mode, e: Event) {
  e.preventDefault()
  if (m === 'max' && props.blocked) {
    emit('needs')
    return
  }
  emit('pick', m)
}
</script>

<template>
  <div class="mode-cards">
    <div class="mode-title">{{ t('shiro.mode.label') }}</div>
    <DropdownMenuItem
      v-for="m in MODES"
      :key="m"
      class="mode-card"
      :class="{ blocked: m === 'max' && blocked }"
      :data-mode="m"
      :data-state="mode === m ? 'checked' : undefined"
      :aria-label="
        m === 'max' && maxNote ? `${t('shiro.mode.max')}, ${maxNote}` : t(`shiro.mode.${m}`)
      "
      :data-testid="`mode-${m}`"
      @select="pick(m, $event)"
    >
      <span class="mode-mark" aria-hidden="true">
        <CircleCheck v-if="m === 'manual'" :size="16" :stroke-width="1.8" />
        <Zap v-else-if="m === 'auto'" :size="16" :stroke-width="1.8" />
        <BrandArt v-else class="mode-heron" name="heron-still" />
      </span>
      <b>{{ t(`shiro.mode.${m}`) }}</b>
      <small>{{ t(`shiro.mode.${m}Hint`) }}</small>
    </DropdownMenuItem>
    <p v-if="maxNote" class="mode-note" :class="{ on: mode === 'max' && !blocked }">
      <BrandArt class="note-heron" name="heron-still" />
      <button v-if="blocked" type="button" class="needs" @click="emit('needs')">
        {{ maxNote }} <span aria-hidden="true">→</span>
      </button>
      <span v-else>{{ maxNote }}</span>
    </p>
  </div>
</template>

<style scoped>
.mode-cards {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.mode-title {
  padding: 4px 6px 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.mode-card {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  column-gap: 10px;
  align-items: start;
  padding: 10px;
  border-radius: var(--radius-card);
  outline: none;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    box-shadow 140ms ease;
}
.mode-card[data-highlighted] {
  background: var(--hover);
}
.mode-card:focus-visible {
  box-shadow: 0 0 0 2px var(--focus);
}
/* The chosen mode: a tinted row, outlined, on the mode's own sheet. */
.mode-card[data-state='checked'] {
  background: color-mix(in srgb, var(--ink) 4%, var(--lift));
  box-shadow: inset 0 0 0 1px var(--line);
}
.mode-card[data-state='checked'][data-highlighted] {
  background: color-mix(in srgb, var(--ink) 6%, var(--lift));
}
.mode-card[data-state='checked']:focus-visible {
  box-shadow: 0 0 0 2px var(--focus);
}
.mode-mark {
  grid-row: span 2;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--hover);
  color: var(--ink-muted);
  transition:
    background-color 160ms ease,
    color 160ms ease;
}
.mode-card[data-state='checked'] .mode-mark {
  background: var(--ink);
  color: var(--sheet);
}
.mode-card[data-mode='max'][data-state='checked'] .mode-mark {
  background: color-mix(in srgb, var(--vermilion) 14%, var(--sheet));
  color: var(--vermilion);
}
.mode-heron {
  display: block;
  width: 18px;
  height: 18px;
}
.mode-heron :deep(svg) {
  width: 100%;
  height: 100%;
}
.mode-card b {
  font: var(--type-ui-body-strong);
  font-weight: 600;
  color: var(--ink);
}
.mode-card small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* Room between the last row and the note, however tall the sheet stands. */
.mode-card:last-of-type {
  margin-bottom: 6px;
}
.mode-card.blocked {
  opacity: 0.5;
}
/* Which models run Max, in a tinted box at the foot of the sheet: vermilion while Max is on. */
.mode-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: auto 0 0;
  padding: 10px;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  transition:
    background-color 160ms ease,
    color 160ms ease;
}
.mode-note.on {
  background: color-mix(in srgb, var(--vermilion) 10%, var(--lift));
  color: color-mix(in srgb, var(--vermilion) 55%, var(--ink));
}
.note-heron {
  display: block;
  flex: none;
  width: 14px;
  height: 14px;
  margin-top: 1px;
  color: var(--vermilion);
}
.note-heron :deep(svg) {
  width: 100%;
  height: 100%;
}
.needs {
  padding: 0;
  text-align: left;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 500;
  color: var(--ai);
  cursor: pointer;
}
@media (prefers-reduced-motion: reduce) {
  .mode-card,
  .mode-mark,
  .mode-note {
    transition: none;
  }
}
</style>
