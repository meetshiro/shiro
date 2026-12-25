<script setup lang="ts">
import { structureBeatsOf, tagBeat } from '@shiro/core'
import { ChevronDown, Plus } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useNotesFold } from '../../composables/useNotesFold'
import { useScenePatch } from '../../composables/useScenePatch'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import FoldTitle from './FoldTitle.vue'

// Where the scene sits in the book's structure, the top of its plan in the drawer's Notes
// (docs/structures, "The scene's step"): the step of the book's structure it carries (Midpoint ·
// 50%), a ruler of the book with the structure's steps and this scene on it, and what the step asks
// for. The step is the scene's `structure_beat`; a step belongs to one scene, so choosing it here
// takes it off any other. Shown only when the book has a structure.
const props = defineProps<{ scene: string; readOnly?: boolean }>()
const { t, n } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
const structures = useStructuresStore()
const { mayEdit } = useScenePatch()
const folded = useNotesFold('step')
const uid = useId()

const node = computed(() => {
  void workspace.version
  const x = workspace.vault?.node(props.scene)
  return x?.kind === 'scene' ? x : null
})
const book = computed(() => structures.book)
const locked = computed(() => props.readOnly || !node.value || !mayEdit(props.scene))
/** The steps this scene carries, as the structure lists them (one, nearly always). */
const steps = computed(() => {
  void workspace.version
  const s = book.value
  if (!s || !node.value) return []
  const own = structureBeatsOf(node.value)
  return s.beats.filter((b) => own.includes(b.name))
})
const pct = (x: number) => n(Math.round(x))
/**
 * Where the scene starts, as a share of the draft so far: its words before it against all the words
 * written, or its place among the scenes while they are empty.
 */
const at = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return null
  const all = v.scenes()
  const i = all.findIndex((sc) => sc.id === props.scene)
  if (i < 0) return null
  const written = all.reduce((a, sc) => a + sc.words, 0)
  if (!written) return all.length > 1 ? (i / all.length) * 100 : 0
  return (all.slice(0, i).reduce((a, sc) => a + sc.words, 0) / written) * 100
})
/** The scene that carries each step, for the menu. */
const carriers = computed(() => {
  const out = new Map<string, string>()
  for (const p of structures.layout?.beats ?? [])
    if (p.scene && p.scene !== props.scene)
      out.set(p.beat.name, workspace.vault?.node(p.scene)?.title ?? '')
  return out
})
/** For a scene with no step: the steps around it. */
const between = computed(() => {
  const s = book.value
  const x = at.value
  if (!s || x === null) return null
  const before = [...s.beats].reverse().find((b) => b.at <= x)
  const after = s.beats.find((b) => b.at > x)
  return { before: before?.name, after: after?.name }
})
const where = computed(() => {
  const x = at.value
  if (x === null) return ''
  if (steps.value.length) return t('scenePlan.step.at', { pc: pct(x) })
  const b = between.value
  if (b?.before && b.after)
    return t('scenePlan.step.between', { pc: pct(x), a: b.before, b: b.after })
  if (b?.after) return t('scenePlan.step.before', { pc: pct(x), b: b.after })
  if (b?.before) return t('scenePlan.step.after', { pc: pct(x), a: b.before })
  return t('scenePlan.step.at', { pc: pct(x) })
})
/** What the step asks for, under it; the aim's placeholder says it already while the aim is empty. */
const text = computed(() => {
  const synopsis = node.value?.meta.synopsis
  if (typeof synopsis !== 'string' || !synopsis.trim()) return ''
  return steps.value
    .map((b) => b.text)
    .filter(Boolean)
    .join(' ')
})

/** Makes `name` this scene's one step, or (with null) takes every step off it. */
async function choose(name: string | null) {
  const v = workspace.vault
  if (!v || locked.value) return
  const had = steps.value.map((b) => b.name)
  if (name && had.length === 1 && had[0] === name) return
  for (const h of had) if (h !== name) await tagBeat(v, h, null)
  if (name && !had.includes(name)) await tagBeat(v, name, props.scene)
  workspace.touch()
}
function settings() {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section: 'structure' },
  })
}
</script>

