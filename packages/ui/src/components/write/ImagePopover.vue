<script setup lang="ts">
import {
  IMAGE_WIDTHS,
  PRINT_DPI,
  printDpi,
  projectSettings,
  type ImageAttrs,
  type ImageInfo,
  type ImagePlacement,
  type TrimId,
} from '@shiro/core'
import { imageAt, isWebImage, removeImage } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageRect, pageWindow } from '../../uiZoom'

// An image's alt text, caption, width and placement, edited beside it. Every change is an edit of
// the scene, so undo in the text takes it back. Removing the image leaves its file in the project.
const props = defineProps<{
  editor: Editor
  /** Where the image sits in the text. */
  pos: number
  locked?: boolean
  /** Saves a file the writer picks in place of this one. */
  upload: (files: File[]) => Promise<Partial<ImageAttrs>[]>
  /** Saves a copy of an image on the web to the project. */
  download: (src: string) => Promise<Partial<ImageAttrs> | null>
  /** The size in pixels of an image in the project. */
  size: (src: string) => Promise<ImageInfo | null>
}>()
const emit = defineEmits<{ close: [] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()

const start = imageAt(props.editor.state, props.pos)
const alt = ref(start?.alt ?? '')
const caption = ref(start?.caption ?? '')
const width = ref(start?.width ?? 100)
const placement = ref<ImagePlacement>(start?.placement ?? 'inline')
const src = ref(start?.src ?? '')
const PLACEMENTS: ImagePlacement[] = ['inline', 'page', 'spread', 'chapter']
const whole = computed(() => placement.value === 'page' || placement.value === 'spread')

// The resolution it prints at, in the project's paperback: print asks for 300 dpi.
const web = computed(() => isWebImage(src.value))
const pixels = ref<ImageInfo | null>(null)
const trim = ref<TrimId | null>(null)
const copying = ref(false)
watch(
  src,
  async (path) => {
    pixels.value = isWebImage(path) ? null : await props.size(path)
  },
  { immediate: true },
)
void (async () => {
  const v = workspace.vault
  if (v) trim.value = (await projectSettings(v, 'kdp-paperback')).trim
})()
const dpi = computed(() =>
  pixels.value && trim.value
    ? printDpi(
        pixels.value,
        { width: width.value, placement: placement.value },
        { trim: trim.value },
      )
    : null,
)
const trimText = computed(() =>
  !trim.value
    ? ''
    : trim.value === 'a5'
      ? 'A5'
      : t('sceneImages.inches', { size: trim.value.replace('x', ' × ') }),
)
async function saveCopy() {
  copying.value = true
  try {
    const made = await props.download(src.value)
    if (made?.src) {
      src.value = made.src
      set({ src: made.src })
    }
  } finally {
    copying.value = false
  }
}
const popover = ref<HTMLElement>()
const altInput = ref<HTMLTextAreaElement>()
const picker = ref<HTMLInputElement>()

const WIDTH = 380
const HEIGHT = 460
/** Below or above the image when it fits, else beside it, else over it. */
const place = computed(() => {
  const dom = props.editor.view.nodeDOM(props.pos) as HTMLElement | null
  const frame = dom?.querySelector('.image-frame') ?? dom
  const r = pageRect(frame ?? props.editor.view.coordsAtPos(props.pos))
  const { width: vw, height: vh } = pageWindow()
  const clampTop = (y: number) => Math.max(8, Math.min(y, vh - HEIGHT - 8))
  const clampLeft = (x: number) => Math.max(8, Math.min(x, vw - WIDTH - 8))
  let left = clampLeft(r.left)
  let top: number
  if (r.bottom + HEIGHT + 8 < vh) top = r.bottom + 8
  else if (r.top - HEIGHT - 8 > 0) top = r.top - HEIGHT - 8
  else {
    top = clampTop(r.top)
    if (r.right + WIDTH + 16 < vw) left = r.right + 16
    else if (r.left - WIDTH - 16 > 0) left = r.left - WIDTH - 16
  }
  return { left: `${left}px`, top: `${top}px` }
})

function set(attrs: Partial<ImageAttrs>) {
  if (props.locked) return
  props.editor.commands.updateImage(props.pos, attrs)
}

/** Back to the text at `pos`, focused at once so the next key typed lands there. */
function back(pos: number) {
  const view = props.editor.view
  emit('close')
  const at = view.state.doc.resolve(Math.min(pos, view.state.doc.content.size))
  view.dispatch(view.state.tr.setSelection(TextSelection.near(at)))
  view.focus()
}
/** Back to the text, the caret just after the image. */
function close() {
  const node = props.editor.state.doc.nodeAt(props.pos)
  back(node?.type.name === 'image' ? props.pos + node.nodeSize : props.pos)
}
function remove() {
  removeImage(props.editor.view, props.pos)
  back(props.pos)
}

async function replace(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  const [made] = await props.upload(files)
  if (made?.src) {
    src.value = made.src
    set({ src: made.src })
  }
}

function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  close()
}
onMounted(() => {
  if (!start) {
    emit('close')
    return
  }
  // At once, so a key typed right after a paste lands here and not on the image; and again a
  // frame later, as the click that opened the popover ends after it appears.
  const focus = () => (props.locked ? popover.value : altInput.value)?.focus()
  focus()
  requestAnimationFrame(focus)
  window.addEventListener('keydown', onEscape, true)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape, true))
