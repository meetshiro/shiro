<script setup lang="ts">
import { computed, ref } from 'vue'
import { ImagePlus, ImageUp, Trash2 } from 'lucide-vue-next'
import { dragTakes, fileDrag } from '../../drop/fileDrag'
import { droppedFiles } from '../../drop/scan'
import DropSpot from './DropSpot.vue'

/**
 * The one way an image with a placeholder is shown (the Publish cover, a pen name's photo).
 *
 * The frame is a lifted card (`.shiro-image-slot` in base.css). Empty, the whole card is the
 * button (`.shiro-image-empty`): a faint dashed edge inset from its rim, an image mark, what is
 * missing and how to add it. Click to choose, or drop an image on it. With an image, Replace (and
 * Remove, when `removeLabel` is given) float at its foot while it is pointed at or focused, and
 * always by touch. While a file is dragged the card shows itself as a drop spot, grey with
 * `refuseLabel` when the file is something it does not take.
 *
 * The parent gives the frame its size (a class on this component). `testid` names the parts:
 * `{testid}-drop` (the frame), `{testid}-upload` (the button that chooses), `{testid}-input`.
 */
const props = withDefaults(
  defineProps<{
    src?: string | null
    alt?: string
    /** Empty: what is missing ("No cover yet"). */
    label?: string
    /** Empty: how to add it ("Drop an image or click to choose"). */
    hint?: string
    /** The empty button's name for a screen reader when no label shows. */
    chooseLabel?: string
    replaceLabel: string
    /** Given, a Remove button sits beside Replace. */
    removeLabel?: string
    dropLabel?: string
    dropReplaceLabel?: string
    /** Said over the card while a file it does not take is dragged. */
    refuseLabel?: string
    /** The types it takes, as for an input's `accept`. */
    accept?: string
    busy?: boolean
    round?: boolean
    markSize?: number
    testid?: string
  }>(),
  {
    src: null,
    alt: '',
    label: undefined,
    hint: undefined,
    chooseLabel: undefined,
    removeLabel: undefined,
    dropLabel: undefined,
    dropReplaceLabel: undefined,
    refuseLabel: undefined,
    accept: 'image/jpeg,image/png',
    markSize: 24,
    testid: undefined,
  },
)
const emit = defineEmits<{ file: [file: File]; remove: [] }>()

const picker = ref<HTMLInputElement>()
const types = computed(() => props.accept.split(',').map((s) => s.trim()))
const takes = (mime: string) =>
  types.value.some((a) => (a.endsWith('/*') ? mime.startsWith(a.slice(0, -1)) : mime === a))
const refused = computed(() =>
  fileDrag.active && props.refuseLabel && !dragTakes(takes) ? props.refuseLabel : null,
)
const id = (part: string) => (props.testid ? `${props.testid}-${part}` : undefined)

function choose() {
  if (!props.busy) picker.value?.click()
}
function onOver(e: DragEvent) {
  if (![...(e.dataTransfer?.types ?? [])].includes('Files') || refused.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) emit('file', file)
}
function onDrop(e: DragEvent) {
  e.preventDefault()
  const files = droppedFiles(e.dataTransfer)
  // A file it takes wins; anything else goes on, for the parent to say why it will not do.
  const file = files.find((f) => takes(f.type)) ?? files[0]
  if (file) emit('file', file)
}
</script>

<template>
  <div
    class="shiro-image-slot image-slot"
    :class="{ round, busy, dragging: fileDrag.active }"
    :data-testid="id('drop')"
    @dragover="onOver"
    @drop="onDrop"
  >
    <template v-if="src">
      <img :src="src" :alt="alt" />
      <div class="tools">
        <button
          type="button"
          class="tool replace"
          :title="replaceLabel"
          :data-testid="id('upload')"
          :disabled="busy"
          @click="choose"
        >
          <ImageUp :size="16" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ replaceLabel }}</span>
        </button>
        <button
          v-if="removeLabel"
          type="button"
          class="tool icon"
          :aria-label="removeLabel"
          :title="removeLabel"
          :disabled="busy"
          @click="emit('remove')"
        >
          <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </template>
    <button
      v-else
      type="button"
      class="shiro-image-empty choose"
      :class="{ round }"
      :aria-label="label ? undefined : chooseLabel"
      :title="label ? undefined : chooseLabel"
      :data-testid="id('upload')"
      :disabled="busy"
      @click="choose"
    >
      <ImagePlus class="mark" :size="markSize" :stroke-width="1.5" aria-hidden="true" />
      <span v-if="label" class="none">{{ label }}</span>
      <span v-if="hint" class="hint">{{ hint }}</span>
    </button>
    <DropSpot :label="src ? dropReplaceLabel : dropLabel" :refuse="refused" />
    <input
      ref="picker"
      type="file"
      :accept="accept"
      class="sr-only"
      tabindex="-1"
      aria-hidden="true"
      :data-testid="id('input')"
      @change="onPick"
    />
  </div>
</template>

<style scoped>
.image-slot {
  container-type: inline-size;
}
.image-slot.busy {
  opacity: 0.6;
}
.choose {
  position: absolute;
  inset: 0;
}
.choose:disabled {
  cursor: progress;
}

/* With an image: Replace (and Remove) float at its foot while it is pointed at. */
.tools {
  position: absolute;
  inset: auto 0 0 0;
  display: flex;
  justify-content: center;
  gap: 6px;
  padding: 28px 10px 10px;
  background: linear-gradient(to top, color-mix(in srgb, black 28%, transparent), transparent);
  opacity: 0;
  transform: translateY(4px);
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}
.image-slot:hover .tools,
.image-slot:focus-within .tools {
  opacity: 1;
  transform: none;
}
@media (hover: none) {
  .tools {
    opacity: 1;
    transform: none;
  }
}
.image-slot.dragging .tools {
  opacity: 0;
}
.tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--panel) 90%, transparent);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  box-shadow: var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.tool.icon {
  flex: none;
  width: 32px;
  padding: 0;
  justify-content: center;
}
/* On a narrow card (a pen name's photo) Replace keeps only its mark; its name stays for a screen
   reader and shows as the tooltip. */
@container (max-width: 199px) {
  .tool.replace {
    flex: none;
    width: 32px;
    padding: 0;
    justify-content: center;
  }
  .tool.replace span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
.tool:hover {
  background: var(--panel);
}
.tool.icon:hover {
  color: var(--danger);
}
.tool:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.tool:disabled {
  cursor: progress;
}

@media (prefers-reduced-motion: reduce) {
  .tools {
    transition: none;
  }
}
</style>
