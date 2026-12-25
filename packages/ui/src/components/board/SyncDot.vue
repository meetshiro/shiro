<script setup lang="ts">
import { ArrowUpLeft, RefreshCw, Undo2, Unlink, type LucideIcon } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from '../base/Tooltip.vue'

// The mark beside a scene field that Shiro fills from the text (docs/analysis 6.4). A filled dot:
// Shiro keeps the field in sync, and it breathes while Shiro reads the scene. A faint hollow dot
// (full when the row is pointed at): the writer set the field, and Shiro could keep it in sync instead.
// Resting on the dot opens a small card: the field's name with its actions as icons (Read again,
// Undo, Stop syncing), the passage the value was read from, and when. It stays while the pointer
// is in it; a click on the dot pins it until a click elsewhere.
const props = defineProps<{
  /** `synced`: Shiro keeps it in sync; `own`: the writer set it, Shiro could. */
  state: 'synced' | 'own'
  /** The field's name. */
  name: string
  /** Shiro is reading the scene for this field now. */
  busy?: boolean
  readOnly?: boolean
  /** Background reading can run: Read again and Let Shiro keep it in sync work. */
  canRead?: boolean
  /** Where the value was read: the reading's quote, or null when it has none. */
  quote?: string | null
  /** Filled before Shiro kept its sources. */
  noSource?: boolean
  /** When Shiro last wrote it. */
  when?: string | null
  /** On a field the writer set: what Shiro reads there, when it differs. */
  proposal?: string | null
}>()
const emit = defineEmits<{
  undo: []
  stop: []
  resync: []
  refresh: []
  useProposal: []
  passage: [quote: string]
}>()
const { t } = useI18n()
const ago = useRelativeTime()
const tip = useTooltip()

// ---------------------------------------------------------------- open on hover, pinned on click

const open = ref(false)
/** Opened by a click (or the keyboard): it stays until a click elsewhere. */
const pinned = ref(false)
const OPEN_MS = 350
const CLOSE_MS = 200
let timer: ReturnType<typeof setTimeout> | undefined
function hoverIn(e: PointerEvent) {
  if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
  clearTimeout(timer)
  if (!open.value) timer = setTimeout(() => (open.value = true), OPEN_MS)
}
function hoverOut() {
  clearTimeout(timer)
  if (!pinned.value) timer = setTimeout(() => (open.value = false), CLOSE_MS)
}
function keepOpen() {
  clearTimeout(timer)
}
function onOpen(v: boolean) {
  // A click on the dot pins the card, whether hovering had opened it or not.
  open.value = v
  pinned.value = v
  clearTimeout(timer)
}
function pin(e: MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
  clearTimeout(timer)
  if (open.value && pinned.value) return onOpen(false)
  open.value = true
  pinned.value = true
}
/** Hovering never takes the focus from the text; a pinned card does, for the keyboard. */
function onAutoFocus(e: Event) {
  if (!pinned.value) e.preventDefault()
}
onBeforeUnmount(() => clearTimeout(timer))

// ---------------------------------------------------------------- the card

const kind = computed(() =>
  props.state === 'synced' ? t('scene.sync.synced') : t('scene.sync.own'),
)
interface Act {
  id: 'refresh' | 'undo' | 'stop' | 'resync' | 'useProposal'
  label: string
  icon: LucideIcon
  disabled?: boolean
}
const acts = computed<Act[]>(() => {
  if (props.readOnly) return []
  if (props.state === 'synced')
    return [
      ...(props.canRead
        ? [
            {
              id: 'refresh',
              label: t('scene.sync.refresh'),
              icon: RefreshCw,
              disabled: props.busy,
            } as Act,
          ]
        : []),
      { id: 'undo', label: t('scene.sync.undo'), icon: Undo2 },
      { id: 'stop', label: t('scene.sync.stop'), icon: Unlink },
    ]
  return [
    ...(props.proposal
      ? [{ id: 'useProposal', label: t('scene.sync.useThis'), icon: ArrowUpLeft } as Act]
      : []),
    ...(props.canRead
      ? [
          {
            id: 'resync',
            label: t('scene.sync.resync'),
            icon: RefreshCw,
            disabled: props.busy,
          } as Act,
        ]
      : []),
  ]
})
const tipLabel = computed(
  () => acts.value.find((a) => a.id === tip.anchor.value?.dataset.act)?.label ?? '',
)
function act(id: Act['id']) {
  tip.dismiss()
  // Read again keeps the card, so the dot can be seen breathing in it.
  if (id !== 'refresh') onOpen(false)
  if (id === 'undo') emit('undo')
  else if (id === 'stop') emit('stop')
  else if (id === 'resync') emit('resync')
  else if (id === 'refresh') emit('refresh')
  else emit('useProposal')
}
function show(q: string) {
  onOpen(false)
  emit('passage', q)
}
</script>

