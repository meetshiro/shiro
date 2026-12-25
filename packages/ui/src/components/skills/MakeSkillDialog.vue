<script setup lang="ts">
import {
  applySkillChanges,
  countWords,
  estimateLearn,
  learnSkill,
  MIN_LEARN_WORDS,
  skillChanges,
  type LearnEstimate,
  type LearnWhat,
  type Skill,
  type SkillChange,
} from '@shiro/ai'
import { langOf, type BookStructure, type Structure } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { textOfSource, useMakeSkillStore, type SkillText } from '../../stores/makeSkill'
import { useNoticesStore } from '../../stores/notices'
import { useSkillsStore, type SkillDraft } from '../../stores/skills'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import DialogHeron from '../base/DialogHeron.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import SkillEditor from '../settings/skills/SkillEditor.vue'
import ModelNote from '../shell/ModelNote.vue'

// "Make a skill from this" (docs/ai/skills.md): from a book, a chapter, a scene, a Notebook page,
// folder or file, an Inbox item or a passage. The writer says first what to learn (picks 2B+C):
// its voice and style, its structure, a checklist, facts, or something in their own words. Shiro
// reads all of it, part by part when it is long (4B), says what that costs before it starts, and
// opens the draft in the skill editor (5B), saving to the library by default (6A). Or it adds the
// source to a skill the writer has: Shiro lists what the source adds, sharpens or contradicts,
// and the writer keeps the changes they want, one by one.
const { t, n, locale } = useI18n()
const make = useMakeSkillStore()
const ai = useAiStore()
const workspace = useWorkspaceStore()
const notices = useNoticesStore()
const structures = useStructuresStore()
const skills = useSkillsStore()

const open = computed({
  get: () => !!make.asking,
  set: (v: boolean) => {
    if (!v && state.value !== 'reading') make.asking = null
  },
})
const from = computed(() => make.asking?.from ?? null)

const WHATS: LearnWhat[] = ['voice', 'structure', 'checklist', 'facts', 'other']
/** Nothing picked for a Notebook page, a file or a text: what to take from it is the writer's call. */
const what = ref<LearnWhat | null>(null)
const other = ref('')
const source = ref<SkillText | null>(null)
const estimate = ref<LearnEstimate | null>(null)
const state = ref<
  'loading' | 'idle' | 'reading' | 'failed' | 'no-model' | 'empty' | 'review' | 'saving'
>('loading')
const progress = ref<{ done: number; total: number } | null>(null)
let stop: AbortController | null = null

/** Where the learning goes: '' for a new skill, or the name of one of the writer's own. */
const into = ref('')
/** Skills the writer keeps and can add to: their own, not a structure's. */
const own = computed(() =>
  skills.account.filter((k) => !k.gallery && !k.plugin && !k.files?.['structure.md']),
)
const intoSkill = computed<Skill | null>(
  () => own.value.find((k) => `${k.where}:${k.name}` === into.value) ?? null,
)
watch(into, () => {
  if (what.value === 'structure' && into.value) what.value = null
})

const lang = computed(() => langOf(workspace.vault?.project.language ?? locale.value))
const words = computed(() => (source.value ? countWords(source.value.text) : 0))

watch(
  () => make.asking,
  async (a) => {
    if (!a) return
    const book = ['book', 'chapter', 'scene'].includes(a.from.kind)
    what.value = a.what ?? (book ? 'voice' : null)
    other.value = a.other ?? ''
    into.value = ''
    changes.value = []
    source.value = null
    estimate.value = null
    progress.value = null
    state.value = 'loading'
    const s = await textOfSource(a.from).catch(() => null)
    if (make.asking !== a) return
    source.value = s
    state.value = !s || countWords(s.text) < MIN_LEARN_WORDS ? 'empty' : 'idle'
    const m =
      s && state.value === 'idle'
        ? await ai.handle('learn-voice', null, undefined, undefined, { quiet: true })
        : null
    if (make.asking === a && m && s) estimate.value = estimateLearn(s.text, m)
  },
  { immediate: true },
)

const costLine = computed(() => {
  const e = estimate.value
  if (!e) return ''
  const minutes = n(e.minutes)
  if (e.cost == null) return t('makeSkill.time', { minutes })
  return e.unit === 'usd'
    ? t('makeSkill.costUsd', { cost: e.cost.toFixed(2), minutes })
    : t('makeSkill.cost', { cost: n(e.cost), minutes })
})
const readLine = computed(() => {
  const e = estimate.value
  return e && e.parts > 1 ? t('makeSkill.readParts', { n: e.parts }) : t('makeSkill.readOnce')
})

const canLearn = computed(() =>
  state.value === 'idle' || state.value === 'failed' || state.value === 'no-model'
    ? !!source.value && !!what.value && (what.value !== 'other' || !!other.value.trim())
    : false,
)

// ---------------------------------------------------------------- adding to a skill

const changes = ref<SkillChange[]>([])
const keep = ref<Set<number>>(new Set())
function toggle(i: number) {
  const next = new Set(keep.value)
  if (next.has(i)) next.delete(i)
  else next.add(i)
  keep.value = next
}

