<script setup lang="ts">
import { CloudOff, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { changedCounts } from '../../cloud/offline'
import { agoLabel, useOfflineStore } from '../../stores/offline'
import { useBackend } from '../../backend/types'

/**
 * The sync dot (iPhone, a cloud book): filled once Shiro Cloud has everything written here,
 * hollow while changes wait, crossed by a cloud offline. A tap opens a short sheet: when this
 * device last reached Shiro Cloud, what waits to go and since when, and that it sends by itself.
 * The record survives a restart (Cloud's device books), so the sheet never pretends.
 */
const props = defineProps<{ projectId: string }>()
const { t, n, locale } = useI18n()
const offline = useOfflineStore()
const backend = useBackend()
const open = ref(false)

const book = computed(() => offline.book(props.projectId))
/** Changes in this session not acknowledged yet, as the connection counts them. */
const live = computed(() => {
  const s = backend.cloud?.state.sync
  return s?.id === props.projectId ? s.waiting : 0
})
const waiting = computed(() => !!book.value?.waiting || live.value > 0)
const state = computed(() => (!offline.online ? 'offline' : waiting.value ? 'waiting' : 'sent'))
const counts = computed(() => changedCounts(book.value?.changed))

// Ticks the "12 min ago" lines while the sheet is up.
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | undefined
watch(open, (o) => {
  clearInterval(tick)
  if (o) {
    now.value = Date.now()
    tick = setInterval(() => (now.value = Date.now()), 30_000)
  }
})
const ago = (at: number) => agoLabel(at, locale.value, t('offline.sync.justNow'), now.value)

const status = computed(() =>
  state.value === 'offline'
    ? t(offline.reach === 'away' ? 'offline.sync.away' : 'offline.sync.offline')
    : state.value === 'waiting'
      ? t('offline.sync.sending')
      : t('offline.sync.upToDate'),
)
const label = computed(() =>
  t(state.value === 'sent' ? 'offline.sync.labelSent' : 'offline.sync.labelWaiting'),
)

const retrying = ref(false)
async function retry() {
  retrying.value = true
  try {
    await offline.retry()
  } finally {
    retrying.value = false
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    e.stopPropagation()
    open.value = false
  }
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  clearInterval(tick)
})
</script>

<template>
  <button
    type="button"
    class="sync-dot"
    :class="state"
    :aria-label="label"
    :aria-expanded="open"
    data-testid="sync-dot"
    :data-state="state"
    @click="open = !open"
  >
    <CloudOff v-if="state === 'offline'" :size="15" :stroke-width="1.8" aria-hidden="true" />
    <span v-else class="dot" aria-hidden="true" />
  </button>
  <Teleport v-if="open" to="body">
    <div class="sync-scrim" @click="open = false" />
    <div
      class="sync-sheet"
      role="dialog"
      :aria-label="t('offline.sync.title')"
      data-testid="sync-sheet"
    >
      <div class="head">
        <span class="title">{{ status }}</span>
        <button type="button" class="close" :aria-label="t('inspect.close')" @click="open = false">
          <X :size="18" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <dl>
        <div class="row">
          <dt>{{ t('offline.sync.lastSent') }}</dt>
          <dd data-testid="sync-last-sent">
            {{ book?.sent ? ago(book.sent) : t('offline.sync.notYet') }}
          </dd>
        </div>
        <div class="row">
          <dt>{{ t('offline.sync.waitingTitle') }}</dt>
          <dd data-testid="sync-waiting">
            <template v-if="!waiting">{{ t('offline.sync.nothing') }}</template>
            <template v-else>
              <span v-if="counts.scenes">{{
                t('offline.sync.scenes', { n: n(counts.scenes, 'count') }, counts.scenes)
              }}</span>
              <span v-if="counts.other">{{
                t('offline.sync.other', { n: n(counts.other, 'count') }, counts.other)
              }}</span>
              <span v-if="!counts.scenes && !counts.other">{{ t('offline.sync.changes') }}</span>
              <span v-if="book?.waiting" class="since">{{
                t('offline.sync.since', { time: ago(book.waiting) })
              }}</span>
            </template>
          </dd>
        </div>
      </dl>
      <p class="alone">
        <template v-if="waiting">{{ t('offline.sync.sendsAlone') }}</template>
        <template v-else>{{ t('offline.sync.kept') }}</template>
      </p>
      <button
        v-if="offline.reach === 'away'"
        type="button"
        class="retry"
        :disabled="retrying"
        @click="retry"
      >
        {{ t('offline.sync.retry') }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.sync-dot {
  display: grid;
  place-items: center;
  width: 32px;
  height: var(--touch-target);
  border: 0;
  background: transparent;
  color: var(--ink-faint);
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1.5px solid var(--ink-muted);
  background: var(--ink-muted);
  transition:
    background 0.3s ease,
    border-color 0.3s ease;
}
.waiting .dot {
  background: transparent;
}
.sync-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: var(--scrim);
}
.sync-sheet {
  position: fixed;
  z-index: 61;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 8px 8px calc(16px + env(safe-area-inset-bottom, 0px));
  border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  animation: sheet-up var(--dur-drawer) var(--ease-out);
}
@keyframes sheet-up {
  from {
    translate: 0 40px;
    opacity: 0;
  }
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 0 12px;
  min-height: var(--touch-target);
}
.title {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.close {
  display: grid;
  place-items: center;
  width: var(--touch-target);
  height: var(--touch-target);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
dl {
  margin: 4px 12px 0;
}
.row {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  border-top: 1px solid var(--rule);
}
.row:first-child {
  border-top: 0;
}
dt {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
dd {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
  text-align: right;
}
.since {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.alone {
  margin: 6px 12px 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.retry {
  margin: 12px 12px 0;
  min-height: var(--touch-target);
  width: calc(100% - 24px);
  border: 1px solid var(--rule);
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
@media (prefers-reduced-motion: reduce) {
  .sync-sheet {
    animation: none;
  }
}
</style>
