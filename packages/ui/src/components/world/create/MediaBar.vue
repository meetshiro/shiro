<script setup lang="ts">
import { moreFields, nearestShape, ratioOf, type MediaModel } from '@shiro/ai'
import { Check, ChevronDown, Ellipsis, Plus, Volume2, VolumeX } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAiStore } from '../../../stores/ai'
import { useMediaStore, type MediaChoice, type MediaDraft } from '../../../stores/media'
import ShiroSelect from '../../base/ShiroSelect.vue'
import MakerMark from './MakerMark.vue'
import ShapeGlyph from './ShapeGlyph.vue'

// The builder's bar (docs/world/create.md): the model with its maker's mark, then shape, quality
// and length in one pill, then sound and the model's other settings when it has them, then how
// long it usually takes, then Create. A pill shows only when the chosen model has that setting.
// No price is shown anywhere here.
const props = defineProps<{ draftId: string; disabled?: boolean }>()
const emit = defineEmits<{ create: []; stop: [] }>()
const { t } = useI18n()
const media = useMediaStore()
const ai = useAiStore()
/** The draft this bar sets, from the store, which owns it. */
const draft = computed<MediaDraft>(() => media.drafts.get(props.draftId)!)
const router = useRouter()

const list = computed(() => media.choices(draft.value.kind))
const picks = computed(() => list.value.filter((c) => c.model.picked))
const yours = computed(() => list.value.filter((c) => !c.model.picked))
const current = computed(() => media.choiceFor(draft.value))
const model = computed(() => current.value?.model ?? null)
const c = computed(() => model.value?.controls ?? {})

const modelOpen = ref(false)
const shapeOpen = ref(false)
const moreOpen = ref(false)

const SPECIAL = new Set(['adaptive', 'match_input_image', 'auto'])
const NAMES: Record<string, string> = {
  '2:3': 'cover',
  '3:4': 'portrait',
  '9:16': 'phone',
  '16:9': 'wide',
  '21:9': 'banner',
}
const shapes = computed(() => (c.value.shape?.values ?? []).map(String))
const shapeLabel = (v: string) => (SPECIAL.has(v) ? t('create.auto') : v)
const shapeName = (v: string) =>
  SPECIAL.has(v) ? t('create.autoHint') : NAMES[v] ? t(`create.shapeNames.${NAMES[v]}`) : ''
const following = computed(
  () => !!draft.value.startPath && !!model.value?.rules?.startOverridesShape,
)
const shape = computed(() => {
  const want = draft.value.ask.shape ?? shapes.value[0] ?? ''
  return shapes.value.length ? (nearestShape(shapes.value, want) ?? shapes.value[0]!) : ''
})
const qualities = computed(() => (c.value.quality?.values ?? []).map(String))
const quality = computed(
  () => draft.value.ask.quality ?? (c.value.quality?.default as string | undefined) ?? '',
)
const qualityLabel = (v: string) => (/^[a-z]/.test(v) ? v.charAt(0).toUpperCase() + v.slice(1) : v)
const lengths = computed(() =>
  (c.value.length?.values ?? []).filter((x): x is number => typeof x === 'number'),
)
const length = computed(
  () => draft.value.ask.length ?? (c.value.length?.default as number | undefined) ?? 5,
)
const sound = computed(
  () => draft.value.ask.sound ?? (c.value.sound?.default as boolean | undefined) ?? true,
)
const more = computed(() => (model.value ? moreFields(model.value) : []))
const hasMore = computed(() => more.value.length > 0 || !!c.value.negative)

/** The shape pill's words: "3:4 · 2K", "9:16 · 720p · 5 s". */
const summary = computed(() => {
  const bits: string[] = []
  if (following.value) bits.push(t('create.follows'))
  else if (shapes.value.length) bits.push(shapeLabel(shape.value))
  if (qualities.value.length && quality.value) bits.push(qualityLabel(quality.value))
  if (c.value.length) bits.push(t('create.seconds', { n: length.value }))
  return bits.join(' · ')
})
const hasShapePill = computed(
  () => shapes.value.length > 0 || qualities.value.length > 0 || !!c.value.length,
)

function eta(m: MediaModel) {
  const s = media.typical(m)
  if (!s) return ''
  return s >= 90 ? t('create.etaMin', { n: Math.round(s / 60) }) : t('create.eta', { n: s })
}

