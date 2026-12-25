<script setup lang="ts">
import { ContextMenuContent, ContextMenuPortal, ContextMenuRoot, ContextMenuTrigger } from 'reka-ui'
import { ref } from 'vue'

// A thing's menu on right-click (docs/design, "Menus"): the same rows its ⋯ button shows, opened
// where the pointer is. A long press opens it on touch, and Shift F10 or the menu key from the
// keyboard opens it under the focused row. Wraps one element; the rows go in the `items` slot and
// are built from reka's DropdownMenu items (MenuRow), which work in both kinds of menu. Around a
// list, it is the menu of the empty space between its rows, whose own menus win.
const props = defineProps<{ disabled?: boolean; testid?: string }>()
const emit = defineEmits<{
  open: [open: boolean]
  /** The menu closed and is about to give the focus back: `preventDefault` keeps it where it goes. */
  closeAutoFocus: [e: Event]
}>()

/** While its menu shows, the thing wears `data-menu-open`, so it stays lit as under the pointer. */
const open = ref(false)
function onOpen(o: boolean) {
  open.value = o
  emit('open', o)
}

/** From the keyboard: open under the focused element rather than at the window's corner. */
function onKey(e: KeyboardEvent) {
  if (props.disabled) return
  if (!((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu')) return
  const el = e.currentTarget as HTMLElement
  e.preventDefault()
  e.stopPropagation()
  const r = el.getBoundingClientRect()
  el.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: r.left + Math.min(24, r.width / 2),
      clientY: r.bottom,
    }),
  )
}
/** The system's own keyboard menu event carries no place: the keydown above has opened ours. */
function onNative(e: MouseEvent) {
  if (e.isTrusted && !e.clientX && !e.clientY && !e.screenX && !e.screenY) {
    e.preventDefault()
    e.stopPropagation()
  }
}
/** A thing's menu wins over the menu of the space around it (a list's New menu). */
const stop = (e: MouseEvent) => e.stopPropagation()
</script>

<template>
  <ContextMenuRoot :modal="false" @update:open="onOpen">
    <ContextMenuTrigger
      as-child
      :disabled="disabled"
      :data-menu-open="open || undefined"
      @keydown="onKey"
      @contextmenu.capture="onNative"
      @contextmenu="stop"
    >
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent
        class="shiro-menu"
        :data-testid="testid"
        @close-auto-focus="(e: Event) => emit('closeAutoFocus', e)"
      >
        <slot name="items" />
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
