<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconButton from '../base/IconButton.vue'
import AgentFace from './AgentFace.vue'
import { agentBrand } from './agentBrand'
import AgentMark from '../settings/AgentMark.vue'
import ProviderLogo from '../settings/ProviderLogo.vue'
import { useAgentNewsStore } from '../../stores/agentNews'
import { useAlternativesStore } from '../../stores/alternatives'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

/**
 * What an outside agent made or changed in a scene since the writer last looked (agentNews), as a
 * soft strip under the scene's title, in place of the alternatives chip: who, what, the first line
 * of a take it made, and what to do with it. Use in book, closing it, or moving on to another
 * scene after it showed makes it seen: the outline's dot goes with it.
 */
const props = defineProps<{
  scene: string
  /** The scene's title, said in the strip where the title is not right above it (whole book). */
  titled?: boolean
  canEdit: boolean
  /** Compare works on the scene open alone; elsewhere it opens the scene first. */
  alone: boolean
}>()
const emit = defineEmits<{ say: [text: string] }>()

const { t, n, locale } = useI18n()
const news = useAgentNewsStore()
const alts = useAlternativesStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()

const item = computed(() => news.of(props.scene))
const by = computed(() => item.value?.by || t('alternatives.anAgent'))
const brand = computed(() => agentBrand(by.value))
/** Under the headline: when, and for a take, that it is not in the book and how long it is. */
const meta = computed(() => {
  const a = take.value
  const parts = [ago.value]
  if (a) {
    parts.push(t('agentNews.notInBook'))
    const words = alts.listFor(props.scene).find((x) => x.id === a.id)?.words
    if (words) parts.push(t('count.scene', { n: n(words) }, words))
  }
  return parts.join(' · ')
})
const take = computed(() => item.value?.alts[item.value.alts.length - 1] ?? null)
const title = computed(() => {
  void workspace.version
  return workspace.vault?.node(props.scene)?.title || t('write.untitled')
})
const names = (list: string[]) =>
  new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(list)

const head = computed(() => {
  const i = item.value
  if (!i) return ''
  const where = props.titled ? { scene: title.value } : null
  if (i.alts.length)
    return i.alts.length === 1
      ? t(where ? 'agentNews.takeIn' : 'agentNews.take', {
          by: by.value,
          name: take.value!.name,
          ...where,
        })
      : t(where ? 'agentNews.takesIn' : 'agentNews.takes', {
          by: by.value,
          n: i.alts.length,
          names: names(i.alts.map((a) => a.name)),
          ...where,
        })
  return changeLine(true)
})
/** The text or details an agent changed, as one line. */
function changeLine(first: boolean) {
  const i = item.value
  if (!i || (!i.text && !i.details.length)) return ''
  const words = i.words ? (i.words > 0 ? `+${n(i.words)}` : `−${n(-i.words)}`) : ''
  const details = names(i.details.map((k) => news.detailWords(props.scene, k)))
  const key = i.text
    ? words
      ? 'agentNews.changedWords'
      : 'agentNews.changed'
    : 'agentNews.changedDetails'
  const line = t(key, { by: by.value, words, details, scene: title.value })
  return first || !i.alts.length ? line : t('agentNews.also', { line })
}
const also = computed(() => (item.value?.alts.length ? changeLine(false) : ''))

