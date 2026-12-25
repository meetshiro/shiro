<script setup lang="ts">
import { inLang } from '../../i18n/inLang'
import { ACTIONS_DIR, trackersIn, type Entry } from '@shiro/core'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ShiroSelect from '../base/ShiroSelect.vue'
import { useWorld } from '../../composables/useWorld'
import { useAiStore } from '../../stores/ai'
import { usePluginStoryStore } from '../../stores/pluginStory'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'

// A rule of the World (docs/analysis 13.6): Check the book against this rule puts a lore entry in
// World › Checks' World rules, and Counted by links it to the tracker for what can be counted.
const props = defineProps<{ entry: Entry }>()
const { t, locale } = useI18n()
const w = useWorld()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const ai = useAiStore()
const fromPlugins = usePluginStoryStore()

const on = computed(() => props.entry.data.check === true)
const hidden = computed(() => props.entry.include === 'never')
const hasWords = computed(() =>
  ['rule', 'limits', 'costs'].some((k) => {
    const v = props.entry.data[k]
    return v !== undefined && v !== null && (typeof v !== 'string' || !!v.trim())
  }),
)

async function setOn(next: boolean) {
  await w.update(props.entry.id, { check: next ? true : undefined })
  if (!next) await story.forgetRule(props.entry.id)
}

// ---------------------------------------------------------------- the tracker it links to

const files = ref<Record<string, string>>({})
async function load() {
  const fs = workspace.series?.fs ?? workspace.vault?.fs
  const out: Record<string, string> = {}
  if (fs && (await fs.exists(ACTIONS_DIR).catch(() => false)))
    for (const e of await fs.list(ACTIONS_DIR))
      if (e.kind === 'file' && e.name.endsWith('.md') && !/\.(fr|de|es|hi|ja)\.md$/.test(e.name))
        out[e.name] = await fs.read(`${ACTIONS_DIR}/${e.name}`)
  files.value = out
}
onMounted(load)
watch(() => workspace.vault, load)

const trackers = computed(() => {
  const own = trackersIn(files.value)
  const taken = new Set(own.map((x) => x.id))
  const theirs = trackersIn(
    Object.fromEntries(fromPlugins.trackers.map((f) => [f.file, f.text])),
  ).filter((x) => !taken.has(x.id))
  return [...own, ...theirs].map((x) => ({
    id: x.id,
    title: inLang(x, 'title', locale.value) || x.title,
  }))
})
const linked = computed(() => trackers.value.find((x) => x.id === props.entry.data.tracker) ?? null)
const setTracker = (id: string) => w.update(props.entry.id, { tracker: id || undefined })
</script>

<template>
  <section
    v-if="!ai.toolsOff"
    class="rule"
    :aria-label="t('world.rule.title')"
    data-testid="rule-check"
  >
    <h2 class="title">{{ t('world.rule.title') }}</h2>
    <div class="row">
      <span aria-hidden="true">{{ t('world.rule.check') }}</span>
      <button
        type="button"
        class="switch"
        role="switch"
        :aria-checked="on"
        :aria-label="t('world.rule.check')"
        @click="setOn(!on)"
      />
    </div>
    <p v-if="on && hidden" class="hint">{{ t('world.rule.hidden') }}</p>
    <p v-else-if="on && !hasWords" class="hint">{{ t('world.rule.noWords') }}</p>
    <p v-else class="hint">{{ t('world.rule.hint') }}</p>
    <div v-if="trackers.length" class="tracker">
      <span>{{ t('world.rule.countedBy') }}</span>
      <ShiroSelect
        :model-value="linked?.id ?? ''"
        :aria-label="t('world.rule.countedBy')"
        @update:model-value="setTracker(String($event))"
      >
        <option value="">{{ t('world.rule.noTracker') }}</option>
        <option v-for="x in trackers" :key="x.id" :value="x.id">{{ x.title }}</option>
      </ShiroSelect>
      <button v-if="linked" type="button" class="link" @click="w.openTrackers()">
        {{ t('world.rule.openTracker', { name: linked.title }) }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.rule {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 20px 0 0;
}
.title {
  margin: 0;
  font: var(--type-section-title);
  color: var(--ink);
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.tracker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
