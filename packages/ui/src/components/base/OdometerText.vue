<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { stillMotion } from '../../motion'
import { ODOMETER_DIRECTION, ODOMETER_WINDOW, odometerPieces, type Piece } from '../../odometer'

// A value in the scene panel that rolls to the next scene's value (odometer.ts). `scope` is the
// scene it belongs to: a change that comes with a new scope, or soon after one, rolls; any other
// change (the words counting up as the writer types) just shows. Screen readers read the value
// only, never the roll. With reduced motion nothing rolls.
const props = defineProps<{ text: string; scope?: string | null }>()
const direction = inject(ODOMETER_DIRECTION, null)

const pieces = shallowRef<Piece[] | null>(null)
/** Each roll is new markup, so a roll that interrupts another starts from the value it was going to. */
const run = ref(0)
const dir = ref<1 | -1>(1)
let movedAt = -Infinity
let timer: ReturnType<typeof setTimeout> | undefined

const last = computed(() =>
  (pieces.value ?? []).reduce(
    (most, p, i, all) =>
      typeof p === 'string' ? most : most < 0 || p.at > (all[most] as { at: number }).at ? i : most,
    -1,
  ),
)

function settle() {
  clearTimeout(timer)
  pieces.value = null
}

watch(
  () => [props.text, props.scope] as const,
  ([text, scope], [was, wasScope]) => {
    const now = performance.now()
    if (scope !== wasScope) movedAt = now
    if (text === was) return
    settle()
    if (now - movedAt > ODOMETER_WINDOW || stillMotion()) return
    const next = odometerPieces(was, text)
    if (!next.some((p) => typeof p !== 'string')) return
    dir.value = direction?.value ?? 1
    pieces.value = next
    run.value++
    // A roll in a hidden window never ends: the value is shown plain all the same.
    timer = setTimeout(settle, 1200)
  },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <span class="odometer"
    ><template v-if="!pieces">{{ text }}</template
    ><template v-else
      ><span class="sr-only">{{ text }}</span
      ><span
        :key="run"
        class="odo-run"
        aria-hidden="true"
        data-testid="odometer-roll"
        :style="{ '--odo-dir': dir }"
        ><template v-for="(p, i) in pieces" :key="i"
          ><template v-if="typeof p === 'string'">{{ p }}</template
          ><span v-else class="odo-wheel" :style="{ '--odo-at': p.at }"
            ><span class="odo-to" @animationend="i === last && settle()">{{ p.to }}</span
            ><span v-if="p.from" class="odo-from">{{ p.from }}</span></span
          ></template
        ></span
      ></template
    ></span
  >
</template>

<style scoped>
/* The wheel takes the new value's width at once, so the row settles where it ends; the old value
   leaves over it, clipped above and below only. */
.odo-wheel {
  position: relative;
  display: inline-grid;
  overflow-x: visible;
  overflow-y: clip;
}
.odo-to,
.odo-from {
  white-space: pre;
  animation-duration: var(--dur-drawer);
  animation-timing-function: var(--ease-out);
  animation-fill-mode: both;
  animation-delay: calc(var(--odo-at) * var(--stagger-row));
}
.odo-to {
  animation-name: odo-in;
}
.odo-from {
  position: absolute;
  top: 0;
  left: 0;
  animation-name: odo-out;
}
@keyframes odo-in {
  from {
    opacity: 0;
    transform: translateY(calc(var(--odo-dir) * 100%));
  }
}
@keyframes odo-out {
  to {
    opacity: 0;
    transform: translateY(calc(var(--odo-dir) * -100%));
  }
}
</style>
