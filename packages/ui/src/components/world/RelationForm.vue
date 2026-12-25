<script setup lang="ts">
import {
  inverseOf,
  knowsLabel,
  lineOf,
  relationTypeOf,
  type RelationType,
  type RelationVocab,
} from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LineSample from './LineSample.vue'
import PersonPicker, { type MapPerson } from './PersonPicker.vue'
import RelationLabelPicker from './RelationLabelPicker.vue'

// The one add form of the relationship map (docs/world/relationship-map.md), whatever opened it:
// the toolbar, a drag between two people, a suggestion, a grid cell, Focus's sentence. It reads
// as a sentence, "Lek is friend of Valentin", with what the map will draw and what the other side
// reads under it. A label Shiro has no kind for takes one from its list, never while it is typed.

export interface RelationDraft {
  from: string
  /** `''` with `newName` for someone new. */
  to: string
  kind: string
  newName?: string
}
export interface RelationSubmit extends RelationDraft {
  type: RelationType
  inverse: string
  /** The label is new to the World's vocabulary. */
  newLabel: boolean
  fromNow: boolean
  untilNow: boolean
}

/** Kinds whose other side reads the same label ("rival of" both ways). */
const SYMMETRIC = new Set<RelationType>(['spouse', 'partner', 'sibling', 'ally', 'enemy'])
const SPANS = ['always', 'from', 'until', 'only'] as const
type Span = (typeof SPANS)[number]

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  draft: RelationDraft
  people: MapPerson[]
  vocab: RelationVocab | null
  /** The scene the map is shown as of, for when the relationship holds. */
  scene: string | null
  /** That scene as the story strip names it ("9 The Wreck"). */
  sceneLabel?: string
}>()
const emit = defineEmits<{ submit: [value: RelationSubmit] }>()
const { t } = useI18n()

const from = ref('')
const to = ref('')
const newName = ref<string | null>(null)
const kind = ref('')
const picked = ref<{ label: string; type: RelationType } | null>(null)
const span = ref<Span>('always')
const labelOpen = ref(false)
const labelPicker = ref<InstanceType<typeof RelationLabelPicker> | null>(null)
watch(open, (o) => {
  if (!o) return
  from.value = props.draft.from
  to.value = props.draft.newName !== undefined ? '' : props.draft.to
  newName.value = props.draft.newName || null
  kind.value = props.draft.kind
  picked.value = null
  span.value = 'always'
  void nextTick(() => labelPicker.value?.focus())
})

const label = computed(() => kind.value.trim())
const newLabel = computed(() => !!label.value && !knowsLabel(props.vocab, label.value))
/** The kind the writer picked for a new label, if it is still the label in the field. */
const pickedType = computed(() =>
  newLabel.value && picked.value?.label === label.value ? picked.value.type : null,
)
const type = computed<RelationType>(() =>
  newLabel.value ? (pickedType.value ?? 'other') : relationTypeOf(props.vocab, label.value),
)
const inverse = computed(() =>
  newLabel.value ? (pickedType.value && SYMMETRIC.has(pickedType.value) ? label.value : '') : '',
)
const nameOf = (id: string) => props.people.find((p) => p.id === id)?.name ?? ''
const toName = computed(() => newName.value ?? nameOf(to.value))

const preview = computed(() => {
  // A label still being typed is not new yet: say nothing until the list closes.
  if (!label.value || (newLabel.value && labelOpen.value)) return null
  const a = nameOf(from.value)
  const b = toName.value
  const back = newLabel.value ? inverse.value : inverseOf(props.vocab, label.value)
  return {
    line: lineOf(type.value),
    back: a && b && back ? t('world.map.focus.previewBack', { a, b, back }) : '',
  }
})

