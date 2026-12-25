<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { boundsOf } from '../../onboarding/tours'
import { tipLit } from '../../onboarding/tipLight'

/**
 * The light a tip casts on the part it is about (docs/onboarding, Tips): the lens tour's ink wash,
 * clear over the part and fading into ink around it, under the notice stack so the tip stays above
 * it. It never holds a click: the app works under it as usual. It follows the part while it moves.
 */
const rect = ref<DOMRect | null>(null)
let raf = 0

watch(
  tipLit,
  (els) => {
    cancelAnimationFrame(raf)
    if (!els?.length) return
    const follow = () => {
      if (els.some((el) => !el.isConnected)) return (tipLit.value = null)
      rect.value = boundsOf(els)
      raf = requestAnimationFrame(follow)
    }
    follow()
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(raf))

const PAD = 6
/** As the tour's: an ellipse clear over the part (its corners too), ending at 62% of its radii. */
const wash = computed(() => {
  const r = rect.value
  if (!r) return {}
  const w = r.width + PAD * 2
  const h = r.height + PAD * 2
  return {
    '--cx': `${r.left + r.width / 2}px`,
    '--cy': `${r.top + r.height / 2}px`,
    '--rw': `${((w / 2) * 1.42 + 12) / 0.62}px`,
    '--rh': `${((h / 2) * 1.42 + 12) / 0.62}px`,
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition name="tip-light">
      <div
        v-if="tipLit && rect"
        class="tip-light"
        :style="wash"
        aria-hidden="true"
        data-testid="tip-light"
      />
    </Transition>
  </Teleport>
</template>

<style scoped>
@property --cx {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
@property --cy {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
@property --rw {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
@property --rh {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
/* Under the notice stack (35), over the app. */
.tip-light {
  position: fixed;
  inset: 0;
  z-index: 34;
  pointer-events: none;
  background: radial-gradient(
    var(--rw) var(--rh) at var(--cx) var(--cy),
    transparent 62%,
    var(--tour-wash) 100%
  );
}
.tip-light-enter-active,
.tip-light-leave-active {
  transition: opacity 280ms var(--ease);
}
.tip-light-enter-from,
.tip-light-leave-to {
  opacity: 0;
}
</style>
