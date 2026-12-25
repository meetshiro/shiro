<script setup lang="ts">
import { suggestChapterNames } from '@shiro/ai'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiAsk } from '../../composables/useAiAsk'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import AiButton from '../base/AiButton.vue'
import AiChoices from '../base/AiChoices.vue'

// A chapter's page, under its name (docs/ai, "Proposals"): five names from its scenes, in the
// manner of the book's other chapter names. One click renames the chapter, which stops Shiro
// numbering it ("Chapter 3"), as a name the writer types does.
const props = defineProps<{ id: string }>()
const { t } = useI18n()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()
const sceneMenu = useSceneMenu()
const ask = useAiAsk('names')
const names = ref<string[]>([])
const open = ref(false)

async function suggest() {
  const b = shiro.book()
  if (!b) return
  open.value = true
  const got = await ask.run((m, signal) => suggestChapterNames(m, b, props.id, signal))
  if (got) names.value = got
}

const title = computed(() => {
  void workspace.version
  return workspace.vault?.node(props.id)?.title ?? ''
})
const items = computed(() => names.value.map((n) => ({ key: n, title: n })))

async function use(name: string) {
  if (name !== title.value) await sceneMenu.rename(props.id, name)
}

watch(
  () => props.id,
  () => {
    ask.cancel()
    open.value = false
    names.value = []
  },
)
</script>

<template>
  <div class="name-ideas" data-testid="chapter-name-ideas">
    <AiButton
      v-if="!open"
      small
      variant="quiet"
      data-testid="suggest-chapter-names"
      @click="suggest"
    >
      {{ t('ideas.chapter.ask') }}
    </AiButton>
    <AiChoices
      v-else
      :items="items"
      :used="title"
      :busy="ask.busy.value"
      :failed="ask.failed.value"
      :label="t('ideas.chapter.label')"
      :discuss="{
        title: t('ideas.chapter.ask'),
        ask: t('ideas.discussAsks.chapter', { chapter: title }),
      }"
      @use="use"
      @again="suggest"
      @close="open = false"
    />
  </div>
</template>

<style scoped>
.name-ideas {
  margin: 0 0 12px;
}
</style>
