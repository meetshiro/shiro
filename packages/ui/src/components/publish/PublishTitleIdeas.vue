<script setup lang="ts">
import { suggestTitles, type TitleIdea } from '@shiro/ai'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiAsk } from '../../composables/useAiAsk'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import { useShiroStore } from '../../stores/shiro'
import AiButton from '../base/AiButton.vue'
import AiChoices from '../base/AiChoices.vue'

// Publish › Details, under the title page (docs/ai, "Proposals"): Shiro suggests titles with
// subtitles from the book up to its midpoint. One click puts a title and its subtitle on the
// title page; Undo is the history's.
const { t } = useI18n()
const pub = usePublishStore()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()
const ask = useAiAsk('names')
const ideas = ref<TitleIdea[]>([])
const open = ref(false)

async function suggest() {
  const b = shiro.book()
  if (!b) return
  open.value = true
  const got = await ask.run((m, signal) => suggestTitles(m, b, signal))
  if (got) ideas.value = got
}

const items = computed(() =>
  ideas.value.map((i) => ({ key: i.title, title: i.title, sub: i.subtitle || undefined })),
)
const used = computed(() => {
  void pub.version
  const title = workspace.vault?.project.title ?? ''
  const hit = ideas.value.find(
    (i) => i.title === title && (i.subtitle || undefined) === (pub.info.subtitle || undefined),
  )
  return hit?.title ?? null
})

async function use(key: string) {
  const i = ideas.value.find((x) => x.title === key)
  if (!i) return
  await pub.saveProject({ title: i.title })
  await pub.saveInfo({ subtitle: i.subtitle || undefined })
}
</script>

<template>
  <div class="title-ideas" data-testid="title-ideas">
    <AiButton v-if="!open" small data-testid="suggest-titles" @click="suggest">
      {{ t('ideas.titles.ask') }}
    </AiButton>
    <AiChoices
      v-else
      :items="items"
      :used="used"
      :busy="ask.busy.value"
      :failed="ask.failed.value"
      :label="t('ideas.titles.label')"
      :discuss="{ title: t('ideas.titles.ask'), ask: t('ideas.discussAsks.titles') }"
      @use="use"
      @again="suggest"
      @close="open = false"
    />
  </div>
</template>

<style scoped>
.title-ideas {
  margin: 4px 0 8px;
}
</style>
