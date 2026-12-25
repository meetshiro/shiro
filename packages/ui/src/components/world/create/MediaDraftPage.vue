<script setup lang="ts">
import { langOf } from '@shiro/core'
import type { Entry } from '@shiro/core'
import { mediaType } from '@shiro/core'
import { Clapperboard, Image as ImageIcon, X } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useMediaUrls } from '../../../composables/useMediaUrl'
import { useWorld } from '../../../composables/useWorld'
import { useMediaStore } from '../../../stores/media'
import { useWorkspaceStore } from '../../../stores/workspace'
import MediaBar from './MediaBar.vue'
import { expandMentions, mentioned, pictureOf, typingMention } from './mentions'

// World › New › Image or Short video (docs/world/create.md): a draft page in the sheet. The words,
// with @ to bring in entries, then the bar, then one result at a time with the earlier tries
// beside it. Keep makes it a Picture page, or puts the short on the Shorts board. The run goes on
// while the writer is elsewhere; leaving without keeping drops the draft.
const props = defineProps<{ id: string }>()
const { t } = useI18n()
const media = useMediaStore()
const workspace = useWorkspaceStore()
const w = useWorld()
const router = useRouter()

const draft = computed(() => media.drafts.get(props.id)!)
const isShort = computed(() => draft.value.kind === 'video')
const model = computed(() => media.choiceFor(draft.value)?.model ?? null)
const entries = computed<Entry[]>(() => {
  void workspace.worldVersion
  return workspace.world?.list() ?? []
})
const named = computed(() => mentioned(draft.value.ask.prompt, entries.value))
const withPictures = computed(() => named.value.filter((e) => pictureOf(e)))
const listOf = (es: Entry[]) =>
  new Intl.ListFormat(langOf(workspace.vault?.project.language), {
    type: 'conjunction',
  }).format(es.map((e) => e.name))
const takesPictures = computed(() => !!model.value?.controls.references)
const sendsWhat = computed(() => {
  if (!withPictures.value.length || !model.value) return ''
  const names = listOf(withPictures.value)
  if (!takesPictures.value) return t('create.noPictures', { model: model.value.name, names })
  if (draft.value.startPath && model.value.rules?.startExcludesReferences)
    return t('create.startOnly', { model: model.value.name, names })
  return t('create.sends', { names })
})

// ---------------------------------------------------------------- the words and @mentions

const box = ref<HTMLTextAreaElement>()
const typing = ref<{ from: number; query: string } | null>(null)
const active = ref(0)
const suggestions = computed(() => {
  const q = typing.value?.query.toLocaleLowerCase()
  if (q === undefined) return []
  const rank = (e: Entry) => (e.kind === 'character' ? 0 : e.kind === 'place' ? 1 : 2)
  return entries.value
    .filter((e) => e.kind !== 'picture' && e.name.toLocaleLowerCase().includes(q))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .slice(0, 6)
})
function onInput(e: Event) {
  const el = e.target as HTMLTextAreaElement
  draft.value.ask.prompt = el.value
  typing.value = typingMention(el.value, el.selectionStart ?? el.value.length)
  active.value = 0
}
function choose(e: Entry) {
  const tm = typing.value
  const el = box.value
  if (!tm || !el) return
  const text = draft.value.ask.prompt
  const caret = el.selectionStart ?? text.length
  const next = `${text.slice(0, tm.from)}@${e.name} ${text.slice(caret)}`
  draft.value.ask.prompt = next
  typing.value = null
  void nextTick(() => {
    const at = tm.from + e.name.length + 2
    el.focus()
    el.setSelectionRange(at, at)
  })
}
function onKey(e: KeyboardEvent) {
  if (suggestions.value.length) {
    if (e.key === 'ArrowDown') {
      active.value = (active.value + 1) % suggestions.value.length
      e.preventDefault()
      return
    }
    if (e.key === 'ArrowUp') {
      active.value = (active.value - 1 + suggestions.value.length) % suggestions.value.length
      e.preventDefault()
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      choose(suggestions.value[active.value]!)
      e.preventDefault()
      return
    }
    if (e.key === 'Escape') {
      typing.value = null
      e.preventDefault()
      return
    }
  }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    void create()
  }
}

// ---------------------------------------------------------------- the short's first picture

