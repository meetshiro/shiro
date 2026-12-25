<script setup lang="ts">
import { DropdownMenuSubTrigger } from 'reka-ui'

// The row that opens a submenu, for every submenu of the app: reka's, with the pointer given time
// and a true heading to reach the submenu's far rows on a straight path across the menu's rows.
// reka keeps the submenu open while the pointer crosses the menu toward it, inside the triangle
// from where it left the row to the submenu's near edge, for `graceDuration`, and only while the
// pointer is heading the submenu's way. Its 300 ms is too short for a row at the submenu's foot
// at an ordinary pace (a second end to end). And it learns the heading from the menu's own moves
// after the row under the pointer has acted on them, never from a move that lands straight in the
// submenu, so the first move off this row is judged on an old heading: right, before any, while
// the submenu opens to the left by a window's right edge. The menu is told the heading as the
// pointer leaves the row. Outside the triangle, or heading away, the menu answers as before.
const GRACE_MS = 1000

function heading(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const menu = (e.currentTarget as Element).closest('[data-reka-menu-content]')
  menu?.dispatchEvent(
    new PointerEvent('pointermove', {
      pointerType: 'mouse',
      clientX: e.clientX,
      clientY: e.clientY,
    }),
  )
}
</script>

<template>
  <DropdownMenuSubTrigger :grace-duration="GRACE_MS" @pointerleave.capture="heading">
    <slot />
  </DropdownMenuSubTrigger>
</template>
