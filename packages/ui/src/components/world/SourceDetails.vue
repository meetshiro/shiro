<script setup lang="ts">
import {
  citationStyleOf,
  cslDay,
  SOURCE_HIGHLIGHT_COLORS,
  highlightData,
  highlightQuote,
  highlights,
  isDocument,
  mediaType,
  pageOffset,
  sourceArticle,
  sourceDocument,
  sourcePage,
  sourcePageDay,
  sourcePdf,
  TEXT_EXTENSIONS,
  thirdLens,
  WORD_EXTENSIONS,
  type SourceHighlightColor,
  renderReference,
  sourceItem,
  sourceKey,
  type Entry,
} from '@shiro/core'
import { STASH_MIME } from '@shiro/editor'
import { BookOpen, Check, FileText, Globe, Newspaper, Paperclip } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { clipPage, pageGetter } from '../../clip'
import { useUiStore } from '../../stores/ui'
import { useWorld } from '../../composables/useWorld'
import { scanFiles } from '../../drop/scan'
import { useFileDrops } from '../../drop/useFileDrops'
import { useWorkspaceStore } from '../../stores/workspace'
import AutoText from './AutoText.vue'
import InlineMarks from './InlineMarks.vue'
import SourceDialog from './SourceDialog.vue'

// A Source page (board AppResearch): the citation, tags for where it is cited and whether it is
// verified, then highlights as quotes with a 2px `ai` left rule and page numbers.
const props = defineProps<{ entry: Entry }>()
const { t, locale } = useI18n()
const w = useWorld()
const drops = useFileDrops()
const workspace = useWorkspaceStore()

const item = computed(() => sourceItem(props.entry))
const style = computed(() => citationStyleOf(workspace.vault?.project ?? {}))
const reference = computed(() =>
  renderReference(item.value, style.value, workspace.vault?.project.language ?? 'en'),
)
const cited = computed(() => w.citedIn(props.entry))
const chapters = computed(() => {
  const v = workspace.vault
  if (!v) return []
  const out: { id: string; title: string }[] = []
  for (const id of cited.value) {
    const p = v.parentOf(id)
    const c = p && p.id !== v.manuscript.id ? p : v.node(id)
    if (c && !out.some((x) => x.id === c.id)) out.push({ id: id, title: c.title })
  }
  return out
})
const verified = computed(() => props.entry.data.verified === true)
const hl = computed(() => highlights(props.entry))
const editing = ref(false)

async function setKey(v: string) {
  const key = v.trim().replace(/^@/, '').replace(/\s+/g, '')
  if (key) await w.update(props.entry.id, { key })
}
async function addHighlight() {
  await w.update(props.entry.id, {
    highlights: [...hl.value.map(highlightData), { text: '…', locator: '' }],
  })
}
async function setHighlight(i: number, patch: { text?: string; locator?: string }) {
  const list = hl.value.map((h, j) => (j === i ? { ...h, ...patch } : h))
  await w.update(props.entry.id, {
    highlights: list.filter((h) => h.text.trim()).map(highlightData),
  })
}