</script>

<template>
  <Teleport to="body">
    <div class="image-backdrop" @mousedown.prevent="close" />
    <div
      ref="popover"
      class="image-popover"
      role="dialog"
      tabindex="-1"
      :aria-label="t('sceneImages.title')"
      :style="place"
      data-testid="image-popover"
    >
      <div v-if="web" class="web">
        <p>{{ t('sceneImages.webNote') }}</p>
        <button
          v-if="!locked"
          type="button"
          class="shiro-button"
          :disabled="copying"
          @click="saveCopy"
        >
          {{ copying ? t('sceneImages.savingCopy') : t('sceneImages.saveCopy') }}
        </button>
      </div>
      <p v-else-if="pixels" class="info" :class="{ low: dpi !== null && dpi < PRINT_DPI }">
        {{ t('sceneImages.pixels', { width: n(pixels.width), height: n(pixels.height) }) }}
        <template v-if="dpi !== null">
          ·
          {{
            dpi < PRINT_DPI
              ? t('sceneImages.lowDpi', { dpi: n(dpi), trim: trimText })
              : t('sceneImages.dpi', { dpi: n(dpi), trim: trimText })
          }}
        </template>
      </p>
      <label class="shiro-field">
        {{ t('sceneImages.alt') }}
        <textarea
          ref="altInput"
          v-model="alt"
          class="shiro-input area"
          name="alt"
          rows="2"
          :readonly="locked"
          @input="set({ alt })"
          @keydown.enter.exact.prevent="close"
        />
        <small>{{ t('sceneImages.altHint') }}</small>
      </label>
      <p v-if="!alt.trim()" class="warn">{{ t('sceneImages.noAlt') }}</p>
      <label class="shiro-field">
        {{ t('sceneImages.caption') }}
        <input
          v-model="caption"
          class="shiro-input"
          name="caption"
          :placeholder="t('sceneImages.captionPlaceholder')"
          :readonly="locked"
          @input="set({ caption })"
          @keydown.enter.prevent="close"
        />
      </label>
      <fieldset class="group" :disabled="locked || whole">
        <legend class="shiro-group-label">{{ t('sceneImages.size') }}</legend>
        <div class="choices">
          <label v-for="w in IMAGE_WIDTHS" :key="w" class="choice">
            <input v-model="width" type="radio" name="width" :value="w" @change="set({ width })" />
            <span>{{ t(`sceneImages.sizes.${w}`) }}</span>
            <small>{{ t('sceneImages.percent', { n: w }) }}</small>
          </label>
        </div>
      </fieldset>
      <fieldset class="group" :disabled="locked">
        <legend class="shiro-group-label">{{ t('sceneImages.placement') }}</legend>
        <div class="choices">
          <label v-for="p in PLACEMENTS" :key="p" class="choice">
            <input
              v-model="placement"
              type="radio"
              name="placement"
              :value="p"
              @change="set({ placement })"
            />
            <span>{{ t(`sceneImages.placements.${p}`) }}</span>
          </label>
        </div>
        <small class="hint">{{ t(`sceneImages.placementHints.${placement}`) }}</small>
      </fieldset>
      <div class="actions">
        <template v-if="!locked">
          <button type="button" class="link danger" @click="remove">
            {{ t('sceneImages.remove') }}
          </button>
          <button type="button" class="link" @click="picker?.click()">
            {{ t('sceneImages.replace') }}
          </button>
          <input
            ref="picker"
            type="file"
            accept="image/*"
            hidden
            data-testid="image-replace"
            @change="replace"
          />
        </template>
        <button type="button" class="shiro-button primary" @click="close">
          {{ t('sceneImages.done') }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.image-backdrop {
  position: fixed;
  inset: 0;
  z-index: 44;
}
.image-popover {
  position: fixed;
  z-index: 45;
  width: 380px;
  max-width: calc(100 * var(--vw) - 16px);
  max-height: calc(100 * var(--vh) - 16px);
  overflow-y: auto;
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
  outline: none;
}
.shiro-field {
  margin-bottom: 12px;
}
.web,
.info {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.web p {
  margin: 0 0 8px;
}
.info.low {
  color: var(--danger);
}
.area {
  height: auto;
  padding: 6px 10px;
  resize: vertical;
  font: var(--type-ui-body);
}
.warn {
  margin: -6px 0 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.group {
  margin: 0 0 12px;
  padding: 0;
  border: 0;
}
.group:disabled .choices {
  opacity: 0.5;
}
.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.choice {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  min-width: 64px;
  padding: 5px 10px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.choice small {
  color: var(--ink-muted);
}
.choice input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.choice:has(input:checked) {
  border-color: var(--ink);
  background: var(--sheet-sunken);
}
.choice:has(input:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.hint {
  display: block;
  margin-top: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 12px;
  margin-top: 4px;
}
.link:first-child {
  margin-right: auto;
}
.link:hover {
  color: var(--ink);
}
.link.danger:hover {
  color: var(--danger);
}
.link:focus-visible,
.actions .shiro-button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
