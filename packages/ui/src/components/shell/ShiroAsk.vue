<script setup lang="ts">
import { droppedFiles } from '../../drop/scan'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import BrandArt from '../base/BrandArt.vue'
import DropSpot from '../base/DropSpot.vue'
import { chatDrop, chatTakes, dragTakes, fileDrag } from '../../drop/fileDrag'
import { chatItems, itemDrag, itemOf } from '../../drop/itemDrag'

// The closed chat: a small ensō seal in the sheet's bottom corner. Hovered, it says "Ask Shiro";
// clicked, it opens the panel. While Shiro works the ensō turns vermilion, and a dot says a reply
// came while the panel was closed.
defineProps<{ lifted?: boolean }>()
const emit = defineEmits<{ open: [] }>()

const { t } = useI18n()
const ui = useUiStore()
const shiro = useShiroStore()

const working = computed(() => shiro.busy || shiro.waiting)

/** A reply finished while the panel was closed. */
const unread = ref(false)
watch(working, (now, was) => {
  if (was && !now && !ui.shiroOpen) unread.value = true
})

const dropRefused = computed(() =>
  fileDrag.active && !dragTakes(chatTakes) ? t('dropSpot.chatCannot') : null,
)
function onDragOver(e: DragEvent) {
  if (itemOf(e)) {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'link'
    itemDrag.hint = t('drag.addToMessage')
    return
  }
  if (!e.dataTransfer?.types.includes('Files') || dropRefused.value) return
  e.preventDefault()
  e.dataTransfer.dropEffect = 'copy'
}
// Files dropped on the seal open the chat with them in the message (pick 3A).
function onSealDrop(e: DragEvent) {
  const item = itemOf(e)
  if (item) {
    e.preventDefault()
    itemDrag.hint = ''
    chatItems.value = [...chatItems.value, item]
    openPanel()
    return
  }
  const files = droppedFiles(e.dataTransfer)
  if (!files.length) return
  e.preventDefault()
  chatDrop.value = files
  openPanel()
}
function openPanel() {
  unread.value = false
  emit('open')
}
</script>

<template>
  <div class="shiro-ask" :class="{ lifted }" data-testid="shiro-ask" data-text-place="chat">
    <button
      type="button"
      class="ask-seal"
      :aria-label="unread ? t('shiro.ask.unread') : t('shiro.ask.label')"
      data-testid="shiro-toggle"
      @click="openPanel"
      @dragover="onDragOver"
      @drop="onSealDrop"
      @dragleave="itemDrag.item && (itemDrag.hint = '')"
    >
      <DropSpot
        :label="t('dropSpot.ask')"
        :refuse="dropRefused"
        :items="() => true"
        :item-label="t('drag.spot.chat')"
        compact
        tip="before"
      />
      <BrandArt :name="working ? 'thinking' : 'enso-small'" class="ask-enso" :class="{ working }" />
      <span class="ask-words"
        ><span>{{ t('shiro.ask.label') }}</span></span
      >
      <span v-if="unread" class="ask-dot" data-testid="shiro-unread" />
    </button>
  </div>
</template>

<style scoped>
.shiro-ask {
  position: absolute;
  right: 20px;
  bottom: 20px;
  /* Above a drawer lying over the text (8). */
  z-index: 9;
  display: flex;
  justify-content: flex-end;
  pointer-events: none;
}
/* In Write, it sits above the scene stepper and the footer line. */
.shiro-ask.lifted {
  bottom: 92px;
}
.shiro-ask > * {
  pointer-events: auto;
}

.ask-seal {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 9px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    0 2px 10px color-mix(in srgb, var(--ink) 8%, transparent);
  color: var(--ink);
  cursor: pointer;
  transition:
    box-shadow var(--dur-slide, 0.18s) var(--ease, ease),
    padding var(--dur-slide, 0.18s) var(--ease, ease);
}
.ask-seal:hover,
.ask-seal:focus-visible {
  padding-right: 12px;
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
}
.ask-seal:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.ask-enso {
  flex: none;
  width: 18px;
  height: 18px;
  color: var(--ink);
}
.ask-enso.working {
  color: var(--vermilion);
}
/* The words stay folded until the seal is hovered or reached from the keyboard. */
.ask-words {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  max-width: 0;
  overflow: hidden;
  white-space: nowrap;
  opacity: 0;
  font: var(--type-ui-body);
  transition:
    max-width var(--dur-slide, 0.18s) var(--ease, ease),
    opacity var(--dur-slide, 0.18s) var(--ease, ease),
    margin var(--dur-slide, 0.18s) var(--ease, ease);
}
.ask-seal:hover .ask-words,
.ask-seal:focus-visible .ask-words {
  max-width: 200px;
  margin-left: 8px;
  opacity: 1;
}
.ask-dot {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vermilion);
  box-shadow: 0 0 0 2px var(--sheet);
}
</style>
