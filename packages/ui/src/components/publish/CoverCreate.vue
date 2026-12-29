<script setup lang="ts">
import { coverIdeas, IMAGE_STYLES, sidecarPath, type ImageStyle } from '@shiro/ai'
import { newId } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiAsk } from '../../composables/useAiAsk'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useMediaStore, type MediaTry } from '../../stores/media'
import { usePublishStore } from '../../stores/publish'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import AiMark from '../base/AiMark.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import { canvasBlob, setCoverType, type CoverFace } from './coverType'

// Make a cover (docs/ai, "Make a cover"): Shiro reads the book to its midpoint and describes three
// covers; the writer picks one (or writes their own), a style and an image model, and makes as
// many tries as they like. The art never carries letters: Shiro sets the title, the subtitle and
// the pen name over the chosen try, in a serif or a sans, and that is the cover the book gets.
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const ai = useAiStore()
const media = useMediaStore()
const pub = usePublishStore()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const ask = useAiAsk('cover-ideas')

const STYLES = Object.keys(IMAGE_STYLES) as ImageStyle[]
const choices = computed(() => media.choices('image'))
const ideas = ref<string[]>([])
const idea = ref(0)
const prompt = ref('')
const style = ref<ImageStyle>('painted')
const pick = ref(0)
const face = ref<CoverFace>('serif')
const state = ref<'form' | 'busy' | 'saving'>('form')
const failed = ref<'make' | 'save' | null>(null)
const tries = ref<MediaTry[]>([])
const chosen = ref(0)
const art = new Map<string, Blob>()
const preview = ref<HTMLCanvasElement | null>(null)

const title = computed(() => {
  void pub.version
  return workspace.vault?.project.title ?? ''
})

watch(open, async (o) => {
  if (!o) return
  state.value = 'form'
  failed.value = null
  tries.value = []
  art.clear()
  // FLUX.2 klein, unless the writer chose another model for covers (media.coverChoice).
  const want = media.coverChoice()
  pick.value = Math.max(
    0,
    choices.value.findIndex((c) => c.model.id === want?.model.id),
  )
  if (!ideas.value.length) await suggest()
})

async function suggest() {
  const b = shiro.book()
  if (!b) return
  const got = await ask.run((m, signal) => coverIdeas(m, b, signal))
  if (got) {
    ideas.value = got
    choose(0)
  }
}
function choose(i: number) {
  idea.value = i
  prompt.value = ideas.value[i] ?? prompt.value
}

const current = computed(() => choices.value[pick.value] ?? null)
/** A model the writer chose here is their cover model from now on, With AI's too. */
function chooseModel() {
  if (current.value) media.setCoverModel(current.value.model.id)
}
/** Taller than wide: 2:3 where the model takes it, else 3:4. */
const shape = computed(() => {
  const s = current.value?.model.controls.shape
  const has = [...(s?.values ?? []), ...Object.keys(s?.map ?? {})].map(String)
  return has.includes('2:3') ? '2:3' : '3:4'
})

