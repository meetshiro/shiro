<script lang="ts">
/** The part each language entry shows, while the app is open. */
const remembered = new Map<string, 'lexicon' | 'grammar' | 'samples'>()
</script>

<script setup lang="ts">
import {
  ACCENTS,
  cleanWord,
  glossSample,
  guessColumns,
  languageCode,
  languageWords,
  lexiconCsv,
  mergeWords,
  parseCsv,
  PARTS_OF_SPEECH,
  readLexicon,
  readSamples,
  sortLexicon,
  wordKey,
  wordsFromRows,
  type Entry,
  type LangSample,
  type LexColumn,
  type LexWord,
} from '@shiro/core'
import { Download, Plus, Trash2, Upload, X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { download } from '../../compile'
import { useWorld } from '../../composables/useWorld'
import ShiroSelect from '../base/ShiroSelect.vue'

// An invented language (a World entry of kind `language`): its lexicon, its grammar (the entry's
// notes, passed in the slot) and sample texts with a gloss line from the lexicon. One part shows
// at a time, chosen with the switch, and each entry remembers its part while the app is open.
const props = defineProps<{ entry: Entry; editable: boolean }>()
const { t, te } = useI18n()
const w = useWorld()
const route = useRoute()

type Part = 'lexicon' | 'grammar' | 'samples'
const PARTS: Part[] = ['lexicon', 'grammar', 'samples']
const part = ref<Part>(remembered.get(props.entry.id) ?? 'lexicon')
function show(p: Part) {
  part.value = p
  remembered.set(props.entry.id, p)
}

const code = computed(() => languageCode(props.entry))
const lexicon = computed(() => sortLexicon(readLexicon(props.entry.data)))
const samples = computed(() => readSamples(props.entry.data))
const words = computed(() => languageWords(props.entry))
const posLabel = (p: string) => (te(`world.language.pos.${p}`) ? t(`world.language.pos.${p}`) : p)
/** A part of speech as typed: one of ours, in the interface's language, is kept as its key. */
const posKey = (v: string) =>
  PARTS_OF_SPEECH.find((p) => posLabel(p).toLowerCase() === v.trim().toLowerCase()) ?? v.trim()

// ---------------------------------------------------------------- lexicon

const search = ref('')
const SHOWN = 100
const all = ref(false)
const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase()
const found = computed(() => {
  const q = fold(search.value.trim())
  return q
    ? lexicon.value.filter((x) => fold(x.word).includes(q) || fold(x.meaning ?? '').includes(q))
    : lexicon.value
})
const rows = computed(() => (all.value ? found.value : found.value.slice(0, SHOWN)))
// Opened from a word in Write: the lexicon, searched for it.
watch(
  () => [props.entry.id, route?.query.word] as const,
  ([id, q]) => {
    part.value = remembered.get(id) ?? 'lexicon'
    if (typeof q === 'string' && q) {
      search.value = q
      part.value = 'lexicon'
    }
  },
  { immediate: true },
)

async function saveLexicon(list: LexWord[]) {
  await w.update(props.entry.id, { lexicon: sortLexicon(list.map(cleanWord)) })
}
async function change(word: LexWord, key: keyof LexWord, value: string | boolean) {
  const v = key === 'pos' && typeof value === 'string' ? posKey(value) : value
  const next = lexicon.value.map((x) => (x === word ? cleanWord({ ...x, [key]: v }) : x))
  // A word cleared of its spelling is taken off.
  await saveLexicon(next.filter((x) => x.word))
}
async function remove(word: LexWord) {
  await saveLexicon(lexicon.value.filter((x) => x !== word))
}
const draft = ref<LexWord>({ word: '', pos: '', meaning: '', say: '' })
async function addWord() {
  if (!draft.value.word.trim()) return
  await saveLexicon(
    mergeWords(lexicon.value, [{ ...draft.value, pos: posKey(draft.value.pos ?? '') }]),
  )
  // The whole row empties, the part of speech with it: kept, the next word's was typed after it
  // ("particlnoune").
  draft.value = { word: '', pos: '', meaning: '', say: '' }
}

// Import: pasted or from a file, CSV or TSV, with what each column holds.
const importing = ref(false)
const pasted = ref('')
const columns = ref<LexColumn[]>([])
const header = ref(false)
const table = computed(() => parseCsv(pasted.value))
watch(table, (rows) => {
  const g = guessColumns(rows)
  columns.value = g.columns
  header.value = g.header
})
const incoming = computed(() => wordsFromRows(table.value, columns.value, header.value))
const COLUMN_KINDS: LexColumn[] = ['word', 'pos', 'meaning', 'say', 'note', 'loan', 'skip']
async function readFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) pasted.value = await f.text()
}
async function runImport() {
  if (!incoming.value.length) return
  await saveLexicon(mergeWords(lexicon.value, incoming.value))
  importing.value = false
  pasted.value = ''
}
function exportCsv() {
  download(
    `${props.entry.name}.csv`,
    new TextEncoder().encode(lexiconCsv(lexicon.value)),
    'text/csv',
  )
}

