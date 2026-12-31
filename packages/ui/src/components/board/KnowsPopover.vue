<script setup lang="ts">
import { ArrowUpRight } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { Known } from '../../composables/useSceneKnowledge'
import { useWorkspaceStore } from '../../stores/workspace'

// A person's name in a scene's details, which opens what they know as of this scene and where they
// learned it, and leads to their entry. The knowledge stays out of the row until asked for, so a
// scene with a full cast still reads as a short list of names.
const props = defineProps<{
  name: string
  person: { id: string; name: string; knows: Known[] }
  stance: (s: string) => string
}>()
const { t } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
const open = ref(false)
const learnedHere = computed(() => props.person.knows.filter((k) => k.here).length)

function openEntry() {
  open.value = false
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'world' },
    query: { entry: props.person.id },
  })
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger
      class="knows-trigger tap"
      :class="{ fresh: learnedHere > 0 }"
      :aria-label="t('here.knowsTitle', { name })"
      data-testid="knows-trigger"
    >
      {{ name }}
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="knows-card shiro-popover"
        side="bottom"
        align="start"
        :side-offset="6"
        :collision-padding="12"
        data-testid="knows-card"
      >
        <p class="head">{{ t('here.card', { name: person.name }) }}</p>
        <p v-if="!person.knows.length" class="none">{{ t('here.knowsNothing') }}</p>
        <ul v-else class="list">
          <li v-for="k in person.knows" :key="k.label + k.from" :class="{ found: k.found }">
            <span class="what">{{ k.label }}</span>
            <span v-if="stance(k.stance)" class="meta">{{ stance(k.stance) }}</span>
            <span class="meta">{{
              k.here ? t('here.learnedHere') : k.from ? t('here.learnedIn', { scene: k.from }) : ''
            }}</span>
          </li>
        </ul>
        <button type="button" class="go" @click="openEntry">
          {{ t('here.openEntry', { name: person.name }) }}
          <ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.knows-trigger {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-decoration: underline dotted;
  text-decoration-color: var(--ink-faint);
  text-underline-offset: 3px;
}
.knows-trigger:hover,
.knows-trigger[data-state='open'] {
  text-decoration-style: solid;
  text-decoration-color: var(--ink-muted);
}
.knows-trigger:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: 3px;
}
</style>

<style>
.knows-card {
  z-index: 60;
  width: min(300px, calc(100 * var(--vw) - 24px));
  padding: 12px 14px;
  border-radius: var(--radius-card);
  background: var(--paper-raised, var(--sheet));
  border: 1px solid var(--line);
  box-shadow: var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
}
.knows-card .head {
  margin: 0 0 8px;
  font: var(--type-ui-body-strong);
}
.knows-card .none {
  margin: 0;
  color: var(--ink-muted);
}
.knows-card .list {
  margin: 0;
  padding: 0 0 0 10px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-left: 2px solid var(--line);
}
.knows-card li {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 6px;
  align-items: baseline;
}
.knows-card .found .what {
  font-style: italic;
}
.knows-card .meta {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.knows-card .go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-meta);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
</style>
