<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  GENRE_TEMPLATES,
  PASS_TEMPLATES,
  nextPass,
  passFromTemplate,
  passQuestion,
  scenesInPass,
  templateName,
  templateQuestion,
  type PassDef,
  type PassFlow,
  type PassScope,
  type PassTemplate,
} from '@shiro/core'
import { ChevronDown, Plus } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePassChoices } from '../../composables/usePassChoices'
import { usePassesStore } from '../../stores/passes'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Choosing a pass, for a writer who has never heard of one. A card says what a pass is and how it
// runs (read, revise, finish). Then the book's own passes, in the order editors recommend, the next
// one marked; a click opens it in place with its question, its checks about the book and for every
// scene, how the writer works in it, and what Start does. Templates the book has not taken yet wait
// under Add a pass, the general ones before those made for a genre.
const { t } = useI18n()
const passes = usePassesStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const { pluginPasses, lang } = usePassChoices()

interface Row {
  key: string
  name: string
  question?: string | null
  color: string
  checklist: string[]
  bookChecks: string[]
  flow: PassFlow
  suggest: boolean
  /** A pass the project already has, to resume rather than add. */
  pass?: PassDef
  /** What a new pass is made from. */
  make?: () => Omit<PassDef, 'id' | 'state'> & { id?: string }
  genre?: boolean
}

const rowOf = (d: Omit<PassDef, 'id' | 'state'> & { id?: string }) => ({
  color: d.color,
  checklist: d.checklist,
  bookChecks: d.bookChecks ?? [],
  flow: d.flow ?? 'direct',
  suggest: !!d.suggest,
})

const own = computed<Row[]>(() =>
  passes.list
    .filter((d) => d.state !== 'active')
    .map((d) => ({
      key: `pass:${d.id}`,
      name: d.name,
      question: passQuestion(d, lang.value),
      ...rowOf(d),
      pass: d,
    })),
)
const fresh = computed<Row[]>(() =>
  PASS_TEMPLATES.filter((x) => !passes.list.some((d) => d.from === x)).map((x: PassTemplate) => {
    const d = passFromTemplate(x, lang.value)
    return {
      key: x,
      name: templateName(x, lang.value),
      question: templateQuestion(x, lang.value),
      ...rowOf(d),
      genre: GENRE_TEMPLATES.includes(x),
      make: () => {
        const { state: _state, ...def } = d
        void _state
        return def
      },
    }
  }),
)
const plugged = computed<Row[]>(() =>
  pluginPasses.value
    .filter((p) => !passes.list.some((d) => d.from === p.key))
    .map((p) => ({
      key: p.key,
      name: p.def.name,
      question: p.def.question ?? null,
      ...rowOf(p.def),
      make: () => p.def,
    })),
)
const general = computed(() => fresh.value.filter((r) => !r.genre))
const forGenre = computed(() => fresh.value.filter((r) => r.genre))
const addable = computed(() => [...general.value, ...forGenre.value, ...plugged.value])
const all = computed(() => [...own.value, ...addable.value])
const next = computed(() => nextPass(passes.list))

/** Add a pass is open when the book has no passes of its own, or one of its rows is open. */
const adding = ref(false)
/** The row open: the next pass still to do, so Start is one click from the first look. */
const opened = ref<string | null>(null)
watch(
  all,
  (rows) => {
    if (!rows.some((r) => r.key === opened.value))
      opened.value =
        own.value.find((r) => r.pass?.state !== 'done')?.key ??
        (own.value.length ? null : (rows[0]?.key ?? null))
    if (!own.value.length) adding.value = true
  },
  { immediate: true },
)
const openRow = computed(() => all.value.find((r) => r.key === opened.value) ?? null)

/** How the writer works in the pass open: what it has, or what they choose before starting. */
const flow = ref<PassFlow>('direct')
const suggest = ref(false)
watch(
  openRow,
  (r) => {
    flow.value = r?.flow ?? 'direct'
    suggest.value = r?.suggest ?? false
  },
  { immediate: true },
)

