<script setup lang="ts">
import { langOf } from '@shiro/core'
import { bookLanguages, BOOK_LANGUAGES, type ProjectSummary } from '@shiro/core'
import { AudioLines, ChevronDown, Play, Plus, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import {
  baseLang,
  languageName,
  pickVoice,
  useSpeaker,
  voiceLanguages,
  voiceRegion,
  voicesFor,
  type Voice,
} from '../../speech'
import { sampleSentence } from '../../speech/samples'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Settings › Editor › Read aloud, the voices: one row per language the writer's books are written
// or translated in, plus the ones they added. A row opens its voices, by region, each one to hear
// before choosing. A language with no voice here says how to add one in the system.
const { t, n, locale } = useI18n()
const ui = useUiStore()
const backend = useBackend()
const workspace = useWorkspaceStore()
const speaker = useSpeaker()

const voices = shallowRef<Voice[] | null>(null)
const summaries = ref<ProjectSummary[]>([])
onMounted(async () => {
  summaries.value = workspace.projects
  const [list, books] = await Promise.all([
    speaker.voices(),
    backend.list().catch(() => [] as ProjectSummary[]),
  ])
  voices.value = list
  if (books.length) summaries.value = books
})
onBeforeUnmount(() => speaker.stop())

const name = (code: string) => languageName(code, locale.value)
/** The name inside a sentence: French and Spanish write "en grec", "en griego", not "en Grec". */
const inline = (code: string) =>
  /^(fr|es)/.test(locale.value) ? name(code).toLocaleLowerCase(locale.value) : name(code)
const forLang = (code: string) => voicesFor(voices.value ?? [], code)

interface LangRow {
  code: string
  books: string[]
  added: boolean
}
/** The open book first (its translations may be newer than Home's list), then the others. */
const rows = computed<LangRow[]>(() => {
  const by = new Map<string, string[]>()
  const add = (code: string, label?: string) => {
    const list = by.get(code) ?? []
    if (label && !list.includes(label)) list.push(label)
    by.set(code, list)
  }
  const v = workspace.vault
  const book = (title: string, code: string, tr: string[]) => {
    add(code, title)
    for (const c of tr) add(c, t('settings.editor.translationOf', { title }))
  }
  if (v)
    book(
      v.project.title,
      v.project.language,
      bookLanguages(v.project as unknown as Record<string, unknown>).map((l) => l.code),
    )
  for (const s of summaries.value)
    if (s.id !== workspace.currentId) book(s.title, s.language, s.translations ?? [])
  for (const l of ui.speech.langs) add(l)
  for (const [l, id] of Object.entries(ui.speech.voices)) if (id) add(l)
  if (!by.size) add(langOf(locale.value))
  return [...by].map(([code, books]) => ({
    code,
    books,
    added: !books.length && ui.speech.langs.includes(code),
  }))
})
function booksLine(books: string[]) {
  if (books.length <= 2) return books.join(' · ')
  return `${books.slice(0, 2).join(' · ')} · ${t('settings.editor.andMore', { n: n(books.length - 2) }, books.length - 2)}`
}

/** The voices of a language by region, the writer's own region first, then by name. */
function groups(code: string) {
  const mine = (globalThis.navigator?.language ?? '').split('-')[1]?.toUpperCase()
  const out = new Map<string, Voice[]>()
  for (const v of forLang(code)) {
    const region = voiceRegion(v.lang, locale.value)
    out.set(region, [...(out.get(region) ?? []), v])
  }
  const regionOf = (vs: Voice[]) => vs[0]!.lang.replace('_', '-').split('-')[1]?.toUpperCase()
  return [...out]
    .map(([region, list]) => ({ region, list }))
    .sort(
      (a, b) =>
        Number(regionOf(b.list) === mine) - Number(regionOf(a.list) === mine) ||
        a.region.localeCompare(b.region, locale.value),
    )
}
const chosen = (code: string) => {
  const id = ui.speech.voices[code]
  return forLang(code).find((v) => v.id === id) ?? null
}
/** What the system would read with when the writer left it to the system. */
const systemVoice = (code: string) => pickVoice(voices.value ?? [], code, null)

const open = ref<string | null>(null)
const how = ref<string | null>(null)
function toggle(code: string) {
  open.value = open.value === code ? null : code
}
function choose(code: string, id: string | null) {
  ui.setVoice(code, id)
}

const playing = ref<string | null>(null)
async function listen(code: string, v: Voice | null) {
  const voice = v ?? systemVoice(code)
  if (!voice) return
  speaker.stop()
  if (playing.value === voice.id) return void (playing.value = null)
  playing.value = voice.id
  await speaker.speak(sampleSentence(code), { voice, rate: ui.speech.rate })
  if (playing.value === voice.id) playing.value = null
}

const os = (() => {
  const ua = globalThis.navigator?.userAgent ?? ''
  if (/Mac|iPhone|iPad/.test(ua)) return 'mac'
  if (/Windows/.test(ua)) return 'windows'
  if (/Linux|X11/.test(ua) && !/Android/.test(ua)) return 'linux'
  return 'other'
})()

// Add a language: the ones this device has a voice for, and the book languages Shiro translates.
const adding = ref(false)
const query = ref('')
const search = ref<HTMLInputElement | null>(null)
const box = ref<HTMLElement | null>(null)
const candidates = computed(() => {
  const shown = new Set(rows.value.map((r) => r.code))
  const q = query.value.trim().toLocaleLowerCase(locale.value)
  const codes = new Set([...voiceLanguages(voices.value ?? []), ...BOOK_LANGUAGES])
  return [...codes]
    .filter((c) => !shown.has(c) && /^[a-z]{2,3}$/.test(c))
    .map((c) => ({ code: c, name: name(c), count: forLang(c).length }))
    .filter((c) => !q || c.name.toLocaleLowerCase(locale.value).includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, locale.value))
})
async function startAdding() {
  adding.value = !adding.value
  query.value = ''
  if (adding.value) {
    await nextTick()
    search.value?.focus()
  }
}
function add(code: string) {
  ui.addSpeechLang(baseLang(code))
  adding.value = false
  open.value = code
}
function outside(e: PointerEvent) {
  if (adding.value && box.value && !box.value.contains(e.target as Node)) adding.value = false
}
onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <template v-for="r in rows" :key="r.code">
    <div class="row lang" :data-testid="`voice-${r.code}`">
      <div>
        <b>{{ name(r.code) }}</b>
        <small v-if="r.books.length">{{ booksLine(r.books) }}</small>
        <small v-else-if="r.added">{{ t('settings.editor.addedByYou') }}</small>
        <small v-if="voices && !forLang(r.code).length" class="missing">{{
          t('settings.editor.noVoiceFor', { lang: inline(r.code) })
        }}</small>
      </div>
      <span v-if="voices === null" class="quiet">{{ t('states.loading') }}</span>
      <button
        v-else-if="forLang(r.code).length"
        type="button"
        class="pick"
        :aria-expanded="open === r.code"
        :aria-label="t('settings.editor.voiceFor', { lang: name(r.code) })"
        @click="toggle(r.code)"
      >
        <span>{{
          chosen(r.code)?.name ??
          t('settings.editor.systemVoiceIs', { name: systemVoice(r.code)?.name ?? '' })
        }}</span>
        <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <button
        v-else
        type="button"
        class="action"
        :aria-expanded="how === r.code"
        @click="how = how === r.code ? null : r.code"
      >
        {{ t('settings.editor.howToAdd') }}
      </button>
      <button
        v-if="r.added"
        type="button"
        class="icon"
        :aria-label="t('settings.editor.removeLang', { lang: name(r.code) })"
        :title="t('settings.editor.removeLang', { lang: name(r.code) })"
        @click="ui.removeSpeechLang(r.code)"
      >
        <X :size="14" :stroke-width="1.8" />
      </button>
    </div>
    <p v-if="how === r.code && voices && !forLang(r.code).length" class="how">
      {{ t(`settings.editor.install.${os}`) }}
    </p>
    <div
      v-if="open === r.code && forLang(r.code).length"
      class="voices"
      role="radiogroup"
      :aria-label="t('settings.editor.voiceFor', { lang: name(r.code) })"
      :data-testid="`voices-${r.code}`"
    >
      <div class="voice" :class="{ on: !chosen(r.code) }">
        <button
          type="button"
          role="radio"
          class="choose"
          :aria-checked="!chosen(r.code)"
          @click="choose(r.code, null)"
        >
          <span class="dot" aria-hidden="true" />
          <span class="vname">{{ t('settings.editor.systemVoice') }}</span>
          <small>{{ systemVoice(r.code)?.name }}</small>
        </button>
        <button
          type="button"
          class="play"
          :class="{ on: playing === systemVoice(r.code)?.id }"
          :aria-label="t('settings.editor.listenTo', { name: t('settings.editor.systemVoice') })"
          :title="t('settings.editor.preview')"
          @click="listen(r.code, null)"
        >
          <AudioLines
            v-if="playing === systemVoice(r.code)?.id"
            :size="14"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <Play v-else :size="12" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <template v-for="g in groups(r.code)" :key="g.region">
        <div class="region">{{ g.region || name(r.code) }}</div>
        <div
          v-for="v in g.list"
          :key="v.id"
          class="voice"
          :class="{ on: chosen(r.code)?.id === v.id }"
        >
          <button
            type="button"
            role="radio"
            class="choose"
            :aria-checked="chosen(r.code)?.id === v.id"
            @click="choose(r.code, v.id)"
          >
            <span class="dot" aria-hidden="true" />
            <span class="vname">{{ v.name }}</span>
          </button>
          <button
            type="button"
            class="play"
            :class="{ on: playing === v.id }"
            :aria-label="t('settings.editor.listenTo', { name: v.name })"
            :title="t('settings.editor.preview')"
            @click="listen(r.code, v)"
          >
            <AudioLines v-if="playing === v.id" :size="14" :stroke-width="1.8" aria-hidden="true" />
            <Play v-else :size="12" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
      </template>
    </div>
  </template>
  <div ref="box" class="add">
    <button
      type="button"
      class="action quiet-action"
      :aria-expanded="adding"
      data-testid="voice-add"
      @click="startAdding"
    >
      <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('settings.editor.addLang') }}
    </button>
    <div v-if="adding" class="shiro-menu langs" @keydown.esc.stop="adding = false">
      <input
        ref="search"
        v-model="query"
        type="search"
        :placeholder="t('settings.editor.searchLangs')"
        :aria-label="t('settings.editor.searchLangs')"
      />
      <div class="list" role="listbox" :aria-label="t('settings.editor.addLang')">
        <button
          v-for="c in candidates"
          :key="c.code"
          type="button"
          role="option"
          aria-selected="false"
          class="shiro-menu-item"
          :class="{ none: !c.count }"
          @click="add(c.code)"
        >
          <span>{{ c.name }}</span>
          <small>{{
            c.count
              ? t('settings.editor.voiceCount', { n: n(c.count) }, c.count)
              : t('settings.editor.noVoiceYet')
          }}</small>
        </button>
        <p v-if="!candidates.length" class="empty">{{ t('settings.editor.noLangFound') }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.row.lang > div:first-child > b {
  font: var(--type-ui-body);
}
.missing {
  color: var(--danger) !important;
}
.quiet {
  padding: 6px 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.pick {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 260px;
  height: 32px;
  padding: 0 8px 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.pick span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pick svg {
  flex: none;
  color: var(--ink-faint);
}
.pick:hover,
.pick[aria-expanded='true'] {
  background: var(--hover);
}
.icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.icon:hover {
  background: var(--hover);
  color: var(--ink);
}
.how {
  margin: -4px 0 8px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--hover);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.voices {
  display: flex;
  flex-direction: column;
  margin: 0 0 10px;
  padding: 6px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--edge);
}
.region {
  padding: 10px 8px 4px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.voice {
  display: flex;
  align-items: center;
  gap: 4px;
  border-radius: var(--radius-sm);
}
.voice:hover {
  background: var(--hover);
}
.choose {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: start;
  cursor: pointer;
}
.choose small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.dot {
  flex: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px var(--ink-faint);
}
.voice.on .dot {
  box-shadow: inset 0 0 0 4px var(--ink);
}
.play {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-inline-end: 2px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.play:hover,
.play.on {
  background: var(--lift);
  color: var(--ink);
}
.add {
  position: relative;
  padding: 4px 0 8px;
}
.quiet-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.langs {
  position: absolute;
  top: calc(100% - 2px);
  left: 0;
  width: 300px;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.langs input {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.langs .list {
  max-height: 260px;
  overflow: auto;
  display: flex;
  flex-direction: column;
}
.langs .shiro-menu-item {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  border: 0;
  background: transparent;
  text-align: start;
}
.langs .shiro-menu-item small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}
.langs .shiro-menu-item.none span {
  color: var(--ink-muted);
}
.empty {
  margin: 0;
  padding: 6px 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