function pick(choice: MediaChoice) {
  const m = choice.model
  const a = draft.value.ask
  a.model = m.id
  const vals = (m.controls.shape?.values ?? []).map(String)
  if (vals.length && a.shape) a.shape = nearestShape(vals, a.shape) ?? a.shape
  const qs = (m.controls.quality?.values ?? []).map(String)
  if (a.quality && !qs.includes(a.quality)) a.quality = undefined
  if (a.more) a.more = {}
  modelOpen.value = false
}
const setShape = (v: string) => (draft.value.ask.shape = v)
const setQuality = (v: string) => (draft.value.ask.quality = v)
const setLength = (n: number) => (draft.value.ask.length = n)
const toggleSound = () => (draft.value.ask.sound = !sound.value)
function setMore(key: string, v: unknown) {
  draft.value.ask.more = { ...draft.value.ask.more, [key]: v }
}
const moreValue = (key: string, d: unknown) => draft.value.ask.more?.[key] ?? d

function addModel() {
  modelOpen.value = false
  const add = (['replicate', 'fal', 'siray'] as const).find((p) => ai.keyed[p])
  void router.push({
    name: 'settings',
    params: { section: 'keys' },
    ...(add ? { query: { add } } : {}),
  })
}
</script>

<template>
  <div class="bar" role="group" :aria-label="t('create.model')">
    <PopoverRoot v-model:open="modelOpen">
      <PopoverTrigger class="pill" :disabled="disabled" data-testid="create-model">
        <template v-if="model">
          <MakerMark :maker="model.maker" :model="model.id" />
          <span>{{ model.name }}</span>
        </template>
        <span v-else>{{ t('create.model') }}</span>
        <ChevronDown :size="13" :stroke-width="1.8" class="cv" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="create-panel models" side="top" align="start" :side-offset="6">
          <p v-if="picks.length" class="group">{{ t('create.picks') }}</p>
          <button
            v-for="ch in picks"
            :key="ch.model.id"
            type="button"
            class="row"
            :class="{ on: ch.model.id === model?.id }"
            :aria-pressed="ch.model.id === model?.id"
            @click="pick(ch)"
          >
            <MakerMark :maker="ch.model.maker" :model="ch.model.id" :size="18" />
            <span class="nm">{{ ch.model.name }}</span>
            <span class="meta">
              {{ eta(ch.model) }}
              <Check
                v-if="ch.model.id === model?.id"
                :size="13"
                :stroke-width="2"
                aria-hidden="true"
              />
            </span>
            <span v-if="ch.model.blurb" class="desc">{{ ch.model.blurb }}</span>
            <span v-if="ch.model.id === model?.id && ch.model.tags?.length" class="tags">
              <span v-for="tag in ch.model.tags" :key="tag">{{ tag }}</span>
            </span>
          </button>
          <p class="group">
            {{ t('create.yours') }} <em>{{ t('create.yoursHint') }}</em>
          </p>
          <button
            v-for="ch in yours"
            :key="ch.model.id"
            type="button"
            class="row"
            :class="{ on: ch.model.id === model?.id }"
            :aria-pressed="ch.model.id === model?.id"
            @click="pick(ch)"
          >
            <MakerMark :maker="ch.model.maker" :model="ch.model.id" :size="18" />
            <span class="nm">{{ ch.model.name }}</span>
            <span class="meta">
              {{ eta(ch.model) }}
              <Check
                v-if="ch.model.id === model?.id"
                :size="13"
                :stroke-width="2"
                aria-hidden="true"
              />
            </span>
          </button>
          <button type="button" class="row add" data-testid="create-add-model" @click="addModel">
            <span class="plus"><Plus :size="14" :stroke-width="1.8" aria-hidden="true" /></span>
            <span class="nm">{{ t('create.addModel') }}</span>
          </button>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <span class="sep" aria-hidden="true" />

    <PopoverRoot v-if="hasShapePill" v-model:open="shapeOpen">
      <PopoverTrigger
        class="pill"
        :disabled="disabled"
        :aria-label="t('create.shapeQuality')"
        data-testid="create-shape"
      >
        <ShapeGlyph v-if="shapes.length && !following" :ratio="shape" />
        <span>{{ summary }}</span>
        <ChevronDown :size="13" :stroke-width="1.8" class="cv" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="create-panel shape" side="top" align="start" :side-offset="6">
          <div v-if="qualities.length" class="prow">
            <span class="plabel">{{ t('create.quality') }}</span>
            <div class="segs">
              <button
                v-for="q in qualities"
                :key="q"
                type="button"
                class="seg"
                :class="{ on: q === quality }"
                :aria-pressed="q === quality"
                @click="setQuality(q)"
              >
                {{ qualityLabel(q) }}
              </button>
            </div>
          </div>
          <div v-if="lengths.length" class="prow">
            <span class="plabel">{{ t('create.length') }}</span>
            <div class="segs">
              <button
                v-for="n in lengths"
                :key="n"
                type="button"
                class="seg"
                :class="{ on: n === length }"
                :aria-pressed="n === length"
                @click="setLength(n)"
              >
                {{ t('create.seconds', { n }) }}
              </button>
            </div>
          </div>
          <div v-if="shapes.length" class="prow">
            <span class="plabel">{{ t('create.shape') }}</span>
            <p v-if="following" class="note">{{ t('create.follows') }}</p>
            <div v-else class="grid">
              <button
                v-for="s in shapes"
                :key="s"
                type="button"
                class="cell"
                :class="{ on: s === shape }"
                :aria-pressed="s === shape"
                :aria-label="shapeName(s) ? `${shapeLabel(s)}, ${shapeName(s)}` : shapeLabel(s)"
                @click="setShape(s)"
              >
                <ShapeGlyph :ratio="ratioOf(s) === null ? 'auto' : s" />
                <b>{{ shapeLabel(s) }}</b>
                <small>{{ shapeName(s) }}</small>
              </button>
            </div>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <button
      v-if="c.sound"
      type="button"
      class="pill"
      :class="{ lit: sound }"
      :aria-pressed="sound"
      :disabled="disabled"
      data-testid="create-sound"
      @click="toggleSound"
    >
      <Volume2 v-if="sound" :size="14" :stroke-width="1.8" aria-hidden="true" />
      <VolumeX v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t('create.sound') }}</span>
    </button>

    <PopoverRoot v-if="hasMore" v-model:open="moreOpen">
      <PopoverTrigger
        class="pill icon"
        :disabled="disabled"
        :aria-label="t('create.more')"
        :title="t('create.more')"
        data-testid="create-more"
      >
        <Ellipsis :size="15" :stroke-width="1.8" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="create-panel more" side="top" align="start" :side-offset="6">
          <p class="group">{{ t('create.moreTitle', { name: model?.name ?? '' }) }}</p>
          <label v-if="c.negative" class="frow">
            <span>{{ c.negative.field.replace(/_/g, ' ') }}</span>
            <input
              class="shiro-input"
              :value="draft.ask.negative ?? ''"
              @input="draft.ask.negative = ($event.target as HTMLInputElement).value"
            />
          </label>
          <template v-for="f in more" :key="f.key">
            <label v-if="f.kind === 'choice'" class="frow">
              <span>{{ f.title }}</span>
              <ShiroSelect
                :value="String(moreValue(f.key, f.default ?? f.options?.[0]))"
                @change="
                  (v: string) =>
                    setMore(
                      f.key,
                      f.options?.find((o) => String(o) === v),
                    )
                "
              >
                <option v-for="o in f.options" :key="String(o)" :value="String(o)">{{ o }}</option>
              </ShiroSelect>
              <small v-if="f.description">{{ f.description }}</small>
            </label>
            <label v-else-if="f.kind === 'toggle'" class="frow toggle">
              <span>{{ f.title }}</span>
              <input
                type="checkbox"
                :checked="!!moreValue(f.key, f.default)"
                @change="setMore(f.key, ($event.target as HTMLInputElement).checked)"
              />
              <small v-if="f.description">{{ f.description }}</small>
            </label>
            <label v-else-if="f.kind === 'number'" class="frow">
              <span>{{ f.title }}</span>
              <span class="num">
                <input
                  v-if="f.min !== undefined && f.max !== undefined"
                  type="range"
                  :min="f.min"
                  :max="f.max"
                  :step="f.step"
                  :value="Number(moreValue(f.key, f.default ?? f.min))"
                  @input="setMore(f.key, Number(($event.target as HTMLInputElement).value))"
                />
                <input
                  class="shiro-input small"
                  type="number"
                  :min="f.min"
                  :max="f.max"
                  :step="f.step"
                  :value="moreValue(f.key, f.default ?? '')"
                  @input="setMore(f.key, Number(($event.target as HTMLInputElement).value))"
                />
              </span>
              <small v-if="f.description">{{ f.description }}</small>
            </label>
            <label v-else-if="f.kind === 'text'" class="frow">
              <span>{{ f.title }}</span>
              <input
                class="shiro-input"
                :value="String(moreValue(f.key, f.default ?? ''))"
                @input="setMore(f.key, ($event.target as HTMLInputElement).value)"
              />
              <small v-if="f.description">{{ f.description }}</small>
            </label>
          </template>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <span v-if="model && eta(model)" class="eta" data-testid="create-eta">{{ eta(model) }}</span>

    <button
      v-if="draft.state === 'busy'"
      type="button"
      class="shiro-button go"
      data-testid="create-stop"
      @click="emit('stop')"
    >
      {{ t('create.stop') }}
    </button>
    <button
      v-else
      type="button"
      class="shiro-button primary go"
      :disabled="disabled || !model || !draft.ask.prompt.trim() || draft.state === 'saving'"
      data-testid="create-go"
      @click="emit('create')"
    >
      {{ draft.tries.length ? t('create.another') : t('create.create') }}
    </button>
  </div>
