<script setup lang="ts">
import { MAX_CHAIN, sameRef, type Category, type ModelRef } from '@shiro/ai'
import { GripVertical, X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../../stores/ai'
import ModelPicker from './ModelPicker.vue'

/**
 * A category's model and its fallbacks (pick 2A, 2026-11-12): a numbered list of one to four, each
 * step its model menu, drag or Alt+arrows to reorder, × to remove, then "Add a fallback (n of 4)".
 * A chain Shiro built from the sources says so until the writer edits it (pick 5A).
 */
const props = defineProps<{
  category: Category
  only?: ((r: ModelRef) => boolean) | null
  /** The AI Setup edited (Settings › Models for …); the open book's when left out. */
  setup?: string
}>()
const { t } = useI18n()
const ai = useAiStore()
const chain = computed(() => ai.categoryChain(props.category, props.setup))
const built = computed(() => ai.isBuilt(props.category, props.setup))

function save(next: ModelRef[]) {
  ai.setChain(props.category, next, props.setup)
}
function setStep(i: number, r: ModelRef | null) {
  if (!r) return
  const next = [...chain.value]
  if (i < next.length) next[i] = r
  else next.push(r)
  // A model already in the chain moves to this step.
  const at = Math.min(i, next.length - 1)
  save(next.filter((x, j) => j === at || !sameRef(x, r)))
}
function remove(i: number) {
  const next = chain.value.filter((_, j) => j !== i)
  save(next)
}
function move(from: number, to: number) {
  if (to < 0 || to >= chain.value.length || from === to) return
  const next = [...chain.value]
  const [r] = next.splice(from, 1)
  next.splice(to, 0, r!)
  save(next)
}
function onKey(e: KeyboardEvent, i: number) {
  if (!e.altKey) return
  if (e.key === 'ArrowUp') {
    e.preventDefault()
    move(i, i - 1)
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    move(i, i + 1)
  }
}
const dragging = ref<number | null>(null)
const over = ref<number | null>(null)
function drop(i: number) {
  if (dragging.value !== null) move(dragging.value, i)
  dragging.value = null
  over.value = null
}
</script>

<template>
  <div class="chain" :data-testid="`chain-${category}`">
    <p class="chain-hint">
      {{ t('settings.ai.tasks.chain.hint') }}
      <template v-if="built && chain.length">
        <span class="built" data-testid="chain-built">{{
          t('settings.ai.tasks.chain.built')
        }}</span>
      </template>
      <button
        v-else-if="!built"
        type="button"
        class="link"
        data-testid="chain-rebuild"
        @click="ai.setChain(category, null, setup)"
      >
        {{ t('settings.ai.tasks.chain.rebuild') }}
      </button>
    </p>
    <ol class="steps">
      <li
        v-for="(r, i) in chain"
        :key="`${r.route}:${r.provider}:${r.modelId}`"
        class="step"
        :class="{ over: over === i && dragging !== i, dragging: dragging === i }"
        :data-step="i + 1"
        @dragover.prevent="over = i"
        @dragleave="over = over === i ? null : over"
        @drop.prevent="drop(i)"
      >
        <span class="n">{{ i + 1 }}</span>
        <button
          v-if="chain.length > 1"
          type="button"
          class="grip"
          draggable="true"
          :aria-label="t('settings.ai.tasks.chain.move')"
          :title="t('settings.ai.tasks.chain.move')"
          @dragstart="dragging = i"
          @dragend="dragging = over = null"
          @keydown="onKey($event, i)"
        >
          <GripVertical :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <span v-else class="grip" />
        <ModelPicker
          :value="r"
          :label="t('settings.ai.tasks.chain.step', { n: i + 1 })"
          :only="only"
          :testid="`chain-step-${i + 1}`"
          @pick="setStep(i, $event)"
        />
        <span class="spacer" />
        <button
          v-if="chain.length > 1"
          type="button"
          class="remove"
          :aria-label="t('settings.ai.tasks.chain.remove', { model: ai.nameOf(r) })"
          :title="t('settings.ai.tasks.chain.remove', { model: ai.nameOf(r) })"
          :data-testid="`chain-remove-${i + 1}`"
          @click="remove(i)"
        >
          <X :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </li>
      <li v-if="!chain.length" class="step">
        <span class="n">1</span>
        <span class="grip" />
        <ModelPicker
          :value="null"
          :label="t('settings.ai.tasks.chain.step', { n: 1 })"
          :placeholder="t('settings.ai.tasks.chain.none')"
          :only="only"
          testid="chain-step-1"
          @pick="setStep(0, $event)"
        />
      </li>
    </ol>
    <div v-if="chain.length && chain.length < MAX_CHAIN" class="add">
      <ModelPicker
        :value="null"
        add
        :label="t('settings.ai.tasks.chain.add', { n: chain.length + 1, max: MAX_CHAIN })"
        :placeholder="t('settings.ai.tasks.chain.add', { n: chain.length + 1, max: MAX_CHAIN })"
        :only="only"
        testid="chain-add"
        @pick="setStep(chain.length, $event)"
      />
    </div>
  </div>
</template>

<style scoped>
.chain {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.chain-hint {
  margin: 0 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.chain-hint .built {
  color: var(--ink-faint);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ai);
  cursor: pointer;
}
.link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.steps {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.step {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 34px;
  border-radius: var(--radius-md);
}
.step.over {
  box-shadow: inset 0 2px 0 var(--ai);
}
.step.dragging {
  opacity: 0.5;
}
.n {
  flex: none;
  width: 16px;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
  text-align: right;
}
.grip {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
  cursor: grab;
}
.grip:hover,
.grip:focus-visible {
  background: var(--hover);
  color: var(--ink);
}
span.grip {
  cursor: default;
}
.spacer {
  flex: 1;
}
.remove {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
  cursor: pointer;
}
.remove:hover {
  background: var(--hover);
  color: var(--ink);
}
.add {
  padding-left: 42px;
}
</style>
