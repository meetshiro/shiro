<script setup lang="ts">
import { diffText, type DiffBlock } from '@shiro/core'
import { History } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { VersionPreview } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// A version of a scene shown in the text in place of the scene (Versions, in Write's panel): its
// title, then its text with every change made since marked, struck out what is gone and underlined
// what came after. Restore takes the version back; Back to now, or Escape, shows the text again.
const props = defineProps<{
  preview: VersionPreview
  canEdit: boolean
  /** The scene's text as it is now, saved first. */
  current: (scene: string) => Promise<string>
}>()
const emit = defineEmits<{ restore: []; back: [] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const blocks = ref<DiffBlock[] | null>(null)
const changed = ref(false)
const title = ref('')
async function load() {
  const p = props.preview
  title.value = workspace.vault?.node(p.scene)?.title ?? ''
  const now = await props.current(p.scene)
  if (p !== props.preview) return
  const diff = diffText(p.text, now)
  blocks.value = diff.blocks
  changed.value = diff.hunks.length > 0
}
watch(
  () => props.preview,
  () => void load(),
  { immediate: true },
)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    e.preventDefault()
    emit('back')
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <article
    class="version-preview"
    data-testid="version-preview"
    :aria-label="t('versions.preview', { title })"
  >
    <div class="banner" role="status">
      <History class="ico" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span class="say">{{
        changed
          ? t('versions.showing', { label: preview.label })
          : t('versions.same', { label: preview.label })
      }}</span>
      <span class="acts">
        <button
          v-if="canEdit && changed"
          type="button"
          class="shiro-button primary small"
          data-testid="preview-restore"
          @click="emit('restore')"
        >
          {{ t('versions.restore') }}
        </button>
        <button
          type="button"
          class="shiro-button small"
          data-testid="preview-back"
          @click="emit('back')"
        >
          {{ t('versions.back') }}
        </button>
      </span>
    </div>
    <h1 class="title">{{ title || t('write.untitled') }}</h1>
    <div v-if="blocks" class="text">
      <template v-for="(b, i) in blocks" :key="i">
        <p v-if="b.kind === 'same'" class="block">{{ b.text }}</p>
        <p v-else class="block">
          <template v-for="(p, k) in b.parts" :key="k">
            <span v-if="p.kind === 'same'">{{ p.text }}</span>
            <template v-else
              ><del v-if="p.hunk.del">{{ p.hunk.del }}</del
              ><ins v-if="p.hunk.add">{{ p.hunk.add }}</ins></template
            >
          </template>
        </p>
      </template>
    </div>
  </article>
</template>

<style scoped>
.version-preview {
  max-width: var(--manuscript-measure, 640px);
  margin: 0 auto;
  padding-bottom: 120px;
}
.banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  margin: 0 0 var(--space-6);
  padding: 10px var(--space-3);
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
}
.ico {
  flex: none;
  color: var(--ink-muted);
}
.say {
  flex: 1 1 200px;
  min-width: 0;
}
.acts {
  display: flex;
  gap: 6px;
}
.small {
  height: 30px;
  padding: 0 12px;
  font-size: 13px;
}
.title {
  margin: 0 0 30px;
  font: var(--type-scene-title);
  letter-spacing: -0.01em;
  color: var(--ink);
}
.text {
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: var(--manuscript-size, 20px);
  line-height: var(--manuscript-leading, 1.65);
  color: var(--ink);
}
.block {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  hyphens: auto;
}
del {
  color: var(--ink-muted);
  background: var(--vermilion-soft);
  text-decoration: line-through;
  text-decoration-color: var(--vermilion);
}
ins {
  text-decoration: none;
  background: color-mix(in srgb, var(--label-moss) 22%, transparent);
  border-bottom: 1.5px solid color-mix(in srgb, var(--label-moss) 70%, transparent);
}
</style>
