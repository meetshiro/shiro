<script setup lang="ts">
import { fieldLabel, fieldOptions, stepPrompt } from '@shiro/ai'
import { langOf } from '@shiro/core'
import { refKey, type Action, type Surface } from '@shiro/ai'
import {
  ChevronDown,
  Copy,
  Cpu,
  FileInput,
  FileOutput,
  ListChecks,
  MousePointerClick,
  Package,
  Pencil,
  ScrollText,
  Timer,
  Trash2,
} from 'lucide-vue-next'
import { computed, ref, useId, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'

// An action's details in Settings › Actions, opened under its row and folded again from it. Grouped
// as a scene's details are in Write (board/SceneDetailsPanel.vue): small capitals over rows of an
// icon, a name and the value (Use: model, where it shows; Works on: what it reads, where the
// result goes; About: kind, where it comes from). Then what it holds, each part unfolding in place:
// the prompt and the form it asks before it runs. Then copy, edit, delete.
const props = defineProps<{
  action: Action
  /** Its section, by name: Rewrite, In the background… */
  section: string
  icon: Component | null
  /** Where it comes from, by name; empty for Shiro's own. */
  from: string
  /** The writer's own file: it can be edited and deleted. */
  editable: boolean
}>()
const emit = defineEmits<{
  copy: [a: Action]
  edit: [a: Action]
  remove: [a: Action]
}>()
const { t, locale } = useI18n()
const actions = useActionsStore()
const ai = useAiStore()
const loc = computed(() => langOf(locale.value))

type Part = 'prompt' | 'form'
/** The parts unfolded. */
const unfolded = ref<Part[]>([])
function fold(p: Part) {
  unfolded.value = unfolded.value.includes(p)
    ? unfolded.value.filter((x) => x !== p)
    : [...unfolded.value, p]
}
const uid = useId()

const a = computed(() => props.action)

const promptOf = (s: Action['steps'][number]) => stepPrompt(s, langOf(loc.value)) || ''
const words = (s: string) => s.split(/\s+/).filter(Boolean).length
const parts = computed(() => {
  const x = a.value
  if (!x) return []
  const prompt = x.steps.map(promptOf).join('\n\n')
  return [
    {
      id: 'prompt' as const,
      icon: ScrollText,
      label: t('settings.actions.drawer.prompt'),
      line:
        x.steps.length > 1
          ? t('settings.actions.drawer.stepsLine', x.steps.length)
          : words(prompt)
            ? t('settings.actions.drawer.promptLine', words(prompt))
            : '',
    },
    {
      id: 'form' as const,
      icon: ListChecks,
      label: t('settings.actions.drawer.form'),
      line: x.form.length ? t('settings.actions.drawer.formLine', x.form.length) : '',
    },
  ].sort((p, q) => Number(!p.line) - Number(!q.line))
})

// ---------------------------------------------------------------- details

const pinned = computed(() => {
  const r = a.value ? ai.models.actions?.[a.value.key] : null
  return r ? refKey(r) : ''
})
/** What it runs on when it follows its kind: its model's name, plain; its own reads as a tag. */
const followed = computed(() =>
  a.value ? ai.nameOf(actions.modelRef(a.value)) || t('settings.ai.tasks.notSet') : '',
)
/** Continue on a whole scene runs on Long writes: said when that is another model. */
const wholeScene = computed(() => {
  const x = a.value
  if (!x || x.kind !== 'write') return ''
  const scene = actions.modelRef(x, 'scene')
  const now = actions.modelRef(x)
  return scene && (!now || refKey(scene) !== refKey(now)) ? ai.nameOf(scene) : ''
})
const reads = computed(() => {
  const x = a.value
  if (!x) return ''
  const scopes = x.input.scopes.length ? x.input.scopes : [x.input.scope]
  return scopes.map((s) => t(`settings.actions.readsValues.${s}`)).join(' · ')
})
const result = computed(() => {
  const x = a.value
  if (!x) return ''
  if (x.kind === 'write') return t('settings.actions.resultValues.write')
  if (x.kind === 'chat') return t('settings.actions.resultValues.chat')
  if (x.kind === 'rewrite')
    return t(`settings.actions.resultValues.${x.output.mode === 'fixes' ? 'fixes' : 'replace'}`)
  const tos = [...new Set((x.outputs.length ? x.outputs : [x.output]).map((o) => o.to ?? 'report'))]
  return tos
    .map((to) =>
      ['comments', 'fields', 'world', 'report'].includes(to)
        ? t(`settings.actions.toValues.${to}`)
        : t(`settings.actions.resultValues.${to}`),
    )
    .join(' · ')
})
const runs = computed(() => (a.value?.run ? t(`settings.actions.runOn.${a.value.run.on}`) : ''))
function toggleSurface(s: Surface) {
  if (!a.value) return
  actions.setShownOn(a.value.key, s, !actions.shownOn(a.value, s))
}
</script>

<template>
  <div class="details" data-testid="action-details" :data-details="a.key">
    <div class="groups">
      <section class="group" data-group="use">
        <h4 class="ghead">{{ t('settings.actions.drawer.groups.use') }}</h4>
        <div class="prop">
          <span class="lbl"
            ><Cpu class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
              t('settings.actions.prefer')
            }}</span></span
          >
          <!-- Chosen on the row, with the model menu (2026-11-12). -->
          <span class="val model-line" :class="{ pinned }" data-testid="details-model">
            {{ followed }}
          </span>
        </div>
        <p v-if="wholeScene" class="model-note">
          {{ t('settings.actions.drawer.wholeScene', { model: wholeScene }) }}
        </p>
        <div v-if="a.surfaces.length" class="prop top">
          <span class="lbl"
            ><MousePointerClick
              class="ico"
              :size="16"
              :stroke-width="1.7"
              aria-hidden="true"
            /><span>{{ t('settings.actions.drawer.where') }}</span></span
          >
          <span class="chips">
            <button
              v-for="s in a.surfaces"
              :key="s"
              type="button"
              class="chip"
              :aria-pressed="actions.shownOn(a, s)"
              :data-surface="s"
              @click="toggleSurface(s)"
            >
              {{ t(`settings.actions.surface.${s}`) }}
            </button>
          </span>
        </div>
        <div v-else class="prop">
          <span class="lbl"
            ><component
              :is="runs ? Timer : MousePointerClick"
              class="ico"
              :size="16"
              :stroke-width="1.7"
              aria-hidden="true"
            /><span>{{
              runs ? t('settings.actions.drawer.runs') : t('settings.actions.drawer.where')
            }}</span></span
          >
          <span class="text" :class="{ none: !runs }">{{
            runs || t('settings.actions.drawer.whereNone')
          }}</span>
        </div>
      </section>

      <section class="group" data-group="works">
        <h4 class="ghead">{{ t('settings.actions.drawer.groups.works') }}</h4>
        <div class="prop top">
          <span class="lbl"
            ><FileInput class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
              t('settings.actions.drawer.reads')
            }}</span></span
          >
          <span class="text">{{ reads }}</span>
        </div>
        <div class="prop top">
          <span class="lbl"
            ><FileOutput class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
              t('settings.actions.drawer.result')
            }}</span></span
          >
          <span class="text">{{ result }}</span>
        </div>
      </section>

      <section class="group" data-group="about">
        <h4 class="ghead">{{ t('settings.actions.drawer.groups.about') }}</h4>
        <div class="prop">
          <span class="lbl"
            ><component
              :is="icon ?? ScrollText"
              class="ico"
              :size="16"
              :stroke-width="1.7"
              aria-hidden="true"
            /><span>{{ t('settings.actions.drawer.kind') }}</span></span
          >
          <span class="text"
            ><span class="tag">{{ section }}</span></span
          >
        </div>
        <div class="prop">
          <span class="lbl"
            ><Package class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
              t('settings.actions.drawer.from')
            }}</span></span
          >
          <span class="text">{{ from || t('settings.actions.from.shiro') }}</span>
        </div>
      </section>
    </div>

    <div class="parts" role="group" :aria-label="t('settings.actions.drawer.parts')">
      <div v-for="x in parts" :key="x.id" class="part-wrap">
        <button
          type="button"
          class="part"
          :class="{ quiet: !x.line }"
          :data-part="x.id"
          :aria-expanded="x.line ? unfolded.includes(x.id) : undefined"
          :aria-controls="x.line ? `${uid}-${x.id}` : undefined"
          :disabled="!x.line"
          @click="fold(x.id)"
        >
          <span class="tile"
            ><component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true"
          /></span>
          <span class="part-name">{{ x.label }}</span>
          <span v-if="x.line" class="part-line">{{ x.line }}</span>
          <span class="spacer" />
          <ChevronDown
            v-if="x.line"
            class="chev"
            :size="14"
            :stroke-width="1.8"
            aria-hidden="true"
          />
        </button>
        <div
          v-if="unfolded.includes(x.id)"
          :id="`${uid}-${x.id}`"
          class="part-body"
          :data-testid="x.id === 'prompt' ? 'action-prompt' : 'action-form'"
        >
          <template v-if="x.id === 'prompt'">
            <pre v-for="st in a.steps" :key="st.id" class="prompt">{{ promptOf(st) }}</pre>
          </template>
          <template v-else>
            <div v-for="f in a.form" :key="f.id" class="prop">
              <span class="lbl"
                ><span>{{ fieldLabel(f, langOf(loc)) }}</span></span
              >
              <span class="text">{{ fieldOptions(f, langOf(loc)).join(' · ') }}</span>
            </div>
          </template>
        </div>
      </div>
    </div>

    <div class="acts">
      <button
        type="button"
        class="shiro-button small"
        data-testid="details-copy"
        @click="emit('copy', a)"
      >
        <Copy :size="16" :stroke-width="1.8" aria-hidden="true" />
        {{ t('settings.actions.copy') }}
      </button>
      <template v-if="editable">
        <button type="button" class="shiro-button small" @click="emit('edit', a)">
          <Pencil :size="16" :stroke-width="1.8" aria-hidden="true" />
          {{ t('settings.actions.edit') }}
        </button>
        <button type="button" class="shiro-button quiet small" @click="emit('remove', a)">
          <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />
          {{ t('settings.actions.delete') }}
        </button>
      </template>
      <p v-else class="note">
        {{
          from
            ? t('settings.actions.drawer.pluginNote', { name: from })
            : t('settings.actions.drawer.shiroNote')
        }}
      </p>
    </div>
  </div>