async function keepChanges() {
  const k = intoSkill.value
  if (!k || !keep.value.size) return
  state.value = 'saving'
  const chosen = changes.value.filter((_, i) => keep.value.has(i))
  const d: SkillDraft & { where?: Skill['where'] } = { ...k }
  delete d.where
  try {
    await skills.save({ ...d, body: applySkillChanges(k.body, chosen) }, 'library', k)
  } catch {
    state.value = 'failed'
    return
  }
  notices.say({
    text: t('makeSkill.added', { n: chosen.length, name: k.title ?? k.name }, chosen.length),
    key: 'make-skill-added',
  })
  make.asking = null
}

// ---------------------------------------------------------------- the editor

const editorOpen = ref(false)
const draft = ref<SkillDraft | null>(null)
const learned = ref<Structure | null>(null)

async function learn() {
  const a = make.asking
  const s = source.value
  const w = what.value
  if (!a || !s || !w || !canLearn.value) return
  const m = await ai.handle('learn-voice')
  if (!m) {
    state.value = 'no-model'
    return
  }
  state.value = 'reading'
  stop = new AbortController()
  progress.value = null
  const r = await learnSkill({
    model: m,
    text: s.text,
    what: w,
    ...(w === 'other' ? { other: other.value.trim() } : {}),
    source: a.from.title,
    own: s.own,
    lang: lang.value,
    onPart: (done, total) => (progress.value = { done, total }),
    signal: stop.signal,
  }).catch(() => null)
  const stopped = stop.signal.aborted
  stop = null
  if (make.asking !== a) return
  if (stopped) {
    state.value = 'idle'
    progress.value = null
    return
  }
  if (!r) {
    state.value = 'failed'
    return
  }
  const k = intoSkill.value
  if (k) {
    const c = await skillChanges({
      model: m,
      skill: k,
      found: r.skill,
      source: a.from.title,
      lang: lang.value,
    }).catch(() => null)
    if (make.asking !== a) return
    if (!c) {
      state.value = 'failed'
      return
    }
    changes.value = c.changes
    keep.value = new Set(c.changes.map((_, i) => i))
    state.value = 'review'
    return
  }
  state.value = 'idle'
  learned.value = r.structure ?? null
  draft.value = r.skill
  make.asking = null
  editorOpen.value = true
}

function cancelReading() {
  stop?.abort()
}