const chapters = computed(() => {
  void workspace.version
  const v = workspace.vault
  // Parts and chapters (Vault.bookFolders): a part's pass takes its chapters with it.
  return v ? v.bookFolders().map((f) => ({ id: f.node.id, title: f.title })) : []
})
/** '' for every scene, or one chapter's id. More than one is what Adjust is for. */
const where = ref('')
watch(opened, () => (where.value = ''))
const scope = computed<PassScope>(() =>
  where.value ? { kind: 'chapters', ids: [where.value] } : { kind: 'all' },
)
const sceneCount = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? scenesInPass(v, { scope: { kind: 'all' } }).length : 0
})
/** How many scenes the open row would cover. */
const covers = computed(() => {
  void workspace.version
  const v = workspace.vault
  const r = openRow.value
  if (!v || !r) return 0
  return scenesInPass(v, { scope: r.pass && !where.value ? r.pass.scope : scope.value }).length
})
/** What Start does, in one line, before the writer presses it. */
const summary = computed(() => {
  const r = openRow.value
  if (!r) return ''
  const n = covers.value
  const into = flow.value === 'read-first' && r.pass?.step !== 'revise' ? 'read' : 'revise'
  const copy = !r.pass?.snapshot
  const key = `revise.list.summary.${copy ? 'copy' : 'resume'}.${into}`
  return (
    t(key, { n }, n) +
    (into === 'revise' && suggest.value ? ` ${t('revise.list.summary.suggest')}` : '')
  )
})
/** An earlier pass not done yet, when this row is a later one. */
const earlier = computed(() => {
  const r = openRow.value
  if (!r) return null
  const i = r.pass ? passes.list.indexOf(r.pass) : passes.list.length
  return passes.list.slice(0, i).find((d) => d.state !== 'done') ?? null
})

async function start(r: Row) {
  const choices = { flow: flow.value, suggest: suggest.value || undefined }
  let id: string
  if (r.pass) {
    id = r.pass.id
    if (r.pass.flow !== flow.value || !!r.pass.suggest !== suggest.value)
      await passes.update(id, choices)
  } else
    id = await passes.add({
      ...r.make!(),
      ...choices,
      ...(where.value ? { scope: scope.value } : {}),
    })
  const name = r.pass?.name ?? r.name
  await passes.start(id, {
    snapshot: !r.pass?.snapshot,
    snapshotName: t('revise.start.snapshotName', { name }),
  })
  // The pass is under way: its checklist is for the scene open, beside the text.
  ui.openSection('pass')
}
/** Adjust opens the pass as it would start, with its name, colour, checks and tools to change. */
function adjust(r: Row) {
  passes.starting = { template: r.pass ? r.pass.id : r.key }
}
function stateOf(r: Row) {
  if (!r.pass) return null
  if (next.value?.id === r.pass.id) return t('revise.list.next')
  return t(`revise.states.${r.pass.state}`)
}
</script>

