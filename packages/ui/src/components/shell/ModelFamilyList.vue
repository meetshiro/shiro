<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  bareId,
  costTier,
  HOSTED_MODELS,
  LOCAL_MODELS,
  maxAvailable,
  profileOf,
  sameRef,
  type ModelRef,
  type ProviderId,
} from '@shiro/ai'
import { Check, Cpu, Lock } from 'lucide-vue-next'
import { DropdownMenuItem } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { useEncryptionStore } from '../../stores/encryption'
import BrandArt from '../base/BrandArt.vue'
import ProviderLogo from '../settings/ProviderLogo.vue'
import { makerOf } from '../settings/makers'
import MakerMark from '../world/create/MakerMark.vue'
import { bareName, FAMILY_MARK, familyOf } from './modelFamilies'
import './modelMenu.css'

/**
 * The models of the Ask Shiro menu, by family only (picked 2026-11-22): each family once, under its
 * maker's mark, and each model once, wherever it runs. Where a model runs is the setup's business:
 * its chain already falls back to the same model by the writer's other payers (chains.ts), so a
 * row picks the payer the writer leads with now and says nothing about it. Two columns; a search
 * narrows them. Settings keeps ModelList, where the payer of each step matters.
 */
const props = withDefaults(
  defineProps<{
    selected?: ModelRef | null
    disabled?: boolean
    /** Only these models: what the book's setup may run. */
    only?: ((r: ModelRef) => boolean) | null
    /** What the writer typed in the menu's search. */
    query?: string
    /**
     * The models the setup offers, in order (`ai.menuLineup`): shown alone, by family, until the
     * writer searches. Null lists every model the setup may run.
     */
    lineup?: string[] | null
  }>(),
  { selected: null, disabled: false, only: null, query: '', lineup: null },
)
const emit = defineEmits<{ pick: [r: ModelRef, e: Event] }>()
const { t, locale } = useI18n()
const ai = useAiStore()
const encryption = useEncryptionStore()

const usable = computed(() => ai.choices.filter((c) => props.only?.(c.ref) ?? true))
/** Some models are left out by the setup: a Local book runs only models on this computer. */
const leftOut = computed(() => usable.value.length < ai.choices.length)
/**
 * What the menu lists (picked 2026-11-29): the setup's own models in the lineup's order, and the
 * model chosen now when it is not one of them, so the check stays in view. A search, a setup
 * without a lineup, or a lineup the writer can reach none of lists every model.
 */
const shown = computed(() => {
  const lineup = props.lineup
  if (!lineup || props.query.trim()) return usable.value
  const rank = (modelId: string) => lineup.indexOf(bareId(modelId))
  if (!usable.value.some((c) => rank(c.ref.modelId) >= 0)) return usable.value
  const sel = props.selected ? bareId(props.selected.modelId) : null
  return usable.value
    .filter((c) => rank(c.ref.modelId) >= 0 || bareId(c.ref.modelId) === sel)
    .map((c) => ({ c, at: rank(c.ref.modelId) }))
    .sort((a, b) => (a.at < 0 ? lineup.length : a.at) - (b.at < 0 ? lineup.length : b.at))
    .map((x) => x.c)
})
const inLineup = computed(() => shown.value !== usable.value)

interface Row {
  key: string
  name: string
  refs: ModelRef[]
  /** How dear it is beside the others, 1 to 4 (`costTier`); null on this computer. */
  cost: number | null
  /** What it is best at, said under the list while the row is highlighted. */
  note: string
  local: boolean
  /** Runs Max: marked with the heron, so the menu says which models can (2026-11-23). */
  max: boolean
}
const groups = computed(() => {
  const out: { key: string; family: string; mark: ProviderId | null; rows: Row[] }[] = []
  for (const c of shown.value) {
    const bare = bareName(c.name)
    const { family, short } = familyOf(bare)
    const head = family ?? c.provider
    let g = out.find((x) => x.key === head)
    if (!g) {
      g = {
        key: head,
        family: head,
        mark: family ? (FAMILY_MARK[family] ?? null) : markOf(c.ref),
        rows: [],
      }
      out.push(g)
    }
    const name = family ? short : bare
    const key = `${head}:${name.toLowerCase()}`
    const row = g.rows.find((r) => r.key === key)
    const max = maxAvailable(profileOf(c.ref.provider, c.ref.modelId))
    if (row) {
      row.refs.push(c.ref)
      row.max ||= max
      continue
    }
    const local = c.ref.route === 'local'
    const note = aboutOf(c.ref)
    const cost = local ? null : costTier(c.ref.modelId)
    g.rows.push({ key, name, refs: [c.ref], cost, note, local, max })
  }
  const q = props.query.trim().toLowerCase()
  if (!q) return out
  return out
    .map((g) => ({
      ...g,
      rows: g.rows.filter((r) => `${g.family} ${r.name}`.toLowerCase().includes(q)),
    }))
    .filter((g) => g.rows.length)
})

