<script setup lang="ts">
import {
  alignTranslation,
  emptyTranslation,
  glossary,
  isBookLanguage,
  paraHash,
  rebuildTranslation,
  replaceParagraph,
  splitParagraphs,
  type BookLanguage,
  type ParagraphWrite,
  type Row,
  type TranslationDoc,
  hiddenFromShiro,
} from '@shiro/core'
import { ChevronLeft, ChevronRight, Volume2 } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch, type Directive } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { manuscriptVars } from '../../manuscript'
import { useAiStore } from '../../stores/ai'
import { useTranslateStore } from '../../stores/translate'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import IconButton from '../base/IconButton.vue'
import ReadAloudBar from './ReadAloudBar.vue'
import { useReadText } from '../../composables/useReadText'
import { useSettingsAction } from '../../composables/useOpenSettings'
import { useNoticesStore } from '../../stores/notices'

// Write › Side by side (docs/translations.md): one scene, its original and a translation, paragraph
// against paragraph. Both sides are editable. A paragraph whose original changed since it was
// translated is marked, with Keep mine and Update; a paragraph not translated yet offers Translate.
const props = defineProps<{ sceneId: string | null; lang: string; only?: boolean }>()
const { t, n } = useI18n()
const ai = useAiStore()
const tr = useTranslateStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const route = useRoute()
const router = useRouter()

const lang = computed<BookLanguage | null>(() => (isBookLanguage(props.lang) ? props.lang : null))
const name = (code: string) => t(`publish.translate.names.${code}`)
const scenes = computed(() => {
  void workspace.version
  return workspace.vault?.scenes() ?? []
})
const scene = computed(() => {
  void workspace.version
  const v = workspace.vault
  const id = props.sceneId
  const node = id ? v?.node(id) : undefined
  return node?.kind === 'scene' ? node : (scenes.value[0] ?? null)
})
const at = computed(() => scenes.value.findIndex((s) => s.id === scene.value?.id))
const hidden = computed(() => hiddenFromShiro(scene.value ?? undefined))
const body = computed(() => {
  void workspace.version
  return scene.value ? (workspace.vault?.bodyOf(scene.value.id) ?? '') : ''
})
const paras = computed(() => splitParagraphs(body.value).map((p) => p.text))

// The translation of this scene, kept here while the writer types, saved after a pause.
const doc = ref<TranslationDoc | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null
let ownSave = -1
async function load() {
  const s = scene.value
  const l = lang.value
  if (!s || !l) {
    doc.value = null
    return
  }
  doc.value = (await tr.read(l, s.id)) ?? emptyTranslation(s.id, l)
}
watch(
  () => [scene.value?.id, lang.value] as const,
  async () => {
    await flush()
    await load()
  },
  { immediate: true },
)
watch(
  () => tr.version,
  (v) => {
    if (v !== ownSave && !timer) void load()
  },
)
// Shiro's translations tool reports its writes as a World change.
watch(
  () => workspace.worldVersion,
  () => {
    if (!timer) void load()
  },
)
const rows = computed<Row[]>(() => alignTranslation(body.value, doc.value))

// Read aloud reads the translation in its own language, with the writer's voice for it, from the
// paragraph last clicked in the translation column.
const notices = useNoticesStore()
const settingsAction = useSettingsAction()
const lastTr = ref<number | null>(null)
const reading = useReadText({
  paragraphs: () =>
    rows.value
      .filter((r) => r.tr !== null)
      .map((r) => ({ index: r.tr!, text: doc.value?.paragraphs[r.tr!] ?? '' })),
  lang: () => lang.value ?? 'en',
  say: (text, fix) => notices.say(fix ? { text, ms: 10_000, action: settingsAction(fix) } : text),
  noVoice: (l) => t('publish.translate.view.noVoice', { language: name(l) }),
})
const readingWhere = computed(() =>
  reading.where.value && lang.value
    ? t('publish.translate.view.readingWhere', {
        language: name(lang.value),
        n: n(reading.where.value.n),
        of: n(reading.where.value.of),
      })
    : '',
)
watch(
  () => [scene.value?.id, lang.value],
  () => reading.stop(),
)