// The Source's PDF: attached here, opened beside the text in Write, its highlights listed by colour.
// A document (Word, OpenDocument, RTF, text) is read beside the text as a clipped page's article.
const ui = useUiStore()
const router = useRouter()
const pdf = computed(() => sourcePdf(props.entry))
const doc = computed(() => sourceDocument(props.entry))
const picker = ref<HTMLInputElement>()
const ACCEPT = ['pdf', ...WORD_EXTENSIONS, ...TEXT_EXTENSIONS].map((e) => `.${e}`).join(',')
async function attach(files: FileList | null | undefined) {
  const f = [...(files ?? [])].find((x) => mediaType(x.name) === 'pdf' || isDocument(x.name))
  if (!f) return
  const scan = scanFiles([f])
  const ok = await drops.admit(scan, props.entry.name)
  const one = ok?.take[0]
  if (!one) {
    if (ok) clipSaid.value = drops.leftOut({ scan, tooLarge: ok.tooLarge })
    return
  }
  await workspace.world?.addMedia(props.entry.id, one.name, await one.read())
  workspace.worldVersion++
}
function openBeside(page?: number) {
  const p = workspace.current
  if (!p) return
  ui.pin(p.id, { kind: 'pdf', entry: props.entry.id, ...(page ? { page, at: Date.now() } : {}) })
  void router.push({ name: 'lens', params: { projectId: p.id, lens: 'write' } })
}
// A clipped web page: its article and the copy of the page, read beside the text.
const clipped = computed(() => !!(sourceArticle(props.entry) || sourcePage(props.entry)))
const keptOn = computed(() => {
  const d = sourcePageDay(props.entry)
  if (!d || !sourcePage(props.entry)) return ''
  const [y, m, day] = d.split('-').map(Number) as [number, number, number]
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
    new Date(y, m - 1, day),
  )
})
const url = computed(() => (/^https?:/i.test(item.value.URL ?? '') ? item.value.URL! : null))
function openClip() {
  const p = workspace.current
  if (!p) return
  ui.pin(p.id, { kind: 'clip', entry: props.entry.id, at: Date.now() })
  void router.push({ name: 'lens', params: { projectId: p.id, lens: 'write' } })
}
const getPage = pageGetter()
const clipping = ref(false)
const clipSaid = ref('')
/** Keeps the page at the Source's address: fetched now, on this click. */
async function clipUrl() {
  if (!url.value || clipping.value) return
  clipping.value = true
  clipSaid.value = t('research.clip.reading')
  try {
    const c = await clipPage(url.value, getPage)
    const world = workspace.world
    if (!world) return
    let e = props.entry
    for (const f of c.files) e = await world.addMedia(e.id, f.name, f.data)
    await world.update(e.id, { csl: { ...sourceItem(e), accessed: cslDay(c.day) } })
    workspace.worldVersion++
    clipSaid.value = ''
  } catch {
    clipSaid.value = t('research.clip.failed')
  } finally {
    clipping.value = false
  }
}
async function setOffset(v: string) {
  const n = Number(v.trim())
  // The writer types the printed page of PDF page 1; the offset is one less.
  await w.update(props.entry.id, {
    page_offset: Number.isInteger(n) && n !== 1 ? n - 1 : undefined,
  })
}
const filter = ref<SourceHighlightColor | null>(null)
const shown = computed(() =>
  hl.value
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => !filter.value || (h.color ?? 'quote') === filter.value),
)
const colorsUsed = computed(() =>
  SOURCE_HIGHLIGHT_COLORS.filter((c) => hl.value.some((h) => (h.color ?? 'quote') === c)),
)
function onDrag(i: number, e: DragEvent) {
  const key = sourceKey(props.entry)
  const h = hl.value[i]
  if (!key || !h || !e.dataTransfer) return
  e.dataTransfer.setData(STASH_MIME, highlightQuote(key, h))
  e.dataTransfer.setData('text/plain', highlightQuote(key, h))
}
void thirdLens
</script>

