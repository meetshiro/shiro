<script setup lang="ts">
import type { AttachmentKind } from '@shiro/ai'
import { FileText, Image as ImageIcon, LoaderCircle, TriangleAlert, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

/** One file on a chip: `path` once it is saved in the project, `saving` while it is being saved. */
export interface ChipFile {
  key: string | number
  name: string
  kind: AttachmentKind
  path?: string
  saving?: boolean
}

// Files added to a message or a start, as chips (AI spec section 6.2; docs/start-with-ai, "Files"):
// an image's thumbnail, the name, and what the model will make of it, an amber chip struck through
// when it will not get the file. Sent, the chips only show what went.
const props = defineProps<{
  files: ChipFile[]
  /** What the model makes of a kind: `none` (it will not get it), `text` (a PDF as text), `ok`. */
  route?: (kind: AttachmentKind) => 'ok' | 'text' | 'none'
  /** The chip's tooltip: what the model will not read of it. */
  hint?: (kind: AttachmentKind) => string
  /** Thumbnails of saved images, by path. */
  thumbs?: Record<string, string>
  /** A message's files once sent: no remove, set to the right. */
  sent?: boolean
}>()
const emit = defineEmits<{ remove: [key: string | number] }>()
const { t } = useI18n()
const routeOf = (k: AttachmentKind) => props.route?.(k) ?? 'ok'
</script>

<template>
  <ul
    v-if="files.length"
    class="files"
    :class="{ sent }"
    :aria-label="sent ? undefined : t('shiro.files.label')"
    :data-testid="sent ? 'sent-files' : undefined"
  >
    <li
      v-for="f in files"
      :key="f.key"
      class="file"
      :class="{ warn: !sent && routeOf(f.kind) === 'none' }"
      :title="(!sent && hint?.(f.kind)) || undefined"
      :data-testid="sent ? undefined : 'attachment'"
    >
      <LoaderCircle
        v-if="f.saving"
        class="spin"
        :size="14"
        :stroke-width="1.8"
        :aria-label="t('shiro.files.saving')"
      />
      <img
        v-else-if="f.kind === 'image' && f.path && thumbs?.[f.path]"
        class="thumb"
        :src="thumbs[f.path]"
        alt=""
      />
      <ImageIcon v-else-if="f.kind === 'image'" :size="14" :stroke-width="1.8" aria-hidden="true" />
      <FileText v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span class="file-name">{{ f.name }}</span>
      <template v-if="!sent">
        <span v-if="routeOf(f.kind) === 'text'" class="file-badge">{{
          t('shiro.files.asTextBadge')
        }}</span>
        <TriangleAlert
          v-if="routeOf(f.kind) === 'none'"
          :size="14"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        <button
          type="button"
          class="file-x"
          :aria-label="t('shiro.files.remove', { name: f.name })"
          @click="emit('remove', f.key)"
        >
          <X :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </template>
    </li>
  </ul>
</template>

<style scoped>
.files {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.files.sent {
  justify-content: flex-end;
  max-width: 85%;
}
.file {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 220px;
  height: 26px;
  padding: 0 4px 0 6px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.files.sent .file {
  padding-right: 8px;
}
/* A file the model will not get: amber, its name struck through. */
.file.warn {
  background: color-mix(in srgb, var(--warning) 14%, var(--sheet));
  color: var(--warning);
}
.file.warn .file-name {
  color: var(--warning);
  text-decoration: line-through;
}
.file-badge {
  padding: 0 5px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink-muted);
  font: var(--type-ui-label);
}
.file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink);
}
.thumb {
  width: 18px;
  height: 18px;
  border-radius: var(--radius-sm);
  object-fit: cover;
}
.file-x {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.file-x:hover {
  background: var(--hover);
  color: var(--ink);
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
</style>
