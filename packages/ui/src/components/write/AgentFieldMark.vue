<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useAgentNewsStore } from '../../stores/agentNews'
import AgentFace from './AgentFace.vue'
import { agentBrand } from './agentBrand'

// The mark beside a scene detail an outside agent changed and the writer has not looked at yet:
// the agent's face, small, by the label. Resting on it (or a click, for touch and the keyboard)
// opens a card: who changed it, when, and what it held before. No Undo: History has it.
// Nothing shows when the detail has no news, so it can sit by any label.
// The detail is seen once its mark has been on screen a few seconds: the mark and the wash go,
// here and wherever else the change was said (the Board's card, the line under the title).
const props = defineProps<{
  scene?: string | null
  /** A Notebook page's field instead of a scene's (World, Research): the page's id. */
  entry?: string | null
  field: string
  /** How long the mark shows before the detail is seen (ms): longer where there is more to read. */
  seenAfter?: number
  /** The mark shows but not what changed (its card is folded): it is not seen meanwhile. */
  hold?: boolean
}>()
const { t } = useI18n()
const ago = useRelativeTime()
const news = useAgentNewsStore()

const it = computed(() =>
  !props.field
    ? null
    : props.entry
      ? news.entryFieldNews(props.entry, props.field)
      : props.scene
        ? news.fieldNews(props.scene, props.field)
        : null,
)
const tone = computed(() => (it.value ? agentBrand(it.value.by).tone : undefined))

/** The old value in words: lists one per line, at most 8 lines and 400 characters. */
const before = computed<string | null>(() => {
  const v = it.value?.from
  return textOf(v)
})
function textOf(v: unknown): string | null {
  if (v === undefined || v === null) return null
  let s: string
  if (Array.isArray(v))
    s = v
      .map((x) => (typeof x === 'string' ? x : x == null ? '' : safe(x)))
      .filter((x) => x.trim())
      .slice(0, 8)
      .map((x) => `· ${x}`)
      .join('\n')
  else if (typeof v === 'string') s = v
  else s = safe(v)
  s = s.trim()
  if (!s) return null
  return s.length > 400 ? `${s.slice(0, 399)}…` : s
}
function safe(v: unknown): string {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  try {
    return JSON.stringify(v) ?? ''
  } catch {
    return ''
  }
}

const open = ref(false)
const pinned = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
function hoverIn(e: PointerEvent) {
  if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
  clearTimeout(timer)
  if (!open.value) timer = setTimeout(() => (open.value = true), 300)
}
function hoverOut() {
  clearTimeout(timer)
  if (!pinned.value) timer = setTimeout(() => (open.value = false), 200)
}
function keepOpen() {
  clearTimeout(timer)
}
function onOpen(v: boolean) {
  open.value = v
  pinned.value = v
  clearTimeout(timer)
}
function pin(e: MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
  clearTimeout(timer)
  onOpen(!(open.value && pinned.value))
}
function onAutoFocus(e: Event) {
  if (!pinned.value) e.preventDefault()
}

// Seen: the mark was on screen, in a window the writer can see, for a few seconds running. A card
// open on it holds it (the writer is reading what was there before), and a newer change of the
// same detail starts the count again.
const SEEN_MS = 4000
const wrap = ref<HTMLElement | null>(null)
const onScreen = ref(false)
let seenTimer: ReturnType<typeof setTimeout> | undefined
let watcher: IntersectionObserver | null = null
watch(wrap, (el) => {
  watcher?.disconnect()
  watcher = null
  onScreen.value = false
  if (!el) return
  // Where the browser cannot say what is on screen, a mark that is drawn counts as shown.
  if (typeof IntersectionObserver === 'undefined') {
    onScreen.value = true
    return
  }
  watcher = new IntersectionObserver((list) => {
    onScreen.value = !!list[list.length - 1]?.isIntersecting
  })
  watcher.observe(el)
})
const shown = ref(typeof document === 'undefined' || !document.hidden)
const onVisibility = () => (shown.value = !document.hidden)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
watch(
  () =>
    it.value && onScreen.value && shown.value && !open.value && !props.hold
      ? `${props.entry ?? props.scene}:${props.field}:${it.value.at}`
      : '',
  (key) => {
    clearTimeout(seenTimer)
    if (!key) return
    const entry = props.entry
    const scene = props.scene
    const field = props.field
    seenTimer = setTimeout(
      () =>
        entry
          ? news.markEntryFieldsSeen(entry, [field])
          : scene && news.markFieldsSeen(scene, [field]),
      props.seenAfter ?? SEEN_MS,
    )
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(seenTimer)
  watcher?.disconnect()
  if (typeof document !== 'undefined')
    document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <span v-if="it" ref="wrap" class="afm-wrap"
    ><PopoverRoot :open="open" @update:open="onOpen">
      <PopoverTrigger
        class="afm"
        :data-agent="tone"
        :aria-label="t('agentNews.field.changed', { by: it.by })"
        data-testid="agent-field-mark"
        @click="pin"
        @pointerenter="hoverIn"
        @pointerleave="hoverOut"
      >
        <AgentFace :name="it.by" :size="15" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          class="sync-card afm-card"
          side="bottom"
          align="start"
          :side-offset="6"
          :collision-padding="12"
          data-testid="agent-field-card"
          @open-auto-focus="onAutoFocus"
          @pointerenter="keepOpen"
          @pointerleave="hoverOut"
        >
          <div class="head">
            <AgentFace :name="it.by" :size="20" />
            <span class="title">{{ t('agentNews.field.changed', { by: it.by }) }}</span>
            <span class="when">{{ ago(it.at) }}</span>
          </div>
          <p class="label">{{ t('agentNews.field.before') }}</p>
          <q v-if="before" class="old">{{ before }}</q>
          <p v-else class="empty">{{ t('agentNews.field.empty') }}</p>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot></span
  >
</template>

<style scoped>
.afm-wrap {
  display: inline-flex;
  flex: none;
  align-items: center;
}
.afm {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 18px;
  height: 18px;
  margin: 0 2px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: none;
  cursor: pointer;
  vertical-align: middle;
}
.afm:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>

<style>
.afm-card .head .title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.afm-card .head .when,
.afm-card .label,
.afm-card .empty {
  color: var(--ink-muted);
  font: var(--type-ui-label);
}
.afm-card .old {
  display: block;
  max-height: 160px;
  overflow: auto;
  padding-left: 10px;
  border-left: 2px solid var(--line);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  quotes: none;
}
</style>