<template>
  <section class="source">
    <p class="ref" data-testid="reference"><InlineMarks :text="reference" /></p>
    <div class="tags">
      <span class="tag">{{
        cited.length
          ? t('research.cited', { n: cited.length }, cited.length)
          : t('research.notCited')
      }}</span>
      <RouterLink
        v-for="c in chapters"
        :key="c.id"
        class="tag link"
        :to="{ params: { lens: 'write' }, query: { scene: c.id, q: `@${sourceKey(entry)}` } }"
        >{{ c.title }}</RouterLink
      >
      <button
        type="button"
        class="tag"
        :aria-pressed="verified"
        @click="w.update(entry.id, { verified: verified ? undefined : true })"
      >
        <Check v-if="verified" :size="14" :stroke-width="1.8" aria-hidden="true" />
        {{ verified ? t('research.verified') : t('research.unverified') }}
      </button>
      <button type="button" class="tag" @click="editing = true">
        {{ t('research.editCitation') }}
      </button>
    </div>
    <dl class="key">
      <dt>{{ t('research.key') }}</dt>
      <dd>
        <AutoText
          :model-value="sourceKey(entry) ?? ''"
          :label="t('research.key')"
          @commit="setKey"
        />
      </dd>
    </dl>

    <dl class="key">
      <dt>{{ t('research.pdf.document') }}</dt>
      <dd class="doc">
        <template v-if="pdf">
          <button type="button" class="tag" data-testid="source-open-pdf" @click="openBeside()">
            <BookOpen :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('research.pdf.openBeside') }}
          </button>
          <label class="offset">
            {{ t('research.pdf.offset') }}
            <AutoText
              :model-value="String(pageOffset(entry) + 1)"
              :label="t('research.pdf.offset')"
              @commit="setOffset"
            />
          </label>
        </template>
        <button
          v-if="doc && !clipped"
          type="button"
          class="tag"
          :title="doc.slice(doc.lastIndexOf('/') + 1)"
          data-testid="source-open-document"
          @click="openClip()"
        >
          <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />
          {{ t('research.clip.readBeside') }}
        </button>
        <template v-if="clipped">
          <button type="button" class="tag" data-testid="source-open-clip" @click="openClip()">
            <Newspaper :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('research.clip.readBeside') }}
          </button>
          <span v-if="keptOn" class="kept">{{ t('research.clip.keptOn', { date: keptOn }) }}</span>
        </template>
        <button
          v-else-if="url && !pdf"
          type="button"
          class="tag"
          data-testid="source-clip-url"
          :disabled="clipping"
          :title="url"
          @click="clipUrl"
        >
          <Globe :size="14" :stroke-width="1.8" aria-hidden="true" />
          {{ t('research.clip.keepPage') }}
        </button>
        <span v-if="clipSaid" class="kept" role="status">{{ clipSaid }}</span>
        <template v-if="!pdf && !doc">
          <button
            type="button"
            class="tag"
            data-testid="source-attach-pdf"
            @click="picker?.click()"
          >
            <Paperclip :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('research.pdf.attach') }}
          </button>
          <input
            ref="picker"
            type="file"
            :accept="ACCEPT"
            hidden
            data-testid="source-pdf-file"
            @change="attach(($event.target as HTMLInputElement).files)"
          />
        </template>
      </dd>
    </dl>
    <h2 class="kicker t-section-title">{{ t('research.highlights') }}</h2>
    <div
      v-if="colorsUsed.length > 1"
      class="tags"
      role="radiogroup"
      :aria-label="t('research.pdf.colorLabel')"
    >
      <button
        type="button"
        role="radio"
        class="tag"
        :aria-checked="!filter"
        :class="{ on: !filter }"
        @click="filter = null"
      >
        {{ t('research.pdf.all') }}
      </button>
      <button
        v-for="c in colorsUsed"
        :key="c"
        type="button"
        role="radio"
        class="tag"
        :class="{ on: filter === c }"
        :aria-checked="filter === c"
        @click="filter = c"
      >
        <span class="dot" :class="`sw-${c}`" aria-hidden="true" />{{
          t(`research.pdf.colors.${c}`)
        }}
      </button>
    </div>
    <figure
      v-for="{ h, i } in shown"
      :key="i"
      class="quote"
      :class="`rule-${h.color ?? 'quote'}`"
      draggable="true"
      :title="t('research.pdf.dragHint')"
      data-testid="source-highlight"
      @dragstart="onDrag(i, $event)"
    >
      <blockquote>
        <AutoText
          :model-value="h.text"
          :label="t('research.quote')"
          multiline
          @commit="(v) => setHighlight(i, { text: v })"
        />
      </blockquote>
      <figcaption>
        <AutoText
          class="loc"
          :model-value="h.locator"
          :label="t('research.locator')"
          :placeholder="t('research.locator')"
          @commit="(v) => setHighlight(i, { locator: v })"
        />
        <button
          v-if="h.page && pdf"
          type="button"
          class="tag small"
          data-testid="source-highlight-page"
          @click="openBeside(h.page)"
        >
          {{ t('research.pdf.openBeside') }}
        </button>
        <button
          v-else-if="!h.page && (clipped || doc) && h.text !== '…'"
          type="button"
          class="tag small"
          @click="openClip()"
        >
          {{ t('research.clip.readBeside') }}
        </button>
        <a
          v-if="h.link"
          class="tag small"
          :href="h.link"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="source-highlight-link"
        >
          {{ t('research.clip.onPage') }}
        </a>
        <span v-if="h.usedIn">· {{ t('research.usedIn', { scene: `“${h.usedIn}”` }) }}</span>
        <span v-if="h.note" class="hl-note">· {{ h.note }}</span>
      </figcaption>
    </figure>
    <button type="button" class="add" @click="addHighlight">
      {{ t('research.addHighlight') }}
    </button>
    <SourceDialog v-model:open="editing" :entry="entry" />
  </section>
</template>

<style scoped>
.source {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ref {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
  text-decoration: none;
}
button.tag:hover,
.link:hover {
  background: var(--hover);
}
.key {
  display: grid;
  grid-template-columns: 144px 1fr;
  gap: 16px;
  margin: 0;
  align-items: baseline;
}
.key dt {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.key dd {
  margin: 0;
  font: var(--type-mono-count);
}
.kicker {
  margin: 12px 0 0;
}
.quote {
  margin: 0;
  padding-left: 14px;
  border-left: 2px solid var(--ai);
}
blockquote {
  margin: 0;
  font: italic 400 19px/30px var(--font-serif);
  color: var(--ink);
}
figcaption {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.loc {
  width: 9ch;
  flex: none;
}
.key dd.doc {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font: var(--type-ui-body);
}
.kept {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.offset {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  gap: 6px;
  color: var(--ink-muted);
}
.offset :deep(*) {
  min-width: 4ch;
}
.tag.on {
  background: var(--nav-selected);
}
.tag.small {
  padding: 1px 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--sw);
}
.sw-quote,
.rule-quote {
  --sw: var(--highlight-quote);
}
.sw-evidence,
.rule-evidence {
  --sw: var(--highlight-evidence);
}
.sw-check,
.rule-check {
  --sw: var(--highlight-check);
}
.sw-idea,
.rule-idea {
  --sw: var(--highlight-idea);
}
.quote:not(.rule-quote) {
  border-left-color: color-mix(in srgb, var(--sw) 100%, var(--ink) 25%);
}
.quote[draggable='true'] {
  cursor: grab;
}
.hl-note {
  font-style: italic;
}
.add {
  align-self: flex-start;
  border: 0;
  padding: 4px 8px;
  margin-left: -8px;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.add:hover {
  background: var(--hover);
  color: var(--ink);
}
</style>
