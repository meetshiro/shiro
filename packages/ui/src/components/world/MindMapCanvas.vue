<script setup lang="ts">
import {
  addChild,
  addSibling,
  isWithin,
  layoutMindMap,
  mindLabel,
  mindLinks,
  moveNode,
  nodeAt,
  pathKey,
  removeNode,
  setIdea,
  type Entry,
  type MindBox,
  type MindNode,
  type MindPath,
  mainImage,
} from '@shiro/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'
import { KIND_ICONS } from './kindIcons'
import { branchColour } from './useMindMap'

// The map (options M2 A, M3 B, M4 A, M5 A): ideas on both sides of the centre, a colour per main
// branch thinning outwards, typed on with outliner keys and moved by dragging. An idea that links
// to an entry shows its picture and opens it.
const props = defineProps<{
  root: MindNode
  folded: Set<string>
  label: string
  /** A locked map: ideas are read, folded and opened, never changed or moved. */
  readonly?: boolean
}>()
const emit = defineEmits<{
  change: [root: MindNode, now?: boolean]
  fold: [path: MindPath]
  busy: [on: boolean]
  makeEntry: [path: MindPath]
}>()
const { t } = useI18n()
const w = useWorld()
const workspace = useWorkspaceStore()

const ROW = 34
const GAP = 40
const PAD_X = 8
const CHIP = 20

// ---------------------------------------------------------------- links to entries

const linkOf = (text: string): Entry | undefined => {
  const name = mindLinks(text)[0]
  return name ? workspace.world?.find(name) : undefined
}
const linked = computed(() => {
  const out = new Map<string, Entry>()
  const walk = (n: MindNode) => {
    const e = linkOf(n.text)
    if (e) out.set(n.text, e)
    n.children.forEach(walk)
  }
  walk(props.root)
  return out
})
const pictures = useMediaUrls(
  () => workspace.world?.fs,
  computed(() => [...linked.value.values()].flatMap((e) => mainImage(e) ?? [])),
)
/** The picture of the entry a box links to, once it can be shown. */
function pictureOf(text: string) {
  const e = linked.value.get(text)
  const p = e && mainImage(e)
  return p ? pictures.value[p] : undefined
}

// ---------------------------------------------------------------- layout

let ctx: CanvasRenderingContext2D | null = null
const fontOf = (depth: number) =>
  depth === 0
    ? '600 16px Figtree, sans-serif'
    : depth === 1
      ? '500 14px Figtree, sans-serif'
      : '400 13px Figtree, sans-serif'
function measure(text: string, depth: number) {
  ctx ??= document.createElement('canvas').getContext('2d')
  const label = mindLabel(text) || ' '
  let width = label.length * 7.5
  if (ctx) {
    ctx.font = fontOf(depth)
    width = ctx.measureText(label).width
  }
  const chip = linkOf(text) ? CHIP + 6 : 0
  return Math.max(
    depth === 0 ? 80 : 32,
    Math.ceil(width) + PAD_X * 2 + chip + (depth === 0 ? 16 : 0),
  )
}
const layout = computed(() =>
  layoutMindMap(props.root, { measure, row: ROW, gap: GAP, folded: props.folded }),
)
const MARGIN = 48
const view = computed(() => {
  const l = layout.value
  return {
    x: l.minX - MARGIN,
    y: l.minY - MARGIN,
    w: l.maxX - l.minX + MARGIN * 2,
    h: l.maxY - l.minY + MARGIN * 2,
  }
})
const lineY = (b: MindBox) => (b.depth === 0 ? b.y : b.y + 12)
const strokeOf = (depth: number) => (depth <= 1 ? 3 : depth === 2 ? 2 : 1.25)
const edges = computed(() =>
  layout.value.edges.map((e) => {
    const from = layout.value.boxes.find((b) => pathKey(b.path) === pathKey(e.from))!
    const to = layout.value.boxes.find((b) => pathKey(b.path) === pathKey(e.to))!
    const y1 = lineY(from)
    const y2 = lineY(to)
    const mid = (e.x1 + e.x2) / 2
    return {
      key: pathKey(e.to),
      d: `M${e.x1},${y1} C${mid},${y1} ${mid},${y2} ${e.x2},${y2}`,
      colour: branchColour(e.branch),
      width: strokeOf(e.depth),
    }
  }),
)

// ---------------------------------------------------------------- selection and editing

const selected = ref<string | null>(null)
const editing = ref<string | null>(null)
const draft = ref('')
const fresh = ref(false)
const svgEl = ref<SVGSVGElement>()
const input = ref<HTMLInputElement>()
const pathOf = (k: string): MindPath => (k ? k.split('.').map(Number) : [])
const boxOf = (k: string | null) =>
  k === null ? undefined : layout.value.boxes.find((b) => pathKey(b.path) === k)

