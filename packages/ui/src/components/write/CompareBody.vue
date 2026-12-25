<script setup lang="ts">
import CompareControls from './CompareControls.vue'
import { storeToRefs } from 'pinia'
import { useCompareStore } from '../../stores/compare'
import { diffText, mergeHunks, type TextDiff } from '@shiro/core'
import { computed, onBeforeUnmount, onMounted, ref as vref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { BESIDE_WIDTH, useUiStore } from '../../stores/ui'
import type { CompareVersion } from './CompareDialog.vue'

// What Compare shows, in its window on a phone and in the pane beside the text elsewhere: a version
// against the text as it is now, or two versions with each other, inline or side by side. Against
// the current text, each change can be taken on its own: the ticked changes take the version's
// text, the rest stays as it is now.
const props = withDefaults(
  defineProps<{
    versions: CompareVersion[]
    current: () => Promise<string>
    /** What the current text is called. */
    currentLabel?: string
    /**
     * The version comes after the current text (a take against the one in the book): the current
     * text is at the left, and what the version adds is what can be taken.
     */
    forward?: boolean
    /** Ticks and the restore button: not for a reader, nor on a locked book. */
    canRestore?: boolean
    /** The sentence over the changes, and the button's words, when they are not a restore. */
    hint?: string
    restoreKey?: string
    /** In the pane beside the text: one column of controls, the button kept in sight. */
    pane?: boolean
    /** Changes when the texts may have changed, to read them again. */
    refresh?: unknown
    /**
     * Where its controls are: atop it, or in the drawer, where the comparison was asked (a scene's
     * History, a take against the book).
     */
    controlsIn?: { id: 'history' | 'alternative'; scene: string } | null
    /** Its controls in the drawer are set by who opened it (a take's, by Write). */
    publish?: boolean
  }>(),
  {
    canRestore: true,
    currentLabel: undefined,
    hint: undefined,
    restoreKey: undefined,
    refresh: undefined,
    controlsIn: null,
    publish: true,
  },
)
const base = defineModel<string>('base', { required: true })
const emit = defineEmits<{ restore: [text: string]; close: [] }>()
const { t } = useI18n()

const compare = useCompareStore()
const CURRENT = compare.CURRENT
// Against the current text, each time a comparison opens.
compare.other = CURRENT
const { other, view } = storeToRefs(compare)
const diff = vref<TextDiff | null>(null)
/** The changes to take from the version, by hunk index. */
const taken = vref(new Set<number>())
/** Unchanged runs the writer opened, by block index. */
const expanded = vref(new Set<number>())

// Side by side in the pane: the pane widens to hold two columns, and gives the width back after,
// unless the writer has set another one meanwhile.
const ui = useUiStore()
const SIDE_WIDTH = 640
let widened: { from: number; to: number } | null = null
function giveBack() {
  if (widened && ui.besideWidth === widened.to) ui.besideWidth = widened.from
  widened = null
}
/** The text beside the pane keeps at least this much room. */
const TEXT_ROOM = 480
const root = vref<HTMLElement>()
/**
 * In the pane, against the current text: the current text is the one on the sheet beside it, so
 * side by side the pane holds only the other, its changes marked.
 */
const oneSide = computed(() => props.pane && other.value === CURRENT)
/** The columns side by side, or one inline. */
const columns = computed(() =>
  view.value !== 'side'
    ? (['both'] as const)
    : oneSide.value
      ? ([props.forward ? 'right' : 'left'] as const)
      : (['left', 'right'] as const),
)
function fit(m: 'inline' | 'side') {
  if (!props.pane) return
  if (m === 'inline' || oneSide.value) return giveBack()
  if (ui.besideWidth >= SIDE_WIDTH) return
  const pane = root.value?.closest<HTMLElement>('.beside')
  const text = pane?.previousElementSibling as HTMLElement | null | undefined
  const spare = text ? text.clientWidth - TEXT_ROOM : SIDE_WIDTH
  const to = Math.min(SIDE_WIDTH, BESIDE_WIDTH.max, ui.besideWidth + Math.max(0, spare))
  if (to <= ui.besideWidth) return
  widened = { from: widened?.from ?? ui.besideWidth, to }
  ui.besideWidth = to
}
watch([view, oneSide], () => fit(view.value))
onMounted(() => fit(view.value))
onBeforeUnmount(giveBack)

const byKey = (key: string) => props.versions.find((v) => v.key === key)
const restorable = computed(() => other.value === CURRENT && props.canRestore)
const currentSide = computed(() => ({
  key: CURRENT,
  label: props.currentLabel ?? t('write.compare.current'),
  read: props.current,
  at: '',
}))
/** The two sides, oldest at the left; against the current text the version is the left, or the
 * right when it comes after it. */
const sides = computed(() => {
  const a = byKey(base.value)
  if (!a) return null
  const b = other.value === CURRENT ? null : byKey(other.value)
  if (!b)
    return props.forward
      ? { left: currentSide.value, right: a }
      : { left: a, right: currentSide.value }
  return b.at < a.at ? { left: b, right: a } : { left: a, right: b }
})
/** The side whose text a tick takes. */
const takeSide = computed(() => (props.forward ? 'right' : 'left'))

// The version asked for may have gone (a take deleted): the first one left.
watch(
  () => props.versions.map((v) => v.key).join('\n'),
  () => {
    if (!byKey(base.value) && props.versions[0]) base.value = props.versions[0].key
    if (other.value !== CURRENT && (!byKey(other.value) || other.value === base.value))
      other.value = CURRENT
  },
  { immediate: true },
)

let run = 0
/** Reads both sides; `keep` holds the ticks and opened runs when only the texts were read again. */
async function load(keep: boolean) {
  const s = sides.value
  if (!s) return
  const mine = ++run
  if (!keep) {
    diff.value = null
    taken.value = new Set()
    expanded.value = new Set()
  }
  const [before, after] = await Promise.all([s.left.read(), s.right.read()])
  if (mine !== run) return
  const next = diffText(before, after)
  // Ticks stand for hunks by index: they hold only while the changes are the same ones.
  const same =
    keep &&
    !!diff.value &&
    diff.value.hunks.length === next.hunks.length &&
    diff.value.hunks.every((h, i) => h.del === next.hunks[i]!.del && h.add === next.hunks[i]!.add)
  if (!same) {
    taken.value = new Set()
    if (keep) expanded.value = new Set()
  }
  diff.value = next
}
watch(
  () => [sides.value?.left.key, sides.value?.right.key] as const,
  () => void load(false),
  { immediate: true },
)
watch(
  () => props.refresh,
  () => void load(true),
)

const count = computed(() => diff.value?.hunks.length ?? 0)
function toggle(index: number) {
  const next = new Set(taken.value)
  if (!next.delete(index)) next.add(index)
  taken.value = next
}
function all(on: boolean) {
  taken.value = new Set(on ? diff.value?.hunks.map((h) => h.index) : [])
}
function restore() {
  if (!diff.value || !taken.value.size) return
  const keepOlder = props.forward
    ? (h: { index: number }) => !taken.value.has(h.index)
    : (h: { index: number }) => taken.value.has(h.index)
  emit('restore', mergeHunks(diff.value, keepOlder))
  taken.value = new Set()
}

/** The blocks, unchanged runs folded to their first and last paragraphs unless opened. */
const rows = computed(() =>
  (diff.value?.blocks ?? []).map((b, i) => {
    if (b.kind === 'changed') return { ...b, i }
    const paras = b.text.split(/(?<=\n)/)
    const solid = paras.filter((p) => p.trim()).length
    if (solid <= 2 || expanded.value.has(i))
      return { kind: 'same' as const, i, head: b.text, hidden: 0, tail: '' }
    const first = paras.findIndex((p) => p.trim())
    const last = paras.length - 1 - [...paras].reverse().findIndex((p) => p.trim())
    return {
      kind: 'same' as const,
      i,
      head: paras.slice(0, first + 1).join(''),
      hidden: solid - 2,
      tail: paras.slice(last).join(''),
    }
  }),
)
function unfold(i: number) {
  expanded.value = new Set(expanded.value).add(i)
}

// Its controls in the drawer: what it compares, and how to pick another or close it.
const mine = Symbol('compare')
watchEffect(() => {
  const c = props.controlsIn
  if (!c || !props.publish) return
  compare.shown = Object.assign(
    {
      id: c.id,
      scene: c.scene,
      versions: props.versions.map((v) => ({ key: v.key, label: v.label })),
      base: base.value,
      currentLabel: currentSide.value.label,
      forward: !!props.forward,
      hint: restorable.value
        ? (props.hint ?? t('write.compare.hint', { name: sides.value?.left.label }))
        : null,
      pick: (key: string) => (base.value = key),
      close: () => emit('close'),
    },
    { [mine]: true },
  )
})
onBeforeUnmount(() => {
  if (compare.shown && mine in compare.shown) compare.shown = null
})

defineExpose({ taken, count })
</script>

<template>
  <div ref="root" class="compare-body" :class="{ pane }" data-testid="compare-body">
    <CompareControls
      v-if="!controlsIn"
      v-model:base="base"
      v-model:other="other"
      v-model:view="view"
      :versions="versions"
      :current-label="currentSide.label"
      :forward="forward"
    />

    <p v-if="!diff" class="hint">{{ t('states.loading') }}</p>
    <p v-else-if="!count" class="empty" data-testid="compare-same">{{ t('write.compare.same') }}</p>
    <template v-else>
      <div class="summary">
        <span class="hint" role="status">{{
          t('write.compare.changes', { n: count }, count)
        }}</span>
        <template v-if="restorable">
          <span v-if="!controlsIn" class="hint">{{
            hint ?? t('write.compare.hint', { name: sides?.left.label })
          }}</span>
          <span class="links">
            <button type="button" class="link" @click="all(true)">
              {{ t('write.compare.all') }}
            </button>
            <button type="button" class="link" :disabled="!taken.size" @click="all(false)">
              {{ t('write.compare.none') }}
            </button>
          </span>
        </template>
      </div>

      <div
        class="diff"
        :class="[view, { forward, one: columns.length === 1 && view === 'side' }]"
        data-testid="compare-diff"
      >
        <div v-if="columns.length === 2" class="heads" aria-hidden="true">
          <span>{{ sides?.left.label }}</span>
          <span>{{ sides?.right.label }}</span>
        </div>
        <template v-for="b in rows" :key="b.i">
          <div v-if="b.kind === 'same'" class="row same">
            <div v-for="side in columns.length" :key="side" class="cell">
              <span>{{ b.head }}</span>
              <template v-if="b.hidden">
                <button type="button" class="fold" @click="unfold(b.i)">
                  {{ t('write.compare.unchanged', { n: b.hidden }, b.hidden) }}
                </button>
                <span>{{ b.tail }}</span>
              </template>
            </div>
          </div>
          <div v-else class="row changed">
            <div
              v-for="side in columns"
              :key="side"
              class="cell"
              :data-label="
                side === 'left'
                  ? sides?.left.label
                  : side === 'right'
                    ? sides?.right.label
                    : undefined
              "
            >
              <template v-for="(p, j) in b.parts" :key="j">
                <span v-if="p.kind === 'same'">{{ p.text }}</span>
                <span
                  v-else
                  class="hunk"
                  :class="{ taken: taken.has(p.hunk.index) }"
                  :data-hunk="p.hunk.index"
                >
                  <input
                    v-if="restorable && (side === 'both' || side === takeSide)"
                    type="checkbox"
                    class="tick"
                    :checked="taken.has(p.hunk.index)"
                    :aria-label="t('write.compare.take', { n: p.hunk.index + 1 })"
                    @change="toggle(p.hunk.index)"
                  /><del v-if="p.hunk.del && side !== 'right'">{{ p.hunk.del }}</del
                  ><ins v-if="p.hunk.add && side !== 'left'">{{ p.hunk.add }}</ins
                  ><s v-if="columns.length === 1 && side === 'left' && !p.hunk.del" class="gone">{{
                    p.hunk.add
                  }}</s
                  ><s v-if="columns.length === 1 && side === 'right' && !p.hunk.add" class="gone">{{
                    p.hunk.del
                  }}</s>
                </span>
              </template>
            </div>
          </div>
        </template>
      </div>
    </template>

    <div v-if="pane && (restorable || $slots.actions)" class="foot">
      <slot name="actions" />
      <button
        v-if="restorable && count"
        type="button"
        class="shiro-button primary small"
        :disabled="!taken.size"
        data-testid="compare-restore"
        @click="restore"
      >
        {{ t(restoreKey ?? 'write.compare.restore', { n: taken.size }, taken.size) }}
      </button>
    </div>
    <slot
      v-else
      name="dialog-actions"
      :restore="restore"
      :restorable="restorable && !!count"
      :taken="taken.size"
    />
  </div>
</template>

<style scoped>
.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-3);
  margin-bottom: var(--space-3);
}
.links {
  display: inline-flex;
  gap: var(--space-3);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.empty {
  margin: var(--space-4) 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.link:disabled {
  color: var(--ink-faint);
  cursor: default;
}
.diff {
  max-height: calc(58 * var(--vh));
  overflow-y: auto;
  border-radius: var(--radius-md);
  padding-bottom: var(--space-3);
  background: var(--sheet-sunken);
  font: normal 400 16px/26px var(--font-serif);
}
.heads,
.row {
  display: grid;
  grid-template-columns: 1fr;
}
.diff.side:not(.one) .heads,
.diff.side:not(.one) .row {
  grid-template-columns: 1fr 1fr;
}
.diff.one {
  padding-top: var(--space-3);
}
.heads {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--sheet-sunken);
  margin-bottom: var(--space-3);
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.heads span {
  padding: 6px var(--space-4);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cell {
  min-width: 0;
  padding: 0 var(--space-4);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.diff.inline {
  padding-top: var(--space-3);
}
/* The rule between the two columns, unbroken from top to bottom. */
.diff.side:not(.one) {
  background-image: linear-gradient(var(--line), var(--line));
  background-size: 1px 100%;
  background-position: center;
  background-repeat: no-repeat;
}
.same .cell {
  color: var(--ink-muted);
}
.fold {
  white-space: normal;
  display: block;
  margin: 2px 0;
  padding: 0 8px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.fold:hover {
  background: var(--hover);
}
del,
ins {
  border-radius: 2px;
}
del {
  background: var(--vermilion-soft);
  color: var(--vermilion-text);
  text-decoration: line-through;
}
ins {
  background: var(--ai-soft);
  color: var(--ai);
  text-decoration: underline;
  text-underline-offset: 4px;
}
del + ins {
  margin-left: 3px;
}
/* One side alone: words only the other text has, where this one has none, struck and faint. */
.gone {
  color: var(--ink-faint);
  text-decoration-color: var(--line-strong);
}
/* A ticked change: the version's text comes, the other goes. */
.diff:not(.forward) .hunk.taken del,
.diff.forward .hunk.taken ins {
  text-decoration: none;
  outline: 1px solid currentColor;
}
.diff:not(.forward) .hunk.taken ins,
.diff.forward .hunk.taken del {
  background: transparent;
  color: var(--ink-faint);
  text-decoration: line-through;
}
.tick {
  width: 14px;
  height: 14px;
  margin: 0 4px 0 2px;
  vertical-align: -1px;
  accent-color: var(--vermilion);
  cursor: pointer;
}
.diff.forward .tick {
  accent-color: var(--ai);
}
@media (max-width: 899px) {
  .compare-body:not(.pane) .diff.side .row,
  .compare-body:not(.pane) .diff.side .heads {
    grid-template-columns: 1fr;
  }
  .compare-body:not(.pane) .diff.side {
    background-image: none;
  }
  .compare-body:not(.pane) .diff.side .cell + .cell {
    border-top: 1px dashed var(--line);
  }
}

/* In the pane: the controls in one column, the text at the pane's size, the buttons kept in sight
   at its foot. */
.pane {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  container-type: inline-size;
}
.pane .diff {
  max-height: none;
  overflow: visible;
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
}
.pane .heads {
  top: 0;
}
.pane .cell {
  padding: 0 var(--space-3);
}
.foot {
  margin-top: auto;
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  padding: var(--space-4) 0;
  background: linear-gradient(transparent, var(--beside-ground, var(--sheet)) 30%);
}
/* Too narrow for two columns: each changed paragraph as it was, then as it is, under their names;
   an unchanged one once. */
@container (max-width: 520px) {
  .diff.side:not(.one) .heads {
    display: none;
  }
  .diff.side:not(.one) {
    padding-top: var(--space-3);
    background-image: none;
  }
  .diff.side:not(.one) .row {
    grid-template-columns: 1fr;
  }
  .diff.side:not(.one) .row.same .cell + .cell {
    display: none;
  }
  .diff.side:not(.one) .row.changed {
    gap: 6px;
    margin: 4px 0 10px;
  }
  .diff.side:not(.one) .row.changed .cell::before {
    content: attr(data-label);
    display: block;
    font: var(--type-ui-meta);
    color: var(--ink-faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
