<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { Check, CircleStop } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from '../base/Tooltip.vue'
import { useAnalysisStore } from '../../stores/analysis'
import { useNoticesStore } from '../../stores/notices'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Background reading (docs/analysis 10.4), at the left of Write's footer: a small ensō that turns
// while Shiro reads and fills as a batch of scenes is read. Resting on it opens a card with the
// scenes and a Stop icon in its head, as the synced-field card holds its actions; a click pins it. When Shiro only reads the scene in view and its drawer is
// open, the drawer's own line ("Shiro is reading this scene…") says it, so the footer stays quiet.
const props = defineProps<{
  /** The scene in view. */
  scene: string | null
}>()
const { t } = useI18n()
const analysis = useAnalysisStore()
const notices = useNoticesStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const tip = useTooltip()
const tipShown = computed(() => !!tip.anchor.value)

const s = computed(() => analysis.status)
const busy = computed(() => s.value.total > 0 && (s.value.running > 0 || s.value.waiting > 0))
const online = ref(globalThis.navigator?.onLine !== false)
const setOnline = () => (online.value = globalThis.navigator?.onLine !== false)
globalThis.addEventListener?.('online', setOnline)
globalThis.addEventListener?.('offline', setOnline)
onBeforeUnmount(() => {
  globalThis.removeEventListener?.('online', setOnline)
  globalThis.removeEventListener?.('offline', setOnline)
})
const offline = computed(() => busy.value && !s.value.running && !online.value)
const many = computed(() => s.value.total > 1)
const onlyHere = computed(() => !many.value && s.value.scenes[0]?.scene === props.scene)
const shown = computed(() => busy.value && (offline.value || !onlyHere.value || !ui.scenePage))

const titleOf = (id: string) => workspace.vault?.node(id)?.title || t('write.untitled')
const label = computed(() => {
  if (offline.value) return t('analysis.sign.offline', { n: s.value.total }, s.value.total)
  if (many.value) return t('analysis.sign.many', { n: s.value.total })
  const one = s.value.scenes[0]
  return one ? t('analysis.sign.one', { title: titleOf(one.scene) }) : ''
})

// The ring: turning while one scene is read, filling as a batch is read (a sliver from the start).
const RING = 2 * Math.PI * 5
const share = computed(() => (many.value ? Math.max(0.08, s.value.done / s.value.total) : 0.3))

const LIST = 6
const listed = computed(() => s.value.scenes.slice(0, LIST))
const more = computed(() => Math.max(0, s.value.scenes.length - LIST))

// Opens on hover after a moment, stays while the pointer is on the sign or the card; a click pins it.
const open = ref(false)
const pinned = ref(false)
/** Opened by the pointer: the card does not take the focus from the text. */
let byHover = false
let timer: ReturnType<typeof setTimeout> | undefined
function hover(on: boolean) {
  clearTimeout(timer)
  if (pinned.value) return
  timer = setTimeout(
    () => {
      if (on && !open.value) byHover = true
      open.value = on
    },
    on ? 300 : 200,
  )
}
function click(e: MouseEvent) {
  clearTimeout(timer)
  // A pointer click pins the card without moving the focus; Enter or Space gives it the focus.
  byHover = e.detail > 0
  pinned.value = !pinned.value || !open.value
  open.value = pinned.value
}
function setOpen(v: boolean) {
  open.value = v
  if (!v) pinned.value = false
}
watch(shown, (v) => {
  if (!v) setOpen(false)
})
function onAutoFocus(e: Event) {
  if (byHover) e.preventDefault()
}
onBeforeUnmount(() => clearTimeout(timer))

function stop() {
  analysis.stop()
  setOpen(false)
  notices.say({ text: t('analysis.sign.stopped'), colour: 'indigo', key: 'analysis-stop' })
}
</script>

