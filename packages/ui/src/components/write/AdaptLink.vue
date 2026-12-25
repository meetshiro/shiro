<script setup lang="ts">
import { Clapperboard, BookOpen } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAdaptStore } from '../../stores/adapt'
import { useWorkspaceStore } from '../../stores/workspace'

// The link between a novel's scene and its script (docs/script, "Adapt"), under the scene's card:
// in the novel, the script scenes made from it; in the script, the scene it came from, marked when
// its prose has changed since.
const props = defineProps<{ sceneId: string }>()
const { t } = useI18n()
const adapt = useAdaptStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const scripts = computed(() => (adapt.link ? (adapt.scripted.get(props.sceneId) ?? []) : []))
const from = computed(() => (adapt.source ? adapt.sourceOf(props.sceneId) : null))

async function go(scene: string) {
  const pid = adapt.other?.project.id
  if (!pid) return
  const id = await workspace.findProject(pid)
  if (id)
    await router.push({ name: 'lens', params: { projectId: id, lens: 'write' }, query: { scene } })
}
</script>

<template>
  <div v-if="scripts.length" class="adapt-link" data-testid="adapt-link">
    <Clapperboard :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span>{{ t('adapt.inScript') }}</span>
    <button v-for="s in scripts" :key="s.id" type="button" class="go" @click="go(s.id)">
      {{ s.title }} ›
    </button>
  </div>
  <div v-else-if="from" class="adapt-link" data-testid="adapt-link">
    <BookOpen :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span>{{ t('adapt.fromScene') }}</span>
    <button type="button" class="go" @click="go(from.node.id)">{{ from.node.title }} ›</button>
    <span v-if="from.changed" class="changed" data-testid="adapt-changed">{{
      t('adapt.changed')
    }}</span>
  </div>
</template>

<style scoped>
.adapt-link {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  margin-top: 12px;
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
.go {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  cursor: pointer;
}
.go:hover {
  text-decoration: underline;
}
.changed {
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--warning) 14%, transparent);
  color: var(--warning);
}
</style>
