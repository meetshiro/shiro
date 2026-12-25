<script setup lang="ts">
import { appearances, mentionMatcher, nameCandidates } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import ModelNote from '../shell/ModelNote.vue'
import { useWorldScanStore } from '../../stores/worldScan'

// The empty relationship map (docs/world/relationship-map.md): who's in this story, from the
// World, from Shiro's Review queue and from names found in the text without a model.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const scan = useWorldScanStore()

interface Pick {
  key: string
  name: string
  kind: 'character' | 'group'
  scenes: number
  from: 'world' | 'queue' | 'text'
  proposal?: string
}

const docs = computed(() => {
  void workspace.version
  void workspace.textChange
  const v = workspace.vault
  return v ? v.scenes().map((n) => ({ id: n.id, body: v.bodyOf(n.id) })) : []
})
const sceneCount = (name: string) =>
  appearances(docs.value, mentionMatcher([{ id: 'x', name, aliases: [] }])).get('x')?.length ?? 0

const picks = computed<Pick[]>(() => {
  void workspace.worldVersion
  const w = workspace.world
  const out: Pick[] = []
  const seen = new Set<string>()
  const add = (p: Pick) => {
    const k = p.name.trim().toLowerCase()
    if (!k || seen.has(k)) return
    seen.add(k)
    out.push(p)
  }
  for (const e of w?.list() ?? [])
    if (e.kind === 'character' || e.kind === 'group')
      add({
        key: `w:${e.id}`,
        name: e.name,
        kind: e.kind,
        scenes: sceneCount(e.name),
        from: 'world',
      })
  for (const p of scan.waiting)
    if (p.action === 'new' && (p.kind === 'character' || p.kind === 'group'))
      add({
        key: `q:${p.id}`,
        name: p.name,
        kind: p.kind,
        scenes: sceneCount(p.name),
        from: 'queue',
        proposal: p.id,
      })
  const known = (w?.list() ?? []).flatMap((e) => [e.name, ...e.aliases])
  for (const c of nameCandidates(docs.value, [...known, ...out.map((p) => p.name)], {
    lang: workspace.vault?.project.language ?? 'en',
  }))
    add({
      key: `t:${c.name}`,
      name: c.name,
      kind: 'character',
      scenes: c.scenes.length,
      from: 'text',
    })
  return out
})

const ticked = ref(new Set<string>())
watch(
  picks,
  (list, was) => {
    const old = new Set((was ?? []).map((p) => p.key))
    const next = new Set([...ticked.value].filter((k) => list.some((p) => p.key === k)))
    for (const p of list)
      if (!old.has(p.key) && (p.from === 'world' || p.scenes >= 3)) next.add(p.key)
    ticked.value = next
  },
  { immediate: true },
)
function toggle(key: string) {
  const next = new Set(ticked.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  ticked.value = next
}
const toAdd = computed(() =>
  picks.value.filter((p) => ticked.value.has(p.key) && p.from !== 'world'),
)

const busy = ref(false)
async function addTicked() {
  const w = workspace.world
  if (!w || busy.value) return
  busy.value = true
  try {
    for (const p of toAdd.value) {
      if (p.proposal) await scan.accept(p.proposal)
      else await w.create(p.kind, p.name)
    }
    workspace.touchWorld()
  } finally {
    busy.value = false
  }
}
const one = ref('')
async function addOne() {
  const w = workspace.world
  const name = one.value.trim()
  if (!w || !name) return
  await w.create('character', name)
  one.value = ''
  workspace.touchWorld()
}

const preview = computed(() => {
  const list = picks.value.filter((p) => ticked.value.has(p.key)).slice(0, 10)
  return list.map((p, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, list.length)
    const ring = list.length > 1 ? 1 : 0
    return { ...p, x: 50 + Math.cos(a) * 34 * ring, y: 50 + Math.sin(a) * 34 * ring }
  })
})
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((p) => /^\p{L}/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase())
    .join('')
</script>

<template>
  <div class="start" data-testid="map-start">
    <section class="pick">
      <h2 class="t-section-title">{{ t('world.map.start.title') }}</h2>
      <p class="intro">
        {{ picks.length ? t('world.map.start.intro') : t('world.map.start.none') }}
      </p>
      <ul v-if="picks.length" class="names">
        <li v-for="p in picks" :key="p.key">
          <label>
            <input
              type="checkbox"
              :checked="ticked.has(p.key) || p.from === 'world'"
              :disabled="p.from === 'world'"
              @change="toggle(p.key)"
            />
            <span class="n">{{ p.name }}</span>
            <span class="c">
              <template v-if="p.from === 'world'">{{ t('world.map.start.onMap') }} · </template>
              <template v-else-if="p.from === 'queue'"
                >{{ t('world.map.start.found') }} ·
              </template>
              <template v-if="p.kind === 'group'">{{ t('world.map.start.group') }} · </template>
              {{ t('world.map.scenes', { n: p.scenes }, p.scenes) }}
            </span>
          </label>
        </li>
      </ul>
      <div class="actions">
        <button
          v-if="toAdd.length"
          type="button"
          class="shiro-button primary"
          :disabled="busy"
          @click="addTicked"
        >
          {{ t('world.map.start.addN', { n: toAdd.length }) }}
        </button>
        <button
          type="button"
          class="shiro-button ai"
          :disabled="scan.state === 'busy'"
          @click="scan.scan()"
        >
          {{ scan.state === 'busy' ? t('world.map.start.scanning') : t('world.map.start.scan') }}
        </button>
      </div>
      <ModelNote
        v-if="scan.state === 'no-model'"
        kind="noModel"
        :text="t('world.map.start.noModel')"
      />
      <p v-else-if="scan.state === 'nothing'" class="note">{{ t('world.map.start.nothing') }}</p>
      <form class="one" @submit.prevent="addOne">
        <label class="shiro-field">
          {{ t('world.map.start.one') }}
          <span class="line">
            <input v-model="one" class="shiro-input" :aria-label="t('world.map.start.name')" />
            <button type="submit" class="shiro-button" :disabled="!one.trim()">
              {{ t('world.map.start.addOne') }}
            </button>
          </span>
        </label>
      </form>
    </section>
    <section class="preview" :aria-label="t('world.map.start.preview')">
      <div
        v-for="p in preview"
        :key="p.key"
        class="ghost"
        :class="p.kind"
        :style="{ left: `${p.x}%`, top: `${p.y}%` }"
        aria-hidden="true"
      >
        <span class="face">{{ initials(p.name) }}</span>
        <span class="nm">{{ p.name }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.start {
  display: flex;
  flex-wrap: wrap;
  gap: 32px;
  align-items: stretch;
}
.pick {
  flex: 1 1 340px;
  max-width: 460px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.intro,
.note {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.names {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.names label {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.names label:hover {
  background: var(--hover);
}
.names input {
  width: 17px;
  height: 17px;
  margin: 0;
  accent-color: var(--ink);
}
.n {
  flex: 1;
}
.c {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.shiro-button.ai {
  color: var(--ai);
  border-color: var(--ai);
}
.one .line {
  display: flex;
  gap: 8px;
}
.one input {
  flex: 1;
  min-width: 0;
}
.preview {
  position: relative;
  flex: 999 1 420px;
  min-height: 460px;
  border-radius: var(--radius-lg);
  border: 1.5px dashed var(--line-strong);
  background: var(--sheet);
}
.ghost {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.face {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: 1.5px dashed var(--line-control);
  background: var(--sheet-sunken);
  font: 500 19px var(--font-serif);
  color: var(--ink-muted);
}
.ghost.group .face {
  border-radius: 14px;
}
.nm {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}
</style>