async function make() {
  const c = current.value
  if (!c || !prompt.value.trim()) return
  state.value = 'busy'
  failed.value = null
  const full = `${prompt.value.trim()} ${IMAGE_STYLES[style.value]} Book cover art, no text, no letters.`
  try {
    const r = await media.run(c, { prompt: full, shape: shape.value })
    if (!r?.urls[0]) throw new Error('nothing')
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

/** The chosen try's picture, fetched once. */
async function artOf(tr: MediaTry) {
  let got = art.get(tr.id)
  if (!got) {
    const { data, ext } = await media.fetchTry(tr)
    got = new Blob([new Uint8Array(data)], {
      type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
    })
    art.set(tr.id, got)
  }
  return got
}

const text = computed(() => ({
  title: title.value,
  subtitle: pub.info.subtitle,
  author: pub.author.name,
  face: face.value,
}))

// The preview is the cover as it will be saved, drawn again when the try or the type changes.
watch(
  [() => tries.value[chosen.value]?.id, text],
  async () => {
    const tr = tries.value[chosen.value]
    await nextTick()
    if (!tr || !preview.value) return
    try {
      await setCoverType(await artOf(tr), text.value, preview.value)
    } catch {
      failed.value = 'make'
    }
  },
  { deep: true },
)

async function use() {
  const tr = tries.value[chosen.value]
  if (!tr) return
  state.value = 'saving'
  try {
    const canvas = await setCoverType(await artOf(tr), text.value)
    const blob = await canvasBlob(canvas)
    await pub.setCover(new File([blob], 'cover.png', { type: 'image/png' }))
    const path = pub.info.cover
    const v = workspace.vault
    if (path && v) {
      const { generated } = await media.fetchTry(tr)
      await v.fs.write(sidecarPath(path), `${JSON.stringify({ generated }, null, 2)}\n`)
    }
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
      <DialogContent
        class="shiro-dialog wide"
        :aria-describedby="undefined"
        data-testid="cover-create"
      >
        <DialogTitle class="shiro-dialog-title">{{ t('ideas.cover.title') }}</DialogTitle>

        <form class="body" @submit.prevent="make">
          <div class="art">
            <canvas
              v-show="tries.length"
              ref="preview"
              class="preview"
              :aria-label="t('ideas.cover.preview')"
              data-testid="cover-preview"
            />
            <div v-if="!tries.length" class="blank">
              <AiMark :size="28" :busy="state === 'busy'" />
              <span>{{ state === 'busy' ? t('images.making') : t('ideas.cover.blank') }}</span>
            </div>
            <div
              v-if="tries.length > 1"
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
          </div>

          <div class="side">
            <div class="shiro-field">
              <span class="label">
                {{ t('ideas.cover.ideas') }}
                <button type="button" class="link" :disabled="ask.busy.value" @click="suggest">
                  {{ ask.busy.value ? t('ideas.cover.thinking') : t('ideas.choices.again') }}
                </button>
              </span>
              <div v-if="ideas.length" class="ideas" role="radiogroup">
                <button
                  v-for="(_, i) in ideas"
                  :key="i"
                  type="button"
                  role="radio"
                  class="idea"
                  :aria-checked="idea === i"
                  @click="choose(i)"
                >
                  {{ t('ideas.cover.idea', { n: i + 1 }) }}
                </button>
              </div>
              <p v-else-if="ask.failed.value" class="note">
                {{ t(`ideas.choices.failed.${ask.failed.value}`) }}
              </p>
            </div>
            <label class="shiro-field">
              {{ t('images.prompt') }}
              <textarea
                v-model="prompt"
                class="shiro-input"
                rows="6"
                name="prompt"
                :placeholder="t('ideas.cover.promptPlaceholder')"
                data-testid="cover-prompt"
              />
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
              <label v-if="choices.length" class="shiro-field">
                {{ t('images.model') }}
                <ShiroSelect v-model="pick" name="model" @change="chooseModel">
                  <option v-for="(c, i) in choices" :key="c.model.id" :value="i">
                    {{ c.model.name }}
                  </option>
                </ShiroSelect>
              </label>
            </div>
            <label class="shiro-field">
              {{ t('ideas.cover.type') }}
              <ShiroSelect v-model="face" name="face">
                <option value="serif">{{ t('ideas.cover.serif') }}</option>
                <option value="sans">{{ t('ideas.cover.sans') }}</option>
              </ShiroSelect>
            </label>
            <p class="note">{{ t('ideas.cover.typeHint') }}</p>
            <p v-if="!choices.length" class="note" data-testid="cover-no-model">
              {{ t(shop.offersPlans ? 'images.none' : 'images.store') }}
            </p>
            <p v-if="failed" class="error" role="alert">
              {{ failed === 'save' ? t('images.saveFailed') : t('images.failed') }}
            </p>
          </div>

          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              v-if="!choices.length && shop.offersPlans"
              type="button"
              class="shiro-button primary"
              @click="seePlans"
            >
              {{ t('images.seePlans') }}
            </button>
            <button
              v-else-if="choices.length"
              type="submit"
              class="shiro-button"
              :class="{ primary: !tries.length }"
              :disabled="state !== 'form' || !prompt.trim()"
              data-testid="cover-make"
            >
              {{
                state === 'busy'
                  ? t('images.making')
                  : tries.length
                    ? t('images.another')
                    : t('ideas.cover.make')
              }}
            </button>
            <button
              v-if="tries.length"
              type="button"
              class="shiro-button primary"
              :disabled="state !== 'form'"
              data-testid="cover-use"
              @click="use"
            >
              {{ t('ideas.cover.use') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.wide {
  width: min(820px, calc(100 * var(--vw) - 32px));
}
.body {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: var(--space-4);
}
.body .shiro-dialog-actions {
  grid-column: 1 / -1;
}
.art {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.preview,
.blank {
  width: 100%;
  aspect-ratio: 5 / 8;
  border-radius: 4px;
  box-shadow:
    0 1px 2px rgb(0 0 0 / 0.12),
    0 8px 24px rgb(0 0 0 / 0.14);
}
.blank {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 20px;
  background: var(--ai-soft);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-align: center;
  box-shadow: none;
}
.variants {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.variants button {
  padding: 0;
  border: 0;
  border-radius: 3px;
  overflow: hidden;
  aspect-ratio: 2 / 3;
  background: var(--paper-sunken);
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
.side {
  min-width: 0;
}
.label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.ideas {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}
.idea {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.idea[aria-checked='true'] {
  background: var(--ai-soft);
  color: var(--ink);
}
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: var(--space-3);
}
.link {
  border: 0;
  background: none;
  padding: 0;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.msg,
.note {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.error {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
@media (max-width: 699px) {
  .body {
    grid-template-columns: 1fr;
  }
  .art {
    max-width: 220px;
  }
}
</style>
