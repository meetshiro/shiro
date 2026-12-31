<script setup lang="ts">
import { CloudOff, RefreshCw } from 'lucide-vue-next'
import { onClickOutside, onKeyStroke } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOfflineStore } from '../../stores/offline'
import { useWorkspaceStore } from '../../stores/workspace'

// Offline on Home (pick 1B 2A of 2026-12-31): one word in the header, beside Search. A tap
// gives the reason (no network, or a network that doesn't reach Shiro Cloud), how many books
// are on this device, and Try again. The faded covers on the shelf say the rest.
const { t, n } = useI18n()
const offline = useOfflineStore()
const workspace = useWorkspaceStore()

const cloudBooks = computed(() => workspace.projects.filter((p) => p.storage === 'cloud'))
const shown = computed(() => offline.signedIn && !offline.online && cloudBooks.value.length > 0)
const here = computed(() => cloudBooks.value.filter((p) => offline.onDevice(p.id)).length)

const open = ref(false)
const trying = ref(false)
const root = ref<HTMLElement | null>(null)
const card = ref<HTMLElement | null>(null)
// The card hangs from the chip in the window's own layer, kept inside the screen's edge: the
// header is narrow on a phone, and Home's greeting would cover it.
const top = ref(0)
function toggle() {
  const r = root.value?.getBoundingClientRect()
  if (r) top.value = r.bottom + 8
  open.value = !open.value
}
onClickOutside(card, () => (open.value = false), { ignore: [root] })
onKeyStroke('Escape', () => (open.value = false))
watch(shown, (s) => !s && (open.value = false))

async function retry() {
  trying.value = true
  try {
    await Promise.all([offline.retry(), new Promise((r) => setTimeout(r, 400))])
  } finally {
    trying.value = false
  }
}
</script>

<template>
  <div v-if="shown" ref="root" class="offline-chip">
    <button
      type="button"
      class="chip"
      data-testid="offline-chip"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click="toggle"
    >
      <CloudOff :size="13" :stroke-width="1.9" aria-hidden="true" />{{ t('offline.chip.label') }}
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        ref="card"
        class="offline-card"
        :style="{ top: `${top}px` }"
        role="dialog"
        :aria-label="t('offline.chip.label')"
        data-testid="offline-card"
      >
        <p class="why">
          {{ t(offline.reach === 'away' ? 'offline.chip.away' : 'offline.chip.none') }}
        </p>
        <p class="count">{{ t('offline.chip.count', { n: n(here, 'count') }, here) }}</p>
        <button
          v-if="offline.reach === 'away'"
          type="button"
          class="retry"
          :disabled="trying"
          data-testid="offline-retry"
          @click="retry"
        >
          <RefreshCw
            :size="13"
            :stroke-width="1.9"
            :class="{ spin: trying }"
            aria-hidden="true"
          />{{ t('offline.chip.retry') }}
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.offline-chip {
  position: relative;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px 0 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--sheet);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 600;
  cursor: pointer;
}
.chip:hover,
.chip[aria-expanded='true'] {
  color: var(--ink);
}
.offline-card {
  position: fixed;
  right: max(16px, env(safe-area-inset-right, 0px));
  z-index: 60;
  width: min(280px, calc(100 * var(--vw) - 32px));
  padding: 14px 16px;
  border-radius: var(--radius-lg, 14px);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-md, 0 8px 28px rgb(0 0 0 / 0.14));
}
.offline-card p {
  margin: 0;
  font: var(--type-ui);
}
.offline-card .count {
  margin-top: 6px;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.retry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 6px 12px;
  border: 0;
  border-radius: var(--radius-sm, 8px);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 600;
  cursor: pointer;
}
.retry:disabled {
  cursor: default;
  opacity: 0.7;
}
.spin {
  animation: chip-spin 0.9s linear infinite;
}
@keyframes chip-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
