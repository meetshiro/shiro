<script setup lang="ts">
import { langOf } from '@shiro/core'
import { HOSTED_MODELS, LOCAL_MODELS, sameRef, type ModelRef, type ProviderId } from '@shiro/ai'
import { Check, Cpu, Lock, Pin } from 'lucide-vue-next'
import { DropdownMenuItem, DropdownMenuLabel } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { useEncryptionStore } from '../../stores/encryption'
import ProviderLogo from '../settings/ProviderLogo.vue'
import { familyOf } from './modelFamilies'
import { sourceFilter, sourceOf, SOURCES, type Source } from './modelSources'
import SourceIcon from './SourceIcon.vue'
import './modelMenu.css'

/**
 * The models of a model menu, in the Ask Shiro picker and on each step of a chain in Settings › AI.
 * Grouped by family and where they run (picked 2026-11-06), under Kuro's source filter (All, Shiro,
 * Your keys, This computer; pick 9A on 2026-11-12). The filter is only a view: it chooses nothing.
 * It shows only when the writer has more than one source.
 */
const props = withDefaults(
  defineProps<{
    selected?: ModelRef | null
    disabled?: boolean
    /** The model new conversations start on: it carries the pin, any other row offers it. */
    isDefault?: ((r: ModelRef) => boolean) | null
    /** Only these models, e.g. models that see images. */
    only?: ((r: ModelRef) => boolean) | null
  }>(),
  { selected: null, disabled: false, isDefault: null, only: null },
)
const emit = defineEmits<{ pick: [r: ModelRef]; pin: [r: ModelRef] }>()
const { t, locale } = useI18n()
const ai = useAiStore()
const encryption = useEncryptionStore()

const usable = computed(() => ai.choices.filter((c) => props.only?.(c.ref) ?? true))
/** The sources the writer has: the filter shows with two or more (pick 5, 2026-11-12). */
const sources = computed(() =>
  SOURCES.filter((s) => usable.value.some((c) => sourceOf(c.ref) === s)),
)
const filter = computed<Source | 'all'>(() =>
  sources.value.length > 1 && sources.value.includes(sourceFilter.value as Source)
    ? sourceFilter.value
    : 'all',
)

