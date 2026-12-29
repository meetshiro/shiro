<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  ENTRY_COVER_STYLES,
  entryCoverPrompt,
  entryPrompt,
  IMAGE_STYLES,
  sidecarPath,
  type ImageStyle,
} from '@shiro/ai'
import { KIND_FOLDERS, mainImage as entryImage, newId, type Entry } from '@shiro/core'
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
import { saveImage } from '../../composables/useManuscriptImages'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useMediaStore, type MediaTry } from '../../stores/media'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Create with Shiro (docs/world/create.md): the prompt comes from the entry's fields, with a style
// and one of the image models (Shiro's picks, or one the writer added). One image a try; earlier
// tries stay to choose from. The chosen one becomes the main image, and its model, prompt and seed
// go in the sidecar for the AI use report. No price is shown.
const open = defineModel<boolean>('open', { required: true })
// For a story screen's photo (docs/write/screens.md) there is no entry: the prompt is the photo's
// words, and the chosen picture is saved with the book's images and handed back as `made`.
// `cover`: a wide picture for the entry's cover (docs/world/pictures.md, "Cover"), made from its own
// prompt, and its cover once chosen.
const props = defineProps<{
  entry?: Entry
  story?: { prompt: string; title: string }
  cover?: boolean
}>()
const emit = defineEmits<{ made: [path: string] }>()
const { t } = useI18n()
const ai = useAiStore()
const media = useMediaStore()
const workspace = useWorkspaceStore()
const ui = useUiStore()

const STYLES = Object.keys(IMAGE_STYLES) as ImageStyle[]
const choices = computed(() => media.choices('image'))
const prompt = ref('')
const style = ref<ImageStyle>('photo')
const pick = ref(0)
const keepFace = ref(true)
const state = ref<'form' | 'busy' | 'saving'>('form')
const failed = ref<'make' | 'save' | null>(null)
const tries = ref<MediaTry[]>([])
const chosen = ref(0)

const mainImage = computed(() => (props.entry ? entryImage(props.entry) : undefined))
watch(open, (o) => {
  if (!o) return
  prompt.value = props.entry
    ? props.cover
      ? entryCoverPrompt(props.entry)
      : entryPrompt(props.entry)
    : (props.story?.prompt ?? '')
  state.value = 'form'
  failed.value = null
  tries.value = []
  const want = media.defaultChoice('image', !!mainImage.value)
  pick.value = Math.max(
    0,
    choices.value.findIndex((c) => c.model.id === want?.model.id),
  )
})

const current = computed(() => choices.value[pick.value] ?? null)
const canKeepFace = computed(
  () => !props.cover && !!mainImage.value && !!current.value?.model.controls.references,
)

async function create() {
  const c = current.value
  if (!c || !prompt.value.trim()) return
  state.value = 'busy'
  failed.value = null
  const full = `${prompt.value.trim()} ${(props.cover ? ENTRY_COVER_STYLES : IMAGE_STYLES)[style.value]}`
  try {
    const reference =
      canKeepFace.value && keepFace.value ? await media.dataUrl(mainImage.value!) : undefined
    const r = await media.run(c, {
      prompt: full,
      shape: props.cover ? '16:9' : '3:4',
      ...(reference ? { references: [reference] } : {}),
    })
    if (!r) {
      state.value = 'form'
      return
    }
    if (!r.urls[0]) throw new Error('nothing')
    tries.value = [
      ...tries.value,
      {
        id: newId(),
        url: r.urls[0],
        ask: { model: c.model.id, prompt: full },
        model: c.model,
        route: c.route,
        seed: r.seed,
      },
    ]
    chosen.value = tries.value.length - 1
    state.value = 'form'
  } catch (e) {
    state.value = 'form'
    if (ai.noteStop(e)) open.value = false
    else failed.value = 'make'
  }
}