const ready = computed(
  () =>
    !!from.value &&
    !!label.value &&
    (newName.value ? !!newName.value.trim() : !!to.value && to.value !== from.value),
)
function submit() {
  if (!ready.value) return
  emit('submit', {
    from: from.value,
    to: newName.value ? '' : to.value,
    kind: label.value,
    ...(newName.value ? { newName: newName.value.trim() } : {}),
    type: type.value,
    inverse: inverse.value,
    newLabel: newLabel.value,
    fromNow: span.value === 'from' || span.value === 'only',
    untilNow: span.value === 'until' || span.value === 'only',
  })
  open.value = false
}
/** The segmented control's arrows, as in any radio group. */
function spanKey(e: KeyboardEvent, i: number) {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!by) return
  e.preventDefault()
  const j = (i + by + SPANS.length) % SPANS.length
  span.value = SPANS[j]!
  const group = (e.currentTarget as HTMLElement).parentElement
  void nextTick(() => group?.querySelectorAll<HTMLElement>('[role="radio"]')[j]?.focus())
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog relation-form" :aria-describedby="undefined">
        <DialogTitle class="shiro-dialog-title">{{ t('world.map.add') }}</DialogTitle>
        <form @submit.prevent="submit">
          <div class="sentence">
            <span class="who"
              ><PersonPicker
                v-model="from"
                :people="people"
                :exclude="to"
                :label="t('world.map.from')"
            /></span>
            <span class="word">{{ t('world.map.is') }}</span>
            <span class="what"
              ><RelationLabelPicker
                ref="labelPicker"
                v-model="kind"
                v-model:picked="picked"
                v-model:open="labelOpen"
                :vocab="vocab"
                :label="t('world.map.kind')"
                :placeholder="t('world.map.kindPlaceholder')"
            /></span>
            <span class="who"
              ><PersonPicker
                v-model="to"
                v-model:new-name="newName"
                :people="people"
                :exclude="from"
                :label="t('world.map.to')"
                allow-new
            /></span>
          </div>
          <p v-if="preview || newName" class="preview" aria-live="polite">
            <template v-if="preview">
              <LineSample :line="preview.line" />
              <span>
                <template v-if="newLabel">{{
                  pickedType
                    ? t('world.map.newLabelPicked', {
                        label,
                        kind: t(`world.map.types.${pickedType}`),
                      })
                    : t('world.map.newLabel', { label })
                }}</template>
                <template v-else>{{ t(`world.map.lines.${preview.line}`) }}.</template>
                {{ preview.back }}
                <button
                  v-if="newLabel"
                  type="button"
                  class="link"
                  @click="labelPicker?.chooseKind()"
                >
                  {{ pickedType ? t('world.map.changeKind') : t('world.map.chooseKind') }}
                </button>
              </span>
            </template>
            <span v-if="newName" class="new-person">
              {{ t('world.map.joins', { name: newName }) }}
            </span>
          </p>
          <div v-if="scene" class="when">
            <div class="shiro-segmented" role="radiogroup" :aria-label="t('world.map.when')">
              <button
                v-for="(s, i) in SPANS"
                :key="s"
                type="button"
                role="radio"
                :aria-checked="span === s"
                :tabindex="span === s ? 0 : -1"
                @click="span = s"
                @keydown="spanKey($event, i)"
              >
                {{ t(`world.map.spans.${s}`) }}
              </button>
            </div>
            <p class="span-hint">
              {{ t(`world.map.spanHints.${span}`, { scene: sceneLabel ?? '' }) }}
            </p>
          </div>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('world.map.cancel')
            }}</DialogClose>
            <button type="submit" class="shiro-button primary" :disabled="!ready">
              {{ t('world.map.save') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.relation-form {
  width: min(640px, calc(100 * var(--vw) - 32px));
}
form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.sentence {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.who {
  flex: 1 1 120px;
  min-width: 0;
  max-width: 170px;
}
.what {
  display: flex;
  flex: 1.4 1 140px;
  min-width: 0;
}
.what > :deep(input) {
  flex: 1;
  min-width: 0;
}
.word {
  flex: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.preview {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.preview .line-sample {
  align-self: center;
}
.new-person {
  flex-basis: 100%;
  padding-left: 28px;
}
.preview > .line-sample + span + .new-person {
  padding-left: 28px;
}
.preview > .new-person:first-child {
  padding-left: 0;
}
.when {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
}
.span-hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
@media (max-width: 520px) {
  .who {
    max-width: none;
  }
}
</style>
