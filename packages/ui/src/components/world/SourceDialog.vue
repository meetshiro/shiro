<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  cslDay,
  lookupDoi,
  lookupIsbn,
  makeKey,
  parseDoi,
  parseIsbn,
  parseReferences,
  sourceItem,
  sourceKey,
  splitPersonName,
  SOURCE_TYPES,
  type CslItem,
  type Entry,
  type Fetch,
  type Imported,
} from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { clipPage, pageGetter, type Clip } from '../../clip'
import { useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'

// Adds a Source by DOI or ISBN lookup, by pasting BibTeX, RIS or CSL JSON, or by hand; with an
// entry, edits its citation fields. Lookups run only when the writer presses Look up.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ entry?: Entry }>()
const emit = defineEmits<{ created: [id: string] }>()
const { t } = useI18n()
const w = useWorld()
const workspace = useWorkspaceStore()

const CSL_TYPE: Record<string, string> = {
  book: 'book',
  article: 'article-journal',
  chapter: 'chapter',
  web: 'webpage',
  interview: 'interview',
  podcast: 'broadcast',
  video: 'motion_picture',
  dataset: 'dataset',
  report: 'report',
}
const typeOf = (csl?: string) =>
  (Object.entries(CSL_TYPE).find(([, v]) => v === csl)?.[0] ??
    'book') as (typeof SOURCE_TYPES)[number]

const blank = () => ({
  type: 'book' as (typeof SOURCE_TYPES)[number],
  authors: '',
  title: '',
  container: '',
  publisher: '',
  place: '',
  year: '',
  volume: '',
  issue: '',
  pages: '',
  doi: '',
  isbn: '',
  url: '',
})
const form = ref(blank())
const query = ref('')
const pasted = ref('')
const busy = ref(false)
const message = ref('')
const manual = ref(false)
/** The page read for a URL lookup: its article, pictures and copy, kept on Save when asked. */
const getPage = pageGetter()
const clip = ref<Clip | null>(null)
const keepClip = ref(true)

function fill(item: CslItem) {
  const y = sourceYear(item)
  form.value = {
    type: typeOf(item.type),
    authors: (item.author ?? [])
      .map((a) => a.literal ?? [a.family, a.given].filter(Boolean).join(', '))
      .join('\n'),
    title: item.title ?? '',
    container: item['container-title'] ?? '',
    publisher: item.publisher ?? '',
    place: item['publisher-place'] ?? '',
    year: y,
    volume: String(item.volume ?? ''),
    issue: String(item.issue ?? ''),
    pages: item.page ?? '',
    doi: item.DOI ?? '',
    isbn: item.ISBN ?? '',
    url: item.URL ?? '',
  }
  manual.value = true
}
function sourceYear(item: CslItem): string {
  const i = item.issued
  if (typeof i === 'number' || typeof i === 'string') return String(i)
  return String(i?.['date-parts']?.[0]?.[0] ?? '')
}

watch(open, (o) => {
  if (!o) return
  message.value = ''
  query.value = ''
  pasted.value = ''
  clip.value = null
  keepClip.value = true
  if (props.entry) fill(sourceItem(props.entry))
  else {
    form.value = blank()
    manual.value = false
  }
})

function toItem(): CslItem {
  const f = form.value
  const item: CslItem = {
    type: CSL_TYPE[f.type],
    author: f.authors
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.includes(',') || s.includes(' ') ? splitPersonName(s) : { literal: s })),
    title: f.title.trim() || undefined,
    'container-title': f.container.trim() || undefined,
    publisher: f.publisher.trim() || undefined,
    'publisher-place': f.place.trim() || undefined,
    issued: /^\d{4}$/.test(f.year.trim()) ? { 'date-parts': [[Number(f.year.trim())]] } : undefined,
    volume: f.volume.trim() || undefined,
    issue: f.issue.trim() || undefined,
    page: f.pages.trim() || undefined,
    DOI: f.doi.trim() || undefined,
    ISBN: f.isbn.trim() || undefined,
    URL: f.url.trim() || undefined,
  }
  if (!item.author?.length) delete item.author
  return JSON.parse(JSON.stringify(item)) as CslItem
}

const taken = computed(
  () => new Set(w.entries.value.map(sourceKey).filter((k): k is string => !!k)),
)

async function save() {
  const item = toItem()
  // The day a web page was read is kept through an edit.
  const was = props.entry ? sourceItem(props.entry).accessed : undefined
  if (was) item.accessed = was
  if (props.entry) {
    await w.update(props.entry.id, { csl: item, source_type: form.value.type })
    open.value = false
    return
  }
  const c = clip.value
  if (c) item.accessed = cslDay(c.day)
  await addSources([{ item }], c && keepClip.value ? { files: c.files } : undefined)
}

async function addSources(list: Imported[], withFiles?: { files: Clip['files'] }) {
  const world = workspace.world
  if (!world) return
  let last: string | null = null
  const keys = new Set(taken.value)
  for (const { key, item } of list) {
    const k = key && !keys.has(key) ? key : makeKey(item, keys)
    keys.add(k)
    const name = (item.title ?? k).split(/[:.?]/)[0]!.trim() || k
    let e = await world.create('source', name, {
      key: k,
      source_type: typeOf(item.type),
      csl: item,
    })
    for (const f of withFiles?.files ?? []) e = await world.addMedia(e.id, f.name, f.data)
    last = e.id
  }
  workspace.touchWorld()
  open.value = false
  if (last) emit('created', last)
}

