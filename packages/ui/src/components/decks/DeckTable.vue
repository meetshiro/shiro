<script setup lang="ts">
import {
  fanOf,
  gather,
  handOf,
  intoLine,
  looseAt,
  noteOn,
  startTable,
  toHand,
  turnOver,
  type DeckEdition,
  type DeckPack,
  type TableLayout,
} from '@shiro/core'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDeckTables } from '../../decks/tables'
import type { TableMove, TableScene } from '../../decks/tableScene'
import { useDecksStore } from '../../stores/decks'

// The table (docs/decks.md, "The table"): the spine laid on a night pond in 3D. The cards not on
// the table are fanned in the hand at the bottom, narrowed by search or by hour. A card dropped
// near the line is pulled into it; anywhere else it stays loose. Click turns a card, double-click
// opens it. Several tables per deck, kept on this device; every move can be undone.
const props = defineProps<{ deck: DeckPack; edition: DeckEdition; reading: string | null }>()
const emit = defineEmits<{ open: [id: string]; flat: [] }>()
const { t, n } = useI18n()
const decks = useDecksStore()
const tables = useDeckTables(
  toRef(() => props.deck.id),
  toRef(() => props.edition),
)
const layout = tables.layout

const stage = ref<HTMLElement | null>(null)
const scene = shallowRef<TableScene | null>(null)
const failed = ref(false)

// ------------------------------------------------------------------------------ the hand

const query = ref('')
const category = ref('')
const hand = computed(() => handOf(props.edition, layout.value))
const fan = computed(() => fanOf(props.edition, hand.value, query.value, category.value))
const card = (id: string) => props.edition.cards.find((c) => c.id === id)
const chips = computed(() =>
  // The extras are never dealt, so they have no chip.
  props.edition.categories
    .filter((c) => !c.extra)
    .map((c) => ({ id: c.id, label: c.hint || c.name, title: c.name })),
)
const counted = computed(() =>
  fan.value.length === hand.value.length
    ? t('decks.table.inHand', { n: n(hand.value.length, 'count') }, hand.value.length)
    : t('decks.table.shown', {
        n: n(fan.value.length, 'count'),
        of: n(hand.value.length, 'count'),
      }),
)

/** Enter in the search lays the best match at the end of the line. */
function layFirst() {
  const c = fan.value[0]
  if (!c) return
  set(intoLine(layout.value, c.id, layout.value.line.length, Date.now()))
}

// ------------------------------------------------------------------------------ moves

const set = (l: TableLayout) => tables.set(l)
function move(m: TableMove) {
  const now = Date.now()
  const l = layout.value
  if (m.kind === 'open') return emit('open', m.id)
  if (m.kind === 'turn') return set(turnOver(l, m.id, now))
  if (m.kind === 'hand') return set(toHand(l, m.id, now))
  if (m.kind === 'line') return set(intoLine(l, m.id, m.at, now))
  set(looseAt(l, m.id, m, now))
}

const asking = ref(false)
function restart() {
  if (!asking.value) return void (asking.value = true)
  asking.value = false
  const l = layout.value
  set(startTable(props.edition, l.id, l.name, Date.now()))
}
const gatherAll = () => set(gather(props.edition, layout.value, Date.now()))

// ------------------------------------------------------------------------------ the scene

const faces = computed(() =>
  props.edition.cards.map((c) => ({
    id: c.id,
    front: decks.url(c.front),
    back: decks.url(c.reverse),
    anchor: c.anchor !== undefined,
  })),
)
const sceneState = computed(() => ({
  line: layout.value.line,
  loose: layout.value.loose,
  hand: hand.value.map((c) => c.id),
  fan: fan.value.map((c) => c.id),
}))

const hovered = ref<string | null>(null)
const scrolls = ref(false)
const notes = new Map<string, HTMLElement>()
const tip = ref<HTMLElement | null>(null)
const focused = ref<string | null>(null)