interface Still {
  path: string
  caption: string
}
const stills = computed<Still[]>(() => {
  void workspace.worldVersion
  const world = workspace.world
  if (!world || !isShort.value) return []
  const out: Still[] = []
  const seen = new Set<string>()
  for (const e of world.list())
    for (const p of e.media)
      if (mediaType(p) === 'image' && !seen.has(p)) {
        seen.add(p)
        out.push({ path: p, caption: e.name })
      }
  for (const b of world.boards)
    for (const i of b.items)
      if (i.type === 'image' && !seen.has(i.file)) {
        seen.add(i.file)
        out.push({ path: i.file, caption: i.caption })
      }
  return out
})
const stillPaths = computed(() => [
  ...stills.value.map((s) => s.path),
  ...(draft.value.startPath ? [draft.value.startPath] : []),
])
const stillUrls = useMediaUrls(() => workspace.world?.fs, stillPaths)
const startName = computed(
  () => stills.value.find((s) => s.path === draft.value.startPath)?.caption || t('create.picture'),
)
const choosing = ref(false)
function setStart(path: string | undefined) {
  draft.value.startPath = path
  choosing.value = false
}
function makeStart() {
  const d = media.newDraft('image', {
    prompt: draft.value.ask.prompt,
    shape: draft.value.ask.shape,
  })
  d.startFor = draft.value.id
  void router.push({ query: { create: d.id } })
}

// ---------------------------------------------------------------- running and keeping

async function create() {
  const d = draft.value
  const x = expandMentions(d.ask.prompt, entries.value)
  d.referencePaths = x.pictures
  // The model gets plain names and the entries' looks; the box keeps the writer's own words.
  await media.create(d.id, { prompt: x.prompt })
}
const shown = computed(() => draft.value.tries.find((x) => x.id === draft.value.shown))
const ordered = computed(() => [...draft.value.tries].reverse())
const pictureName = (prompt: string) => {
  const words = expandMentions(prompt, entries.value)
    .prompt.split(/[.;:!?\n]/)[0]!
    .trim()
  const cut = words.length > 48 ? `${words.slice(0, 48).replace(/\s+\S*$/, '')}` : words
  return cut || t('create.picture')
}
const portraitOf = computed(() => {
  const chars = named.value.filter((e) => e.kind === 'character' || e.kind === 'place')
  return !isShort.value && chars.length === 1 ? chars[0]! : null
})
const status = ref('')

async function keep(useFor?: Entry) {
  const d = draft.value
  const startFor = d.startFor
  const r = await media.keep(d.id, {
    picture: pictureName(shown.value?.ask.prompt ?? d.ask.prompt),
    shorts: t('create.shorts'),
  })
  if (!r) return
  if (useFor && r.path) {
    const target = workspace.world?.get(useFor.id)
    if (target) await w.update(target.id, { media: [r.path, ...target.media] })
  }
  if (startFor && media.drafts.get(startFor)) {
    media.drafts.get(startFor)!.startPath = r.path
    void router.push({ query: { create: startFor } })
    return
  }
  if (useFor) w.openEntry(useFor.id)
  else if (r.entry) w.openEntry(r.entry.id)
  else if (r.board) w.openBoard(r.board)
}
function discard() {
  media.dropDraft(props.id)
  w.openHome()
}
function settings() {
  void router.push({ name: 'settings', params: { section: 'keys' } })
}
const noRoute = computed(() => !media.choices(draft.value.kind).length)
</script>