<template>
  <PopoverRoot v-if="shown" :open="open" @update:open="setOpen">
    <PopoverTrigger
      class="reading-sign"
      :class="{ lit: open, waiting: offline }"
      data-testid="reading-sign"
      :aria-label="label"
      @pointerenter="hover(true)"
      @pointerleave="hover(false)"
      @click.prevent="click($event)"
    >
      <svg
        class="enso"
        :class="{ turning: !many && !offline }"
        viewBox="0 0 14 14"
        aria-hidden="true"
      >
        <circle class="track" cx="7" cy="7" r="5" />
        <circle
          v-if="!offline"
          class="fill"
          cx="7"
          cy="7"
          r="5"
          :stroke-dasharray="RING"
          :stroke-dashoffset="RING * (1 - share)"
          transform="rotate(-90 7 7)"
        />
      </svg>
      <span class="label">{{ label }}</span>
    </PopoverTrigger>
    <span class="sr-only" role="status" aria-live="polite">{{ label }}</span>
    <PopoverPortal>
      <PopoverContent
        class="reading-card"
        side="top"
        align="start"
        :side-offset="6"
        data-testid="reading-card"
        @pointerenter="hover(true)"
        @pointerleave="hover(false)"
        @open-auto-focus="onAutoFocus"
      >
        <div class="head">
          <span class="title">{{ t('analysis.sign.title') }}</span>
          <button
            type="button"
            class="icon"
            data-testid="reading-stop"
            :aria-label="t('analysis.sign.stop')"
            :aria-describedby="tipShown ? tip.id : undefined"
            v-on="tip.on"
            @click="stop"
          >
            <CircleStop :size="15" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <p class="kind">
          {{
            many
              ? t('analysis.sign.count', { done: s.done, total: s.total })
              : t('analysis.sign.why')
          }}
        </p>
        <ul class="scenes">
          <li v-for="x in listed" :key="x.scene" :class="x.state">
            <Check v-if="x.state === 'done'" :size="12" :stroke-width="1.8" aria-hidden="true" />
            <svg v-else class="mini" :class="x.state" viewBox="0 0 14 14" aria-hidden="true">
              <circle cx="7" cy="7" r="5" />
            </svg>
            <span>{{ titleOf(x.scene) }}</span>
          </li>
          <li v-if="more" class="waiting">{{ t('analysis.sign.more', { n: more }) }}</li>
        </ul>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
  <span v-else />
  <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="t('analysis.sign.stop')" />
</template>

<style scoped>
.reading-sign {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  height: 24px;
  padding: 0 8px 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ai);
  font: inherit;
  cursor: pointer;
}
.reading-sign.waiting {
  color: var(--ink-faint);
}
.reading-sign:hover,
.reading-sign.lit {
  background: var(--hover);
}
.reading-sign:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.label {
  overflow: hidden;
  text-overflow: ellipsis;
}
.enso {
  flex: none;
  width: 14px;
  height: 14px;
}
.enso circle {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}
.enso .track {
  opacity: 0.22;
}
.enso .fill {
  transition: stroke-dashoffset 0.6s ease;
}
.enso.turning {
  animation: enso-turn 1.6s linear infinite;
}
@keyframes enso-turn {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .enso.turning {
    animation: none;
  }
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>

<style>
/* The same card as a synced field's (SyncDot.vue): a head with the title and its icon actions. */
.reading-card {
  z-index: 60;
  width: min(280px, calc(100 * var(--vw) - 24px));
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-radius: var(--radius-card);
  background: var(--paper-raised, var(--sheet));
  border: 1px solid var(--line);
  box-shadow: var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
}
.reading-card p {
  margin: 0;
}
.reading-card .head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
}
.reading-card .title {
  flex: 1;
  min-width: 0;
  font: var(--type-ui-body-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reading-card .icon {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-right: -4px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.reading-card .icon:hover {
  background: var(--hover);
  color: var(--ink);
}
.reading-card .icon:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.reading-card .kind {
  margin-top: -6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.reading-card .scenes {
  display: grid;
  gap: 2px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}
.reading-card .scenes li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
  color: var(--ink-muted);
  white-space: nowrap;
  overflow: hidden;
}
.reading-card .scenes li span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.reading-card .scenes li.done {
  color: var(--ink-faint);
}
.reading-card .scenes li.reading {
  color: var(--ink);
}
.reading-card .mini {
  flex: none;
  width: 12px;
  height: 12px;
}
.reading-card .mini circle {
  fill: none;
  stroke: var(--ink-faint);
  stroke-width: 1.6;
  stroke-dasharray: 2 2.2;
}
.reading-card .mini.reading circle {
  stroke: var(--ai);
  stroke-dasharray: 18 40;
  stroke-linecap: round;
}
.reading-card .mini.reading {
  animation: enso-turn-card 1.6s linear infinite;
}
@keyframes enso-turn-card {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .reading-card .mini.reading {
    animation: none;
  }
}
</style>