function schedule() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void flush(), 600)
}
async function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  const d = doc.value
  if (!d || !lang.value || d.scene !== scene.value?.id) return
  await tr.save(d)
  ownSave = tr.version
}
onBeforeUnmount(() => void flush())

function write(r: Row, w: ParagraphWrite) {
  const d = doc.value
  if (!d) return
  if (r.src === null) {
    d.paragraphs[r.tr!] = w.text
  } else if (r.tr !== null && !w.current) {
    d.paragraphs[r.tr] = w.text
  } else {
    doc.value = rebuildTranslation(body.value, d, new Map([[r.src, w]]))
  }
  schedule()
}
function typed(r: Row, e: Event) {
  write(r, { text: (e.target as HTMLTextAreaElement).value })
}
function keepMine(r: Row) {
  if (r.src === null || r.tr === null) return
  write(r, { text: doc.value!.paragraphs[r.tr] ?? '', current: true })
  void flush()
}
function drop(r: Row) {
  if (r.tr === null || !doc.value) return
  doc.value = rebuildTranslation(body.value, doc.value, new Map(), new Set([r.tr]))
  void flush()
}
function setTitle(e: Event) {
  const d = doc.value
  if (!d || !scene.value) return
  d.title = (e.target as HTMLInputElement).value
  d.titleFrom = paraHash(scene.value.title)
  schedule()
}

// The original, edited here too: one paragraph at a time, the rest of the scene as it was.
let srcTimer: ReturnType<typeof setTimeout> | null = null
const srcDraft = ref<{ index: number; text: string } | null>(null)
function typedSource(index: number, e: Event) {
  srcDraft.value = { index, text: (e.target as HTMLTextAreaElement).value }
  if (srcTimer) clearTimeout(srcTimer)
  srcTimer = setTimeout(() => void saveSource(), 800)
}
async function saveSource() {
  if (srcTimer) clearTimeout(srcTimer)
  srcTimer = null
  const v = workspace.vault
  const s = scene.value
  const d = srcDraft.value
  if (!v || !s || !d) return
  srcDraft.value = null
  const base = v.bodyOf(s.id)
  const next = replaceParagraph(base, d.index, d.text)
  if (next === base) return
  try {
    await v.saveSceneMerged(s.id, next, {}, { base, typing: true })
    workspace.touch()
  } catch {
    // Read only (a viewer of a shared book): the original stays as it was.
  }
}
onBeforeUnmount(() => void saveSource())
const sourceText = (i: number) =>
  srcDraft.value?.index === i ? srcDraft.value.text : (paras.value[i] ?? '')

// ---------------------------------------------------------------- AI
const busy = computed(
  () =>
    !!tr.running &&
    tr.running.project === workspace.currentId &&
    tr.running.lang === lang.value &&
    tr.running.scene === scene.value?.id,
)
const busyRow = (r: Row) => busy.value && tr.running?.index === r.src
async function translateRow(r: Row) {
  if (!lang.value || !scene.value || r.src === null) return
  await flush()
  await tr.start(lang.value, { scenes: [scene.value.id], only: [r.src] })
  await load()
}
const todo = computed(
  () => rows.value.filter((r) => r.state === 'new' || (r.state === 'changed' && !r.edited)).length,
)
const fresh = computed(() => !rows.value.some((r) => r.tr !== null))
async function translateScene() {
  if (!lang.value || !scene.value) return
  await flush()
  await tr.start(lang.value, { scenes: [scene.value.id] })
  await load()
}
const canAi = computed(() => !ai.toolsOff && !hidden.value)

// ---------------------------------------------------------------- glossary in this scene
const sceneTerms = computed(() => {
  void workspace.worldVersion
  const l = lang.value
  if (!l) return []
  const text = body.value
  return glossary(workspace.world)
    .filter((g) => text.includes(g.term))
    .slice(0, 12)
    .map((g) => ({
      term: g.term,
      label: g.values[l]
        ? t('publish.translate.view.glossaryTerm', { term: g.term, value: g.values[l] })
        : t('publish.translate.view.glossaryKeep', { term: g.term }),
      set: !!g.values[l],
    }))
})

