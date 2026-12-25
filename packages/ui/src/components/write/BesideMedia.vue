<script setup lang="ts">
import { isDocument, type MediaItem } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorkspaceStore } from '../../stores/workspace'
import DocumentText from '../world/DocumentText.vue'
import PdfPages from './PdfPages.vue'

// A file from a media board beside the text: a PDF page by page, a document's text, a picture, a
// clip or a recording.
const props = defineProps<{ item: MediaItem }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const pdf = computed(() => props.item.type === 'pdf')
/** The sample's clips are pictures standing in for video. */
const still = computed(() => props.item.file.toLowerCase().endsWith('.svg'))
const paths = computed(() => (pdf.value || props.item.type === 'file' ? [] : [props.item.file]))
const urls = useMediaUrls(() => workspace.world?.fs, paths)
const url = computed(() => urls.value[props.item.file])

const bytes = ref<Uint8Array | null>(null)
const missing = ref(false)
watch(
  () => [props.item.file, pdf.value] as const,
  async ([file, isPdf]) => {
    bytes.value = null
    missing.value = false
    if (!isPdf) return
    try {
      bytes.value = (await workspace.world?.fs.readBytes(file)) ?? null
    } catch {
      missing.value = true
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="media">
    <template v-if="pdf">
      <p v-if="missing" class="note" role="status">{{ t('beside.missingFile') }}</p>
      <PdfPages v-else-if="bytes" :data="bytes" :title="item.caption" />
    </template>
    <DocumentText v-else-if="item.type === 'file' && isDocument(item.file)" :path="item.file" />
    <p v-else-if="item.type === 'file'" class="note">{{ item.caption }}</p>
    <p v-else-if="!url" class="note" role="status">{{ t('states.loading') }}</p>
    <audio v-else-if="item.type === 'audio'" :src="url" controls :aria-label="item.caption" />
    <video
      v-else-if="item.type === 'video' && !still"
      :src="url"
      controls
      :aria-label="item.caption"
    />
    <img v-else :src="url" :alt="item.caption" />
  </div>
</template>

<style scoped>
.media {
  height: 100%;
}
img,
video {
  display: block;
  width: 100%;
  border-radius: var(--radius-md);
}
audio {
  width: 100%;
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