/** Lays the lines written under the cards, and the name over a card in the hand, on the scene. */
function frame() {
  const s = scene.value
  if (!s) return
  for (const [id, el] of notes) {
    const at = s.foot(id)
    if (!at) {
      el.style.visibility = 'hidden'
      continue
    }
    el.style.visibility = ''
    el.style.transform = `translate(${at.x - at.w / 2}px, ${at.y + 4}px)`
    el.style.width = `${Math.max(80, at.w)}px`
  }
  const h = hovered.value
  if (tip.value) {
    const at = h && hand.value.some((c) => c.id === h) ? s.head(h) : null
    tip.value.style.opacity = at ? '1' : '0'
    if (at) tip.value.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -130%)`
  }
  if (scrolls.value !== s.fanScrolls) scrolls.value = s.fanScrolls
}

onMounted(async () => {
  try {
    const { TableScene } = await import('../../decks/tableScene')
    if (!stage.value) return
    const quiet = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const s = new TableScene(
      stage.value,
      props.deck.colours,
      {
        move,
        hover: (id) => (hovered.value = id),
        frame,
      },
      { quiet },
    )
    s.setFaces(faces.value)
    s.setState(sceneState.value)
    s.setReading(props.reading)
    scene.value = s
  } catch {
    failed.value = true
    emit('flat')
  }
})
onBeforeUnmount(() => scene.value?.dispose())
watch(faces, (f) => scene.value?.setFaces(f))
watch(sceneState, (st) => scene.value?.setState(st))
watch(
  () => props.reading,
  (id) => scene.value?.setReading(id),
)
watch([query, category], () => scene.value?.scrollFan(-999))

const onTableIds = computed(() => [
  ...layout.value.line.map((l) => ({ id: l.id, note: l.note })),
  ...layout.value.loose.map((l) => ({ id: l.id, note: l.note })),
])
function noteRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) notes.set(id, el)
  else notes.delete(id)
}
watch(onTableIds, () => nextTick(() => scene.value?.wake()))
const writeNote = (id: string, v: string) => set(noteOn(layout.value, id, v, Date.now()))

// ------------------------------------------------------------------------------ the tables

const menu = ref(false)
const naming = ref<'new' | 'rename' | null>(null)
const name = ref('')
const asked = ref(false)
function startNaming(kind: 'new' | 'rename') {
  naming.value = kind
  name.value = kind === 'rename' ? layout.value.name : ''
  void nextTick(() => document.getElementById('deck-table-name')?.focus())
}
function saveName() {
  const v = name.value.trim()
  if (naming.value === 'new') tables.create(v || t('decks.table.untitled'))
  else if (naming.value === 'rename' && v) tables.rename(v)
  naming.value = null
  menu.value = false
}
function removeTable() {
  if (!asked.value) return void (asked.value = true)
  asked.value = false
  tables.remove()
  menu.value = false
}
const when = (at: number) =>
  at ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''
function closeMenu(e: PointerEvent) {
  if (!(e.target as HTMLElement).closest('.tables')) {
    menu.value = false
    naming.value = null
    asked.value = false
  }
}
watch(menu, (m) =>
  m
    ? window.addEventListener('pointerdown', closeMenu)
    : window.removeEventListener('pointerdown', closeMenu),
)
onBeforeUnmount(() => window.removeEventListener('pointerdown', closeMenu))

function onKey(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
  if ((e.target as HTMLElement | null)?.closest('input, textarea')) return
  e.preventDefault()
  if (e.shiftKey) tables.redo()
  else tables.undo()
}
</script>

<template>
  <div class="deck-table" data-testid="deck-table" @keydown="onKey">
    <div ref="stage" class="stage">
      <div class="notes">
        <input
          v-for="c in onTableIds"
          :key="c.id"
          :ref="(el) => noteRef(c.id, el)"
          :value="c.note"
          class="note"
          :class="{ filled: !!c.note, hot: hovered === c.id || focused === c.id }"
          :placeholder="t('decks.play.spine.note')"
          :aria-label="t('decks.play.spine.noteFor', { name: card(c.id)?.name ?? c.id })"
          @focus="focused = c.id"
          @blur="focused = null"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
          @change="writeNote(c.id, ($event.target as HTMLInputElement).value)"
        />
      </div>
      <div ref="tip" class="tip" aria-hidden="true">
        <template v-if="hovered && card(hovered)">
          <b>{{ hovered }}</b> {{ card(hovered)?.name }}
        </template>
      </div>

      <div class="hud-bar">
        <div class="hud top">
          <label class="find">
            <Search :size="14" aria-hidden="true" />
            <input
              v-model="query"
              type="search"
              :placeholder="t('decks.find')"
              :aria-label="t('decks.table.findHint')"
              :title="t('decks.table.findHint')"
              data-testid="table-find"
              @keydown.enter="layFirst"
              @keydown.esc="query = ''"
            />
          </label>
          <div class="chips" role="group" :aria-label="t('decks.table.hours')">
            <button type="button" class="chip" :aria-pressed="!category" @click="category = ''">
              {{ t('decks.table.all') }}
            </button>
            <button
              v-for="c in chips"
              :key="c.id"
              type="button"
              class="chip"
              :title="c.title"
              :aria-pressed="category === c.id"
              @click="category = category === c.id ? '' : c.id"
            >
              {{ c.label }}
            </button>
          </div>
          <span class="count" data-testid="table-count">{{ counted }}</span>
        </div>

        <div class="hud side">
          <div class="tables">
            <button
              type="button"
              class="btn"
              :aria-expanded="menu"
              data-testid="table-menu"
              @click="menu = !menu"
            >
              <span class="name">{{ layout.name }}</span>
              <ChevronDown :size="14" aria-hidden="true" />
            </button>
            <div v-if="menu" class="menu" role="menu">
              <button
                v-for="x in tables.tables.value"
                :key="x.id"
                type="button"
                role="menuitemradio"
                :aria-checked="x.id === layout.id"
                class="row"
                @click="(tables.open(x.id), (menu = false))"
              >
                <Check v-if="x.id === layout.id" :size="14" aria-hidden="true" />
                <span v-else class="tick" />
                <span class="label">{{ x.name }}</span>
                <small>{{ when(x.at) }}</small>
              </button>
              <hr />
              <form v-if="naming" class="naming" @submit.prevent="saveName">
                <input
                  id="deck-table-name"
                  v-model="name"
                  :placeholder="t('decks.table.namePlaceholder')"
                  :aria-label="t('decks.table.name')"
                  @keydown.esc="naming = null"
                />
                <button type="submit" class="ok">{{ t('decks.table.ok') }}</button>
              </form>
              <template v-else>
                <button type="button" role="menuitem" class="row" @click="startNaming('new')">
                  <span class="tick" />{{ t('decks.table.new') }}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="row"
                  @click="(tables.duplicate(), (menu = false))"
                >
                  <span class="tick" />{{ t('decks.table.duplicate') }}
                </button>
                <button type="button" role="menuitem" class="row" @click="startNaming('rename')">
                  <span class="tick" />{{ t('decks.table.rename') }}
                </button>
                <button
                  v-if="tables.tables.value.length > 1"
                  type="button"
                  role="menuitem"
                  class="row danger"
                  @click="removeTable"
                >
                  <span class="tick" />{{ asked ? t('decks.table.sure') : t('decks.table.remove') }}
                </button>
              </template>
            </div>
          </div>
          <button type="button" class="btn" data-testid="table-gather" @click="gatherAll">
            {{ t('decks.table.gather') }}
          </button>
          <button type="button" class="btn" @click="restart" @blur="asking = false">
            {{ asking ? t('decks.play.sure') : t('decks.table.restart') }}
          </button>
        </div>
      </div>

      <button
        v-if="scrolls"
        type="button"
        class="scroll left"
        :aria-label="t('decks.table.earlier')"
        @click="scene?.scrollFan(-5)"
      >
        <ChevronLeft :size="16" aria-hidden="true" />
      </button>
      <button
        v-if="scrolls"
        type="button"
        class="scroll right"
        :aria-label="t('decks.table.later')"
        @click="scene?.scrollFan(5)"
      >
        <ChevronRight :size="16" aria-hidden="true" />
      </button>
      <p class="hint">{{ t('decks.table.hint') }}</p>
      <p v-if="failed" class="hint">{{ t('decks.table.failed') }}</p>
    </div>
  </div>
</template>

<style scoped>
/* The table keeps the deck's own colours in both themes, like the rest of the deck. */
.deck-table {
  position: relative;
  flex: 1;
  min-height: 420px;
  display: flex;
}
.stage {
  position: relative;
  flex: 1;
  overflow: hidden;
  border-radius: var(--radius-lg, 14px);
  background: var(--deck-deep);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.stage :deep(.table-canvas) {
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
}
.notes {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.note {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: auto;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--focus-dusk-ink);
  font: italic 13px/1.3 var(--font-serif);
  text-align: center;
  padding: 2px 4px;
  opacity: 0;
  transition:
    opacity 150ms var(--ease),
    background 150ms var(--ease);
}
.note::placeholder {
  color: color-mix(in srgb, var(--focus-dusk-ink) 55%, transparent);
}
.note.filled,
.note.hot,
.note:hover,
.note:focus {
  opacity: 1;
}
.note:focus {
  outline: none;
  background: color-mix(in srgb, var(--deck-deep) 70%, transparent);
}
.tip {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  white-space: nowrap;
  background: var(--focus-dusk-ink);
  color: var(--deck-night);
  font: var(--type-ui-small);
  font-weight: 500;
  padding: 4px 8px;
  border-radius: 6px;
  opacity: 0;
  transition: opacity 120ms;
}
.tip b {
  color: var(--deck-glow);
  font-weight: 600;
}
.hud {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  color: var(--focus-dusk-ink);
  font: var(--type-ui-small);
}
.hud-bar {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  pointer-events: none;
}
.hud-bar > .hud {
  position: static;
  pointer-events: auto;
}
.hud.top {
  flex: 1;
  min-width: 0;
}
.hud.side {
  justify-content: flex-end;
  flex: none;
}
.find {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-md, 10px);
  background: color-mix(in srgb, var(--deck-deep) 65%, transparent);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.find input {
  width: 150px;
  border: 0;
  background: none;
  color: var(--focus-dusk-ink);
  font: var(--type-ui-small);
  outline: none;
}
.find input::placeholder {
  color: color-mix(in srgb, var(--focus-dusk-ink) 50%, transparent);
}
.chips {
  display: contents;
}
.chip,
.btn {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md, 10px);
  background: color-mix(in srgb, var(--deck-deep) 55%, transparent);
  color: color-mix(in srgb, var(--focus-dusk-ink) 85%, transparent);
  font: var(--type-ui-small);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.chip:hover,
.btn:hover {
  background: color-mix(in srgb, var(--deck-glow) 35%, var(--deck-deep));
}
.chip[aria-pressed='true'] {
  background: var(--focus-dusk-ink);
  color: var(--deck-night);
}
.count {
  padding-left: 4px;
  opacity: 0.65;
}
.tables {
  position: relative;
}
.tables .name {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.menu {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  z-index: 2;
  width: 260px;
  padding: 4px;
  border-radius: var(--radius-md, 10px);
  background: var(--focus-dusk-ink);
  color: var(--deck-night);
  box-shadow: 0 10px 30px rgb(0 0 0 / 0.4);
  display: grid;
  gap: 1px;
}
.row {
  display: grid;
  grid-template-columns: 16px 1fr auto;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: none;
  color: inherit;
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.row:hover {
  background: color-mix(in srgb, var(--deck-glow) 18%, transparent);
}
.row .label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row small {
  opacity: 0.6;
  font: var(--type-ui-meta);
}
.row.danger {
  color: var(--danger);
}
.menu hr {
  border: 0;
  height: 1px;
  margin: 3px 6px;
  background: color-mix(in srgb, var(--deck-night) 12%, transparent);
}
.naming {
  display: flex;
  gap: 6px;
  padding: 4px;
}
.naming input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: var(--focus-dusk-ink);
  color: var(--deck-night);
  font: var(--type-ui-body);
}
.naming .ok {
  border: 0;
  border-radius: var(--radius-sm, 4px);
  padding: 0 10px;
  background: var(--deck-night);
  color: var(--focus-dusk-ink);
  font: var(--type-ui-small);
  cursor: pointer;
}
.scroll {
  position: absolute;
  bottom: 70px;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--deck-deep) 65%, transparent);
  color: var(--focus-dusk-ink);
  cursor: pointer;
}
.scroll.left {
  left: 14px;
}
.scroll.right {
  right: 14px;
}
.hint {
  position: absolute;
  left: 50%;
  bottom: 8px;
  transform: translateX(-50%);
  margin: 0;
  pointer-events: none;
  white-space: nowrap;
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
  font: var(--type-ui-meta);
}
button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--focus-dusk-ink);
  outline-offset: 1px;
}
@media (max-width: 899px) {
  .hud-bar {
    flex-direction: column-reverse;
  }
  .find input {
    width: 110px;
  }
  .hint {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .note,
  .tip {
    transition: none;
  }
}
</style>