function select(p: MindPath) {
  selected.value = pathKey(p)
  void nextTick(() => svgEl.value?.focus({ preventScroll: true }))
}
async function edit(p: MindPath, text?: string, isNew = false) {
  const n = nodeAt(props.root, p)
  if (!n || props.readonly) return
  selected.value = pathKey(p)
  editing.value = pathKey(p)
  draft.value = text ?? n.text
  fresh.value = isNew
  emit('busy', true)
  await nextTick()
  input.value?.focus()
  if (text === undefined) input.value?.select()
}
function finish(keep = true) {
  const k = editing.value
  if (k === null) return
  editing.value = null
  emit('busy', false)
  const p = pathOf(k)
  const text = draft.value.trim()
  if (!keep && fresh.value) emit('change', removeNode(props.root, p))
  else if (keep && !text && p.length) emit('change', removeNode(props.root, p))
  else if (keep && text !== nodeAt(props.root, p)?.text)
    emit('change', setIdea(props.root, p, text))
  fresh.value = false
  select(p.length && !text && keep ? p.slice(0, -1) : p)
}
function addUnder(p: MindPath) {
  if (props.readonly) return
  const [next, at] = addChild(props.root, p)
  if (props.folded.has(pathKey(p))) emit('fold', p)
  emit('change', next)
  void nextTick(() => edit(at, '', true))
}
function addBeside(p: MindPath) {
  if (props.readonly) return
  const [next, at] = addSibling(props.root, p)
  emit('change', next)
  void nextTick(() => edit(at, '', true))
}

function onKey(e: KeyboardEvent) {
  if (editing.value !== null) return
  const k = selected.value
  if (k === null) {
    if (e.key === 'Enter' || e.key.startsWith('Arrow')) {
      e.preventDefault()
      select([])
    }
    return
  }
  const p = pathOf(k)
  const box = boxOf(k)
  const parent = p.slice(0, -1)
  const siblings = p.length ? (nodeAt(props.root, parent)?.children.length ?? 0) : 0
  const go = (q: MindPath) => {
    e.preventDefault()
    if (nodeAt(props.root, q)) select(q)
  }
  switch (e.key) {
    case 'Tab':
      e.preventDefault()
      addUnder(p)
      return
    case 'Enter':
      e.preventDefault()
      addBeside(p)
      return
    case 'F2':
      e.preventDefault()
      void edit(p)
      return
    case ' ':
      e.preventDefault()
      if (nodeAt(props.root, p)?.children.length) emit('fold', p)
      return
    case 'Delete':
    case 'Backspace':
      e.preventDefault()
      if (!p.length || props.readonly) return
      emit('change', removeNode(props.root, p), true)
      select(p[p.length - 1]! > 0 ? [...parent, p[p.length - 1]! - 1] : parent)
      return
    case 'Escape':
      selected.value = null
      return
    case 'ArrowUp':
      if (p.length && p[p.length - 1]! > 0) go([...parent, p[p.length - 1]! - 1])
      return
    case 'ArrowDown':
      if (p.length && p[p.length - 1]! < siblings - 1) go([...parent, p[p.length - 1]! + 1])
      return
    case 'ArrowLeft':
    case 'ArrowRight': {
      const outward = (e.key === 'ArrowRight') === (box?.side !== 'left') && !props.folded.has(k)
      if (!p.length) {
        // From the centre, to the first idea on that side.
        const side = e.key === 'ArrowRight' ? 'right' : 'left'
        const first = layout.value.boxes.find((b) => b.depth === 1 && b.side === side)
        if (first) go(first.path)
      } else if (outward) go([...p, 0])
      else go(parent)
      return
    }
  }
  // Typing on a selected idea starts over its text, as in most mind map tools.
  if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && !props.readonly) {
    e.preventDefault()
    void edit(p, e.key)
  }
}
function onInputKey(e: KeyboardEvent) {
  const k = editing.value
  if (k === null) return
  if (e.key === 'Escape') {
    e.preventDefault()
    finish(false)
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault()
    const p = pathOf(k)
    const text = draft.value.trim()
    finish(true)
    if (!text) return
    void nextTick(() => (e.key === 'Tab' ? addUnder(p) : p.length ? addBeside(p) : addUnder(p)))
  }
}

// ---------------------------------------------------------------- dragging

