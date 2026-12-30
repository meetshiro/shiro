<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuTrigger,
  Slot,
} from 'reka-ui'
import { nextTick, onBeforeUnmount, ref } from 'vue'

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

// The menu is built the first time it is asked for, not with the thing: a list draws one per row,
// and reka's menu (root, trigger, anchor, popper) cost more than the row itself. An outline of a
// hundred scenes opened three times slower on a phone for menus nobody had opened (mobile speed,
// 2026-12-30). Until then the thing wears a light stand-in that hears the same asks, a right-click,
// a long press or the keyboard's menu key, builds the menu and hands the ask on to it.
const built = ref(false)
const trigger = ref<{ $el?: Element } | null>(null)
/** The thing again once the menu is built (the stand-in's element is replaced by the trigger's). */
async function build(): Promise<HTMLElement | null> {
  built.value = true
  await nextTick()
  const el = trigger.value?.$el
  return el instanceof HTMLElement ? el : null
}
/** A right-click before the menu is built: build it and open it where the pointer is. */
async function lazyMenu(e: MouseEvent) {
  stopPress()
  e.stopPropagation()
  if (props.disabled) return
  e.preventDefault()
  if (onNativeKey(e)) return
  const hadFocus = document.activeElement === e.currentTarget
  const el = await build()
  if (!el) return
  if (hadFocus) el.focus({ preventScroll: true })
  el.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: e.clientX,
      clientY: e.clientY,
    }),
  )
}
// A long press on touch, which reka's trigger times itself once it is there: the same delay, and
// a move, a lift or a cancel stops it as reka's does.
const PRESS_OPEN = 700
let press = 0
const stopPress = () => window.clearTimeout(press)
function lazyDown(e: PointerEvent) {
  if (props.disabled || e.pointerType === 'mouse') return
  // The row's own menu wins over the list's around it: the first stand-in to hear the press keeps it.
  const pressed = e as PointerEvent & { itemMenu?: true }
  if (pressed.itemMenu) return
  pressed.itemMenu = true
  stopPress()
  const { clientX, clientY } = e
  press = window.setTimeout(async () => {
    const el = await build()
    el?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }),
    )
  }, PRESS_OPEN)
}
onBeforeUnmount(stopPress)
/** Shift F10 or the menu key before the menu is built: build it, then open it as below. */
async function lazyKey(e: KeyboardEvent) {
  if (props.disabled) return
  if (!((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu')) return
  e.preventDefault()
  e.stopPropagation()
  const el = await build()
  if (!el) return
  el.focus({ preventScroll: true })
  openUnder(el)
}
/** The system's keyboard menu event with no place, which the keydown has already answered. */
function onNativeKey(e: MouseEvent) {
  return e.isTrusted && !e.clientX && !e.clientY && !e.screenX && !e.screenY
}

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
  openUnder(el)
}
function openUnder(el: HTMLElement) {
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
  <Slot
    v-if="!built"
    style="-webkit-touch-callout: none"
    @keydown="lazyKey"
    @contextmenu="lazyMenu"
    @pointerdown="lazyDown"
    @pointermove="stopPress"
    @pointerup="stopPress"
    @pointercancel="stopPress"
  >
    <slot />
  </Slot>
  <ContextMenuRoot v-else :modal="false" @update:open="onOpen">
    <ContextMenuTrigger
      ref="trigger"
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