async function use() {
  const tr = tries.value[chosen.value]
  if (!tr) return
  state.value = 'saving'
  try {
    const { data, ext, generated } = await media.fetchTry(tr)
    const side = `${JSON.stringify({ generated }, null, 2)}\n`
    const e = props.entry
    if (!e) {
      const fs = workspace.vault?.fs
      if (!fs) throw new Error('no book')
      const type = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
      const path = await saveImage(fs, `${props.story?.title || 'photo'}.${ext}`, data, type)
      await fs.write(sidecarPath(path), side)
      emit('made', path)
      open.value = false
      return
    }
    const w = workspace.world
    if (!w) throw new Error('no notebook')
    const what = props.cover ? 'cover' : e.kind === 'character' ? 'portrait' : 'image'
    const path = await w.addFile(KIND_FOLDERS[e.kind], `${e.name} ${what}.${ext}`, data)
    await w.fs.write(sidecarPath(path), side)
    if (props.cover) {
      // Made for the cover, it is the cover now, shown from the middle.
      const now = w.get(e.id) ?? e
      await w.update(e.id, { media: [...now.media, path], cover_image: path, cover_y: undefined })
      workspace.touchWorld()
      open.value = false
      return
    }
    // Made for the entry, it is its main image now, even where its images were only files.
    const view = e.data.image_view === 'none' ? undefined : e.data.image_view
    await w.update(e.id, { media: [path, ...e.media], image_view: view })
    workspace.touchWorld()
    open.value = false
  } catch {
    state.value = 'form'
    failed.value = 'save'
  }
}

// No picture model to run: pictures come with Shiro's plans, so the way on is the plans sheet.
/** A phone app from a store that sells no plan says nothing of one (stores/appStore). */
const shop = useAppStoreStore()
function seePlans() {
  open.value = false
  ui.plans = {}
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog wide" :aria-describedby="undefined">
        <DialogTitle class="shiro-dialog-title">{{
          t(cover ? 'images.coverTitle' : 'images.title', {
            name: entry?.name ?? story?.title ?? '',
          })
        }}</DialogTitle>

        <template v-if="!choices.length">
          <p class="msg">{{ t(shop.offersPlans ? 'images.none' : 'images.store') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              v-if="shop.offersPlans"
              type="button"
              class="shiro-button primary"
              @click="seePlans"
            >
              {{ t('images.seePlans') }}
            </button>
          </div>
        </template>

        <form v-else @submit.prevent="create">
          <div
            v-if="tries.length"
            class="variants"
            role="radiogroup"
            :aria-label="t('images.variants')"
          >
            <button
              v-for="(tr, i) in tries"
              :key="tr.id"
              type="button"
              role="radio"
              :aria-checked="chosen === i"
              :aria-label="t('images.variant', { n: i + 1 })"
              :class="{ on: chosen === i }"
              @click="chosen = i"
            >
              <img :src="tr.url" alt="" />
            </button>
          </div>
          <label class="shiro-field">
            {{ t('images.prompt') }}
            <textarea v-model="prompt" class="shiro-input" rows="4" name="prompt" />
          </label>
          <div class="grid">
            <label class="shiro-field">
              {{ t('images.style') }}
              <ShiroSelect v-model="style" name="style">
                <option v-for="s in STYLES" :key="s" :value="s">
                  {{ t(`images.styles.${s}`) }}
                </option>
              </ShiroSelect>
            </label>
            <label class="shiro-field">
              {{ t('images.model') }}
              <ShiroSelect v-model="pick" name="model">
                <option v-for="(c, i) in choices" :key="c.model.id" :value="i">
                  {{ c.model.name }}
                </option>
              </ShiroSelect>
            </label>
          </div>
          <label v-if="canKeepFace" class="check">
            <input v-model="keepFace" type="checkbox" name="keepFace" />
            {{ t('images.keepFace') }}
          </label>
          <p v-if="failed" class="error" role="alert">
            {{ failed === 'save' ? t('images.saveFailed') : t('images.failed') }}
          </p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="submit"
              class="shiro-button"
              :class="{ primary: !tries.length }"
              :disabled="state !== 'form' || !prompt.trim()"
              data-testid="image-create"
            >
              {{
                state === 'busy'
                  ? t('images.making')
                  : tries.length
                    ? t('images.another')
                    : t('images.create')
              }}
            </button>
            <button
              v-if="tries.length"
              type="button"
              class="shiro-button primary"
              :disabled="state !== 'form'"
              @click="use"
            >
              {{ t('images.use') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.wide {
  width: min(600px, calc(100 * var(--vw) - 32px));
}
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: var(--space-3);
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink);
}
.msg {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.error {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
.variants {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-bottom: var(--space-3);
}
.variants button {
  padding: 0;
  border: 2px solid transparent;
  border-radius: var(--radius-lg);
  background: var(--paper-sunken);
  overflow: hidden;
  aspect-ratio: 3 / 4;
}
.variants button.on {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
.variants img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