const drag = ref<{
  from: string
  x: number
  y: number
  over: string | null
  moved: boolean
} | null>(null)
function toSvg(e: PointerEvent) {
  const svg = svgEl.value!
  const pt = svg.createSVGPoint()
  pt.x = e.clientX
  pt.y = e.clientY
  const m = svg.getScreenCTM()
  return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 }
}
function hit(x: number, y: number): string | null {
  const b = layout.value.boxes.find(
    (b) => x >= b.x && x <= b.x + b.w && y >= b.y - ROW / 2 && y <= b.y + ROW / 2,
  )
  return b ? pathKey(b.path) : null
}
function down(e: PointerEvent, b: MindBox) {
  if (e.button !== 0 || editing.value !== null) return
  select(b.path)
  if (!b.path.length || props.readonly) return
  const at = toSvg(e)
  drag.value = { from: pathKey(b.path), x: at.x, y: at.y, over: null, moved: false }
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d) return
  const at = toSvg(e)
  if (!d.moved && Math.hypot(at.x - d.x, at.y - d.y) < 5) return
  d.moved = true
  d.x = at.x
  d.y = at.y
  const over = hit(at.x, at.y)
  d.over = over !== null && !isWithin(pathOf(over), pathOf(d.from)) ? over : null
}
function up() {
  const d = drag.value
  drag.value = null
  if (!d?.moved || d.over === null) return
  const [next, at] = moveNode(props.root, pathOf(d.from), pathOf(d.over))
  emit('change', next, true)
  void nextTick(() => select(at))
}

// ---------------------------------------------------------------- the selected idea's tools

const selBox = computed(() => (editing.value === null ? boxOf(selected.value) : undefined))
const selLinked = computed(() => (selBox.value ? linkOf(selBox.value.text) : undefined))
const editBox = computed(() => boxOf(editing.value))
watch(
  () => props.root,
  () => {
    if (selected.value !== null && !boxOf(selected.value)) selected.value = null
  },
)
function openLinked(e: Entry) {
  w.openEntry(e.id)
}
defineExpose({ addUnder: () => addUnder(selected.value ? pathOf(selected.value) : []) })
</script>

