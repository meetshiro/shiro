<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { sizeLabel } from '../../drop/limits'
import { agoLabel, useOfflineStore } from '../../stores/offline'
import { useWorkspaceStore } from '../../stores/workspace'
import type { FilesOver } from '../../cloud/offline'

/**
 * Settings › Offline (the Mac and iPhone apps, signed in): every cloud book, whether a copy is on
 * this device, what it takes and when it last reached Shiro Cloud, with Download and Remove. Books
 * opened here stay anyway; Download keeps one here before it is ever opened. Remove never takes a
 * copy that holds changes Shiro Cloud does not have, nor the book on screen. Under them, when
 * pictures and files come down: on Wi-Fi only, or always.
 */
const { t, locale } = useI18n()
const offline = useOfflineStore()
const workspace = useWorkspaceStore()

const books = computed(() =>
  workspace.projects
    .filter((p) => p.storage === 'cloud' && !p.e2e && !p.locked)
    .map((p) => ({ p, b: offline.book(p.id), here: offline.onDevice(p.id) }))
    .sort((x, y) => Number(y.here) - Number(x.here) || x.p.title.localeCompare(y.p.title)),
)

/** What every copy takes here, as the system counts this app's storage. */
const used = ref<number | null>(null)
async function estimate() {
  used.value = (await navigator.storage?.estimate?.().catch(() => null))?.usage ?? null
}
onMounted(() => {
  void estimate()
  for (const { p, here } of books.value) if (here) void offline.measure(p.id)
})

const refused = ref<Record<string, 'waiting' | 'open'>>({})
async function remove(id: string) {
  const out = await offline.remove(id, workspace.currentId === id)
  const next = { ...refused.value }
  if (out === 'done') delete next[id]
  else next[id] = out
  refused.value = next
  void estimate()
}
async function download(id: string) {
  await offline.download(id).catch(() => undefined)
  void estimate()
}

const FILES: FilesOver[] = ['wifi', 'always']
const size = (bytes: number) => sizeLabel(bytes, locale.value)
const ago = (at: number) => agoLabel(at, locale.value, t('offline.sync.justNow'))
const lineOf = (x: (typeof books.value)[number]) => {
  if (!x.here) return t('offline.settings.notHere')
  const parts = [t('offline.settings.here')]
  if (x.b?.bytes) parts.push(size(x.b.bytes))
  if (x.b?.waiting) parts.push(t('offline.settings.waiting'))
  else if (x.b?.sent) parts.push(t('offline.settings.sent', { time: ago(x.b.sent) }))
  return parts.join(' · ')
}
</script>

<template>
  <p class="intro">{{ t('offline.settings.intro') }}</p>
  <div class="shiro-islands">
    <section class="shiro-island" data-testid="offline-books">
      <h3 class="t-section-title">{{ t('offline.settings.books') }}</h3>
      <p v-if="!books.length" class="empty">{{ t('offline.settings.empty') }}</p>
      <div v-for="x in books" :key="x.p.id" class="row" :data-book="x.p.id">
        <div>
          <b>{{ x.p.title }}</b>
          <small>{{ lineOf(x) }}</small>
          <small v-if="refused[x.p.id]" class="refused" role="alert">{{
            t(`offline.settings.refused.${refused[x.p.id]}`)
          }}</small>
        </div>
        <button
          v-if="offline.downloading[x.p.id]"
          type="button"
          class="action"
          disabled
          data-testid="offline-downloading"
        >
          {{ t('offline.menu.downloading') }}
        </button>
        <button
          v-else-if="!x.here || !x.b?.kept"
          type="button"
          class="action"
          :disabled="!offline.online"
          :title="offline.online ? undefined : t('offline.needs')"
          data-testid="offline-download"
          @click="download(x.p.id)"
        >
          {{ t(x.here ? 'offline.settings.keep' : 'offline.settings.download') }}
        </button>
        <button
          v-else
          type="button"
          class="action"
          data-testid="offline-remove"
          @click="remove(x.p.id)"
        >
          {{ t('offline.settings.remove') }}
        </button>
      </div>
    </section>

    <section class="shiro-island">
      <div class="row">
        <div>
          <b id="offline-files-label">{{ t('offline.settings.files') }}</b>
          <small>{{ t('offline.settings.filesHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" aria-labelledby="offline-files-label">
          <button
            v-for="f in FILES"
            :key="f"
            type="button"
            role="radio"
            :aria-checked="offline.filesOver === f"
            :class="{ on: offline.filesOver === f }"
            :data-testid="`offline-files-${f}`"
            @click="offline.setFilesOver(f)"
          >
            {{ t(`offline.settings.filesOver.${f}`) }}
          </button>
        </div>
      </div>
      <div v-if="used !== null" class="row">
        <div>
          <b>{{ t('offline.settings.space') }}</b>
          <small>{{ t('offline.settings.spaceHint') }}</small>
        </div>
        <span class="used" data-testid="offline-space">{{ size(used) }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.intro {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.empty {
  margin: 8px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.refused {
  color: var(--danger, var(--ink));
}
.used {
  font: var(--type-ui-body);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
</style>