<template>
  <article
    class="draft"
    :aria-label="isShort ? t('create.untitledShort') : t('create.untitledImage')"
    data-testid="create-page"
  >
    <div class="head">
      <p class="kind-line">
        <Clapperboard v-if="isShort" :size="14" :stroke-width="1.8" aria-hidden="true" />
        <ImageIcon v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ isShort ? t('create.kindShort') : t('create.kindImage') }}</span>
        <span aria-hidden="true">·</span>
        <span :class="{ busy: draft.state === 'busy' }">
          <span v-if="draft.state === 'busy'" class="dot" aria-hidden="true" />
          {{ draft.state === 'busy' ? t('create.making') : t('create.draft') }}
        </span>
      </p>
      <button
        type="button"
        class="close"
        :aria-label="t('create.discard')"
        :title="t('create.discard')"
        data-testid="create-discard"
        @click="discard"
      >
        <X :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </div>
    <h1 class="name">{{ isShort ? t('create.untitledShort') : t('create.untitledImage') }}</h1>
    <p v-if="draft.startFor" class="hint">{{ t('create.forShort') }}</p>

    <div v-if="noRoute" class="empty">
      <p>{{ t('create.noModel') }}</p>
      <button type="button" class="shiro-button primary" @click="settings">
        {{ t('create.addKey') }}
      </button>
    </div>

    <template v-else>
      <section v-if="isShort" class="start" :aria-label="t('create.startsFrom')">
        <span class="still">
          <img
            v-if="draft.startPath && stillUrls[draft.startPath]"
            :src="stillUrls[draft.startPath]"
            alt=""
          />
        </span>
        <div class="start-text">
          <b>{{
            draft.startPath ? t('create.startFrom', { name: startName }) : t('create.startsFrom')
          }}</b>
          <small v-if="!draft.startPath">{{ t('create.startNone') }}</small>
          <div class="start-actions">
            <PopoverRoot v-model:open="choosing">
              <PopoverTrigger class="shiro-button small" data-testid="create-choose-start">{{
                t('create.choose')
              }}</PopoverTrigger>
              <PopoverPortal>
                <PopoverContent class="stills-panel" side="bottom" align="start" :side-offset="6">
                  <p v-if="!stills.length" class="hint">{{ t('create.noStills') }}</p>
                  <div v-else class="stills">
                    <button
                      v-for="s in stills"
                      :key="s.path"
                      type="button"
                      :class="{ on: s.path === draft.startPath }"
                      :aria-label="s.caption"
                      :title="s.caption"
                      @click="setStart(s.path)"
                    >
                      <img v-if="stillUrls[s.path]" :src="stillUrls[s.path]" alt="" />
                    </button>
                  </div>
                </PopoverContent>
              </PopoverPortal>
            </PopoverRoot>
            <button type="button" class="shiro-button small quiet" @click="makeStart">
              {{ t('create.createOne') }}
            </button>
            <button
              v-if="draft.startPath"
              type="button"
              class="shiro-button small quiet"
              @click="setStart(undefined)"
            >
              {{ t('create.removeStart') }}
            </button>
          </div>
        </div>
      </section>

      <div class="composer">
        <label class="sr-only" :for="`create-words-${id}`">{{ t('create.promptLabel') }}</label>
        <textarea
          :id="`create-words-${id}`"
          ref="box"
          class="words"
          rows="3"
          :value="draft.ask.prompt"
          :placeholder="isShort ? t('create.promptShort') : t('create.promptImage')"
          :disabled="draft.state === 'busy'"
          data-testid="create-words"
          role="combobox"
          :aria-expanded="suggestions.length > 0"
          aria-autocomplete="list"
          :aria-controls="`create-mentions-${id}`"
          @input="onInput"
          @keydown="onKey"
          @blur="typing = null"
        />
        <ul
          v-if="suggestions.length"
          :id="`create-mentions-${id}`"
          class="mentions"
          role="listbox"
          :aria-label="t('create.mentions')"
        >
          <li
            v-for="(e, i) in suggestions"
            :key="e.id"
            role="option"
            :aria-selected="i === active"
            :class="{ on: i === active }"
            @mousedown.prevent="choose(e)"
          >
            {{ e.name }}
          </li>
        </ul>
        <p v-if="sendsWhat" class="hint" data-testid="create-sends">
          <span class="dot" aria-hidden="true" />{{ sendsWhat }}
        </p>
        <MediaBar
          :draft-id="id"
          :disabled="draft.state === 'busy'"
          @create="create"
          @stop="media.stop(id)"
        />
      </div>

      <p v-if="draft.state === 'busy'" class="progress" role="status">
        <span>{{ t('create.busy', { s: Math.round(draft.elapsed / 1000) }) }}</span>
        <small>{{ t('create.busyHint') }}</small>
      </p>
      <p v-else-if="draft.state === 'failed'" class="error" role="alert">
        {{ t('create.failed', { error: draft.error ?? '' }) }}
      </p>

      <section v-if="shown" class="result" :aria-label="t('create.keep')">
        <video
          v-if="isShort"
          :key="shown.id"
          class="shown"
          :src="shown.url"
          controls
          playsinline
          data-testid="create-result"
        />
        <img
          v-else
          :key="shown.id"
          class="shown"
          :src="shown.url"
          alt=""
          data-testid="create-result"
        />
        <div class="side">
          <div class="actions">
            <button
              type="button"
              class="shiro-button primary"
              :disabled="draft.state === 'saving' || draft.state === 'busy'"
              data-testid="create-keep"
              @click="keep()"
            >
              {{ t('create.keep') }}
            </button>
            <button
              v-if="portraitOf && !draft.startFor"
              type="button"
              class="shiro-button"
              :disabled="draft.state === 'saving' || draft.state === 'busy'"
              data-testid="create-use-as"
              @click="keep(portraitOf)"
            >
              {{
                portraitOf.kind === 'character'
                  ? t('create.useAs', { name: portraitOf.name })
                  : t('create.useAsLook', { name: portraitOf.name })
              }}
            </button>
          </div>
          <template v-if="draft.tries.length > 1">
            <p class="hint">{{ t('create.tries') }}</p>
            <div class="tries">
              <button
                v-for="(x, i) in ordered"
                :key="x.id"
                type="button"
                :class="{ on: x.id === draft.shown }"
                :aria-label="t('create.try', { n: i + 1 })"
                :aria-pressed="x.id === draft.shown"
                @click="draft.shown = x.id"
              >
                <video v-if="isShort" :src="x.url" muted preload="metadata" />
                <img v-else :src="x.url" alt="" />
              </button>
            </div>
          </template>
          <p v-if="!isShort" class="hint">{{ t('create.named') }}</p>
          <p v-if="status" class="hint" role="status">{{ status }}</p>
        </div>
      </section>
    </template>
  </article>
