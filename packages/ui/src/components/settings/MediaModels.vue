<script setup lang="ts">
import {
  CONTROLS,
  picksOn,
  type Control,
  type ControlField,
  type MediaKind,
  type MediaModel,
  type SchemaProp,
} from '@shiro/ai'
import { Plus, Trash2 } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAiStore } from '../../stores/ai'
import { useMediaStore } from '../../stores/media'
import ShiroSelect from '../base/ShiroSelect.vue'
import MakerMark from '../world/create/MakerMark.vue'
import { byMaker } from './makers'
import ModelRow from './ModelRow.vue'

// Under the Replicate or fal key (docs/world/create.md): Shiro's picks on that provider, then the
// ones the writer added there. Add a model reads its schema with the writer's key; Shiro guesses
// which field plays which control, and the writer checks the guess before the model joins the
// builder's list.
const props = defineProps<{ provider: 'replicate' | 'fal' | 'siray' }>()
const { t, n } = useI18n()
const ai = useAiStore()
const media = useMediaStore()
const route = useRoute()

const adding = ref(false)
const text = ref('')
const reading = ref(false)
const failed = ref('')
const said = ref('')
const draft = ref<MediaModel | null>(null)
/** Every input field the model has, with what the schema says of it, for the selects. */
const fields = ref<Record<string, SchemaProp>>({})
const input = ref<HTMLInputElement>()

onMounted(() => {
  if (route.query.add === props.provider) open()
})
/** The picks this key runs: all five on Replicate, four on fal, three on Siray. */
const picks = computed(() => picksOn(props.provider))
const mine = computed(() => media.added.filter((m) => m.provider === props.provider))
/** Shiro's picks and the writer's own, together under their makers (pick 1B). */
const groups = computed(() =>
  byMaker([...picks.value, ...mine.value], (m) => [m.maker, m.id, m.name]),
)
const isMine = (m: MediaModel) => m.picked === false
/** The last model of a kind switched on here stays on, so the Create menu always has one. */
function lastOn(m: MediaModel) {
  return (
    media.isOn(m) &&
    [...picks.value, ...mine.value].filter((x) => x.kind === m.kind && media.isOn(x)).length === 1
  )
}
function toggle(m: MediaModel) {
  if (lastOn(m)) return
  media.setOn(m, !media.isOn(m))
}
/**
 * What it makes and what one costs on this key: "Image · $0.045 an image". A model the writer
 * added says its ID instead, so they can tell it from another of the same name.
 */
function facts(m: MediaModel) {
  if (isMine(m)) return [kindLabel(m.kind), m.id].join(' · ')
  const p = m.price
  const usd = p ? (typeof p.usd === 'number' ? p.usd : Math.min(...Object.values(p.usd))) : null
  const price =
    p && usd !== null
      ? t(
          `settings.ai.keys.mediaModels.${p.per === 'second' ? 'perSecond' : 'perImage'}${typeof p.usd === 'number' ? '' : 'From'}`,
          { price: n(usd, { maximumFractionDigits: 3 }) },
        )
      : ''
  return [kindLabel(m.kind), price].filter(Boolean).join(' · ')
}

function open() {
  adding.value = true
  failed.value = ''
  draft.value = null
  void nextTick(() => input.value?.focus())
}

const asProp = (c: ControlField): SchemaProp => ({
  ...(c.values ? { enum: c.values } : {}),
  ...(c.min !== undefined ? { minimum: c.min } : {}),
  ...(c.max !== undefined ? { maximum: c.max } : {}),
  ...(c.default !== undefined ? { default: c.default } : {}),
  type: c.single
    ? 'string'
    : c.values?.every((v) => typeof v === 'number') || c.min !== undefined
      ? 'integer'
      : typeof c.default === 'boolean'
        ? 'boolean'
        : 'string',
  ...(c.single ? { format: 'uri' } : {}),
})