<template>
  <div class="mindmap-canvas" data-testid="mindmap-canvas">
    <svg
      ref="svgEl"
      class="mm-svg"
      :viewBox="`${view.x} ${view.y} ${view.w} ${view.h}`"
      :width="view.w"
      :height="view.h"
      role="tree"
      tabindex="0"
      :aria-label="label"
      @keydown="onKey"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="drag = null"
      @click.self="selected = null"
    >
      <path
        v-for="e in edges"
        :key="e.key"
        :d="e.d"
        fill="none"
        :stroke="e.colour"
        :stroke-width="e.width"
        stroke-linecap="round"
      />
      <g
        v-for="b in layout.boxes"
        :key="b.path.join('.') || 'root'"
        class="mm-node"
        :class="{
          root: !b.depth,
          selected: selected === b.path.join('.'),
          over: drag?.over === b.path.join('.'),
          dragging: drag?.moved && drag.from === b.path.join('.'),
        }"
        role="treeitem"
        :aria-label="mindLabel(b.text)"
        :aria-selected="selected === b.path.join('.')"
        :aria-expanded="b.count ? !b.folded : undefined"
        :data-path="b.path.join('.')"
        @pointerdown="down($event, b)"
        @dblclick="edit(b.path)"
      >
        <rect
          class="mm-hit"
          :x="b.x"
          :y="b.y - ROW / 2 + 2"
          :width="b.w"
          :height="ROW - 4"
          :rx="b.depth ? 6 : 10"
        />
        <line
          v-if="b.depth"
          :x1="b.x"
          :x2="b.x + b.w"
          :y1="b.y + 12"
          :y2="b.y + 12"
          :stroke="branchColour(b.branch)"
          :stroke-width="strokeOf(b.depth)"
          stroke-linecap="round"
        />
        <template v-if="linked.get(b.text)">
          <image
            v-if="pictureOf(b.text)"
            :href="pictureOf(b.text)"
            :x="b.x + PAD_X"
            :y="b.y - CHIP / 2 - 1"
            :width="CHIP"
            :height="CHIP"
            clip-path="circle(50%)"
            preserveAspectRatio="xMidYMid slice"
          />
          <circle
            v-else
            class="mm-chip"
            :cx="b.x + PAD_X + CHIP / 2"
            :cy="b.y - 1"
            :r="CHIP / 2"
            :fill="branchColour(b.branch)"
          />
        </template>
        <text
          v-if="editing !== b.path.join('.')"
          :x="b.depth ? b.x + PAD_X + (linked.get(b.text) ? CHIP + 6 : 0) : b.x + b.w / 2"
          :y="b.y + (b.depth ? 4 : 6)"
          :text-anchor="b.depth ? 'start' : 'middle'"
          :class="`mm-text d${Math.min(b.depth, 2)}`"
          :text-decoration="linked.get(b.text) ? 'underline' : undefined"
        >
          {{ mindLabel(b.text) || t('mindmap.untitled') }}
        </text>
        <g v-if="b.folded" class="mm-fold" @pointerdown.stop @click.stop="emit('fold', b.path)">
          <circle
            :cx="b.side === 'left' ? b.x - 12 : b.x + b.w + 12"
            :cy="b.y + 12"
            r="9"
            :fill="branchColour(b.branch)"
          />
          <text
            :x="b.side === 'left' ? b.x - 12 : b.x + b.w + 12"
            :y="b.y + 16"
            text-anchor="middle"
            class="mm-count"
          >
            {{ b.count }}
          </text>
        </g>
      </g>
      <foreignObject
        v-if="editBox"
        :x="editBox.x"
        :y="editBox.y - ROW / 2 + 2"
        :width="Math.max(editBox.w, 160)"
        :height="ROW - 4"
      >
        <input
          ref="input"
          v-model="draft"
          class="mm-input"
          :class="`d${Math.min(editBox.depth, 2)}`"
          :aria-label="t('mindmap.idea')"
          @keydown="onInputKey"
          @blur="finish(true)"
        />
      </foreignObject>
    </svg>
    <div v-if="selBox" class="mm-tools" role="toolbar" :aria-label="t('mindmap.tools')">
      <button v-if="!readonly" type="button" @click="addUnder(selBox.path)">
        {{ t('mindmap.addUnder') }}<kbd>Tab</kbd>
      </button>
      <button v-if="selBox.depth && !readonly" type="button" @click="addBeside(selBox.path)">
        {{ t('mindmap.addBeside') }}<kbd>↵</kbd>
      </button>
      <button v-if="selBox.count" type="button" @click="emit('fold', selBox.path)">
        {{ selBox.folded ? t('mindmap.unfold') : t('mindmap.fold') }}<kbd>Space</kbd>
      </button>
      <button v-if="selLinked" type="button" @click="openLinked(selLinked)">
        <component
          :is="KIND_ICONS[selLinked.kind]"
          :size="14"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        {{ t('mindmap.open', { name: selLinked.name }) }}
      </button>
      <button
        v-else-if="selBox.depth && !readonly"
        type="button"
        data-testid="mindmap-make-entry"
        @click="emit('makeEntry', selBox.path)"
      >
        {{ t('mindmap.makeEntry') }}
      </button>
    </div>
    <p v-if="!readonly" class="mm-hint">{{ t('mindmap.hint') }}</p>
  </div>
</template>

<style scoped>
.mindmap-canvas {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: 100%;
}
.mm-svg {
  max-width: 100%;
  height: auto;
  overflow: visible;
  touch-action: none;
  user-select: none;
}
.mm-svg:focus {
  outline: none;
}
.mm-svg:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 4px;
  border-radius: var(--radius-md);
}
.mm-node {
  cursor: pointer;
}
.mm-hit {
  fill: transparent;
}
.mm-node.root .mm-hit {
  fill: var(--sheet-sunken);
}
.mm-node:hover .mm-hit {
  fill: var(--hover);
}
.mm-node.selected .mm-hit {
  fill: var(--nav-selected);
}
.mm-node.over .mm-hit {
  fill: var(--ai-soft);
}
.mm-node.dragging {
  opacity: 0.4;
}
.mm-text {
  fill: var(--ink);
  font-family: var(--font-sans);
}
.mm-text.d0 {
  font-size: 16px;
  font-weight: 600;
}
.mm-text.d1 {
  font-size: 14px;
  font-weight: 500;
}
.mm-text.d2 {
  font-size: 13px;
  fill: var(--ink-muted);
}
.mm-count {
  fill: var(--on-ink);
  font: 600 10px var(--font-sans);
}
.mm-input {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 6px;
  padding: 0 8px;
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--field-edge, var(--line-strong));
  color: var(--ink);
  font: 400 13px var(--font-sans);
}
.mm-input.d0 {
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}
.mm-input.d1 {
  font-size: 14px;
  font-weight: 500;
}
.mm-input:focus {
  outline: none;
}
.mm-tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow: var(--shadow-float);
}
.mm-tools button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.mm-tools button:hover {
  background: var(--hover);
}
.mm-tools kbd {
  font: 11px var(--font-sans);
  color: var(--ink-faint);
}
.mm-hint {
  margin: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--ink-faint);
  text-align: center;
}
</style>
