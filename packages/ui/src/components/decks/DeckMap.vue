<script setup lang="ts">
import { deckGraph, type DeckEdition } from '@shiro/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DeckFace from './DeckFace.vue'
import { pageRect } from '../../uiZoom'

// The deck's map (docs/decks.md): its categories side by side in the deck's order, and, for the
// card picked, where it sends you (solid lines, to the right of it or not) and what leads to it
// (dotted). A card's own pair is marked. Click a card to pick it, again to open it.
const props = defineProps<{ edition: DeckEdition; selected: string | null }>()
const emit = defineEmits<{ select: [id: string]; open: [id: string] }>()
const { t } = useI18n()

const g = computed(() => deckGraph(props.edition))
const columns = computed(() =>
  props.edition.categories.map((c) => ({ ...c, cards: g.value.inCategory(c.id) })),
)
const pick = computed(() =>
  props.selected && g.value.card(props.selected) ? props.selected : null,
)
const outIds = computed(() => new Set(pick.value ? g.value.next(pick.value).map((c) => c.id) : []))
const inIds = computed(() => new Set(pick.value ? g.value.before(pick.value).map((c) => c.id) : []))
const pairId = computed(() => (pick.value ? g.value.pair(pick.value)?.id : undefined))

function role(id: string) {
  if (id === pick.value) return 'picked'
  if (outIds.value.has(id)) return 'out'
  if (inIds.value.has(id)) return 'in'
  if (id === pairId.value) return 'pair'
  return pick.value ? 'dim' : ''
}

const box = ref<HTMLElement>()
const lines = ref<{ d: string; kind: 'out' | 'in' }[]>([])
const size = ref({ w: 0, h: 0 })

function measure() {
  const root = box.value
  const id = pick.value
  if (!root) return
  size.value = { w: root.scrollWidth, h: root.scrollHeight }
  if (!id) return void (lines.value = [])
  const base = pageRect(root)
  const at = (cid: string) => {
    const el = root.querySelector<HTMLElement>(`[data-card="${CSS.escape(cid)}"]`)
    if (!el) return null
    const r = pageRect(el)
    const x = r.left - base.left + root.scrollLeft
    const y = r.top - base.top + root.scrollTop
    return { l: x, r: x + r.width, y: y + r.height / 2 }
  }
  const from = at(id)
  if (!from) return void (lines.value = [])
  const curve = (
    a: { l: number; r: number; y: number },
    b: { l: number; r: number; y: number },
  ) => {
    // Rightward links leave from the right edge; links back in the deck loop out to the left.
    if (b.l >= a.r - 4) {
      const mid = (a.r + b.l) / 2
      return `M${a.r},${a.y} C${mid},${a.y} ${mid},${b.y} ${b.l},${b.y}`
    }
    const out = Math.min(a.l, b.l) - 28
    return `M${a.l},${a.y} C${out},${a.y} ${out},${b.y} ${b.l},${b.y}`
  }
  const out: { d: string; kind: 'out' | 'in' }[] = []
  for (const c of g.value.next(id)) {
    const b = at(c.id)
    if (b) out.push({ d: curve(from, b), kind: 'out' })
  }
  for (const c of g.value.before(id)) {
    const a = at(c.id)
    if (a) out.push({ d: curve(a, from), kind: 'in' })
  }
  lines.value = out
}

let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => measure())
  if (box.value) ro.observe(box.value)
  void nextTick(measure)
  if (pick.value)
    box.value
      ?.querySelector(`[data-card="${CSS.escape(pick.value)}"]`)
      ?.scrollIntoView({ block: 'center', inline: 'center' })
})
onBeforeUnmount(() => ro?.disconnect())
watch(pick, () => nextTick(measure))

function click(id: string) {
  if (id === pick.value) emit('open', id)
  else emit('select', id)
}
</script>

<template>
  <div class="deck-map" data-testid="deck-map">
    <p class="legend">
      <span class="key out" />{{ t('decks.map.out') }} <span class="key in" />{{
        t('decks.map.in')
      }}
      <span class="hint">{{ t('decks.map.hint') }}</span>
    </p>
    <div ref="box" class="cols">
      <svg class="links" :width="size.w" :height="size.h" aria-hidden="true">
        <defs>
          <marker
            id="deck-arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 Z" class="tip" />
          </marker>
        </defs>
        <path
          v-for="(l, i) in lines"
          :key="i"
          :d="l.d"
          :class="l.kind"
          marker-end="url(#deck-arrow)"
        />
      </svg>
      <section v-for="c in columns" :key="c.id" class="col">
        <h3>
          {{ c.name }}
          <small>{{ c.hint }}</small>
        </h3>
        <ol>
          <li v-for="card in c.cards" :key="card.id">
            <button
              type="button"
              :data-card="card.id"
              :class="role(card.id)"
              :aria-pressed="card.id === pick"
              @click="click(card.id)"
            >
              <DeckFace :file="card.front" alt="" class="thumb" />
              <span class="words">
                <b>{{ card.id }}</b>
                <span>{{ card.name }}</span>
              </span>
            </button>
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>

<style scoped>
.deck-map {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  height: 100%;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0;
  font: var(--type-ui-meta);
  opacity: 0.75;
}
.key {
  width: 22px;
  border-top: 2px solid var(--focus-dusk-ink);
}
.key.in {
  border-top-style: dotted;
  opacity: 0.7;
}
.hint {
  opacity: 0.7;
  margin-left: 8px;
}
.cols {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(180px, 1fr);
  gap: var(--space-6);
  padding: 4px 4px var(--space-4) 36px;
}
.links {
  position: absolute;
  inset: 0 auto auto 0;
  pointer-events: none;
  overflow: visible;
}
.links path {
  fill: none;
  stroke: var(--focus-dusk-ink);
  stroke-width: 1.6;
}
.links path.in {
  stroke-dasharray: 2 4;
  opacity: 0.6;
}
.links .tip {
  fill: var(--focus-dusk-ink);
  stroke: none;
}
.col h3 {
  margin: 0 0 var(--space-2);
  font: 500 17px/1.2 var(--font-serif);
}
.col h3 small {
  display: block;
  font: var(--type-ui-meta);
  opacity: 0.6;
}
ol {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
li button {
  position: relative;
  display: grid;
  grid-template-columns: 26px 1fr;
  gap: 8px;
  align-items: center;
  width: 100%;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    opacity 200ms var(--ease),
    background 200ms var(--ease);
}
li button:hover {
  background: color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
}
.thumb {
  --deck-radius: 2px;
}
.words {
  display: flex;
  gap: 6px;
  min-width: 0;
  font: var(--type-ui-meta);
}
.words b {
  flex: none;
  font-variant-numeric: tabular-nums;
}
.words span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
button.picked {
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
}
button.out,
button.in {
  background: color-mix(in srgb, var(--focus-dusk-ink) 16%, transparent);
}
button.pair {
  outline: 1px dashed color-mix(in srgb, var(--focus-dusk-ink) 50%, transparent);
}
button.dim {
  opacity: 0.35;
}
</style>