<template>
  <div class="start-list" data-testid="pass-list">
    <section v-if="ui.revision.howPass" class="how" data-testid="pass-how">
      <div class="how-head">
        <p class="how-title">{{ t('revise.how.title') }}</p>
        <button type="button" class="link" @click="ui.setRevision({ howPass: false })">
          {{ t('revise.how.hide') }}
        </button>
      </div>
      <p class="how-lead">{{ t('revise.how.lead') }}</p>
      <ol class="how-steps">
        <li v-for="(s, i) in ['read', 'revise', 'finish'] as const" :key="s" :data-step="s">
          <span class="how-n" aria-hidden="true">{{ i + 1 }}</span>
          <span
            ><b>{{ t(`revise.step.${s}`) }}.</b> {{ t(`revise.how.${s}`) }}</span
          >
        </li>
      </ol>
    </section>
    <button v-else type="button" class="link how-again" @click="ui.setRevision({ howPass: true })">
      {{ t('revise.how.title') }}
    </button>

    <template
      v-for="block in [
        { id: 'own', rows: own },
        { id: 'add', rows: addable },
      ]"
      :key="block.id"
    >
      <p v-if="block.id === 'own' && own.length" class="label">{{ t('revise.list.yours') }}</p>
      <button
        v-if="block.id === 'add' && addable.length"
        type="button"
        class="add"
        :aria-expanded="adding"
        data-testid="pass-add"
        @click="adding = !adding"
      >
        <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ t('revise.list.add') }}</span>
        <small>{{ t('revise.list.addHint', { n: addable.length }, addable.length) }}</small>
        <ChevronDown
          :size="14"
          :stroke-width="1.8"
          aria-hidden="true"
          class="chev"
          :class="{ up: adding }"
        />
      </button>
      <template v-if="block.id === 'own' || adding">
        <template v-for="r in block.rows" :key="r.key">
          <p v-if="block.id === 'add' && r.genre && r === forGenre[0]" class="label sub">
            {{ t('revise.list.forGenre') }}
          </p>
          <button
            type="button"
            class="row"
            :class="{ on: opened === r.key, next: r.pass && next?.id === r.pass.id }"
            :aria-expanded="opened === r.key"
            :data-rv="r.color"
            :data-testid="r.pass ? `pass-${r.pass.id}` : `template-${r.key}`"
            @click="opened = opened === r.key ? null : r.key"
          >
            <i class="sw" aria-hidden="true" />
            <span class="text">
              <span class="name">
                {{ r.name }}
                <em v-if="stateOf(r)" class="state" :class="{ isNext: next?.id === r.pass?.id }">{{
                  stateOf(r)
                }}</em>
              </span>
              <small v-if="r.question">{{ r.question }}</small>
            </span>
          </button>
          <div v-if="opened === r.key" class="open">
            <template v-if="r.bookChecks.length">
              <p class="part">{{ t('revise.list.aboutBook') }}</p>
              <p v-for="(c, k) in r.bookChecks" :key="`b${k}`" class="check book">{{ c }}</p>
            </template>
            <template v-if="r.checklist.length">
              <p class="part">{{ t('revise.list.inScene') }}</p>
              <p v-for="(c, k) in r.checklist" :key="k" class="check">{{ c }}</p>
            </template>
            <p v-if="!r.checklist.length && !r.bookChecks.length" class="fine">
              {{ t('revise.list.noChecks') }}
            </p>
            <template v-if="r.pass?.state !== 'done'">
              <p class="part">{{ t('revise.list.how') }}</p>
              <div class="ways" role="radiogroup" :aria-label="t('revise.list.how')">
                <label
                  v-for="f in ['read-first', 'direct'] as const"
                  :key="f"
                  class="way"
                  :class="{ on: flow === f }"
                  :data-testid="`pass-flow-${f}`"
                >
                  <input v-model="flow" type="radio" :value="f" :name="`flow-${r.key}`" />
                  <span>
                    <b>{{ t(`revise.list.flow.${f === 'read-first' ? 'readFirst' : f}`) }}</b>
                    <small>{{
                      t(`revise.list.flow.${f === 'read-first' ? 'readFirst' : f}Hint`)
                    }}</small>
                  </span>
                </label>
              </div>
              <label class="opt" data-testid="pass-suggest">
                <input v-model="suggest" type="checkbox" />
                <span>
                  {{ t('revise.list.suggest') }}
                  <small>{{ t('revise.list.suggestHint') }}</small>
                </span>
              </label>
              <p v-if="earlier" class="fine warn">
                {{ t('revise.start.order', { name: earlier.name }) }}
              </p>
              <label v-if="!r.pass && chapters.length" class="fine where">
                {{ t('revise.list.on') }}
                <ShiroSelect v-model="where" data-testid="pass-where">
                  <option value="">{{ t('revise.list.everyScene', { n: sceneCount }) }}</option>
                  <option v-for="c in chapters" :key="c.id" :value="c.id">{{ c.title }}</option>
                </ShiroSelect>
              </label>
              <p class="fine" data-testid="pass-summary">{{ summary }}</p>
              <div class="acts">
                <button
                  type="button"
                  class="shiro-button primary"
                  data-testid="start-pass-go"
                  @click="start(r)"
                >
                  {{
                    r.pass?.state === 'paused'
                      ? t('revise.list.resume', { name: r.name })
                      : t('revise.start.startNamed', { name: r.name })
                  }}
                </button>
                <button type="button" class="link" data-testid="pass-adjust" @click="adjust(r)">
                  {{ t('revise.list.adjust') }}
                </button>
              </div>
            </template>
            <div v-else class="acts">
              <button type="button" class="link" data-testid="pass-adjust" @click="adjust(r)">
                {{ t('revise.list.adjust') }}
              </button>
            </div>
          </div>
        </template>
      </template>
    </template>
    <button
      v-if="adding || !own.length"
      type="button"
      class="link own"
      data-testid="pass-blank"
      @click="passes.starting = { template: 'blank' }"
    >
      {{ t('revise.list.own') }}
    </button>
  </div>