/**
 * The models the setups offer, each with a paragraph on what it does best (2026-11-29),
 * shown under the list. Others say what the catalogue picked them for.
 */
const ABOUT: Record<string, string> = {
  'claude-fable-5-2': 'fable',
  'gpt-6.3-astra': 'astra',
  'claude-opus-5-5': 'opus',
  'gemini-4-neon': 'neon',
  'grok-4.7': 'grok',
  'gpt-6.2-sol': 'sol',
  'claude-sonnet-5-5': 'sonnet',
  'kimi-k3.1-pro': 'kimi',
}

/** What a model is best at, in a paragraph. */
function aboutOf(r: ModelRef): string {
  const local = LOCAL_MODELS.find(
    (m) => m.id === r.modelId || m.files.some((f) => f.file === r.modelId),
  )
  if (local) {
    const loc = langOf(locale.value)
    return (local.note as Partial<Record<string, string>>)[loc] ?? local.note.en
  }
  const about = ABOUT[bareId(r.modelId)]
  if (about) return t(`shiro.models.about.${about}`)
  const pick = HOSTED_MODELS.find((h) => h.id === bareId(r.modelId))?.pick
  return pick ? t(`shiro.models.pick.${pick}`) : ''
}

/**
 * The row the paragraph under the list speaks of: the one under the pointer or the keyboard,
 * else the model chosen now.
 */
const lit = ref<string | null>(null)
const litRow = computed(() => {
  const rows = groups.value.flatMap((g) => g.rows)
  return rows.find((r) => r.key === lit.value) ?? rows.find((r) => chosen(r)) ?? null
})
const costLabel = (n: number) => t('shiro.models.cost', { n })

/** A model outside the known families shows its service's mark, if it has one. */
const MARKED: ProviderId[] = ['anthropic', 'openai', 'google', 'mistral', 'openrouter']
function markOf(r: ModelRef): ProviderId | null {
  const p = r.provider as ProviderId
  return MARKED.includes(p) ? p : null
}

const chosen = (row: Row) => row.refs.some((r) => sameRef(r, props.selected))
/**
 * The way a row runs when picked: the one already chosen, else by the payer the writer leads with
 * now, else the first source (Shiro, then keys, then this computer, as ai.choices lists them).
 */