<template>
  <section
    v-if="node && book"
    class="step-card"
    :class="{ folded }"
    :aria-labelledby="`${uid}-title`"
    data-testid="structure-step"
  >
    <header class="head">
      <FoldTitle
        :id="`${uid}-title`"
        :title="t('scenePlan.step.title')"
        :folded="folded"
        @toggle="folded = !folded"
      />
      <span v-if="folded && steps.length" class="gist">{{
        steps.map((b) => b.name).join(', ')
      }}</span>
    </header>
    <template v-if="!folded">
      <DropdownMenuRoot>
        <DropdownMenuTrigger
          v-if="steps.length"
          class="pill"
          :disabled="locked"
          :title="t('scenePlan.step.hint', { name: book.name })"
          data-testid="structure-step-pill"
        >
          <template v-for="(b, i) in steps" :key="b.name"
            ><span v-if="i" class="pc">, </span><b>{{ b.name }}</b
            ><span class="pc"> · {{ pct(b.at) }}%</span></template
          >
          <ChevronDown
            v-if="!locked"
            class="chev"
            :size="14"
            :stroke-width="1.8"
            aria-hidden="true"
          />
        </DropdownMenuTrigger>
        <DropdownMenuTrigger v-else-if="!locked" class="add" data-testid="structure-step-add">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ t('scenePlan.step.add', { name: book.name }) }}</span>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            class="shiro-menu step-menu"
            align="start"
            :side-offset="4"
            data-testid="structure-step-menu"
          >
            <DropdownMenuLabel class="shiro-menu-label">{{ book.name }}</DropdownMenuLabel>
            <DropdownMenuItem
              v-for="b in book.beats"
              :key="b.name"
              class="shiro-menu-item"
              :class="{ on: steps.some((x) => x.name === b.name) }"
              @select="choose(b.name)"
            >
              <span>{{ b.name }}</span>
              <span class="shiro-menu-hint">{{
                carriers.get(b.name)
                  ? t('scenePlan.step.taken', { pc: pct(b.at), scene: carriers.get(b.name) })
                  : `${pct(b.at)}%`
              }}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuItem
              v-if="steps.length"
              class="shiro-menu-item"
              data-testid="structure-step-off"
              @select="choose(null)"
              >{{ t('scenePlan.step.off') }}</DropdownMenuItem
            >
            <DropdownMenuItem class="shiro-menu-item" @select="settings">{{
              t('scenePlan.step.change')
            }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <div v-if="at !== null" class="ruler" aria-hidden="true">
        <span class="done" :style="{ width: `${at}%` }" />
        <i
          v-for="b in book.beats"
          :key="b.name"
          class="tick"
          :class="{
            near: !steps.length && (b.name === between?.before || b.name === between?.after),
          }"
          :style="{ left: `${b.at}%` }"
        />
        <i class="me" :style="{ left: `${at}%` }" />
      </div>
      <p v-if="where" class="where" data-testid="structure-step-where">
        <span v-if="steps.length">{{ book.name }}</span
        ><span>{{ where }}</span>
      </p>
      <p v-if="text" class="text">{{ text }}</p>
    </template>
  </section>
</template>

<style scoped>
.step-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 24px;
  margin: 0 0 4px;
  padding-left: 8px;
}
.gist {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-caption);
  color: var(--vermilion-text);
}
.pill {
  display: flex;
  align-items: center;
  gap: 0;
  margin-left: 26px;
  padding: 6px 10px;
  border: 1px solid color-mix(in srgb, var(--vermilion) 22%, transparent);
  border-radius: var(--radius-md);
  background: var(--vermilion-soft);
  font: var(--type-ui-body);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.pill b {
  font-weight: 600;
  color: var(--vermilion-text);
}
.pill .pc {
  white-space: pre;
  color: color-mix(in srgb, var(--vermilion-text) 70%, var(--ink-faint));
}
.pill .chev {
  margin-left: auto;
  color: color-mix(in srgb, var(--vermilion-text) 60%, transparent);
}
.pill:disabled {
  cursor: default;
}
.pill:not(:disabled):hover {
  background: color-mix(in srgb, var(--vermilion-soft) 80%, var(--vermilion) 8%);
}
.pill:focus-visible,
.add:focus-visible {
  outline: 2px solid var(--focus);
}
.add {
  text-align: left;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  margin-left: 20px;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
}
.add:hover {
  color: var(--ink);
  background: var(--hover);
}
.ruler {
  position: relative;
  height: 4px;
  margin: 10px 2px 0 28px;
  border-radius: 2px;
  background: var(--edge);
}
.ruler .done {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 2px;
  background: color-mix(in srgb, var(--vermilion) 28%, transparent);
}
.ruler i {
  position: absolute;
  top: -3px;
  width: 1px;
  height: 10px;
  background: var(--ink-faint);
  opacity: 0.6;
}
.ruler i.near {
  background: var(--vermilion);
  opacity: 0.7;
}
.ruler i.me {
  top: -5px;
  width: 3px;
  height: 14px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--vermilion);
  opacity: 1;
}
.where {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  margin: 6px 0 0 28px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.step-menu .on {
  font-weight: 600;
  color: var(--vermilion-text);
}
.text {
  margin: 8px 8px 0 28px;
  font-family: var(--font-serif);
  font-size: 15px;
  font-style: italic;
  line-height: 1.45;
  color: var(--ink-muted);
}
</style>