// ---------------------------------------------------------------- samples

async function saveSamples(list: LangSample[]) {
  await w.update(props.entry.id, {
    samples: list.length
      ? list.map((s) => ({
          text: s.text,
          ...(s.translation ? { translation: s.translation } : {}),
          ...(s.gloss ? { gloss: s.gloss } : {}),
        }))
      : undefined,
  })
}
const sampleDraft = ref<LangSample>({ text: '', translation: '' })
async function addSample() {
  const text = sampleDraft.value.text.trim()
  if (!text) return
  await saveSamples([
    ...samples.value,
    { text, translation: sampleDraft.value.translation?.trim() || undefined },
  ])
  sampleDraft.value = { text: '', translation: '' }
}
async function changeSample(i: number, key: keyof LangSample, value: string) {
  const next = samples.value.map((s, j) =>
    j === i ? { ...s, [key]: value.trim() || undefined } : s,
  )
  await saveSamples(next.filter((s) => s.text))
}
async function removeSample(i: number) {
  await saveSamples(samples.value.filter((_, j) => j !== i))
}
const unknownIn = (s: LangSample) => [
  ...new Set(
    glossSample(s, words.value)
      .filter((g) => g.word && g.gloss === null)
      .map((g) => g.word),
  ),
]
async function addFromSample(word: string) {
  if (lexicon.value.some((x) => wordKey(x.word) === wordKey(word))) return
  await saveLexicon([...lexicon.value, { word }])
  // On to the lexicon, to give it its meaning.
  search.value = word
  show('lexicon')
}
</script>