</template>

<style scoped>
/* Under the row, in line with its name; the open row and its details share one fill. */
.details {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0 var(--space-3) var(--space-3) 50px;
}
.groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0 32px;
}
.group {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ghead {
  margin: 0;
  padding: var(--space-2) 0 var(--space-1);
  color: var(--ink-muted);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.prop {
  display: grid;
  grid-template-columns: minmax(0, 44%) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.prop.top {
  align-items: start;
}
.model-note {
  margin: 0 0 4px calc(44% + var(--space-2));
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.prop.top .lbl,
.prop.top .text {
  padding-top: 6px;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.lbl > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.ico {
  flex: none;
}
.text {
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.text.none {
  color: var(--ink-faint);
}
/* The model as text, with the way to the AI page where it is chosen. */
.model-line {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.model-line.pinned {
  color: var(--ai);
}
.tag {
  display: inline-block;
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  line-height: 20px;
}
/* Where it shows: a pill per menu. Shown: filled; hidden: an outline in faint ink. */
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
  padding: 2px 0;
}
.chip {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.chip:hover {
  color: var(--ink);
}
.chip[aria-pressed='true'] {
  border-color: transparent;
  background: var(--sheet);
  color: var(--ink);
}
/* What it holds: one block on the sheet's colour, a rule between parts, each unfolding in place. */
.parts {
  display: flex;
  flex-direction: column;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.part-wrap + .part-wrap {
  border-top: 1px solid var(--line);
}
.part {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 40px;
  padding: 4px var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.part:not(:disabled):hover {
  background: var(--hover);
}
.part:disabled {
  cursor: default;
}
.part .tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  color: var(--ink-muted);
}
.part-name {
  font: var(--type-ui-body-strong);
}
.part-line {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.part.quiet .part-name,
.part.quiet .tile {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.spacer {
  flex: 1;
}
.chev {
  flex: none;
  color: var(--ink-faint);
  transition: transform 120ms var(--ease);
}
.part[aria-expanded='true'] .chev {
  transform: rotate(180deg);
}
.part-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-2) var(--space-2) 42px;
}
.prompt {
  margin: 0;
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
@media (max-width: 699px) {
  .details {
    padding-left: var(--space-3);
  }
}
@media (prefers-reduced-motion: reduce) {
  .chev {
    transition: none;
  }
}
</style>
