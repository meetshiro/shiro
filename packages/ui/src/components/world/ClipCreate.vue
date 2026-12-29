<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  clipPrompt,
  sidecarPath,
  type ClipSeconds,
  type Generated,
  type VideoAspect,
} from '@shiro/ai'
import { KIND_FOLDERS, type World } from '@shiro/core'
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
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useMediaStore } from '../../stores/media'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Make a clip (docs/world/create.md): from a chosen image, a 5 or 10 second clip for a trailer or a
// social post, with one of the short models (Shiro's picks, or one the writer added). No price is
// shown; the clip is kept with its model, prompt and seed in the sidecar, beside the image's entry
// or on a media board.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  /** The image to start from; without one, the writer picks from the World's images. */
  image?: string
  /** Where the clip goes: an entry's media, or a board. Neither: the Clips board. */
  entryId?: string
  boardId?: string
}>()
const { t } = useI18n()
const ai = useAiStore()
const workspace = useWorkspaceStore()
const media = useMediaStore()
const choices = computed(() => media.choices('video'))
const ui = useUiStore()

const IMAGE = /\.(png|jpe?g|webp|gif)$/i
interface Still {
  path: string
  caption: string
  entryId?: string
}
/** Every image in the World: entries' media, then images on boards. */
const stills = computed<Still[]>(() => {
  void workspace.worldVersion
  const w = workspace.world
  if (!w) return []
  const out: Still[] = []
  const seen = new Set<string>()
  for (const e of w.list())
    for (const p of e.media)
      if (IMAGE.test(p) && !seen.has(p)) {
        seen.add(p)
        out.push({ path: p, caption: e.name, entryId: e.id })
      }
  for (const b of w.boards)
    for (const i of b.items)
      if (i.type === 'image' && !seen.has(i.file)) {
        seen.add(i.file)
        out.push({ path: i.file, caption: i.caption })
      }
  return out
})
const paths = computed(() => stills.value.map((s) => s.path))
const urls = useMediaUrls(() => workspace.world?.fs, paths)

const chosen = ref('')
const motion = ref('')
const seconds = ref<ClipSeconds>(5)
const aspect = ref<VideoAspect>('16:9')
const pick = ref(0)
const state = ref<'form' | 'busy' | 'done' | 'saving'>('form')
const failed = ref(false)
const elapsed = ref(0)
const url = ref('')
let made: Omit<Generated, 'at'> | null = null
let ctrl: AbortController | null = null

watch(open, (o) => {
  if (!o) {
    ctrl?.abort()
    return
  }
  chosen.value = props.image ?? stills.value[0]?.path ?? ''
  motion.value = ''
  state.value = 'form'
  failed.value = false
  url.value = ''
  pick.value = 0
})

const still = computed(() => stills.value.find((s) => s.path === chosen.value))
const current = computed(() => choices.value[pick.value] ?? null)

async function create() {
  const c = current.value
  const s = still.value
  if (!c || !s || !workspace.world) return
  state.value = 'busy'
  failed.value = false
  elapsed.value = 0
  ctrl = new AbortController()
  const prompt = clipPrompt(s.caption, motion.value)
  try {
    const start = await media.dataUrl(s.path)
    const r = await media.run(
      c,
      { prompt, start, length: seconds.value, shape: aspect.value },
      { signal: ctrl.signal, onWait: (ms) => (elapsed.value = Math.round(ms / 1000)) },
    )
    if (!r) {
      state.value = 'form'
      return
    }
    if (!r.urls[0]) throw new Error('nothing')
    url.value = r.urls[0]
    made = { provider: c.route, model: c.model.id, prompt, seed: r.seed }
    state.value = 'done'
  } catch (e) {
    state.value = 'form'
    if (ctrl.signal.aborted) return
    if (ai.noteStop(e)) open.value = false
    else failed.value = true
  } finally {
    ctrl = null
  }
}

async function clipsBoard(w: World) {
  const name = t('clips.board')
  return w.boards.find((b) => b.name === name) ?? (await w.createBoard(name))
}

