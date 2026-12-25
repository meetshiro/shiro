<script setup lang="ts">
import { scenesInPass } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePassesStore } from '../../stores/passes'
import { useWorkspaceStore } from '../../stores/workspace'
import PassControls from './PassControls.vue'
import PassPanel from './PassPanel.vue'
import PassStartList from './PassStartList.vue'
import ScenePass from './ScenePass.vue'

// Passes, narrowed to what the sheet shows. Over the whole project: every pass, its progress and the
// Worklist. Over one scene or a few: the running pass's checklist for the scene the caret is in, its
// controls, and how far each pass has got in those scenes. With no pass running, the list to start one.
const props = defineProps<{
  /** The scenes in view; left out for the whole project. */
  ids?: string[]
  /** The scene the caret is in. */
  scene: string | null
  /** The sheet holds several scenes, so the checklist says which one it is for. */
  several: boolean
}>()
const emit = defineEmits<{ open: [id: string] }>()
const { t } = useI18n()
const passes = usePassesStore()
const workspace = useWorkspaceStore()

const caretTitle = computed(() => {
  void workspace.version
  return props.scene ? (workspace.vault?.node(props.scene)?.title ?? '') : ''
})
/** Each pass in these scenes: its step in one scene, or its progress over several. */
const rows = computed(() => {
  void workspace.version
  const v = workspace.vault
  const ids = props.ids
  if (!v || !ids) return []
  // In one scene, the running pass is the checklist above: this is the others.
  const list =
    ids.length === 1 ? passes.list.filter((p) => p.id !== passes.active?.id) : passes.list
  return list.map((p) => {
    const inPass = scenesInPass(v, p)
      .map((n) => n.id)
      .filter((id) => ids.includes(id))
    if (ids.length === 1) {
      const step = inPass.length ? passes.stepOf(ids[0]!, p.id).step : null
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        state: step ? t(`revise.steps.${step}`) : t('scenePage.notInPass'),
      }
    }
    const done = inPass.filter((id) => {
      const s = passes.stepOf(id, p.id).step
      return s === 'done' || s === 'skip'
    }).length
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      state: t('revise.panel.progress', { done, total: inPass.length }),
    }
  })
})
</script>

<template>
  <div class="scoped-passes" data-testid="scoped-passes">
    <template v-if="passes.active">
      <p v-if="several && scene" class="caret" data-testid="at-caret">
        {{ t('scenePage.atCaret') }}
        <b>{{ caretTitle || t('write.untitled') }}</b>
      </p>
      <ScenePass :scene="scene" @open="(id: string) => emit('open', id)" />
    </template>
    <PassPanel v-if="!ids" />
    <template v-else>
      <PassStartList v-if="!passes.active" />
      <PassControls v-if="passes.active" />
      <ul v-else-if="rows.length" class="rows">
        <li v-for="r in rows" :key="r.id" :data-rv="r.color">
          <i aria-hidden="true" /><span>{{ r.name }}</span
          ><small>{{ r.state }}</small>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.scoped-passes {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.caret {
  margin: 0;
  padding: 0 var(--space-4) var(--space-2);
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.caret b {
  display: block;
  font: var(--type-ui-body-strong);
  letter-spacing: 0;
  text-transform: none;
  color: var(--ink);
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: var(--space-3) var(--space-4);
  list-style: none;
}
.rows li {
  --rv: var(--label-slate);
  display: flex;
  align-items: center;
  gap: 7px;
  font: var(--type-ui-body);
}
.rows i {
  flex: none;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--rv);
}
.rows small {
  margin-left: auto;
  font: inherit;
  color: var(--ink-faint);
}
[data-rv='vermilion'] {
  --rv: var(--label-vermilion);
}
[data-rv='ochre'] {
  --rv: var(--label-ochre);
}
[data-rv='moss'] {
  --rv: var(--label-moss);
}
[data-rv='indigo'] {
  --rv: var(--label-indigo);
}
[data-rv='plum'] {
  --rv: var(--label-plum);
}
</style>