</template>

<style scoped>
.draft {
  width: 100%;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: -10px;
}
.kind-line {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 6px;
  border-radius: 50%;
  background: var(--ai);
  vertical-align: 1px;
}
.close {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.close:hover {
  background: var(--hover);
  color: var(--ink);
}
.name {
  margin: 0;
  font: var(--type-display);
  color: var(--ink-faint);
}
.hint {
  display: flex;
  align-items: center;
  gap: 0;
  margin: 0;
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.empty p {
  margin: 0;
}
.composer {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--sheet);
}
.composer:focus-within {
  border-color: var(--focus);
}
.words {
  width: 100%;
  min-height: 72px;
  resize: vertical;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-synopsis);
}
.words::placeholder {
  color: var(--ink-faint);
}
.mentions {
  position: absolute;
  z-index: 20;
  top: 64px;
  left: 14px;
  min-width: 220px;
  margin: 0;
  padding: 6px;
  list-style: none;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
}
.mentions li {
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.mentions li.on {
  background: var(--ai-soft);
  color: var(--ai);
}
.start {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 14px;
  align-items: center;
}
.still {
  display: block;
  aspect-ratio: 9 / 16;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  overflow: hidden;
}
.still img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.start-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.start-text small {
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
.start-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}
.tries button {
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  overflow: hidden;
  aspect-ratio: 1;
}
.tries button.on {
  outline: 2px solid var(--vermilion);
  outline-offset: 2px;
}
.tries img,
.tries video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.progress {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.progress small {
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
.error {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.result {
  display: grid;
  grid-template-columns: minmax(0, 260px) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
@media (max-width: 640px) {
  .result {
    grid-template-columns: 1fr;
  }
}
.shown {
  display: block;
  width: 100%;
  max-height: 460px;
  object-fit: contain;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.side {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.tries {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tries button {
  width: 48px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>

<style>
/* The pictures to start from open in a portal, so their styles are not scoped. */
.stills-panel {
  z-index: 50;
  width: min(360px, calc(100 * var(--vw) - 32px));
  max-height: 300px;
  overflow: auto;
  padding: 8px;
  border-radius: var(--radius-lg);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
}
.stills-panel .stills {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}
.stills-panel .stills button {
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  overflow: hidden;
  aspect-ratio: 1;
}
.stills-panel .stills button.on {
  outline: 2px solid var(--vermilion);
  outline-offset: 2px;
}
.stills-panel .stills img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