async function keep() {
  const w = workspace.world
  const s = still.value
  if (!w || !s || !made || !url.value) return
  state.value = 'saving'
  try {
    const { data, ext } = await media.fetchTry({
      id: '',
      url: url.value,
      ask: { model: made.model, prompt: made.prompt },
      model: current.value!.model,
      route: current.value!.route,
      seed: made.seed,
    })
    const name = `${s.caption || t('clips.clip')} ${t('clips.clip')}.${ext}`
    const entryId = props.boardId ? undefined : (props.entryId ?? s.entryId)
    let path: string
    if (entryId) {
      const e = w.get(entryId)!
      path = await w.addFile(KIND_FOLDERS[e.kind], name, data)
      await w.update(e.id, { media: [...e.media, path] })
    } else {
      const board = props.boardId
        ? w.boards.find((b) => b.id === props.boardId)!
        : await clipsBoard(w)
      const next = await w.addToBoard(board.id, name, data)
      const item = next.items[next.items.length - 1]!
      path = item.file
      await w.saveBoard({
        ...next,
        items: next.items.map((i) => (i.id === item.id ? { ...i, duration: seconds.value } : i)),
      })
    }
    const generated: Generated = { ...made, at: new Date().toISOString() }
    await w.fs.write(sidecarPath(path), `${JSON.stringify({ generated }, null, 2)}\n`)
    workspace.touchWorld()
    open.value = false
  } catch {
    state.value = 'done'
    failed.value = true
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
        <DialogTitle class="shiro-dialog-title">{{ t('clips.title') }}</DialogTitle>

        <template v-if="!choices.length">
          <p class="msg">{{ t(shop.offersPlans ? 'clips.none' : 'clips.store') }}</p>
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

        <template v-else-if="!stills.length">
          <p class="msg">{{ t('clips.noImages') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
          </div>
        </template>

        <form v-else-if="state === 'form' || state === 'busy'" @submit.prevent="create">
          <div
            v-if="!image"
            class="stills"
            role="radiogroup"
            :aria-label="t('clips.from')"
            data-testid="clip-stills"
          >
            <button
              v-for="s in stills"
              :key="s.path"
              type="button"
              role="radio"
              :aria-checked="chosen === s.path"
              :aria-label="s.caption"
              :class="{ on: chosen === s.path }"
              @click="chosen = s.path"
            >
              <img v-if="urls[s.path]" :src="urls[s.path]" alt="" />
            </button>
          </div>
          <label class="shiro-field">
            {{ t('clips.motion') }}
            <textarea
              v-model="motion"
              class="shiro-input"
              rows="3"
              name="motion"
              :placeholder="t('clips.motionHint')"
            />
          </label>
          <div class="grid">
            <label class="shiro-field">
              {{ t('clips.length') }}
              <ShiroSelect v-model.number="seconds" name="seconds">
                <option :value="5">{{ t('clips.seconds', { n: 5 }) }}</option>
                <option :value="10">{{ t('clips.seconds', { n: 10 }) }}</option>
              </ShiroSelect>
            </label>
            <label class="shiro-field">
              {{ t('clips.shape') }}
              <ShiroSelect v-model="aspect" name="aspect">
                <option v-for="a in ['16:9', '9:16', '1:1'] as const" :key="a" :value="a">
                  {{ t(`clips.shapes.${a.replace(':', 'x')}`) }}
                </option>
              </ShiroSelect>
            </label>
            <label class="shiro-field wide-field">
              {{ t('images.model') }}
              <ShiroSelect v-model="pick" name="model">
                <option v-for="(c, i) in choices" :key="c.model.id" :value="i">
                  {{ c.model.name }}
                </option>
              </ShiroSelect>
            </label>
          </div>
          <p v-if="state === 'busy'" class="msg" role="status">
            {{ t('clips.making', { s: elapsed }) }}
          </p>
          <p v-if="failed" class="error" role="alert">{{ t('clips.failed') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="state === 'busy' || !still"
            >
              {{ state === 'busy' ? t('clips.makingShort') : t('clips.create') }}
            </button>
          </div>
        </form>

        <template v-else>
          <video class="preview" :src="url" controls autoplay loop muted playsinline />
          <p v-if="failed" class="error" role="alert">{{ t('images.saveFailed') }}</p>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="state = 'form'">
              {{ t('images.again') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              :disabled="state === 'saving'"
              @click="keep"
            >
              {{ t('clips.keep') }}
            </button>
          </div>
        </template>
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
.wide-field {
  grid-column: 1 / -1;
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
.stills {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 8px;
  max-height: 180px;
  overflow: auto;
  margin-bottom: var(--space-3);
}
.stills button {
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--paper-sunken);
  overflow: hidden;
  aspect-ratio: 1;
}
.stills button.on {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
.stills img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.preview {
  display: block;
  width: 100%;
  max-height: 360px;
  margin-bottom: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--paper-sunken);
}
</style>