const groups = computed(() => {
  const out: {
    key: string
    where: Source
    family: string
    maker: ProviderId | null
    rows: { ref: ModelRef; name: string; note: string }[]
  }[] = []
  for (const where of SOURCES) {
    if (filter.value !== 'all' && filter.value !== where) continue
    for (const c of usable.value) {
      if (sourceOf(c.ref) !== where) continue
      const { family, short } = familyOf(c.name)
      const name = family ? family : c.provider
      const key = `${where}:${name}`
      let g = out.find((x) => x.key === key)
      if (!g) {
        g = { key, where, family: name, maker: makerOf(c.ref), rows: [] }
        out.push(g)
      }
      g.rows.push({ ref: c.ref, name: family ? short : c.name, note: noteOf(c.ref) })
    }
  }
  return out
})
/** What a model is good for: the catalogue's note for local models, its pick for hosted ones. */
function noteOf(r: ModelRef): string {
  const loc = langOf(locale.value)
  const local = LOCAL_MODELS.find(
    (m) => m.id === r.modelId || m.files.some((f) => f.file === r.modelId),
  )
  if (local) return (local.note as Partial<Record<string, string>>)[loc] ?? local.note.en
  const bare = r.modelId.replace(/^[a-z0-9-]+\//i, '')
  const pick = HOSTED_MODELS.find((h) => h.id === bare)?.pick
  return pick ? t(`shiro.models.pick.${pick}`) : ''
}
/** Who made a model, for its mark: read from its name, else the service that runs it if it has one. */
const MARKED: ProviderId[] = ['anthropic', 'openai', 'google', 'mistral', 'openrouter']
function makerOf(r: ModelRef): ProviderId | null {
  const id = r.modelId.toLowerCase()
  if (/claude/.test(id)) return 'anthropic'
  if (/gpt|^o\d|openai/.test(id)) return 'openai'
  if (/gemini|gemma/.test(id)) return 'google'
  if (/mistral|ministral|magistral|devstral/.test(id)) return 'mistral'
  const p = r.provider as ProviderId
  return MARKED.includes(p) ? p : null
}
const MAKER_COLOUR: Partial<Record<ProviderId, string>> = {
  anthropic: 'var(--label-ochre)',
  openai: 'var(--label-moss)',
  google: 'var(--label-indigo)',
  mistral: 'var(--label-vermilion)',
}
const makerColour = (m: ProviderId | null) => (m && MAKER_COLOUR[m]) || 'var(--ink-faint)'
</script>

<template>
  <!-- In an end-to-end encrypted book Shiro's own models stay off until the writer allows them
       there (docs/sync/e2e.md): said where they would have been, with the switch. -->
  <div v-if="ai.offInThisBook" class="sealed-off" data-testid="model-sealed-off">
    <b
      ><Lock :size="13" :stroke-width="1.8" aria-hidden="true" />{{ t('encryption.models.off') }}</b
    >
    <small>{{ t('encryption.models.why') }}</small>
    <button
      type="button"
      class="shiro-button small"
      data-testid="model-sealed-allow"
      @click.stop.prevent="encryption.setHostedAi(true)"
      @pointerdown.stop
    >
      {{ t('encryption.models.allow') }}
    </button>
  </div>
  <div
    v-if="sources.length > 1"
    class="source-filter"
    role="radiogroup"
    :aria-label="t('shiro.models.filter.label')"
    data-testid="source-filter"
  >
    <button
      v-for="s in ['all', ...sources] as const"
      :key="s"
      type="button"
      role="radio"
      :aria-checked="filter === s"
      :data-source="s"
      @click.stop.prevent="sourceFilter = s"
      @pointerdown.stop
    >
      <SourceIcon v-if="s !== 'all'" :source="s" :size="13" />{{ t(`shiro.models.filter.${s}`) }}
    </button>
  </div>
  <template v-for="g in groups" :key="g.key">
    <DropdownMenuLabel class="model-group">
      <span class="maker" :style="{ color: makerColour(g.maker) }"
        ><ProviderLogo v-if="g.maker" :id="g.maker" :size="14" /><Cpu
          v-else
          :size="14"
          :stroke-width="1.8"
          aria-hidden="true"
      /></span>
      <span class="family">{{ g.family }}</span>
      <span class="where">· {{ t(`shiro.models.via.${g.where}`) }}</span>
      <span v-if="g.where === 'local'" class="private"
        ><Lock :size="12" :stroke-width="1.8" aria-hidden="true" />{{
          t('shiro.models.private')
        }}</span
      >
    </DropdownMenuLabel>
    <DropdownMenuItem
      v-for="c in g.rows"
      :key="`${c.ref.provider}:${c.ref.modelId}`"
      class="shiro-menu-item model-row"
      :class="{ 'with-note': !!c.note }"
      :disabled="disabled"
      :data-state="sameRef(c.ref, selected) ? 'checked' : undefined"
      :data-model="c.ref.modelId"
      :data-route="c.ref.route"
      @select="emit('pick', c.ref)"
    >
      <span class="model-row-name"
        ><b>{{ c.name }}</b
        ><small v-if="c.note">{{ c.note }}</small></span
      >
      <template v-if="isDefault">
        <span
          v-if="isDefault(c.ref)"
          class="model-pin set"
          :title="t('shiro.models.isDefault')"
          :aria-label="t('shiro.models.isDefault')"
          ><Pin :size="14" :stroke-width="1.8" aria-hidden="true"
        /></span>
        <button
          v-else-if="!disabled"
          type="button"
          tabindex="-1"
          class="model-pin offer"
          :title="t('shiro.models.makeDefault', { model: c.name })"
          :aria-label="t('shiro.models.makeDefault', { model: c.name })"
          @click.stop.prevent="emit('pin', c.ref)"
        >
          <Pin :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </template>
      <Check
        class="model-check"
        :class="{ off: !sameRef(c.ref, selected) }"
        :size="16"
        :stroke-width="1.8"
        aria-hidden="true"
      />
    </DropdownMenuItem>
  </template>
  <p v-if="!usable.length && !ai.offInThisBook" class="model-none">
    {{ t('settings.ai.tasks.none') }}
  </p>
  <p v-else-if="!groups.length" class="model-none">{{ t('shiro.models.noneHere') }}</p>
</template>

<style>
/* Kuro's source filter: a quiet row of chips over the models, only a view. */
.source-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 6px 8px 2px;
}
.source-filter button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 500;
  cursor: pointer;
}
.source-filter button:hover {
  background: var(--hover);
  color: var(--ink);
}
.source-filter button[aria-checked='true'] {
  background: var(--sheet-sunken);
  box-shadow: inset 0 0 0 1px var(--line-control);
  color: var(--ink);
}
/* A family once, with its maker's mark and where it runs: "Claude · your key". */
.model-group {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 10px 4px;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.model-group .maker {
  display: inline-flex;
  flex: none;
}
.model-group .where {
  font-weight: 400;
  color: var(--ink-faint);
}
.model-group .private {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  font-weight: 500;
  color: var(--label-moss);
}
/* Rows sit under their family's mark: the name, then what the model is good for. */
.model-row {
  justify-content: flex-start;
  gap: 8px;
  padding: 0 8px 0 30px;
}
.model-row.with-note {
  min-height: 44px;
  padding-block: 4px;
}
.model-row[data-state='checked'] {
  background: var(--hover);
}
/* The check mark says it: no menu dot as well. */
.model-row[data-state='checked']::after {
  display: none;
}
.model-row-name {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.model-row-name b,
.model-row-name small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-row-name b {
  font: var(--type-ui-body-strong);
}
.model-row-name small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
/* The default carries a pin; any other row offers one on hover. */
.model-pin {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
}
.model-pin.offer {
  opacity: 0;
  cursor: pointer;
}
.model-row:hover .model-pin.offer,
.model-row[data-highlighted] .model-pin.offer {
  opacity: 1;
}
.model-pin.offer:hover {
  background: var(--hover);
  color: var(--ink);
}
</style>
