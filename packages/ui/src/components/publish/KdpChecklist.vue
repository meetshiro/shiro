<script setup lang="ts">
import { KDP_KEYWORDS, type KdpCheck, type KdpFormat, type KdpPage } from '@shiro/core'
import { Check } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiReport } from '../../composables/useAiReport'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import IndexTabs from '../base/IndexTabs.vue'
import MarkersLeft from './MarkersLeft.vue'

// Publish › Amazon KDP › the checklist: one tab per format KDP
// makes from the book, its rows in the order of KDP's upload form (Details, then Content, then
// Rights and pricing, which stay in KDP). A row shows what goes into KDP's box: text with Copy,
// an option to choose there, or the file to upload. What is missing says how to fix it, and the
// AI question is answered in its row.
const { t, locale } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const report = useAiReport()
const emit = defineEmits<{ go: [section: string] }>()

const FORMATS: KdpFormat[] = ['ebook', 'paperback', 'hardcover']
const format = ref<KdpFormat>(pub.kdpFormat)
const checks = computed(() => pub.kdpChecks[format.value])
const counted = (l: KdpCheck[]) => l.filter((c) => c.state !== 'optional')
const left = (l: KdpCheck[]) => l.filter((c) => c.state === 'todo').length
const tabs = computed(() =>
  FORMATS.map((f) => {
    const n = left(pub.kdpChecks[f])
    const name = t(`publish.kdp.${f}`)
    return {
      id: f,
      label: n
        ? t('publish.kdp.tab', { format: name, n })
        : t('publish.kdp.tabReady', { format: name }),
      testid: `kdp-format-${f}`,
    }
  }),
)
const done = computed(() => checks.value.filter((c) => c.state === 'ok').length)
const all = computed(() => counted(checks.value).length)
const onPage = (page: KdpPage) => checks.value.filter((c) => c.page === page)
const PAGES: KdpPage[] = ['details', 'content']
const pageCount = (page: KdpPage) => {
  const l = counted(onPage(page))
  return { done: l.filter((c) => c.state === 'ok').length, all: l.length }
}

/** Where each check is fixed. */
const GO: Partial<Record<KdpCheck['id'], string>> = {
  title: 'details',
  author: 'details',
  description: 'details',
  keywords: 'details',
  isbn: 'details',
  language: 'details',
  cover: 'cover',
  coverSize: 'cover',
  toc: 'export',
  trim: 'export',
  pages: 'export',
  series: 'series',
}
/** Rows KDP fills from one of its own menus: Shiro says what to pick. */
const CHOOSE = new Set<KdpCheck['id']>(['language', 'trim'])

const num = (n: number) => n.toLocaleString(locale.value)
const v = computed(() => workspace.vault)
const info = computed(() => pub.info)
const keywords = computed(() => info.value.keywords ?? [])
const categories = computed(() => (info.value.categories as string[] | undefined) ?? [])
const description = computed(() => info.value.description?.trim() ?? '')
const isbn = computed(() =>
  (format.value === 'ebook' ? info.value.ebookIsbn : info.value.isbn)?.trim(),
)
const coverName = computed(() => info.value.cover?.split('/').pop() ?? '')
function trimValue(trim: unknown) {
  const [w, h] = String(trim).split('x')
  return h ? t('publish.kdp.trimValue', { w, h }) : String(trim)
}

/** Text the writer pastes into KDP, by row: what Copy copies, and its name for screen readers. */
interface Value {
  key: string
  text: string
  label: string
}
const values = computed<Partial<Record<KdpCheck['id'], Value[]>>>(() => {
  const out: Partial<Record<KdpCheck['id'], Value[]>> = {}
  const title = v.value?.project.title.trim()
  if (title) {
    out.title = [{ key: 'title', text: title, label: t('publish.kdp.items.title') }]
    const sub = info.value.subtitle?.trim()
    if (sub) out.title.push({ key: 'subtitle', text: sub, label: t('publish.kdp.subtitle') })
  }
  const s = pub.series
  if (s?.name.trim()) {
    out.series = [{ key: 'series', text: s.name, label: t('publish.kdp.items.series') }]
    if (s.number)
      out.series.push({
        key: 'seriesNumber',
        text: String(s.number),
        label: t('publish.kdp.seriesBook', { n: s.number }),
      })
  }
  if (pub.author.name)
    out.author = [{ key: 'author', text: pub.author.name, label: t('publish.kdp.items.author') }]
  if (isbn.value) out.isbn = [{ key: 'isbn', text: isbn.value, label: t('publish.kdp.items.isbn') }]
  return out
})