async function read() {
  if (!text.value.trim()) return
  reading.value = true
  failed.value = ''
  try {
    const m = await ai.readMediaModel(props.provider, text.value)
    if (!m) return
    draft.value = m
    const all: Record<string, SchemaProp> = { ...m.more }
    for (const c of Object.values(m.controls)) if (c) all[c.field] = asProp(c)
    fields.value = all
  } catch (e) {
    failed.value = e instanceof Error ? e.message : String(e)
  } finally {
    reading.value = false
  }
}

const fieldNames = computed(() => Object.keys(fields.value))
const fieldOf = (c: Control) => draft.value?.controls[c]?.field ?? ''

/** Points a control at another field, or at none; what is left over goes to More settings. */
function point(c: Control, field: string) {
  const m = draft.value
  if (!m) return
  const controls = { ...m.controls }
  const more: Record<string, SchemaProp> = { ...m.more }
  const was = controls[c]?.field
  if (was) more[was] = fields.value[was]!
  delete controls[c]
  if (field) {
    for (const k of CONTROLS) if (controls[k]?.field === field) delete controls[k]
    const p = fields.value[field]!
    controls[c] = {
      field,
      ...(p.enum ? { values: p.enum } : {}),
      ...(p.minimum !== undefined ? { min: p.minimum } : {}),
      ...(p.maximum !== undefined ? { max: p.maximum } : {}),
      ...(p.maxItems !== undefined ? { maxItems: p.maxItems } : {}),
      ...(typeof p.default === 'string' ||
      typeof p.default === 'number' ||
      typeof p.default === 'boolean'
        ? { default: p.default }
        : {}),
      ...(p.type === 'string' && p.format === 'uri' ? { single: true } : {}),
    }
    delete more[field]
  }
  draft.value = { ...m, controls, more }
}

function setKind(k: MediaKind) {
  if (draft.value) draft.value = { ...draft.value, kind: k }
}

function save() {
  const m = draft.value
  if (!m) return
  media.addModel(m)
  said.value = t('settings.ai.keys.mediaModels.added', { name: m.name })
  adding.value = false
  draft.value = null
  text.value = ''
}

const kindLabel = (k: MediaKind) =>
  k === 'video' ? t('settings.ai.keys.mediaModels.video') : t('settings.ai.keys.mediaModels.image')
</script>