function refOf(row: Row): ModelRef {
  const on = row.refs.find((r) => sameRef(r, props.selected))
  if (on) return on
  const payer = props.selected?.route
  return row.refs.find((r) => r.route === payer) ?? row.refs[0]!
}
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
    v-if="groups.length"
    class="family-cols"
    :data-testid="inLineup ? 'model-lineup' : undefined"
  >
    <div v-for="g in groups" :key="g.key" class="family" role="group" :aria-label="g.family">
      <div class="family-head" aria-hidden="true">
        <ProviderLogo v-if="g.mark" :id="g.mark" :size="14" /><MakerMark
          v-else-if="makerOf(g.family)"
          :maker="g.family"
          :size="14"
        /><Cpu v-else :size="14" :stroke-width="1.8" /><span>{{ g.family }}</span>
      </div>
      <DropdownMenuItem
        v-for="row in g.rows"
        :key="row.key"
        class="shiro-menu-item family-row"
        :disabled="disabled"
        @focus="lit = row.key"
        @pointerenter="lit = row.key"
        :data-state="chosen(row) ? 'checked' : undefined"
        :data-model="refOf(row).modelId"
        :data-route="refOf(row).route"
        @select="emit('pick', refOf(row), $event)"
      >
        <b>{{ row.name }}</b>
        <span
          v-if="row.cost"
          class="cost"
          role="img"
          :title="costLabel(row.cost)"
          :aria-label="costLabel(row.cost)"
          ><span v-for="i in 4" :key="i" class="dot" :class="{ on: i <= row.cost }"
        /></span>
        <span
          v-if="row.max"
          class="runs-max"
          role="img"
          :title="t('shiro.models.runsMax')"
          :aria-label="t('shiro.models.runsMax')"
          ><BrandArt name="heron-still"
        /></span>
        <Lock
          v-if="row.local"
          class="private"
          :size="12"
          :stroke-width="1.8"
          :aria-label="t('shiro.models.private')"
        />
        <Check
          class="model-check"
          :class="{ off: !chosen(row) }"
          :size="16"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </DropdownMenuItem>
    </div>
  </div>
  <!-- What the highlighted model does best, in a paragraph: hovering or arrowing through the
       rows tells them apart without leaving the menu. -->
  <div v-if="litRow?.note" class="model-about" aria-live="polite" data-testid="model-about">
    <div class="about-head">
      <b>{{ litRow.name }}</b>
      <span v-if="litRow.max" class="about-max"
        ><BrandArt name="heron-still" />{{ t('shiro.models.runsMax') }}</span
      >
    </div>
    <p>{{ litRow.note }}</p>
  </div>
  <p v-if="!ai.choices.length && !ai.offInThisBook" class="model-none">
    {{ t('settings.ai.tasks.none') }}
  </p>
  <p v-else-if="query.trim() && !groups.length" class="model-none" data-testid="model-no-match">
    {{ t('shiro.models.noMatch') }}
  </p>
  <p v-if="leftOut && !query.trim()" class="model-left-out" data-testid="model-left-out">
    <Lock :size="13" :stroke-width="1.8" aria-hidden="true" />{{ t('setups.localOnly') }}
  </p>
</template>

<style>
/* Two columns of families, each kept whole; a narrow window gives them one. */
.family-cols {
  columns: 2;
  column-gap: 8px;
}
.family {
  break-inside: avoid;
  padding-bottom: 4px;
}
.family-head {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 10px 4px;
  font: var(--type-ui-label);
  color: var(--ink);
}
.family-head svg {
  flex: none;
}
.family-row {
  justify-content: flex-start;
  gap: 8px;
}
.family-row b {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font: var(--type-ui-body-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* How dear a model is (picked 2026-11-29): four dots, the ones it reaches in ink. */
.family-row .cost {
  display: inline-flex;
  flex: none;
  gap: 3px;
}
.family-row .cost .dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--line-strong);
}
.family-row .cost .dot.on {
  background: var(--ink-muted);
}
.model-about {
  margin: 4px 10px 6px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  min-height: 74px;
}
.about-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.model-about b {
  font: var(--type-ui-label);
  color: var(--ink);
}
/* A model that runs Max says so beside its name, in the heron's vermilion. */
.about-max {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 4px;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--vermilion) 10%, var(--lift));
  color: color-mix(in srgb, var(--vermilion) 55%, var(--ink));
  font: var(--type-ui-meta);
  font-weight: 600;
}
.about-max > :first-child,
.about-max > :first-child svg {
  display: block;
  width: 12px;
  height: 12px;
}
.model-about p {
  margin: 2px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-wrap: pretty;
}
.family-row .runs-max {
  display: inline-flex;
  flex: none;
  width: 14px;
  height: 14px;
  color: var(--vermilion);
  opacity: 0.75;
}
.family-row .runs-max > * {
  width: 14px;
  height: 14px;
}
.family-row .private {
  flex: none;
  color: var(--ink-faint);
}
/* The check mark says it: no menu dot as well. The chosen row also keeps a soft fill (option A,
   2026-11-29), so it reads at a glance among the others; the pointer's own fill still shows on it. */
.family-row[data-state='checked']::after {
  display: none;
}
.family-row[data-state='checked']:not([data-highlighted]):not(:hover):not(:focus-visible) {
  background: color-mix(in srgb, var(--ink) 4%, transparent);
}
.model-left-out {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 6px 4px 2px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.model-left-out svg {
  flex: none;
  margin-top: 1px;
  color: var(--ink-faint);
}
@media (max-width: 640px) {
  .family-cols {
    columns: 1;
  }
}
</style>