const copied = reactive(new Set<string>())
async function copy(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copied.add(key)
  } catch {
    // Some app views refuse the clipboard; the value stays selectable.
  }
}

/** The hint under a row, by its own state. */
function hint(c: KdpCheck) {
  return t(`publish.kdp.hints.${c.vars?.hint ?? c.id}`, {
    ...(c.vars ?? {}),
    ...(typeof c.vars?.count === 'number' ? { count: num(c.vars.count) } : {}),
    ...(typeof c.vars?.max === 'number' ? { max: num(c.vars.max) } : {}),
  })
}

/** The manuscript file KDP's Content page takes: the EPUB, or the print PDF for the binding. */
async function saveManuscript() {
  const id =
    format.value === 'ebook'
      ? 'kdp-ebook'
      : format.value === 'hardcover'
        ? 'kdp-hardcover'
        : 'kdp-paperback'
  const keep = pub.preset
  await pub.choose(id, false)
  await pub.exportBook(t('publish.snapshot'))
  if (keep !== id) await pub.choose(keep, false)
}
const printPages = computed(() =>
  format.value === 'ebook'
    ? null
    : (pub.printPages[format.value === 'hardcover' ? 'kdp-hardcover' : 'kdp-paperback'] ?? null),
)
</script>

<template>
  <IndexTabs
    :tabs="tabs"
    :active="format"
    :label="t('publish.kdp.formatsLabel')"
    class="kdp-tabs"
    @select="format = $event as KdpFormat"
  >
    <div class="kdp" :data-format="format">
      <h3 class="t-section-title">{{ t('publish.kdp.checklist', { done, all }) }}</h3>
      <section
        v-for="(page, i) in PAGES"
        :key="page"
        class="step"
        :aria-labelledby="`kdp-step-${page}`"
      >
        <header class="step-head">
          <span class="step-n" aria-hidden="true">{{ i + 1 }}</span>
          <h4 :id="`kdp-step-${page}`" class="t-ui-heading">
            {{ t(`publish.kdp.steps.${page}`) }}
          </h4>
          <span class="step-count">{{ t('publish.kdp.stepCount', pageCount(page)) }}</span>
        </header>

        <div v-if="page === 'content'" class="krow" data-row="manuscript">
          <span class="state none" aria-hidden="true" />
          <div class="what">
            <b>{{ t('publish.kdp.manuscript') }}</b>
            <small>{{
              format === 'ebook'
                ? t('publish.kdp.ebookHint')
                : printPages
                  ? t('publish.kdp.pages', { n: num(printPages) })
                  : t('publish.kdp.paperbackHint')
            }}</small>
          </div>
          <div class="act">
            <button type="button" class="shiro-button" :disabled="pub.busy" @click="saveManuscript">
              {{ format === 'ebook' ? t('publish.kdp.saveEpub') : t('publish.kdp.savePdf') }}
            </button>
          </div>
        </div>

        <template v-for="c in onPage(page)" :key="c.id">
          <div class="krow" :data-check="c.id">
            <span class="state" :class="c.state">
              <Check v-if="c.state === 'ok'" :size="10" :stroke-width="3" aria-hidden="true" />
              <span class="sr-only">{{ t(`publish.${c.state === 'ok' ? 'done' : c.state}`) }}</span>
            </span>
            <div class="what">
              <b>{{ t(`publish.kdp.items.${c.id}`, c.vars ?? {}) }}</b>
              <small>{{ c.id === 'ai' ? t('publish.kdp.aiHint') : hint(c) }}</small>

              <!-- Text for KDP's boxes. -->
              <div v-if="values[c.id]" class="values">
                <span v-for="x in values[c.id]" :key="x.key" class="pair">
                  <span class="val">{{ x.text }}</span>
                  <button
                    type="button"
                    class="shiro-button small"
                    :class="{ copied: copied.has(x.key) }"
                    :aria-label="t('publish.kdp.copyValue', { what: x.label })"
                    @click="copy(x.key, x.text)"
                  >
                    {{ copied.has(x.key) ? t('publish.blurb.copied') : t('publish.blurb.copy') }}
                  </button>
                </span>
              </div>
              <template v-else-if="c.id === 'language'">
                <span class="val">{{ t(`publish.translate.names.${c.vars?.language}`) }}</span>
              </template>
              <span v-else-if="c.id === 'trim'" class="val">{{ trimValue(c.vars?.trim) }}</span>
              <span v-else-if="c.id === 'cover' && coverName" class="val">{{ coverName }}</span>
              <template v-else-if="c.id === 'description' && description">
                <p class="val long">{{ description }}</p>
                <span class="pair">
                  <span class="count">{{
                    t('publish.kdp.chars', {
                      count: num(description.length),
                      max: num(Number(c.vars?.max ?? 0)),
                    })
                  }}</span>
                  <button
                    type="button"
                    class="shiro-button small"
                    :class="{ copied: copied.has('description') }"
                    :aria-label="
                      t('publish.kdp.copyValue', { what: t('publish.kdp.items.description') })
                    "
                    @click="copy('description', description)"
                  >
                    {{
                      copied.has('description')
                        ? t('publish.blurb.copied')
                        : t('publish.blurb.copy')
                    }}
                  </button>
                </span>
              </template>
              <div v-else-if="c.id === 'keywords' && keywords.length" class="slots">
                <template v-for="n in KDP_KEYWORDS" :key="n">
                  <button
                    v-if="keywords[n - 1]"
                    type="button"
                    class="val slot"
                    :class="{ copied: copied.has(`keyword${n}`) }"
                    :aria-label="t('publish.kdp.copyValue', { what: keywords[n - 1] })"
                    :title="t('publish.blurb.copy')"
                    @click="copy(`keyword${n}`, keywords[n - 1]!)"
                  >
                    <span>{{ keywords[n - 1] }}</span>
                    <Check
                      v-if="copied.has(`keyword${n}`)"
                      :size="12"
                      :stroke-width="2.4"
                      aria-hidden="true"
                    />
                  </button>
                  <span v-else class="val slot empty">{{ t('publish.kdp.box', { n }) }}</span>
                </template>
              </div>

              <!-- The AI question, answered here. -->
              <template v-if="c.id === 'ai'">
                <div class="shiro-segmented" role="radiogroup" :aria-label="t('publish.kdp.ai')">
                  <button
                    v-for="a in ['none', 'assisted', 'generated'] as const"
                    :key="a"
                    type="button"
                    role="radio"
                    :aria-checked="info.aiUse === a"
                    :class="{ on: info.aiUse === a }"
                    @click="pub.saveInfo({ aiUse: a })"
                  >
                    {{ t(`publish.kdp.aiUse.${a}`) }}
                  </button>
                </div>
                <small v-if="report && report.aiUse !== info.aiUse" class="suggest">
                  {{
                    t('publish.aiReport.suggest', {
                      answer: t(`publish.kdp.aiUse.${report.aiUse}`),
                    })
                  }}
                  <button type="button" class="link" @click="pub.saveInfo({ aiUse: report.aiUse })">
                    {{ t('publish.aiReport.useAnswer') }}
                  </button>
                  <a href="#" class="link" @click.prevent="emit('go', 'aiReport')">{{
                    t('publish.aiReport.open')
                  }}</a>
                </small>
              </template>
            </div>
            <div class="act">
              <span v-if="CHOOSE.has(c.id) && c.state === 'ok'" class="pick">{{
                t('publish.kdp.pick')
              }}</span>
              <button
                v-if="c.id === 'pages' && c.vars?.hint === 'pagesTodo'"
                type="button"
                class="shiro-button small"
                :disabled="pub.busy"
                @click="saveManuscript"
              >
                {{ t('publish.kdp.savePdf') }}
              </button>
              <a
                v-else-if="c.state === 'todo' && GO[c.id]"
                href="#"
                class="fix"
                @click.prevent="emit('go', GO[c.id]!)"
                >{{ t('publish.kdp.fix') }}</a
              >
            </div>
          </div>
          <MarkersLeft v-if="c.id === 'markers' && c.state === 'todo'" :list="pub.markersLeft" />
          <div v-if="c.id === 'keywords' && categories.length" class="krow" data-row="categories">
            <span class="state none" aria-hidden="true" />
            <div class="what">
              <b>{{ t('publish.kdp.categories') }}</b>
              <small>{{ t('publish.kdp.categoriesHint') }}</small>
              <div class="values">
                <span v-for="p in categories" :key="p" class="val">{{ p }}</span>
              </div>
            </div>
            <div class="act">
              <span class="pick">{{ t('publish.kdp.pick') }}</span>
            </div>
          </div>
        </template>
      </section>

      <section class="step folded" aria-labelledby="kdp-step-pricing">
        <header class="step-head">
          <span class="step-n" aria-hidden="true">3</span>
          <h4 id="kdp-step-pricing" class="t-ui-heading">{{ t('publish.kdp.steps.pricing') }}</h4>
        </header>
        <p>{{ t('publish.kdp.pricing') }}</p>
      </section>
    </div>
  </IndexTabs>
