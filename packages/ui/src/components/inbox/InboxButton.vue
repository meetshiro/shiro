<script setup lang="ts">
import { droppedFiles } from '../../drop/scan'
import { Inbox } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForYouStore } from '../../stores/forYou'
import { useInboxStore } from '../../stores/inbox'
import DropSpot from '../base/DropSpot.vue'

// The Inbox's way in, above the search at the foot of the rail (beside it in the phone's top bar).
// It shows a count only while something waits.
const { t } = useI18n()
const inbox = useInboxStore()
// What asks something of the writer (For you) wins the badge, in vermilion; else the captures
// waiting, in ink, as before (notifications pick 4A).
const forYou = useForYouStore()
const label = computed(() =>
  forYou.count
    ? t('forYou.count', { n: forYou.count }, forYou.count)
    : inbox.count
      ? t('inbox.count', { n: inbox.count }, inbox.count)
      : t('inbox.title'),
)
const shown = computed(() => forYou.count || inbox.count)
// Files dropped on it are kept in the Inbox, one item each, without opening it (pick 3A).
function onDragOver(e: DragEvent) {
  if (!e.dataTransfer?.types.includes('Files')) return
  e.preventDefault()
  e.dataTransfer.dropEffect = 'copy'
}
async function onDrop(e: DragEvent) {
  const files = droppedFiles(e.dataTransfer)
  if (!files.length) return
  e.preventDefault()
  for (const f of files)
    await inbox.add({
      text: '',
      files: [{ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }],
    })
}
</script>

<template>
  <button
    type="button"
    class="inbox-button"
    :class="{ on: inbox.open }"
    :title="label"
    :aria-label="label"
    aria-haspopup="dialog"
    data-testid="inbox-button"
    @click="inbox.open = !inbox.open"
    @dragover="onDragOver"
    @drop="onDrop"
  >
    <DropSpot v-if="!inbox.open" :label="t('dropSpot.inbox')" compact />
    <Inbox :size="16" :stroke-width="1.8" aria-hidden="true" />
    <span
      v-if="shown"
      class="count"
      :class="{ you: forYou.count }"
      aria-hidden="true"
      data-testid="inbox-count"
      >{{ shown > 99 ? '99+' : shown }}</span
    >
  </button>
</template>

<style scoped>
.inbox-button {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--rail-fg);
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.inbox-button:hover,
.inbox-button.on {
  background: var(--hover);
  color: var(--ink);
}
.inbox-button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.count {
  position: absolute;
  top: 1px;
  right: -2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-label);
  font-size: 10px;
  line-height: 16px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.count.you {
  background: var(--vermilion);
  color: var(--on-vermilion);
}
</style>