const fetcher: Fetch = async (url, init) => {
  const res = await fetch(url, init)
  return { ok: res.ok, json: () => res.json() as Promise<unknown> }
}

async function lookup() {
  const q = query.value.trim()
  if (!q) return
  busy.value = true
  message.value = t('research.add.finding')
  try {
    const doi = parseDoi(q)
    const isbn = doi ? null : parseIsbn(q)
    const item = doi ? await lookupDoi(doi, fetcher) : isbn ? await lookupIsbn(isbn, fetcher) : null
    if (item) {
      fill(item)
      message.value = ''
    } else if (/^https?:\/\//.test(q)) {
      // A web page: Shiro reads it now, on this click, and keeps its article and a copy.
      message.value = t('research.clip.reading')
      try {
        const c = await clipPage(q, getPage)
        clip.value = c
        fill({ ...c.csl })
        message.value = ''
      } catch {
        form.value = { ...blank(), type: 'web', url: q }
        manual.value = true
        message.value = t('research.clip.failed')
      }
    } else message.value = t('research.add.notFound', { q })
  } catch {
    message.value = t('research.add.offline')
  } finally {
    busy.value = false
  }
}

const parsed = computed<Imported[]>(() => {
  try {
    return pasted.value.trim() ? parseReferences(pasted.value) : []
  } catch {
    return []
  }
})
const fields = [
  ['title', 'title'],
  ['container', 'container'],
  ['publisher', 'publisher'],
  ['place', 'place'],
  ['year', 'year'],
  ['volume', 'volume'],
  ['issue', 'issue'],
  ['pages', 'pages'],
  ['doi', 'doi'],
  ['isbn', 'isbn'],
  ['url', 'url'],
] as const
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog wide" :aria-describedby="undefined">
        <DialogTitle class="shiro-dialog-title">{{
          entry ? t('research.editCitation') : t('research.add.title')
        }}</DialogTitle>
        <template v-if="!entry && !manual">
          <form class="row" @submit.prevent="lookup">
            <label class="shiro-field grow">
              {{ t('research.add.lookup') }}
              <input v-model="query" class="shiro-input" name="lookup" autofocus />
              <small>{{ t('research.add.lookupHint') }}</small>
            </label>
            <button type="submit" class="shiro-button" :disabled="busy || !query.trim()">
              {{ busy ? t('research.add.finding') : t('research.add.find') }}
            </button>
          </form>
          <p v-if="message" class="msg" role="status">{{ message }}</p>
          <label class="shiro-field">
            {{ t('research.add.paste') }}
            <textarea v-model="pasted" class="shiro-input mono" rows="4" name="paste" />
            <small>{{ t('research.add.pasteHint') }}</small>
          </label>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="manual = true">
              {{ t('research.add.manual') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              :disabled="!parsed.length"
              @click="addSources(parsed)"
            >
              {{ t('research.add.import', { n: parsed.length }, parsed.length) }}
            </button>
          </div>
        </template>
        <form v-else @submit.prevent="save">
          <label class="shiro-field">
            {{ t('research.csl.type') }}
            <ShiroSelect v-model="form.type" name="type">
              <option v-for="ty in SOURCE_TYPES" :key="ty" :value="ty">
                {{ t(`research.types.${ty}`) }}
              </option>
            </ShiroSelect>
          </label>
          <label class="shiro-field">
            {{ t('research.csl.author') }}
            <textarea v-model="form.authors" class="shiro-input" rows="2" name="authors" />
            <small>{{ t('research.csl.authorHint') }}</small>
          </label>
          <div class="grid">
            <label
              v-for="[k, label] in fields"
              :key="k"
              class="shiro-field"
              :class="{ span: k === 'title' || k === 'container' || k === 'url' }"
            >
              {{ t(`research.csl.${label}`) }}
              <input v-model="form[k]" class="shiro-input" :name="k" />
            </label>
          </div>
          <p v-if="message && manual" class="msg" role="status">{{ message }}</p>
          <label v-if="clip" class="keep" data-testid="source-keep-clip">
            <input v-model="keepClip" type="checkbox" />
            <span>
              {{ t('research.clip.keep') }}
              <small>{{
                t('research.clip.keepHint', { n: clip.files.length }, clip.files.length)
              }}</small>
            </span>
          </label>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary">{{ t('scene.save') }}</button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.wide {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.row {
  display: flex;
  align-items: flex-end;
  gap: var(--space-2);
}
.grow {
  flex: 1;
}
.row .shiro-button {
  margin-bottom: 22px;
}
.msg {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.mono {
  font: var(--type-mono-count);
}
.keep {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin: var(--space-2) 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink);
}
.keep small {
  display: block;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: var(--space-3);
}
.span {
  grid-column: 1 / -1;
}
small {
  color: var(--ink-faint);
  font: var(--type-ui-meta);
}
</style>