/** A learned book structure, once kept, is offered as the open book's. */
function saved() {
  const s = learned.value
  learned.value = null
  if (!s || s.kind !== 'book' || !workspace.vault) return
  notices.say({
    text: t('makeSkill.structureAsk', { name: s.name }),
    key: 'make-skill-structure',
    colour: 'indigo',
    action: {
      label: t('makeSkill.structureUse'),
      run: () => {
        const id = structures.books.find((b) => b.name === s.name)
        void structures.setBook((id ?? s) as BookStructure)
      },
    },
  })
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay make-overlay" />
      <DialogContent class="shiro-dialog make-dialog" data-testid="make-skill">
        <DialogHeron v-if="state === 'reading'" name="heron-waiting" place="corner" />
        <DialogTitle class="shiro-dialog-title">{{
          t('makeSkill.title', { name: from?.title ?? '' })
        }}</DialogTitle>
        <DialogDescription class="note">{{ t('makeSkill.intro') }}</DialogDescription>
        <form v-if="state === 'review' || state === 'saving'" @submit.prevent="keepChanges">
          <p class="meta">
            {{
              changes.length
                ? t('makeSkill.review', { name: intoSkill?.title ?? intoSkill?.name ?? '' })
                : t('makeSkill.nothingNew', { name: intoSkill?.title ?? intoSkill?.name ?? '' })
            }}
          </p>
          <ul v-if="changes.length" class="changes" data-testid="make-skill-changes">
            <li v-for="(c, i) in changes" :key="i">
              <label class="rule-change">
                <input type="checkbox" :checked="keep.has(i)" @change="toggle(i)" />
                <span class="rule-text">
                  <span class="op">{{ t(`makeSkill.ops.${c.op}`) }}</span>
                  <span v-if="c.op === 'change'"
                    ><del>{{ c.from }}</del> <ins>{{ c.to }}</ins></span
                  >
                  <del v-else-if="c.op === 'remove'">{{ c.line }}</del>
                  <ins v-else>{{ c.line }}</ins>
                  <small v-if="c.section || c.why">{{
                    [c.section, c.why].filter(Boolean).join(' · ')
                  }}</small>
                </span>
              </label>
            </li>
          </ul>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              changes.length ? t('scene.cancel') : t('makeSkill.close')
            }}</DialogClose>
            <button
              v-if="changes.length"
              type="submit"
              class="shiro-button primary"
              :disabled="!keep.size || state === 'saving'"
              data-testid="make-skill-keep"
            >
              {{ t('makeSkill.keep', { n: keep.size }, keep.size) }}
            </button>
          </div>
        </form>
        <form v-else @submit.prevent="learn">
          <label v-if="own.length" class="shiro-field into">
            {{ t('makeSkill.into') }}
            <ShiroSelect
              v-model="into"
              name="into"
              :disabled="state === 'reading'"
              data-testid="make-skill-into"
            >
              <option value="">{{ t('makeSkill.new') }}</option>
              <option
                v-for="k in own"
                :key="`${k.where}:${k.name}`"
                :value="`${k.where}:${k.name}`"
              >
                {{ t('makeSkill.addTo', { name: k.title ?? k.name }) }}
              </option>
            </ShiroSelect>
          </label>
          <fieldset class="whats" :disabled="state === 'reading'">
            <legend class="shiro-group-label">{{ t('makeSkill.what') }}</legend>
            <label
              v-for="w in WHATS.filter((x) => !into || x !== 'structure')"
              :key="w"
              class="what"
              :class="{ on: what === w }"
              :data-testid="`make-skill-${w}`"
            >
              <input v-model="what" type="radio" name="what" :value="w" />
              <span class="name">{{
                w === 'voice' && source && !source.own
                  ? t('makeSkill.whats.style.title')
                  : t(`makeSkill.whats.${w}.title`)
              }}</span>
              <small>{{
                w === 'voice' && source && !source.own
                  ? t('makeSkill.whats.style.hint')
                  : t(`makeSkill.whats.${w}.hint`)
              }}</small>
            </label>
            <input
              v-if="what === 'other'"
              v-model="other"
              class="shiro-input other"
              name="other"
              :placeholder="t('makeSkill.otherPlaceholder')"
              :aria-label="t('makeSkill.whats.other.title')"
              data-testid="make-skill-other-text"
            />
          </fieldset>

          <p v-if="state === 'loading'" class="meta">{{ t('makeSkill.gathering') }}</p>
          <p v-else-if="state === 'reading'" class="meta" role="status">
            {{
              progress && progress.done < progress.total
                ? t('makeSkill.reading', { k: n(progress.done + 1), n: n(progress.total) })
                : t('makeSkill.writing')
            }}
          </p>
          <p v-else-if="source && state !== 'empty'" class="meta" data-testid="make-skill-cost">
            {{ t('makeSkill.words', { n: n(words) }) }} · {{ readLine
            }}<template v-if="costLine"> · {{ costLine }}</template>
          </p>
          <div
            v-if="state === 'reading' && progress && progress.total > 1"
            class="bar"
            aria-hidden="true"
          >
            <i :style="{ width: `${(progress.done / progress.total) * 100}%` }" />
          </div>

          <p v-if="state === 'failed'" class="error" role="alert">{{ t('makeSkill.failed') }}</p>
          <p v-else-if="state === 'empty'" class="error" role="alert">{{ t('makeSkill.empty') }}</p>
          <ModelNote v-else-if="state === 'no-model'" @settings="open = false" />

          <div class="shiro-dialog-actions">
            <button
              v-if="state === 'reading'"
              type="button"
              class="shiro-button"
              data-testid="make-skill-stop"
              @click="cancelReading"
            >
              {{ t('makeSkill.stop') }}
            </button>
            <DialogClose v-else class="shiro-button" type="button">{{
              t('scene.cancel')
            }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!canLearn || state === 'reading'"
              data-testid="make-skill-run"
            >
              {{ t('makeSkill.run') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
  <SkillEditor v-model:open="editorOpen" :editing="null" :start="draft" @saved="saved" />
</template>

<style scoped>
.make-dialog {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.note {
  margin: 0 0 var(--space-4);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.whats {
  display: grid;
  gap: 6px;
  margin: 0 0 var(--space-4);
  padding: 0;
  border: 0;
}
.whats legend {
  margin-bottom: 6px;
  padding: 0;
}
.what {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: 10px;
  align-items: baseline;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  cursor: pointer;
}
.what.on {
  border-color: var(--ink);
  background: var(--sheet-sunken);
}
.what input {
  margin: 0;
}
.what .name {
  font: var(--type-ui-body);
  color: var(--ink);
}
.what small {
  grid-column: 2;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.other {
  margin-top: 4px;
}
.meta {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.bar {
  height: 4px;
  margin: 0 0 var(--space-3);
  border-radius: 2px;
  background: var(--sheet-sunken);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--ink);
  transition: width 0.3s ease;
}
@media (prefers-reduced-motion: reduce) {
  .bar i {
    transition: none;
  }
}
.into {
  margin-bottom: var(--space-4);
}
.changes {
  display: grid;
  gap: 6px;
  max-height: 320px;
  margin: 0 0 var(--space-4);
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
.rule-change {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px;
  align-items: baseline;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.rule-text {
  display: block;
  min-width: 0;
}
.rule-text small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.op {
  margin-right: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.rule-text del {
  display: inline;
  color: var(--ink-muted);
}
.rule-text ins {
  display: inline;
  text-decoration: none;
}
.error {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