<template>
  <span class="sync" :class="[state, { busy, proposing: !!proposal, open }]" data-testid="sync">
    <PopoverRoot :open="open" @update:open="onOpen">
      <PopoverTrigger
        class="dot-hit"
        :aria-label="`${name}: ${kind}`"
        data-testid="sync-dot"
        :data-state-sync="state"
        @click="pin"
        @pointerenter="hoverIn"
        @pointerleave="hoverOut"
      >
        <span class="dot" :class="{ breath: busy }" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          class="sync-card"
          side="bottom"
          align="start"
          :side-offset="6"
          :collision-padding="12"
          data-testid="sync-card"
          @open-auto-focus="onAutoFocus"
          @pointerenter="keepOpen"
          @pointerleave="hoverOut"
        >
          <div class="head">
            <span class="dot" :class="[state, { breath: busy }]" aria-hidden="true" />
            <span class="title">{{ name }}</span>
            <span v-if="acts.length" class="icons">
              <button
                v-for="a in acts"
                :key="a.id"
                type="button"
                class="icon"
                :data-act="a.id"
                :data-testid="`sync-${a.id === 'useProposal' ? 'use-proposal' : a.id}`"
                :aria-label="a.label"
                :aria-describedby="tip.anchor.value?.dataset.act === a.id ? tip.id : undefined"
                :disabled="a.disabled"
                v-on="tip.on"
                @click="act(a.id)"
              >
                <component :is="a.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </span>
          </div>
          <p class="kind">{{ kind }}</p>
          <template v-if="state === 'synced'">
            <p v-if="noSource" class="kind">{{ t('scene.sync.noSource') }}</p>
            <button
              v-else-if="quote"
              type="button"
              class="quote"
              :title="t('scene.sync.showInText')"
              data-testid="sync-quote"
              @click="show(quote)"
            >
              <q>{{ quote }}</q>
            </button>
            <p v-if="when" class="when">{{ t('scene.sync.updated', { when: ago(when) }) }}</p>
          </template>
          <p v-else-if="proposal" class="proposal" data-testid="sync-proposal">
            {{ t('scene.sync.reads', { value: proposal }) }}
          </p>
          <p v-else class="kind">{{ t('scene.sync.ownWhy') }}</p>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="tipLabel" />
  </span>
</template>

<style scoped>
.sync {
  display: inline-flex;
  align-items: center;
  flex: none;
  vertical-align: middle;
}
/* The writer's own field takes no room: its hollow dot shows over the space after the name. */
.sync.own .dot-hit {
  margin-right: -16px;
}
.dot-hit {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: none;
  cursor: pointer;
}
.dot-hit:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.dot {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--ai);
}
/* The writer's own field: a faint hollow dot, always there, full when the row is pointed at. */
.own .dot-hit .dot {
  background: transparent;
  box-shadow: inset 0 0 0 1.3px var(--ai);
}
.own:not(.open):not(.proposing) .dot-hit {
  opacity: 0.4;
  transition: opacity 120ms var(--ease);
}
.sync-host:hover .own .dot-hit,
.sync-host:focus-within .own .dot-hit {
  opacity: 1;
}
/* Shiro reads it differently: the hollow dot fills in faintly, and stays. */
.own.proposing .dot-hit .dot {
  background: color-mix(in srgb, var(--ai) 35%, transparent);
}
.dot.breath {
  animation: sync-breath 1s ease-in-out infinite;
}
@keyframes sync-breath {
  0%,
  100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.7);
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dot.breath {
    animation: none;
  }
}
</style>

<style>
.sync-card {
  z-index: 60;
  width: min(280px, calc(100 * var(--vw) - 24px));
  padding: 10px 12px 10px;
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
.sync-card p {
  margin: 0;
}
.sync-card .head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
}
.sync-card .head .dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--ai);
}
.sync-card .head .dot.breath {
  animation: sync-card-breath 1s ease-in-out infinite;
}
@keyframes sync-card-breath {
  50% {
    transform: scale(1.7);
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sync-card .head .dot.breath {
    animation: none;
  }
}
.sync-card .head .dot.own {
  background: transparent;
  box-shadow: inset 0 0 0 1.3px var(--ai);
}
.sync-card .title {
  flex: 1;
  min-width: 0;
  font: var(--type-ui-body-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sync-card .icons {
  display: flex;
  gap: 2px;
  margin-right: -4px;
}
.sync-card .icon {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.sync-card .icon:hover {
  background: var(--hover);
  color: var(--ink);
}
.sync-card .icon:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.sync-card .icon:disabled {
  opacity: 0.45;
  cursor: default;
}
.sync-card .icon:disabled:hover {
  background: none;
}
.sync-card .kind {
  margin-top: -6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The passage the value was read from: a click shows it in the text. */
.sync-card .quote {
  margin: 2px 0 0;
  padding: 2px 0 2px 10px;
  border: 0;
  border-left: 2px solid var(--ai);
  border-radius: 0;
  background: none;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.sync-card .quote q {
  font: var(--type-synopsis);
}
.sync-card .quote:hover q {
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}
.sync-card .quote:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.sync-card .when {
  align-self: flex-end;
  font: var(--type-ui-meta);
  font-style: italic;
  color: var(--ink-faint);
}
.sync-card .proposal {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--ai-soft);
}
</style>