</template>

<style scoped>
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.pill:hover,
.pill[data-state='open'] {
  background: var(--hover);
}
.pill[data-state='open'] {
  box-shadow: inset 0 0 0 1.5px var(--focus);
}
.pill.icon {
  padding: 0 9px;
}
.pill.lit {
  background: var(--ai-soft);
  color: var(--ai);
}
.pill:disabled {
  opacity: 0.55;
}
.cv {
  color: var(--ink-faint);
}
.sep {
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: var(--line-strong);
}
.eta {
  margin-left: 2px;
  font: var(--type-ui-meta);
  font-style: italic;
  color: var(--ink-faint);
}
.go {
  margin-left: auto;
}
</style>

<style>
/* The panels open outside the bar (in a portal), so their styles are not scoped. */
.create-panel {
  z-index: 50;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: min(380px, calc(100 * var(--vw) - 32px));
  max-height: var(--reka-popper-available-height, calc(70 * var(--vh)));
  overflow: auto;
  padding: 8px;
  border-radius: var(--radius-lg);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
}
.create-panel.shape {
  width: min(420px, calc(100 * var(--vw) - 32px));
  gap: 0;
}
.create-panel .group {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin: 6px 6px 2px;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.create-panel .group em {
  font: var(--type-ui-meta);
  font-style: normal;
  color: var(--ink-muted);
  text-transform: none;
  letter-spacing: 0;
}
.create-panel .row {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) auto;
  gap: 3px 10px;
  align-items: center;
  padding: 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.create-panel .row:hover {
  background: var(--hover);
}
.create-panel .row.on {
  background: var(--ai-soft);
}
.create-panel .row.on .nm {
  color: var(--ai);
  font-weight: 600;
}
.create-panel .meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.create-panel .desc {
  grid-column: 2 / 4;
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
.create-panel .tags {
  grid-column: 2 / 4;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.create-panel .tags span {
  padding: 1px 7px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.create-panel .row.add {
  color: var(--ink-muted);
}
.create-panel .plus {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: var(--sheet-sunken);
}
.create-panel .prow {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 10px;
  padding: 10px 4px;
}
.create-panel .prow + .prow {
  border-top: 1px solid var(--line);
}
.create-panel .plabel {
  padding-top: 6px;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.create-panel .segs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.create-panel .seg {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
}
.create-panel .seg.on,
.create-panel .cell.on {
  border-color: var(--ai);
  background: var(--ai-soft);
  color: var(--ai);
  font-weight: 600;
}
.create-panel .grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  gap: 6px;
}
.create-panel .cell {
  display: grid;
  grid-template-columns: 16px 1fr;
  gap: 0 6px;
  align-items: center;
  padding: 6px 8px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-small);
  font-variant-numeric: tabular-nums;
}
.create-panel .cell b {
  font-weight: 500;
  color: inherit;
  text-align: right;
}
.create-panel .cell small {
  grid-column: 1 / 3;
  min-height: 1.2em;
  font: var(--type-ui-meta);
  font-size: 10px;
  color: var(--ink-faint);
  text-align: right;
}
.create-panel .cell.on b,
.create-panel .cell.on small {
  color: var(--ai);
}
.create-panel .note {
  margin: 6px 0 0;
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
.create-panel.more {
  gap: 10px;
}
.create-panel .frow {
  display: grid;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.create-panel .frow > span:first-child::first-letter {
  text-transform: uppercase;
}
.create-panel .frow small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.create-panel .frow.toggle {
  grid-template-columns: 1fr auto;
}
.create-panel .frow.toggle small {
  grid-column: 1 / 3;
}
.create-panel .num {
  display: flex;
  align-items: center;
  gap: 8px;
}
.create-panel .num input[type='range'] {
  flex: 1;
  accent-color: var(--ai);
}
.create-panel .num .small {
  width: 72px;
}
</style>
