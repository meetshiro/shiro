<script setup lang="ts">
import { findRelationships, type RelationIdea } from '@shiro/ai'
import { addRelation, knowsLabel } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiAsk } from '../../composables/useAiAsk'
import { useShiroStore } from '../../stores/shiro'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'
import AiButton from '../base/AiButton.vue'
import AiChoices from '../base/AiChoices.vue'

// Find relationships, on the relationship map (docs/ai, "Proposals"): Shiro reads the book and
// lists who is related to whom that World does not have yet, each with the words that show it.
// Add writes one relation, as the map's own form does; a label Shiro's vocabulary does not know
// is kept with its type, so the tree reads it.
const { t } = useI18n()
const shiro = useShiroStore()
const story = useStoryStore()
const workspace = useWorkspaceStore()
const ask = useAiAsk('relationships')
const ideas = ref<(RelationIdea & { key: string })[]>([])
const open = ref(false)

async function find() {
  const b = shiro.book()
  if (!b) return
  open.value = true
  const got = await ask.run((m, signal) => findRelationships(m, b, signal))
  if (got) ideas.value = got.map((r) => ({ ...r, key: `${r.from}|${r.to}|${r.label}` }))
}

const items = computed(() =>
  ideas.value.map((r) => ({
    key: r.key,
    title: t('ideas.relations.line', { from: r.from, label: r.label, to: r.to }),
    sub: r.quote ? `“${r.quote}”` : undefined,
  })),
)

async function add(key: string) {
  const w = workspace.world
  const r = ideas.value.find((x) => x.key === key)
  if (!w || !r) return
  const from = w.find(r.from)
  const to = w.find(r.to)
  if (!from || !to) return
  if (!knowsLabel(story.relationVocab, r.label))
    await story.saveLabel({ label: r.label, type: r.type })
  await addRelation(w, from, to, r.label)
  workspace.touchWorld()
  ideas.value = ideas.value.filter((x) => x.key !== key)
}
</script>

<template>
  <AiButton v-if="!open" data-testid="find-relationships" @click="find">
    {{ t('ideas.relations.ask') }}
  </AiButton>
  <!-- The list goes under the map's header, full width, where the map makes room for it. -->
  <Teleport v-else defer to="#relation-ideas">
    <AiChoices
      data-testid="relation-ideas"
      :items="items"
      :busy="ask.busy.value"
      :failed="ask.failed.value"
      :label="t('ideas.relations.label')"
      :use-word="t('ideas.choices.add')"
      :discuss="{ title: t('ideas.relations.ask'), ask: t('ideas.discussAsks.relations') }"
      @use="add"
      @again="find"
      @close="open = false"
    />
  </Teleport>
</template>
