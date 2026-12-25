<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Laptop, Monitor, Smartphone, Tablet } from 'lucide-vue-next'
import { peerName, type PeerView } from '../../stores/presence'

// The people in a place, as small faces in their colours (the outline's rows, the Board's cards):
// a picture, else initials, and one of the writer's own devices as its device's mark. Two at most,
// overlapped; the rest are named on hover.
const props = withDefaults(defineProps<{ peers: PeerView[]; size?: number }>(), { size: 16 })
const { t, locale } = useI18n()
const shown = computed(() => props.peers.slice(0, 2))
const label = computed(() =>
  new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
    props.peers.map((p) => peerName(p, t)),
  ),
)
function icon(p: PeerView) {
  const on = p.device?.on
  if (on === 'iphone' || on === 'android') return Smartphone
  if (on === 'ipad' || on === 'tablet') return Tablet
  return p.device?.app === 'web' ? Monitor : Laptop
}
</script>

<template>
  <span
    v-if="peers.length"
    class="peer-faces"
    :style="{ '--size': `${size}px` }"
    :title="label"
    data-testid="presence-dot"
  >
    <span
      v-for="p in shown"
      :key="p.key"
      class="pf"
      :class="{ away: !!p.away, typing: p.typing && !p.away }"
      :style="{ '--peer': p.colour }"
      aria-hidden="true"
    >
      <component :is="icon(p)" v-if="p.self" :size="Math.round(size * 0.62)" :stroke-width="2" />
      <img v-else-if="p.photo" :src="p.photo" alt="" />
      <template v-else>{{ p.initials.slice(0, 1) }}</template>
    </span>
  </span>
</template>

<style scoped>
.peer-faces {
  display: inline-flex;
  flex: none;
  align-items: center;
}
.pf {
  display: inline-grid;
  place-items: center;
  width: var(--size);
  height: var(--size);
  overflow: hidden;
  border-radius: 50%;
  background: color-mix(in srgb, var(--peer) 22%, var(--sheet));
  box-shadow:
    inset 0 0 0 1.5px var(--peer),
    0 0 0 1.5px var(--sheet);
  color: var(--ink);
  font: var(--type-ui-caption);
  font-size: calc(var(--size) * 0.56);
  font-weight: 600;
  line-height: 1;
}
.pf + .pf {
  margin-left: calc(var(--size) * -0.3);
}
.pf img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pf.away {
  opacity: 0.45;
  filter: grayscale(1);
}
</style>
