<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import type { UiNode } from '@shiro/sdk'
import { computed, reactive, ref } from 'vue'
import { usePluginsStore } from '../../stores/plugins'
import { useShiroStore } from '../../stores/shiro'
import UiBoard from './UiBoard.vue'

// A component panel (plugins spec section 7.1): the plugin sends plain data and Shiro draws it
// with its own styles, in both themes and with keyboard access. Actions go back by id.
defineOptions({ name: 'UiNodeView' })
const props = defineProps<{ node: UiNode; run: (action: string, value?: unknown) => void }>()

const tab = ref(props.node.type === 'tabs' ? (props.node.tabs[0]?.id ?? '') : '')
const form = reactive<Record<string, unknown>>(
  props.node.type === 'form'
    ? Object.fromEntries(
        props.node.fields.map((f) => [f.id, f.value ?? (f.type === 'toggle' ? false : '')]),
      )
    : {},
)
// Markdown shown as paragraphs, with emphasis marks and link brackets removed, as in the chat.
const paragraphs = computed(() =>
  props.node.type === 'detail'
    ? props.node.markdown
        .split(/\n{2,}/)
        .map((p) =>
          p
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/(\*\*|__|\*|_|`)(.+?)\1/g, '$2')
            .replace(/^#{1,6}\s+/gm, '')
            .trim(),
        )
        .filter(Boolean)
    : [],
)
const chart = computed(() => {
  if (props.node.type !== 'chart') return null
  const pts = props.node.points.slice(0, 60)
  const max = Math.max(1, ...pts.map((p) => p.y))
  const w = 300
  const h = 120
  const step = pts.length > 1 ? w / (pts.length - 1) : w
  return {
    max,
    bars: pts.map((p, i) => ({
      x: (i * w) / Math.max(pts.length, 1),
      width: Math.max(2, w / Math.max(pts.length, 1) - 4),
      height: (p.y / max) * h,
      label: `${p.x}: ${p.y}`,
    })),
    line: pts.map((p, i) => `${i * step},${h - (p.y / max) * h}`).join(' '),
    w,
    h,
  }
})
// World entries and scenes for `entry` and `scene` fields.
const shiro = useShiroStore()
const entries = computed(() =>
  props.node.type === 'form' && props.node.fields.some((f) => f.type === 'entry')
    ? (shiro
        .book()
        ?.world?.list()
        .map((e) => ({ id: e.id, name: e.name })) ?? [])
    : [],
)
const scenes = computed(() =>
  props.node.type === 'form' && props.node.fields.some((f) => f.type === 'scene')
    ? (shiro
        .book()
        ?.vault.scenes()
        .map((n) => ({ id: n.id, title: n.title })) ?? [])
    : [],
)
// A panel reaches nothing outside the app: a picture or clip at a web address would be asked for
// by the app itself, and the address could carry text of the book out. Only what is already here
// (data and blob addresses) and what Shiro made for the plugin is shown.
const plugins = usePluginsStore()
const safeUrl = (u: string) =>
  /^(data:image\/|data:video\/|blob:)/.test(u) || plugins.mediaIssued(u) ? u : ''
</script>

<template>
  <div v-if="node.type === 'stack'" class="stack" :class="node.gap ?? 'medium'">
    <UiNodeView v-for="(c, i) in node.children" :key="i" :node="c" :run="run" />
  </div>

  <template v-else-if="node.type === 'list'">
    <ul v-if="node.items.length" class="list">
      <li v-for="(c, i) in node.items" :key="i">
        <UiNodeView :node="c" :run="run" />
      </li>
    </ul>
    <UiNodeView v-else-if="node.empty" :node="node.empty" :run="run" />
  </template>

  <div v-else-if="node.type === 'item'" class="item">
    <component
      :is="node.action ? 'button' : 'div'"
      :type="node.action ? 'button' : undefined"
      class="what"
      @click="node.action && run(node.action)"
    >
      <b>{{ node.title }}</b>
      <small v-if="node.subtitle">{{ node.subtitle }}</small>
      <p v-if="node.detail">{{ node.detail }}</p>
    </component>
    <div v-if="node.actions?.length" class="actions">
      <UiNodeView v-for="(a, i) in node.actions" :key="i" :node="a" :run="run" />
    </div>
  </div>

  <div v-else-if="node.type === 'detail'" class="detail">
    <p v-for="(p, i) in paragraphs" :key="i">{{ p }}</p>
  </div>

  <h3 v-else-if="node.type === 'heading'" class="t-section-title">{{ node.text }}</h3>

  <p v-else-if="node.type === 'text'" class="text" :class="node.tone">{{ node.text }}</p>

  <form
    v-else-if="node.type === 'form'"
    class="form"
    @submit.prevent="run(node.submit.action, { ...form })"
  >
    <label v-for="f in node.fields" :key="f.id" class="field" :class="f.type">
      <span>{{ f.label }}</span>
      <textarea v-if="f.type === 'longtext'" v-model="form[f.id] as string" rows="3" />
      <ShiroSelect v-else-if="f.type === 'choice'" v-model="form[f.id]">
        <option v-for="o in f.options ?? []" :key="o" :value="o">{{ o }}</option>
      </ShiroSelect>
      <ShiroSelect v-else-if="f.type === 'entry'" v-model="form[f.id]">
        <option v-for="e in entries" :key="e.id" :value="e.id">{{ e.name }}</option>
      </ShiroSelect>
      <ShiroSelect v-else-if="f.type === 'scene'" v-model="form[f.id]">
        <option v-for="n in scenes" :key="n.id" :value="n.id">{{ n.title }}</option>
      </ShiroSelect>
      <input v-else-if="f.type === 'toggle'" v-model="form[f.id]" type="checkbox" />
      <input v-else-if="f.type === 'number'" v-model.number="form[f.id]" type="number" />
      <input v-else v-model="form[f.id] as string" />
    </label>
    <div>
      <button type="submit" class="shiro-button primary">{{ node.submit.title }}</button>
    </div>
  </form>

  <button
    v-else-if="node.type === 'button'"
    type="button"
    class="shiro-button"
    :class="{ primary: node.primary }"
    @click="run(node.action)"
  >
    {{ node.title }}
  </button>

  <button v-else-if="node.type === 'action'" type="button" class="act" @click="run(node.action)">
    {{ node.title }}
  </button>

  <div v-else-if="node.type === 'tabs'" class="tabs">
    <div role="tablist" class="tablist">
      <button
        v-for="t in node.tabs"
        :key="t.id"
        type="button"
        role="tab"
        :aria-selected="tab === t.id"
        @click="tab = t.id"
      >
        {{ t.title }}
      </button>
    </div>
    <div role="tabpanel" class="stack medium">
      <UiNodeView
        v-for="(c, i) in node.tabs.find((t) => t.id === tab)?.children ?? []"
        :key="`${tab}-${i}`"
        :node="c"
        :run="run"
      />
    </div>
  </div>

  <img v-else-if="node.type === 'image'" class="media" :src="safeUrl(node.url)" :alt="node.alt" />

  <video
    v-else-if="node.type === 'video'"
    class="media"
    :src="safeUrl(node.url)"
    :aria-label="node.alt"
    controls
  />

  <div v-else-if="node.type === 'progress'" class="progress">
    <small v-if="node.label">{{ node.label }}</small>
    <div
      class="bar"
      role="progressbar"
      :aria-valuenow="Math.round(node.value * 100)"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-label="node.label"
    >
      <span :style="{ width: `${Math.min(1, Math.max(0, node.value)) * 100}%` }" />
    </div>
  </div>

  <div v-else-if="node.type === 'empty'" class="empty">
    <b>{{ node.title }}</b>
    <small v-if="node.text">{{ node.text }}</small>
  </div>

  <figure v-else-if="node.type === 'chart' && chart" class="chart">
    <figcaption>{{ node.label }}</figcaption>
    <svg :viewBox="`0 0 ${chart.w} ${chart.h}`" role="img" :aria-label="node.label">
      <template v-if="node.kind === 'bar'">
        <rect
          v-for="(b, i) in chart.bars"
          :key="i"
          :x="b.x"
          :y="chart.h - b.height"
          :width="b.width"
          :height="b.height"
          rx="2"
        >
          <title>{{ b.label }}</title>
        </rect>
      </template>
      <polyline v-else :points="chart.line" fill="none" stroke-width="2" />
    </svg>
  </figure>

  <UiBoard v-else-if="node.type === 'board'" :node="node" :run="run" />
  <div v-else-if="node.type === 'table'" class="table">
    <table>
      <thead>
        <tr>
          <th v-for="c in node.columns" :key="c">{{ c }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in node.rows" :key="i">
          <td v-for="(c, j) in r" :key="j">{{ c }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.stack {
  display: flex;
  flex-direction: column;
}
.stack.small {
  gap: var(--space-2);
}
.stack.medium {
  gap: var(--space-3);
}
.list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2) 0;
}
.what {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  text-align: left;
  font: inherit;
}
button.what:hover b {
  text-decoration: underline;
}
.what b,
.empty b {
  display: block;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.what small,
.empty small,
.progress small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.what p,
.text {
  margin: 2px 0 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.text.muted {
  color: var(--ink-muted);
}
.text.danger {
  color: var(--danger);
}
.actions {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.detail {
  font: var(--type-ui-body);
  color: var(--ink);
}
.detail p {
  margin: 0 0 var(--space-2);
}
.form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.field.toggle {
  flex-direction: row-reverse;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
}
.field input:not([type='checkbox']),
.field textarea {
  padding: 6px 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.act {
  height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 24px;
}
.act:hover {
  background: var(--hover);
}
.tablist {
  display: flex;
  gap: 4px;
  margin-bottom: var(--space-2);
}
.tablist button {
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.tablist button[aria-selected='true'] {
  background: var(--nav-selected);
  color: var(--ink);
}
.media {
  display: block;
  max-width: 100%;
  border-radius: var(--radius-md);
}
.bar {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  background: var(--ink);
}
.empty {
  padding: var(--space-4) 0;
  text-align: center;
}
.chart {
  margin: 0;
}
.chart figcaption {
  font: var(--type-ui-body);
  color: var(--ink-muted);
  margin-bottom: 4px;
}
.chart svg {
  width: 100%;
  height: auto;
}
.chart rect {
  fill: var(--ink);
}
.chart polyline {
  stroke: var(--ink);
}
.table {
  overflow-x: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  font: var(--type-ui-body);
  color: var(--ink);
}
th,
td {
  padding: 4px 6px;
  border-bottom: 1px solid var(--line);
  text-align: left;
}
th {
  color: var(--ink-muted);
  font-weight: 500;
}
</style>