const ago = computed(() => {
  const i = item.value
  if (!i) return ''
  void tick.value
  const s = Math.round((Date.parse(i.at) - Date.now()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' })
  if (s > -60) return rtf.format(0, 'second')
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute')
  if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
})
const tick = ref(0)
const clock = setInterval(() => tick.value++, 30_000)

// The first line of the newest take, so the writer knows what it tries before opening it.
const peek = ref('')
watch(
  () => [props.scene, take.value?.id] as const,
  async ([scene, id]) => {
    peek.value = ''
    if (!id) return
    const text = await alts.read(scene, id).catch(() => '')
    if (take.value?.id !== id) return
    const line = text
      .split(/\n+/)
      .map((l) =>
        l
          .replace(/^\s*(#+|>|[-*+]|\d+\.)\s+/, '')
          .replace(/[*_`~]|\[\[|\]\]/g, '')
          .trim(),
      )
      .find((l) => l && !/^(---|\*\*\*|#)$/.test(l))
    peek.value = line ? (line.length > 160 ? `${line.slice(0, 160).trimEnd()}…` : line) : ''
  },
  { immediate: true },
)

function seen() {
  news.markSeen(props.scene)
}
// Read beside and Compare open the take and leave the strip where it is: the writer reads it,
// then decides here (Use in book) or closes it. Use in book is also in the pane's header.
function beside() {
  if (!take.value) return
  news.dismissMade(props.scene)
  alts.ask('beside', props.scene, take.value.id)
}
function compare() {
  if (!take.value) return
  news.dismissMade(props.scene)
  if (props.alone) alts.ask('compare', props.scene, take.value.id)
  else news.request('compare', props.scene, take.value.id)
}
async function use() {
  const a = take.value
  if (!a) return
  try {
    const used = await alts.use(props.scene, a.id)
    if (used)
      emit('say', t('alternatives.used', { name: a.name, words: used.words, was: used.was }))
  } catch {
    emit('say', t('alternatives.failed'))
  }
  seen()
}
/** Opens the drawer where the changed details are: Notes for the plan (beats, aim, tips), else the
 * details. Each stays news, washed in the drawer, until it has shown there a few seconds. */
const NOTES = new Set(['beats', 'synopsis', 'tips'])
function show() {
  const keys = item.value?.details ?? []
  if (keys.length && keys.every((k) => NOTES.has(k))) ui.openSection('notes')
  else {
    ui.scenePage = true
    ui.sceneSection = null
  }
}
function versions() {
  ui.openHistory(props.scene)
  seen()
}

// Seen once it showed a moment and the writer moved on to another scene.
let shownAt = Date.now()
const SHOWN_MS = 1500
watch(
  () => props.scene,
  (_now, before) => {
    if (before && Date.now() - shownAt >= SHOWN_MS) news.markSeen(before)
    shownAt = Date.now()
  },
)
onBeforeUnmount(() => {
  clearInterval(clock)
  if (item.value && Date.now() - shownAt >= SHOWN_MS) news.markSeen(props.scene)
})
</script>

<template>
  <section
    v-if="item"
    class="agent-news"
    :data-agent="brand.tone"
    role="status"
    :aria-label="head"
    data-testid="agent-news"
  >
    <span class="watermark" aria-hidden="true">
      <ProviderLogo v-if="brand.mark === 'openai'" id="openai" :size="120" />
      <AgentMark v-else-if="brand.mark" :tool="brand.mark" :size="120" />
    </span>
    <AgentFace :name="by" :size="32" />
    <div class="body">
      <div class="top">
        <div class="titles">
          <p class="head">{{ head }}</p>
          <p class="meta">{{ meta }}</p>
        </div>
        <IconButton
          class="close"
          :label="t('states.dismiss')"
          :size="28"
          data-testid="agent-news-close"
          @click="seen"
        >
          <X :size="16" :stroke-width="1.8" aria-hidden="true" />
        </IconButton>
      </div>
      <blockquote v-if="take && peek" class="peek" :lang="workspace.vault?.project.language">
        {{ t('agentNews.peek', { text: peek }) }}
      </blockquote>
      <p v-if="also" class="also">{{ also }}</p>
      <div class="acts">
        <template v-if="take">
          <button
            type="button"
            class="shiro-button small primary"
            data-testid="agent-news-beside"
            @click="beside"
          >
            {{ t('agentNews.readBeside') }}
          </button>
          <button
            type="button"
            class="shiro-button small"
            data-testid="agent-news-compare"
            @click="compare"
          >
            {{ t('alternatives.compare') }}
          </button>
          <button
            v-if="canEdit"
            type="button"
            class="shiro-button small"
            data-testid="agent-news-use"
            @click="use"
          >
            {{ t('alternatives.use') }}
          </button>
        </template>
        <button
          v-if="item.details.length"
          type="button"
          class="shiro-button small"
          :class="{ primary: !take && !item.text }"
          data-testid="agent-news-show"
          @click="show"
        >
          {{ t('agentNews.show') }}
        </button>
        <button
          v-if="item.text || item.details.length"
          type="button"
          class="shiro-button small"
          :class="{ primary: !take && !!item.text }"
          data-testid="agent-news-versions"
          @click="versions"
        >
          {{ t('agentNews.seeChanges') }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* A card in the agent's colour: a soft wash of it, its mark large and faint in the corner, its
   face beside the words. The buttons are the app's own, lifted off the wash. */
.agent-news {
  position: relative;
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  gap: 12px;
  margin: 0 0 20px;
  padding: 14px 10px 14px 14px;
  overflow: hidden;
  border-radius: var(--radius-card);
  background:
    radial-gradient(
      120% 140% at 100% 100%,
      color-mix(in srgb, var(--agent) 14%, transparent),
      transparent 60%
    ),
    color-mix(in srgb, var(--agent) 6%, var(--sheet));
  color: var(--ink);
  font: var(--type-ui-body);
  animation: agent-news-in var(--dur-enter, 220ms) var(--ease) both;
}
@keyframes agent-news-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
.watermark {
  position: absolute;
  right: -18px;
  bottom: -34px;
  color: var(--agent);
  opacity: 0.08;
  pointer-events: none;
}
.body {
  position: relative;
  display: grid;
  gap: 10px;
  min-width: 0;
}
.top {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.titles {
  display: grid;
  gap: 2px;
  flex: 1;
  min-width: 0;
  padding-top: 1px;
}
.head {
  margin: 0;
  font: var(--type-ui-body-strong);
}
.meta {
  margin: 0;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.close {
  margin: -4px 0 0;
}
.peek {
  margin: 0;
  padding-right: 24px;
  color: var(--ink);
  font-family: var(--font-serif);
  font-size: 17px;
  font-style: italic;
  line-height: 1.45;
}
.also {
  margin: 0;
  color: var(--ink-muted);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 2px;
}
.acts .shiro-button:not(.primary) {
  background: var(--lift);
  box-shadow: 0 0 0 1px var(--edge);
}
.acts .shiro-button:not(.primary):hover {
  background: var(--hover);
}
@media (prefers-reduced-motion: reduce) {
  .agent-news {
    animation: none;
  }
}
</style>
