<script setup lang="ts">
import { beatTextOf } from '@shiro/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotesFold } from '../../composables/useNotesFold'
import { useScenePatch } from '../../composables/useScenePatch'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import FoldTitle from './FoldTitle.vue'
import AgentFieldMark from './AgentFieldMark.vue'

// The scene's aim, the first part of its plan in the drawer's Notes (docs/templates/README.md, “The
// scene's plan”): what the scene must do, kept as its description. Before it is written, the beat
// it stands on (or a question) shows faintly in its place. Folds to its title, the gist beside it.
// Bare, on With AI's beats sheet under each scene's title, it is the field alone: no title, no fold.
const props = defineProps<{ scene: string; readOnly?: boolean; bare?: boolean }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const structures = useStructuresStore()
const { patchScene, mayEdit } = useScenePatch()
const fold = useNotesFold('aim')
const folded = computed({
  get: () => !props.bare && fold.value,
  set: (x: boolean) => void (fold.value = x),
})
const uid = useId()

const node = computed(() => {
  void workspace.version
  const x = workspace.vault?.node(props.scene)
  return x?.kind === 'scene' ? x : null
})
const locked = computed(() => props.readOnly || !node.value || !mayEdit(props.scene))
// The node is the same object when its front matter changes: each reads the version too.
const meta = computed(() => {
  void workspace.version
  return { ...(node.value?.meta ?? {}) }
})
const aim = computed(() => (typeof meta.value.synopsis === 'string' ? meta.value.synopsis : ''))

const draft = ref('')
const field = ref<HTMLTextAreaElement>()
watch(
  () => `${props.scene}\u0000${aim.value}`,
  (now, was) => {
    const moved = !was || now.split('\u0000')[0] !== was.split('\u0000')[0]
    if (moved || document.activeElement !== field.value) draft.value = aim.value
    void nextTick(grow)
  },
  { immediate: true },
)
watch(folded, () => void nextTick(grow))
const prompt = computed(
  () =>
    (node.value && beatTextOf({ meta: meta.value }, structures.book)) || t('scenePlan.aimPrompt'),
)
let timer: ReturnType<typeof setTimeout> | undefined
function saveAim(scene = props.scene) {
  clearTimeout(timer)
  timer = undefined
  const text = draft.value.trim()
  const was = workspace.vault?.node(scene)?.meta.synopsis
  if (locked.value || text === (typeof was === 'string' ? was.trim() : '')) return
  void patchScene(scene, { synopsis: text })
}
function onAim(e: Event) {
  draft.value = (e.target as HTMLTextAreaElement).value
  grow()
  clearTimeout(timer)
  timer = setTimeout(() => saveAim(), 800)
}
function aimKeys(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
    e.preventDefault()
    field.value?.blur()
  }
}
function grow() {
  const el = field.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
// The drawer is resized, and fonts arrive late: the field grows again to hold every line.
let seen: ResizeObserver | undefined
onMounted(() => {
  seen = new ResizeObserver(() => grow())
  watch(
    field,
    (el, was) => {
      if (was) seen?.unobserve(was)
      if (el) seen?.observe(el)
    },
    { immediate: true },
  )
})
onBeforeUnmount(() => {
  seen?.disconnect()
  if (timer) saveAim()
})
watch(
  () => props.scene,
  (_, was) => {
    if (was && timer) saveAim(was)
  },
)
</script>

<template>
  <section
    v-if="node"
    class="aim-card"
    :class="{ folded, bare }"
    :aria-labelledby="bare ? undefined : `${uid}-title`"
    :aria-label="bare ? t('scenePlan.aim') : undefined"
    data-testid="aim-card"
  >
    <header v-if="!bare" class="head">
      <FoldTitle
        :id="`${uid}-title`"
        :title="t('scenePlan.aim')"
        :folded="folded"
        @toggle="folded = !folded"
      />
      <AgentFieldMark :scene="scene" field="synopsis" />
      <span v-if="folded && aim" class="gist">{{ aim }}</span>
    </header>
    <textarea
      v-if="!folded"
      ref="field"
      class="aim"
      rows="1"
      :value="draft"
      :readonly="locked"
      :placeholder="locked ? '' : prompt"
      :aria-labelledby="bare ? undefined : `${uid}-title`"
      :aria-label="bare ? t('scenePlan.aim') : undefined"
      data-testid="plan-aim"
      @input="onAim"
      @keydown="aimKeys"
      @blur="saveAim()"
    />
  </section>
</template>

<style scoped>
.aim-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 24px;
  margin: 0 0 2px;
  padding-left: 8px;
}
.gist {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.aim {
  display: block;
  width: 100%;
  padding: 4px 8px 4px 26px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  resize: none;
  overflow: hidden;
  /* The same type as the beats under it. */
  font: var(--type-ui-body);
  color: var(--ink);
  outline: none;
}
.bare .aim {
  padding-left: 8px;
}
.aim:hover,
.aim:focus {
  background: var(--hover);
}
.aim::placeholder {
  color: var(--ink-faint);
}
</style>
