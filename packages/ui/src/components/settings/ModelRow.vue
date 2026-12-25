<script lang="ts">
/**
 * "Claude Opus 5.5" as its name and its version, so the version can sit quieter beside it. A name
 * without a trailing number ("GPT-6.1 Sol", "Gemma 4 E4B") stays whole.
 */
export function splitName(name: string, drop?: RegExp): { name: string; version: string } {
  const bare = drop ? name.replace(drop, '') : name
  const m = /^(.*\S)\s+(\d+(?:\.\d+)*)$/.exec(bare)
  return m ? { name: m[1]!, version: m[2]! } : { name: bare, version: '' }
}

/**
 * A context window as the rows show it. Local models count in powers of two (131072 tokens is
 * 128K), hosted ones in thousands (800000 is 800K, a million is 1M).
 */
export function contextSize(tokens: number): { k: number } | { m: number } {
  if (tokens >= 1_000_000) return { m: Math.round(tokens / 100_000) / 10 }
  return { k: Math.round(tokens / (tokens % 1024 === 0 ? 1024 : 1000)) }
}
</script>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

// One model, the same on every page that lists models (Hosted models, Local models, Speech
// to text): its name with the version quieter, a tag, one line of facts, then one control at the
// end. The lead column holds the maker's mark only where an island mixes makers; elsewhere the
// mark is on the island's header and the column stays empty, so names line up under it.
const props = defineProps<{
  name: string
  version?: string
  /** The blue tag: "Writes with", "Listening with". */
  current?: string
  recommended?: boolean
  /** Cannot run here: the row goes quiet. */
  dim?: boolean
  /** Switched off: its words fade, the switch stays readable. */
  off?: boolean
}>()
const { t } = useI18n()
</script>

<template>
  <div class="model-row" :class="{ dim: props.dim, off: props.off }">
    <span class="lead"><slot name="lead" /></span>
    <div class="what">
      <div class="name">
        <b>{{ props.name }}</b>
        <span v-if="props.version" class="version">{{ props.version }}</span>
        <span v-if="props.current" class="tag current">{{ props.current }}</span>
        <span v-else-if="props.recommended" class="tag">{{
          t('settings.ai.models.recommended')
        }}</span>
      </div>
      <small v-if="$slots.meta" class="meta"><slot name="meta" /></small>
    </div>
    <div class="end"><slot name="end" /></div>
    <div v-if="$slots.below" class="below"><slot name="below" /></div>
  </div>
</template>

<style scoped>
.model-row {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 12px;
  min-height: 48px;
  padding: 6px 0;
  color: var(--ink-muted);
}
.lead {
  display: inline-flex;
}
.what {
  min-width: 0;
  transition: opacity var(--dur-slide) var(--ease);
}
.name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  font: var(--type-ui-body);
}
.name b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.version {
  margin-left: -4px;
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.meta {
  display: block;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
}
.tag {
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  box-shadow: inset 0 0 0 1px var(--line-strong);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  white-space: nowrap;
}
.tag.current {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-shadow: none;
  background: var(--ai-soft);
  color: var(--ai);
}
.tag.current::before {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  content: '';
}
.dim .name b,
.dim .version {
  color: var(--ink-faint);
}
.dim .meta {
  color: var(--ink-faint);
}
.off .what {
  opacity: 0.5;
}
.end {
  display: flex;
  align-items: center;
  gap: 6px;
  justify-self: end;
}
.below {
  grid-column: 2 / -1;
  min-width: 0;
}

/* The controls the pages put at the end. */
.end :slotted(.switch) {
  width: 32px;
  height: 20px;
}
.end :slotted(.switch)::after {
  width: 16px;
  height: 16px;
}
.end :slotted(.switch[aria-checked='true'])::after {
  transform: translateX(12px);
}
.end :slotted(.switch[aria-disabled='true']) {
  opacity: 0.5;
  cursor: default;
}
.end :slotted(.switch:active:not(:disabled))::after {
  width: 19px;
}
.end :slotted(.switch[aria-checked='true']:active:not(:disabled))::after {
  transform: translateX(9px);
}
.end :slotted(.icon) {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.end :slotted(.icon:hover) {
  background: var(--hover);
  color: var(--ink);
}
/* The ⋯ menu shows on hover and focus, and stays while it is open; touch screens always see it. */
@media (hover: hover) {
  .model-row:not(:hover):not(:focus-within) .end :slotted(.reveal:not([data-state='open'])) {
    opacity: 0;
  }
}
.end :slotted(.need) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  white-space: nowrap;
}
.end :slotted(.ok) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}

/* A download in progress, under the facts. */
.below :slotted(.progress) {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 6px;
}
.below :slotted(.bar) {
  flex: 1;
  height: 4px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--line);
}
.below :slotted(.bar > i) {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--ai);
  transition: width var(--dur-slide) linear;
}
.below :slotted(.progress.paused .bar > i) {
  background: var(--ink-faint);
}
.below :slotted(.progress.failed .bar > i) {
  background: var(--danger);
}
.below :slotted(.progress > small) {
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .what,
  .below :slotted(.bar > i) {
    transition: none;
  }
}
</style>