<template>
  <div class="media-models" :data-testid="`${provider}-models`">
    <template v-for="g in groups" :key="g.key">
      <div class="maker" :data-maker="g.key">
        <MakerMark :maker="g.maker ?? g.name" :size="14" />{{ g.name }}
      </div>
      <ModelRow
        v-for="m in g.items"
        :key="`${m.provider ?? ''}:${m.id}`"
        :name="m.name"
        :off="!media.isOn(m)"
        :data-testid="isMine(m) ? `${provider}-added` : undefined"
        :data-model="m.id"
      >
        <template #meta>{{ facts(m) }}</template>
        <template #end>
          <button
            v-if="isMine(m)"
            type="button"
            class="icon reveal"
            :aria-label="t('settings.ai.keys.mediaModels.remove', { name: m.name })"
            :title="t('settings.ai.keys.mediaModels.remove', { name: m.name })"
            @click="media.removeModel(m)"
          >
            <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="media.isOn(m)"
            :aria-label="m.name"
            :aria-disabled="lastOn(m) || undefined"
            :title="lastOn(m) ? t('settings.ai.keys.mediaModels.lastOne') : undefined"
            @click="toggle(m)"
          />
        </template>
      </ModelRow>
    </template>

    <button
      v-if="!adding"
      type="button"
      class="action add"
      :data-testid="`${provider}-add-model`"
      @click="open"
    >
      <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
        t('settings.ai.keys.mediaModels.add')
      }}
    </button>
    <p v-if="said && !adding" class="said" role="status">{{ said }}</p>

    <form v-if="adding && !draft" class="add-form" novalidate @submit.prevent="read">
      <label>
        <span>{{ t('settings.ai.keys.mediaModels.field') }}</span>
        <input
          ref="input"
          v-model="text"
          class="shiro-input"
          autocomplete="off"
          spellcheck="false"
          :placeholder="
            provider === 'fal'
              ? t('settings.ai.keys.mediaModels.placeholderFal')
              : provider === 'siray'
                ? t('settings.ai.keys.mediaModels.placeholderSiray')
                : t('settings.ai.keys.mediaModels.placeholder')
          "
          :data-testid="`${provider}-model-input`"
        />
        <small>{{
          provider === 'fal'
            ? t('settings.ai.keys.mediaModels.addHintFal')
            : provider === 'siray'
              ? t('settings.ai.keys.mediaModels.addHintSiray')
              : t('settings.ai.keys.mediaModels.addHint')
        }}</small>
      </label>
      <p v-if="failed" class="problem" role="alert">
        {{ t('settings.ai.keys.mediaModels.readFailed', { error: failed }) }}
      </p>
      <div class="buttons">
        <button type="button" class="action" @click="adding = false">
          {{ t('settings.ai.keys.mediaModels.cancel') }}
        </button>
        <button type="submit" class="action primary" :disabled="reading || !text.trim()">
          {{
            reading
              ? t('settings.ai.keys.mediaModels.reading')
              : t('settings.ai.keys.mediaModels.read')
          }}
        </button>
      </div>
    </form>

    <form
      v-if="adding && draft"
      class="review"
      novalidate
      :data-testid="`${provider}-review`"
      @submit.prevent="save"
    >
      <p class="title">{{ t('settings.ai.keys.mediaModels.review', { name: draft.name }) }}</p>
      <small>{{ t('settings.ai.keys.mediaModels.reviewHint') }}</small>
      <p v-if="draft.version" class="pinned">
        {{ t('settings.ai.keys.mediaModels.pinned', { v: draft.version.slice(0, 8) }) }}
      </p>
      <label class="map">
        <span>{{ t('settings.ai.keys.mediaModels.makes') }}</span>
        <ShiroSelect :value="draft.kind" @change="(v: string) => setKind(v as MediaKind)">
          <option value="image">{{ t('settings.ai.keys.mediaModels.image') }}</option>
          <option value="video">{{ t('settings.ai.keys.mediaModels.video') }}</option>
        </ShiroSelect>
      </label>
      <label v-for="c in CONTROLS" :key="c" class="map" :data-control="c">
        <span>{{ t(`settings.ai.keys.mediaModels.controls.${c}`) }}</span>
        <ShiroSelect :value="fieldOf(c)" @change="(v: string) => point(c, v)">
          <option value="">{{ t('settings.ai.keys.mediaModels.none') }}</option>
          <option v-for="f in fieldNames" :key="f" :value="f">{{ f }}</option>
        </ShiroSelect>
      </label>
      <p class="map left">
        <span>{{ t('settings.ai.keys.mediaModels.more') }}</span>
        <code v-if="Object.keys(draft.more ?? {}).length">{{
          Object.keys(draft.more ?? {}).join(', ')
        }}</code>
        <span v-else class="none">{{ t('settings.ai.keys.mediaModels.nothing') }}</span>
      </p>
      <div class="buttons">
        <button type="button" class="action" @click="adding = false">
          {{ t('settings.ai.keys.mediaModels.cancel') }}
        </button>
        <button type="submit" class="action primary" :data-testid="`${provider}-model-save`">
          {{ t('settings.ai.keys.mediaModels.save', { name: draft.name }) }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.media-models {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
/* A maker's heading (pick 1B): its mark in the rows' lead column, its name where theirs start. */
.maker {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  column-gap: 12px;
  align-items: center;
  padding: 10px 0 0;
  font: var(--type-ui-label);
  color: var(--ink);
}
.maker > :first-child {
  justify-self: center;
}
.add {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}
.said {
  margin: 0;
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
.add-form,
.review {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 6px;
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.add-form label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-label);
  color: var(--ink);
}
.add-form small,
.review > small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.title {
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.pinned {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.map {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.map.left code {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.map .none {
  color: var(--ink-faint);
}
.mono {
  font-family: var(--font-mono);
}
.problem {
  margin: 0;
  font: var(--type-ui-small);
  color: var(--danger);
}
.buttons {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