<template>
  <section class="language" :aria-label="t('world.language.title')" data-testid="language-details">
    <div class="language-head">
      <div class="shiro-segmented" role="tablist" :aria-label="t('world.language.parts')">
        <button
          v-for="p in PARTS"
          :key="p"
          type="button"
          role="tab"
          :aria-selected="part === p"
          :data-testid="`language-part-${p}`"
          @click="show(p)"
        >
          {{ t(`world.language.${p}`) }}
          <span v-if="p === 'lexicon' && lexicon.length" class="count">{{ lexicon.length }}</span>
          <span v-if="p === 'samples' && samples.length" class="count">{{ samples.length }}</span>
        </button>
      </div>
      <p class="code">
        {{ t('world.language.markHint', { name: entry.name }) }}
        <code>{{ code }}</code>
      </p>
    </div>

    <!-- Lexicon -->
    <div v-if="part === 'lexicon'" role="tabpanel" class="panel" data-testid="lexicon">
      <div class="tools">
        <input
          v-model="search"
          class="shiro-input search"
          type="search"
          name="lexicon-search"
          :aria-label="t('world.language.search')"
          :placeholder="t('world.language.searchHint', { n: lexicon.length }, lexicon.length)"
        />
        <button
          v-if="editable"
          type="button"
          class="shiro-button quiet small"
          :aria-expanded="importing"
          data-testid="lexicon-import"
          @click="importing = !importing"
        >
          <Upload :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('world.language.import')
          }}
        </button>
        <button
          v-if="lexicon.length"
          type="button"
          class="shiro-button quiet small"
          @click="exportCsv"
        >
          <Download :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('world.language.export')
          }}
        </button>
      </div>

      <div v-if="importing" class="import" data-testid="lexicon-import-panel">
        <p class="hint">{{ t('world.language.importHint') }}</p>
        <textarea
          v-model="pasted"
          class="shiro-input"
          rows="5"
          name="lexicon-paste"
          :aria-label="t('world.language.paste')"
          :placeholder="t('world.language.pastePlaceholder')"
        />
        <label class="file">
          <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" @change="readFile" />
        </label>
        <div v-if="table.length" class="mapping">
          <label v-for="(c, i) in columns" :key="i" class="map-col">
            <span>{{ header ? table[0]![i] : t('world.language.column', { n: i + 1 }) }}</span>
            <ShiroSelect
              v-model="columns[i]"
              :name="`lexicon-column-${i}`"
              :aria-label="header ? table[0]![i] : t('world.language.column', { n: i + 1 })"
            >
              <option v-for="k in COLUMN_KINDS" :key="k" :value="k">
                {{ t(`world.language.columns.${k}`) }}
              </option>
            </ShiroSelect>
          </label>
          <label class="header-row">
            <input v-model="header" type="checkbox" name="lexicon-header" />
            {{ t('world.language.headerRow') }}
          </label>
        </div>
        <div class="import-actions">
          <button
            type="button"
            class="shiro-button primary small"
            :disabled="!incoming.length"
            data-testid="lexicon-import-run"
            @click="runImport"
          >
            {{ t('world.language.importN', { n: incoming.length }, incoming.length) }}
          </button>
          <button type="button" class="shiro-button quiet small" @click="importing = false">
            {{ t('world.language.cancel') }}
          </button>
        </div>
      </div>

      <p v-if="!lexicon.length" class="empty">{{ t('world.language.emptyLexicon') }}</p>
      <div v-else class="table-wrap">
        <table class="lex">
          <thead>
            <tr>
              <th>{{ t('world.language.columns.word') }}</th>
              <th>{{ t('world.language.columns.pos') }}</th>
              <th>{{ t('world.language.columns.meaning') }}</th>
              <th>{{ t('world.language.columns.say') }}</th>
              <th :title="t('world.language.loanHint')">{{ t('world.language.columns.loan') }}</th>
              <th v-if="editable">
                <span class="sr-only">{{ t('world.language.remove') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="x in rows" :key="x.word" data-testid="lexicon-row">
              <template v-if="editable">
                <td class="word">
                  <input
                    class="cell"
                    :value="x.word"
                    :aria-label="t('world.language.columns.word')"
                    @change="change(x, 'word', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td class="pos">
                  <input
                    class="cell"
                    list="language-pos"
                    :value="x.pos ? posLabel(x.pos) : ''"
                    :aria-label="t('world.language.columns.pos')"
                    @change="change(x, 'pos', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td>
                  <input
                    class="cell"
                    :value="x.meaning ?? ''"
                    :aria-label="t('world.language.columns.meaning')"
                    @change="change(x, 'meaning', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td class="say">
                  <input
                    class="cell"
                    :value="x.say ?? ''"
                    :aria-label="t('world.language.columns.say')"
                    @change="change(x, 'say', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td class="loan">
                  <input
                    type="checkbox"
                    :checked="!!x.loan"
                    :aria-label="t('world.language.loanOf', { word: x.word })"
                    @change="change(x, 'loan', ($event.target as HTMLInputElement).checked)"
                  />
                </td>
                <td>
                  <button
                    type="button"
                    class="x"
                    :aria-label="t('world.language.removeWord', { word: x.word })"
                    @click="remove(x)"
                  >
                    <X :size="14" :stroke-width="1.8" aria-hidden="true" />
                  </button>
                </td>
              </template>
              <template v-else>
                <td class="word">{{ x.word }}</td>
                <td class="pos">{{ x.pos ? posLabel(x.pos) : '' }}</td>
                <td>{{ x.meaning }}</td>
                <td class="say">{{ x.say }}</td>
                <td class="loan">{{ x.loan ? '✓' : '' }}</td>
              </template>
            </tr>
          </tbody>
        </table>
        <button
          v-if="!all && found.length > SHOWN"
          type="button"
          class="link more"
          @click="all = true"
        >
          {{ t('world.language.showAll', { n: found.length }) }}
        </button>
        <p v-if="search && !found.length" class="empty">{{ t('world.language.noMatch') }}</p>
      </div>

      <form v-if="editable" class="add" data-testid="lexicon-add" @submit.prevent="addWord">
        <input
          v-model="draft.word"
          class="shiro-input"
          name="word"
          :aria-label="t('world.language.columns.word')"
          :placeholder="t('world.language.columns.word')"
        />
        <input
          v-model="draft.pos"
          class="shiro-input"
          name="pos"
          list="language-pos"
          :aria-label="t('world.language.columns.pos')"
          :placeholder="t('world.language.columns.pos')"
        />
        <input
          v-model="draft.meaning"
          class="shiro-input"
          name="meaning"
          :aria-label="t('world.language.columns.meaning')"
          :placeholder="t('world.language.columns.meaning')"
        />
        <input
          v-model="draft.say"
          class="shiro-input"
          name="say"
          :aria-label="t('world.language.columns.say')"
          :placeholder="t('world.language.sayHint')"
        />
        <button type="submit" class="shiro-button" :disabled="!draft.word.trim()">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('world.language.add') }}
        </button>
      </form>
      <datalist id="language-pos">
        <option v-for="p in PARTS_OF_SPEECH" :key="p" :value="posLabel(p)" />
      </datalist>
    </div>

    <!-- Grammar: the entry's notes -->
    <div v-else-if="part === 'grammar'" role="tabpanel" class="panel" data-testid="grammar">
      <slot name="grammar" />
    </div>

    <!-- Samples -->
    <div v-else role="tabpanel" class="panel" data-testid="samples">
      <p v-if="!samples.length" class="empty">{{ t('world.language.emptySamples') }}</p>
      <article v-for="(s, i) in samples" :key="i" class="sample" data-testid="sample">
        <div class="ilg" :aria-label="t('world.language.glossOf', { text: s.text })">
          <span
            v-for="(g, j) in glossSample(s, words)"
            :key="j"
            class="gw"
            :class="{ unknown: g.word && g.gloss === null }"
          >
            <i>{{ g.text }}</i>
            <small>{{ g.gloss === null ? '?' : g.gloss }}</small>
          </span>
        </div>
        <p v-if="s.translation" class="translation">{{ s.translation }}</p>
        <div v-if="unknownIn(s).length && editable" class="unknown-row">
          <button
            v-for="u in unknownIn(s)"
            :key="u"
            type="button"
            class="chip"
            data-testid="sample-add-word"
            @click="addFromSample(u)"
          >
            {{ t('world.language.addUnknown', { word: u }) }}
          </button>
        </div>
        <details v-if="editable" class="edit">
          <summary>{{ t('world.language.editSample') }}</summary>
          <label>
            <span>{{ t('world.language.sampleText') }}</span>
            <textarea
              class="shiro-input"
              rows="2"
              :value="s.text"
              @change="changeSample(i, 'text', ($event.target as HTMLTextAreaElement).value)"
            />
          </label>
          <label>
            <span>{{ t('world.language.translation') }}</span>
            <textarea
              class="shiro-input"
              rows="2"
              :value="s.translation ?? ''"
              @change="changeSample(i, 'translation', ($event.target as HTMLTextAreaElement).value)"
            />
          </label>
          <label>
            <span>{{ t('world.language.ownGloss') }}</span>
            <input
              class="shiro-input"
              :value="s.gloss ?? ''"
              :placeholder="t('world.language.ownGlossHint')"
              @change="changeSample(i, 'gloss', ($event.target as HTMLInputElement).value)"
            />
          </label>
          <button type="button" class="shiro-button quiet small" @click="removeSample(i)">
            <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t('world.language.removeSample')
            }}
          </button>
        </details>
      </article>
      <form v-if="editable" class="add-sample" data-testid="sample-add" @submit.prevent="addSample">
        <textarea
          v-model="sampleDraft.text"
          class="shiro-input"
          rows="2"
          name="sample-text"
          :aria-label="t('world.language.sampleText')"
          :placeholder="t('world.language.sampleText')"
        />
        <textarea
          v-model="sampleDraft.translation"
          class="shiro-input"
          rows="2"
          name="sample-translation"
          :aria-label="t('world.language.translation')"
          :placeholder="t('world.language.translation')"
        />
        <button type="submit" class="shiro-button" :disabled="!sampleDraft.text.trim()">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('world.language.addSample')
          }}
        </button>
      </form>
    </div>
  </section>