</template>

<style scoped>
.start-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--space-3) var(--space-3) var(--space-5);
}
.how {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--sheet);
}
.how-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
}
.how-title {
  margin: 0;
  font: var(--type-ui-body-strong);
}
.how-lead {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.how-steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.how-steps li {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.how-steps b {
  color: var(--ink);
  font-weight: 600;
}
.how-n {
  flex: none;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  font-weight: 600;
}
.how-again {
  align-self: flex-start;
  margin: 0 var(--space-2) var(--space-2);
}
.label {
  margin: var(--space-2) var(--space-2) 4px;
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.label.sub {
  margin-top: var(--space-3);
}
.add {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-top: var(--space-3);
  padding: 8px;
  border: 1px dashed var(--line-control);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  text-align: left;
}
.add small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.add .chev {
  margin-left: auto;
  color: var(--ink-faint);
  transition: transform 0.15s;
}
.add .chev.up {
  transform: rotate(180deg);
}
.add:hover {
  background: var(--hover);
}
.row {
  --rv: var(--label-slate);
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.row:hover {
  background: var(--hover);
}
.row.on {
  background: var(--sheet-sunken);
}
.text {
  min-width: 0;
}
.name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  font: var(--type-ui-body-strong);
}
.text small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sw {
  flex: none;
  width: 9px;
  height: 9px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--rv);
}
.state {
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  font-size: 13px;
  font-style: normal;
}
.state.isNext {
  background: var(--ai-soft);
  color: var(--ai);
}
[data-rv='vermilion'] {
  --rv: var(--label-vermilion);
}
[data-rv='ochre'] {
  --rv: var(--label-ochre);
}
[data-rv='moss'] {
  --rv: var(--label-moss);
}
[data-rv='indigo'] {
  --rv: var(--label-indigo);
}
[data-rv='plum'] {
  --rv: var(--label-plum);
}
.open {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 8px 12px 27px;
}
.part {
  margin: var(--space-3) 0 4px;
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.part:first-child {
  margin-top: 2px;
}
.check {
  display: flex;
  gap: var(--space-2);
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.check::before {
  content: '';
  flex: none;
  width: 12px;
  height: 12px;
  margin-top: 3px;
  border: 1px solid var(--line-strong);
  border-radius: 3px;
}
/* A check about the book is answered once, not ticked: a round mark. */
.check.book::before {
  border-radius: 50%;
}
.ways {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: 6px;
}
.way {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sheet);
  font: var(--type-ui-body);
  cursor: pointer;
}
.way.on {
  border-color: var(--ink);
}
.way input,
.opt input {
  margin-top: 3px;
  accent-color: var(--ink);
}
.way b {
  display: block;
  font-weight: 600;
}
.way small,
.opt small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.opt {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-top: var(--space-2);
  font: var(--type-ui-body);
  cursor: pointer;
}
.fine {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.fine + .fine {
  margin-top: 2px;
}
.warn {
  color: var(--warning);
}
.where {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.where .shiro-select {
  height: auto;
  padding: 0;
  border-radius: 0;
  background: transparent;
  min-width: 0;
  max-width: 100%;
  border-bottom: 1px dotted var(--line-control);
  font-weight: 500;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-3);
}
.link:hover {
  color: var(--ink);
}
.own {
  align-self: flex-start;
  margin: var(--space-3) 0 0 var(--space-2);
}
button:focus-visible,
.way:focus-within,
.opt:focus-within {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.shiro-select:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
