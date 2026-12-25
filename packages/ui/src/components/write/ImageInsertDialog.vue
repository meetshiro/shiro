<script setup lang="ts">
import { basename, type ImageAttrs } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { projectImages, saveImage } from '../../composables/useManuscriptImages'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorkspaceStore } from '../../stores/workspace'

// The slash menu's Image: a file from this device, a picture from the media boards of World or
// Research, or an image the book already uses. Whatever is picked is kept in the book's own
// `assets/images/`, so it travels with the project and compiles with it.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ upload: (files: File[]) => Promise<Partial<ImageAttrs>[]> }>()
const emit = defineEmits<{ insert: [images: Partial<ImageAttrs>[]] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)$/i
/** Pictures on the media boards and in entries, by path in the World's files. */
const media = computed(() => {
  void workspace.worldVersion
  const w = workspace.world
  if (!w) return []
  const out = new Map<string, string>()
  for (const b of w.boards)
    for (const item of b.items)
      if (item.type === 'image') out.set(item.file, item.caption || basename(item.file))
  for (const e of w.list()) for (const m of e.media) if (IMAGE.test(m)) out.set(m, e.name)
  return [...out].map(([path, label]) => ({ path, label }))
})
const mine = ref<string[]>([])
const busy = ref(false)
const failed = ref(false)
const picker = ref<HTMLInputElement>()

const worldUrls = useMediaUrls(
  () => workspace.world?.fs,
  computed(() => (open.value ? media.value.map((m) => m.path) : [])),
)
const mineUrls = useMediaUrls(() => workspace.vault?.fs, mine)

watch(
  open,
  async (o) => {
    if (!o) return
    failed.value = false
    const fs = workspace.vault?.fs
    mine.value = fs ? await projectImages(fs) : []
  },
  { immediate: true },
)

function done(list: Partial<ImageAttrs>[]) {
  if (!list.length) return
  emit('insert', list)
  open.value = false
}

async function fromDevice(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (!files.length) return
  busy.value = true
  try {
    const list = await props.upload(files)
    failed.value = list.length < files.length
    done(list)
  } finally {
    busy.value = false
  }
}

async function fromBoard(path: string, label: string) {
  const from = workspace.world?.fs
  const to = workspace.vault?.fs
  if (!from || !to) return
  busy.value = true
  failed.value = false
  try {
    const src = await saveImage(to, basename(path), await from.readBytes(path))
    done([{ src, alt: label === basename(path) ? '' : label }])
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog insert" :aria-describedby="undefined">
        <DialogTitle class="shiro-dialog-title">{{ t('sceneImages.insert.title') }}</DialogTitle>
        <div class="shiro-islands parts">
          <section class="shiro-island compact">
            <button
              type="button"
              class="shiro-button primary"
              :disabled="busy"
              @click="picker?.click()"
            >
              {{ t('sceneImages.insert.device') }}
            </button>
            <input
              ref="picker"
              type="file"
              accept="image/*"
              multiple
              hidden
              data-testid="image-file"
              @change="fromDevice"
            />
            <p class="hint">{{ t('sceneImages.insert.deviceHint') }}</p>
          </section>
          <section v-if="media.length" class="shiro-island compact">
            <h3 class="t-section-title">{{ t('sceneImages.insert.boards') }}</h3>
            <ul class="grid">
              <li v-for="m in media" :key="m.path">
                <button type="button" :disabled="busy" @click="fromBoard(m.path, m.label)">
                  <img v-if="worldUrls[m.path]" :src="worldUrls[m.path]" alt="" />
                  <span>{{ m.label }}</span>
                </button>
              </li>
            </ul>
          </section>
          <section class="shiro-island compact">
            <h3 class="t-section-title">{{ t('sceneImages.insert.project') }}</h3>
            <p v-if="!mine.length" class="hint">{{ t('sceneImages.insert.empty') }}</p>
            <ul v-else class="grid">
              <li v-for="p in mine" :key="p">
                <button type="button" :disabled="busy" @click="done([{ src: p }])">
                  <img v-if="mineUrls[p]" :src="mineUrls[p]" alt="" />
                  <span>{{ basename(p) }}</span>
                </button>
              </li>
            </ul>
          </section>
        </div>
        <p v-if="busy" class="hint" role="status">{{ t('sceneImages.insert.saving') }}</p>
        <p v-else-if="failed" class="error" role="alert">{{ t('sceneImages.errors.read') }}</p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">
            {{ t('sceneImages.insert.cancel') }}
          </DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.insert {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.parts {
  margin-top: var(--space-3);
}
.t-section-title + .hint {
  margin-top: 0;
}
.hint:last-child {
  margin-bottom: 4px;
}
.hint {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.error {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.grid button {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.grid button:hover {
  background: var(--hover);
}
.grid button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.grid img {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  border-radius: calc(var(--radius-md) - 2px);
  background: var(--sheet-sunken);
}
.grid span {
  overflow: hidden;
  font: var(--type-ui-body);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