</template>

<style scoped>
.kdp-tabs {
  --index-page: var(--sheet-sunken);
}
.kdp {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5) var(--space-5);
}
.step {
  display: flex;
  flex-direction: column;
  padding: var(--space-3) var(--space-4) var(--space-1);
  border-radius: var(--radius-card);
  background: var(--sheet);
}
.step.folded {
  padding-bottom: var(--space-3);
}
.step.folded p {
  margin: 0;
  padding-left: 30px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.step-head {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  padding-bottom: var(--space-1);
}
.step-n {
  width: 22px;
  font: var(--type-card-title);
  color: var(--vermilion-text);
}
.step-head h4 {
  margin: 0;
}
.step-count {
  margin-left: auto;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.krow {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: start;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
.step-head + .krow {
  border-top: 0;
}
.what {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.what b {
  font: var(--type-ui-body-strong);
}
.what small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.state {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  border-radius: 50%;
}
.state.ok {
  background: var(--success);
  color: var(--sheet);
}
.state.todo {
  border: 1.5px solid var(--warning);
}
.state.optional {
  border: 1.5px dashed var(--line-strong);
}
.values {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.val {
  align-self: flex-start;
  max-width: 100%;
  margin-top: 6px;
  padding: 5px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--lift);
  color: var(--ink);
  font: var(--type-ui-body);
  overflow-wrap: anywhere;
  user-select: text;
}
.values .val {
  margin-top: 0;
}
.pair {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
}
.pair .val {
  min-width: 0;
}
.pair .count + .shiro-button {
  margin-left: auto;
}
.long + .pair {
  display: flex;
  margin-top: 6px;
}
.val.long {
  max-height: 132px;
  margin-bottom: 0;
  overflow-y: auto;
  white-space: pre-line;
}
.count {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.slots {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 6px;
  margin-top: 6px;
}
.slot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin: 0;
  min-height: 32px;
  font: var(--type-ui-meta);
  text-align: left;
}
button.slot {
  cursor: pointer;
}
button.slot:hover {
  border-color: var(--line-strong);
}
.slot.copied,
.shiro-button.copied {
  border-color: var(--success);
  color: var(--success);
}
.slot.empty {
  border-style: dashed;
  background: transparent;
  color: var(--ink-faint);
  user-select: none;
}
.shiro-segmented {
  margin: 8px 0 4px;
}
.suggest {
  margin-top: 4px;
}
.act {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.pick {
  padding-top: 2px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  white-space: nowrap;
}
.fix {
  font: var(--type-ui-body);
  color: var(--ink);
}
.link {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-meta);
  text-decoration: underline;
}
@media (max-width: 599px) {
  .kdp {
    padding-inline: var(--space-3);
  }
  .step {
    padding-inline: var(--space-3);
  }
  .krow {
    grid-template-columns: 16px minmax(0, 1fr);
  }
  .act {
    grid-column: 2;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
  }
}
</style>