// ---------------------------------------------------------------- counts and moving
const counts = computed(() => {
  let ok = 0
  let total = 0
  let edited = 0
  for (const r of rows.value) {
    if (r.src !== null) total++
    if (r.state === 'ok') ok++
    if (r.edited) edited++
  }
  return { ok, total, edited }
})

function go(to: { view?: 'side' | 'only' | 'original'; scene?: string }) {
  const q = { ...route.query }
  if (to.scene) q.scene = to.scene
  if (to.view === 'original') {
    delete q.tl
    delete q.tv
  } else if (to.view === 'only') q.tv = 'only'
  else if (to.view === 'side') delete q.tv
  void router.push({ query: q })
}

/** Grows a text box with its text, so paragraphs read as a page and not as fields. */
const vGrow: Directive<HTMLTextAreaElement> = {
  mounted: (el) => grow(el),
  updated: (el) => grow(el),
}
function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
function grown(e: Event) {
  grow(e.target as HTMLTextAreaElement)
}
</script>

<template>
  <div
    class="translation"
    :class="{ only }"
    :style="manuscriptVars(ui.editor)"
    data-testid="translation-view"
  >
    <div class="bar">
      <div class="nav">
        <IconButton
          :label="t('publish.translate.view.prev')"
          :disabled="at <= 0"
          @click="go({ scene: scenes[at - 1]!.id })"
        >
          <ChevronLeft :size="16" :stroke-width="1.8" />
        </IconButton>
        <IconButton
          :label="t('publish.translate.view.next')"
          :disabled="at < 0 || at >= scenes.length - 1"
          @click="go({ scene: scenes[at + 1]!.id })"
        >
          <ChevronRight :size="16" :stroke-width="1.8" />
        </IconButton>
        <IconButton
          v-if="lang && scene"
          :label="t('publish.translate.view.listen', { language: name(lang) })"
          :pressed="reading.state.value !== 'idle'"
          data-testid="translation-listen"
          @click="reading.state.value === 'idle' ? reading.read(lastTr) : reading.stop()"
        >
          <Volume2 :size="16" :stroke-width="1.8" />
        </IconButton>
      </div>
      <div class="seg" role="radiogroup" :aria-label="t('publish.translate.pill.label')">
        <button type="button" role="radio" aria-checked="false" @click="go({ view: 'original' })">
          {{ t('publish.translate.view.original') }}
        </button>
        <button
          type="button"
          role="radio"
          :aria-checked="!only"
          :class="{ on: !only }"
          @click="go({ view: 'side' })"
        >
          {{ t('publish.translate.view.side') }}
        </button>
        <button
          type="button"
          role="radio"
          :aria-checked="!!only"
          :class="{ on: only }"
          @click="go({ view: 'only' })"
        >
          {{ t('publish.translate.view.only') }}
        </button>
      </div>
      <div class="nav end" />
    </div>

    <div v-if="lang && scene" class="page">
      <div class="heads">
        <span v-if="!only" class="kicker">
          {{
            t('publish.translate.view.colOriginal', {
              language: name(workspace.vault?.project.language ?? 'en'),
            })
          }}
        </span>
        <span class="kicker">
          {{ t('publish.translate.view.colTranslation', { language: name(lang) }) }}
          <em v-if="counts.edited" class="edited-count">
            {{ t('publish.translate.view.edited', { n: n(counts.edited) }) }}
          </em>
        </span>
      </div>

      <div v-if="sceneTerms.length" class="terms">
        <span v-for="g in sceneTerms" :key="g.term" class="term" :class="{ set: g.set }">
          {{ g.label }}
        </span>
      </div>

      <div class="sheet">
        <div class="line title-line">
          <h2 v-if="!only" class="title">{{ scene.title }}</h2>
          <input
            class="title tr"
            :value="doc?.title ?? ''"
            :placeholder="t('publish.translate.view.titlePlaceholder', { language: name(lang) })"
            :aria-label="t('publish.translate.view.titlePlaceholder', { language: name(lang) })"
            @input="setTitle"
          />
        </div>
        <p v-if="hidden" class="note">{{ t('publish.translate.view.hidden') }}</p>
        <p v-if="!paras.length" class="note">{{ t('publish.translate.view.empty') }}</p>

        <div
          v-for="r in rows"
          :key="r.src !== null ? `s${r.src}` : `r${r.tr}`"
          class="line"
          :class="[
            r.state,
            { edited: r.edited, reading: r.tr !== null && reading.current.value === r.tr },
          ]"
          :data-state="r.state"
        >
          <div v-if="!only" class="cell src">
            <textarea
              v-if="r.src !== null"
              v-grow
              :value="sourceText(r.src)"
              rows="1"
              spellcheck="true"
              :lang="workspace.vault?.project.language"
              @input="(e) => (typedSource(r.src!, e), grown(e))"
              @blur="saveSource"
            />
          </div>
          <div class="cell tr">
            <textarea
              v-grow
              :value="r.tr !== null ? (doc?.paragraphs[r.tr] ?? '') : ''"
              rows="1"
              spellcheck="true"
              :lang="lang"
              :placeholder="r.state === 'new' ? t('publish.translate.view.typeHere') : ''"
              :aria-label="
                r.src !== null
                  ? (paras[r.src] ?? '').slice(0, 80)
                  : t('publish.translate.view.removed')
              "
              @focus="lastTr = r.tr"
              @input="(e) => (typed(r, e), grown(e))"
              @blur="flush"
            />
            <div v-if="r.state !== 'ok'" class="mark" :data-testid="`mark-${r.state}`">
              <span class="dot" aria-hidden="true" />
              <span class="what">{{ t(`publish.translate.view.${r.state}`) }}</span>
              <span class="grow" />
              <template v-if="r.state === 'changed'">
                <button type="button" class="pill" @click="keepMine(r)">
                  {{ t('publish.translate.view.keep') }}
                </button>
                <button
                  v-if="canAi"
                  type="button"
                  class="pill ai"
                  :disabled="!!tr.running"
                  @click="translateRow(r)"
                >
                  {{
                    busyRow(r)
                      ? t('publish.translate.view.updating')
                      : t('publish.translate.view.update')
                  }}
                </button>
              </template>
              <button
                v-else-if="r.state === 'new' && canAi"
                type="button"
                class="pill ai"
                :disabled="!!tr.running"
                @click="translateRow(r)"
              >
                {{
                  busyRow(r)
                    ? t('publish.translate.view.updating')
                    : t('publish.translate.view.translate')
                }}
              </button>
              <button v-else-if="r.state === 'removed'" type="button" class="pill" @click="drop(r)">
                {{ t('publish.translate.view.drop') }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="foot">
        <span>
          {{
            t('publish.translate.view.foot', {
              language: name(lang),
              ok: n(counts.ok),
              total: n(counts.total),
            })
          }}
        </span>
        <button
          v-if="canAi && todo"
          type="button"
          class="pill ai"
          :disabled="!!tr.running"
          data-testid="translate-scene"
          @click="translateScene"
        >
          {{
            busy && tr.running?.index === undefined
              ? t('publish.translate.view.updating')
              : fresh
                ? t('publish.translate.view.translateScene')
                : t('publish.translate.view.updateAll', { n: n(todo) })
          }}
        </button>
      </div>
    </div>
    <div v-if="reading.state.value !== 'idle'" class="reading">
      <ReadAloudBar
        :playing="reading.state.value === 'playing'"
        :rate="ui.speech.rate"
        :voice="reading.voice.value"
        :voices="reading.voices.value"
        :where="readingWhere"
        :away="false"
        keys=""
        @toggle="reading.toggle()"
        @skip="reading.skip"
        @rate="reading.setRate"
        @voice="reading.setVoice"
        @back="() => {}"
        @stop="reading.stop()"
      />
    </div>
  </div>
</template>

<style scoped>
.translation {
  height: 100%;
  overflow: auto;
  padding: 8px 28px 40px;
}
.bar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 6px 0 10px;
  background: var(--paper);
}
.nav {
  display: flex;
  gap: 2px;
}
/* The player, at the foot of the view while the translation is read. */
.reading {
  position: sticky;
  bottom: 16px;
  z-index: 3;
  display: flex;
  justify-content: center;
  pointer-events: none;
}
.reading > * {
  pointer-events: auto;
}
.line.reading .tr textarea {
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
}
.seg {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.seg button {
  height: 26px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.seg button.on {
  background: var(--sheet);
  color: var(--ink);
  box-shadow: 0 0 0 1px var(--line);
}
.page {
  max-width: 1280px;
  margin: 0 auto;
}
.only .page {
  max-width: calc(var(--manuscript-measure, 680px) + 80px);
}
.heads,
.line {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 48px;
}
.only .heads,
.only .line {
  grid-template-columns: 1fr;
}
.heads {
  padding: 4px 40px 10px;
}
.kicker {
  font: var(--type-ui-meta);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.edited-count {
  margin-left: 10px;
  font-style: normal;
  text-transform: none;
  letter-spacing: 0;
  color: var(--success);
}
.terms {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 40px 12px;
}
.term {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.term.set {
  background: var(--ai-soft);
  color: var(--ink);
}
.sheet {
  padding: 28px 40px 36px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--line);
}
.title {
  margin: 0 0 18px;
  font: 500 26px/1.25 var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  color: var(--ink);
}
input.title {
  width: 100%;
  /* A field crops its text to its line box, padding or not: a line tall enough for the serif's
     descenders, the margin keeping the layout's line. */
  margin: -0.075em 0 calc(18px - 0.075em);
  padding: 0;
  line-height: 1.4;
  border: 0;
  background: transparent;
  outline: none;
}
input.title::placeholder {
  color: var(--ink-faint);
}
.cell {
  position: relative;
  min-width: 0;
}
.cell textarea {
  display: block;
  width: 100%;
  margin: 0 0 14px;
  padding: 6px 10px;
  margin-left: -10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: var(--manuscript-size, 18px);
  line-height: var(--manuscript-leading, 1.6);
  letter-spacing: var(--manuscript-tracking, normal);
  resize: none;
  overflow: hidden;
  outline: none;
}
.cell textarea:focus {
  background: var(--sheet-sunken);
}
.cell textarea::placeholder {
  color: var(--ink-faint);
  font-style: italic;
}
.line.changed textarea {
  background: color-mix(in srgb, var(--warning) 14%, transparent);
}
.line.new .tr textarea {
  background: var(--sheet-sunken);
}
.line.removed .tr textarea {
  color: var(--ink-muted);
  text-decoration: line-through;
  text-decoration-color: var(--ink-faint);
}
.line.edited .tr textarea {
  box-shadow: inset 2px 0 0 var(--success);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.mark {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: -6px 0 16px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.changed .mark {
  color: var(--warning);
}
.mark .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.mark .grow {
  flex: 1;
}
.pill {
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--line-strong, var(--line));
  color: var(--ink);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.pill.ai {
  background: var(--ai-soft);
  box-shadow: none;
}
.pill:hover:not(:disabled) {
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.pill:disabled {
  opacity: 0.6;
}
.note {
  margin: 0 0 14px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 4px 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
@media (max-width: 760px) {
  .translation {
    padding: 8px 12px 32px;
  }
  .heads,
  .line {
    grid-template-columns: 1fr;
  }
  .heads,
  .terms,
  .sheet {
    padding-left: 16px;
    padding-right: 16px;
  }
  .cell.src textarea {
    color: var(--ink-muted);
    font-size: calc(var(--manuscript-size, 18px) * 0.85);
    margin-bottom: 2px;
  }
}
</style>
