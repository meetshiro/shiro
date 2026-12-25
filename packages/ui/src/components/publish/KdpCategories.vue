<script setup lang="ts">
import { suggestCategories, type CategoryIdea } from '@shiro/ai'
import { X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiAsk } from '../../composables/useAiAsk'
import { useAiStore } from '../../stores/ai'
import { usePublishStore } from '../../stores/publish'
import { useShiroStore } from '../../stores/shiro'
import AiButton from '../base/AiButton.vue'
import AiChoices from '../base/AiChoices.vue'

// Publish › Amazon KDP › Categories (docs/publish, "Categories", picked 2026-11-16): KDP lets a
// book sit in three of Amazon's categories, chosen in KDP's own picker. Amazon publishes no list
// of them and changes them often, so Shiro does not keep one: it suggests paths from the book,
// the writer keeps up to three here as a note, and looks each up in KDP.
const MAX = 3
const { t } = useI18n()
const ai = useAiStore()
const pub = usePublishStore()
const shiro = useShiroStore()
const ask = useAiAsk('blurbs')
const ideas = ref<CategoryIdea[]>([])
const open = ref(false)
const copied = ref('')

const kept = computed(() => (pub.info.categories as string[] | undefined) ?? [])
const shows = computed(() => !ai.toolsOff || kept.value.length > 0)

async function suggest() {
  const b = shiro.book()
  if (!b) return
  open.value = true
  const got = await ask.run((m, signal) => suggestCategories(m, b, signal))
  if (got) ideas.value = got
}

const items = computed(() =>
  ideas.value
    .filter((c) => !kept.value.includes(c.path))
    .map((c) => ({ key: c.path, title: c.path, sub: c.why || undefined })),
)

async function keep(path: string) {
  if (kept.value.length >= MAX || kept.value.includes(path)) return
  await pub.saveInfo({ categories: [...kept.value, path] })
}
async function drop(path: string) {
  const next = kept.value.filter((p) => p !== path)
  await pub.saveInfo({ categories: next.length ? next : undefined })
}
async function copy(path: string) {
  await navigator.clipboard?.writeText(path).catch(() => undefined)
  copied.value = path
}
</script>

<template>
  <section v-if="shows" class="shiro-island" data-testid="kdp-categories">
    <h3 class="t-section-title">{{ t('ideas.categories.title') }}</h3>
    <p class="hint">{{ t('ideas.categories.hint') }}</p>
    <ul v-if="kept.length" class="kept">
      <li v-for="p in kept" :key="p" data-testid="kdp-category">
        <span class="path">{{ p }}</span>
        <button type="button" class="link" @click="copy(p)">
          {{ copied === p ? t('publish.blurb.copied') : t('publish.blurb.copy') }}
        </button>
        <button
          type="button"
          class="icon"
          :aria-label="t('ideas.categories.remove', { path: p })"
          :title="t('ideas.categories.remove', { path: p })"
          @click="drop(p)"
        >
          <X :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <AiButton v-if="!open" small data-testid="suggest-categories" @click="suggest">
      {{ t('ideas.categories.ask') }}
    </AiButton>
    <AiChoices
      v-else
      :items="kept.length >= MAX ? [] : items"
      :busy="ask.busy.value"
      :failed="ask.failed.value"
      :label="
        kept.length >= MAX ? t('ideas.categories.full') : t('ideas.categories.label', { n: MAX })
      "
      :use-word="t('ideas.choices.add')"
      :discuss="{ title: t('ideas.categories.ask'), ask: t('ideas.discussAsks.categories') }"
      @use="keep"
      @again="suggest"
      @close="open = false"
    />
  </section>
</template>

<style scoped>
.hint {
  margin: 0 0 10px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.kept {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
}
.kept li {
  display: flex;
  align-items: center;
  gap: 10px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.path {
  flex: 1;
  min-width: 0;
}
.link {
  border: 0;
  background: none;
  padding: 0;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.icon {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.icon:hover,
.link:hover {
  color: var(--ink);
}
</style>
