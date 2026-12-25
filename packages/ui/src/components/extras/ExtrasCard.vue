<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatMoney } from '@shiro/core'
import { useBackend } from '../../backend/types'
import type { BentoSize, ExtraItem } from '../../extras/catalogue'
import { KIND_COLOR, labelOf, type CardLabel } from '../../extras/catalogue'
import { useExtrasStore } from '../../stores/extras'
import ExtrasCover from './ExtrasCover.vue'

// One card on the Extras shelf (2A): a tall picture from the item itself, its title over a soft
// shade, its kind in the kind's colour (3A) with who made it, and one status chip. The
// description waits on the item's page. The whole card opens it.
const props = defineProps<{ item: ExtraItem; busy?: string; size?: BentoSize }>()
/** A bento tile wider than one cell has room for the item's line under its title. */
const roomy = computed(() => props.size === 'big' || props.size === 'wide' || props.size === 'band')
const emit = defineEmits<{ open: [] }>()
const { t } = useI18n()
const extras = useExtrasStore()
const backend = useBackend()
const LABEL: Record<Exclude<CardLabel, 'price'>, string> = {
  update: 'updateReady',
  yours: 'yours',
  inCloud: 'inCloud',
  freePart: 'freePart',
  builtIn: 'builtIn',
  installed: 'installed',
  free: 'free',
}

/**
 * One label per card (docs/extras.md): free, installed, an update, or for Shiro's products, its
 * price once, "In Shiro Cloud" when plans include it, or "Yours". A phone store build shows no price, only that the free part is free.
 */
const label = computed(() => labelOf(props.item, !!backend.store))
const status = computed(() => {
  const x = props.item
  if (props.busy) return props.busy
  if (label.value === 'price')
    return t('extras.once', {
      price: formatMoney(x.offer!.prices[extras.currency], extras.currency, extras.locale),
    })
  return t(`extras.${LABEL[label.value]}`)
})
const held = computed(() => !props.busy && ['yours', 'builtIn', 'installed'].includes(label.value))
const maker = computed(() =>
  props.item.maker === null
    ? t('extras.byShiro')
    : t('extras.by', { name: props.item.maker || t('extras.aWriter') }),
)
/** Pictures from a nook are dark enough under the shade; drawn covers keep the page's ink. */
const pictured = computed(() => !!props.item.cover || props.item.kind === 'retreat')
</script>

<template>
  <li class="extras-card" :class="size" :style="{ '--kind': KIND_COLOR[item.tab] }">
    <button
      type="button"
      class="hit"
      :class="{ pictured }"
      :data-testid="`extras-card-${item.key}`"
      :aria-label="`${item.title}, ${status}`"
      :title="item.description || undefined"
      @click="emit('open')"
    >
      <ExtrasCover :item="item" class="cover" />
      <span class="shade" aria-hidden="true" />
      <span class="edge" aria-hidden="true" />
      <span class="status" :class="{ held, busy: !!busy }">
        <Check v-if="held" :size="12" :stroke-width="2.4" aria-hidden="true" />
        {{ status }}
      </span>
      <span class="text">
        <span class="title">{{ item.title }}</span>
        <span v-if="roomy && item.description" class="line">{{ item.description }}</span>
        <span class="kind">
          <i class="dot" aria-hidden="true" />{{ t(`extras.kinds.${item.tab}`) }} · {{ maker }}
        </span>
        <span v-if="item.maker !== null || item.ai || item.runsCode" class="chips">
          <span v-if="item.maker !== null" class="chip">{{ t('extras.community') }}</span>
          <span v-if="item.ai" class="chip">{{ t('extras.usesAi') }}</span>
          <span v-if="item.runsCode" class="chip">{{ t('settings.plugins.runsCode') }}</span>
        </span>
      </span>
    </button>
  </li>
</template>

<style scoped>
.extras-card {
  min-width: 0;
  list-style: none;
}
.hit {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 3 / 4;
  padding: 0;
  border: 0;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
  color: var(--focus-dusk-ink);
  text-align: left;
  overflow: hidden;
  cursor: pointer;
}
/* In the Nooks bento a card fills its tile, whatever its shape. */
.extras-card:is(.big, .wide, .one, .band) {
  height: 100%;
}
:is(.big, .wide, .one, .band) .hit {
  height: 100%;
  aspect-ratio: auto;
}
.big .title {
  font-size: 32px;
  line-height: 36px;
}
.wide .title,
.band .title {
  font-size: 26px;
  line-height: 30px;
}
.line {
  max-width: 46ch;
  font: var(--type-ui-body);
  opacity: 0.85;
  text-wrap: pretty;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.wide .line,
.band .line {
  -webkit-line-clamp: 1;
  line-clamp: 1;
}
.big .text {
  left: 20px;
  right: 20px;
  bottom: 18px;
  gap: 5px;
}
.hit:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.cover {
  position: absolute;
  inset: 0;
  height: 100%;
  transition: transform var(--dur-drawer) var(--ease);
}
.hit:hover .cover {
  transform: scale(1.03);
}
/* A soft shade so the title reads over any picture; lighter over drawn covers. */
.shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 42%, rgb(8 8 12 / 0.72) 100%);
}
.hit:not(.pictured) .shade {
  background: linear-gradient(180deg, transparent 50%, rgb(8 8 12 / 0.6) 100%);
}
/* The kind's colour on the top edge (3A). */
.edge {
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: var(--kind);
}
.status {
  position: absolute;
  top: 10px;
  right: 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: calc(100% - 20px);
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 92%, transparent);
  color: var(--ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.status.busy {
  color: var(--ink-muted);
}
.text {
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.title {
  font: 400 21px/24px var(--font-serif);
  text-wrap: balance;
  text-shadow: 0 1px 8px rgb(0 0 0 / 0.25);
}
.kind {
  display: flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  opacity: 0.9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--kind);
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--focus-dusk-ink) 70%, transparent);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}
.chip {
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--focus-dusk-ink) 18%, transparent);
  font: var(--type-ui-meta);
}
@media (prefers-reduced-motion: reduce) {
  .cover {
    transition: none;
  }
  .hit:hover .cover {
    transform: none;
  }
}
</style>