</template>

<style scoped>
.language {
  margin: 20px 0 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.language-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.count {
  font-weight: 400;
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.code {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.code code {
  font-family: var(--font-mono);
}
.panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.search {
  flex: 1 1 220px;
  min-width: 0;
}
.import {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.hint,
.empty {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.file input {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.mapping {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: flex-end;
}
.map-col {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.header-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.import-actions {
  display: flex;
  gap: 8px;
}
.table-wrap {
  overflow-x: auto;
}
.lex {
  width: 100%;
  border-collapse: collapse;
}
.lex th {
  text-align: left;
  padding: 6px 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  white-space: nowrap;
}
.lex td {
  padding: 2px;
  border-top: 1px solid var(--line);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  vertical-align: middle;
}
.lex td.word,
.lex td.word .cell {
  font: 400 17px/24px var(--font-serif);
  color: var(--ink);
}
.lex td.pos,
.lex td.pos .cell {
  font-style: italic;
}
.lex td.loan {
  text-align: center;
}
.cell {
  width: 100%;
  min-width: 80px;
  height: 30px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  font: inherit;
  color: inherit;
}
.cell:hover {
  background: var(--hover);
}
.cell:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
  background: var(--sheet);
}
.x {
  display: inline-flex;
  border: 0;
  padding: 4px;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
}
.x:hover {
  background: var(--hover);
  color: var(--ink);
}
.more {
  align-self: flex-start;
  margin-top: 8px;
}
.add {
  display: grid;
  grid-template-columns:
    minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 1.4fr) minmax(0, 1fr)
    auto;
  gap: 8px;
}
.add > *,
.add-sample > * {
  min-width: 0;
}
@media (max-width: 640px) {
  .add {
    grid-template-columns: 1fr 1fr;
  }
}
.sample {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.ilg {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
}
.gw {
  display: flex;
  flex-direction: column;
}
.gw i {
  font: italic 400 18px/26px var(--font-serif);
  color: var(--ink);
}
.gw small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.gw.unknown i {
  text-decoration: underline dotted var(--ink-faint);
  text-underline-offset: 3px;
}
.translation {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.unknown-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  height: 24px;
  padding: 0 9px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  font: var(--type-ui-meta);
  color: var(--ink);
  cursor: pointer;
}
.chip:hover {
  background: var(--hover);
}
.edit summary {
  cursor: pointer;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.edit {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.edit[open] {
  gap: 8px;
}
.edit label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.add-sample {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 8px;
  align-items: start;
}
@media (max-width: 640px) {
  .add-sample {
    grid-template-columns: 1fr;
  }
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
