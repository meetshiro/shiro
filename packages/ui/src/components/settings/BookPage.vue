<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  BOOK_FORMATS,
  CHAPTER_NUMBERS,
  CHAPTER_WORDS,
  SCENE_WORDS,
  SCENE_NAMINGS,
  autoSceneNaming,
  autoSceneTitle,
  autoChapterWord,
  bookNames,
  chapterTitle,
  saveChapterNumbers,
  saveNames,
  READING_KEYS,
  audiencesFor,
  ownReadingLevel,
  GENRES,
  SHAPES,
  activeProcess,
  bookOf,
  processesFor,
  saveBook,
  startProcess,
  stopProcess,
  type Audience,
  type BookFormat,
  type BookSettings,
  type ChapterNumbers,
  type ChapterWord,
  type SceneWord,
  type SceneNaming,
  type Shape,
  setupOf,
} from '@shiro/core'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useProjectRole } from '../../composables/useProjectRole'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'
import { setupIconComponent } from './ai/setupIcons'
import { PowerOff, X } from 'lucide-vue-next'
import SetupDialog from '../templates/SetupDialog.vue'
import WhatsNewSection from '../templates/WhatsNewSection.vue'
import { useTemplatesStore } from '../../stores/templates'
import { useSchoolYear } from '../../composables/useSchoolYear'
import { useOpenSettings } from '../../composables/useOpenSettings'
import { useSetupName } from '../../composables/useSetups'
import { useAiStore } from '../../stores/ai'
import { useSkillsStore } from '../../stores/skills'
import { useSkillLabels } from '../../composables/useSkillLabels'

// Settings › Book (docs/book): what the book is. Format, then fiction or non-fiction, which a genre
// sets when there is one, then the genre. Shape and readers follow; the readers set the reading
// level the prose report aims at, unless the writer set their own in its settings. Kept in project.json, so
// co-writers share them. Prose is the only format with an editor so far; the others are listed,
// waiting. Turning a book non-fiction moves its Notebook folder (World to Research).
const { t } = useI18n()
const workspace = useWorkspaceStore()
const role = useProjectRole()
const editable = role.full
const templates = useTemplatesStore()
const route = useRoute()
const router = useRouter()
/** Settings › Book › Templates: the book's templates and defaults, on a page of their own. */
const toTemplates = () => void router.replace({ query: { ...route.query, section: 'templates' } })

/** The template the book was made from, when it has a setup screen to open again. */
const bookTemplate = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v || typeof v.project.template !== 'string' || !setupOf(v.project)) return null
  const lang = langOf(v.project.language)
  const k = templates.forNewProject(lang).projects.find((x) => x.id === v.project.template)
  return k?.steps.length ? k : null
})
const settingUp = ref(false)

const book = computed<BookSettings | null>(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookOf(v.project, v.series) : null
})
/** A genre the series sets is the series' to change. */
const genreFromSeries = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !!v && !v.project.genre && typeof v.series?.genre === 'string' && !!v.series.genre
})
const { level, readersLevel } = useSchoolYear()
/** The readers the book can pick, and the one it has even when it no longer offers it. */
const audiences = computed(() => {
  const b = book.value
  if (!b) return []
  const list = audiencesFor(b.fiction)
  return b.audience && !list.includes(b.audience) ? [...list, b.audience] : list
})
const ownLevel = computed(() => {
  void workspace.version
  return !!workspace.vault && ownReadingLevel(workspace.vault.project)
})
const audienceHint = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return ''
  return ownLevel.value
    ? t('book.audienceOwn', { level: level(v.project) })
    : t('book.audienceHint', { level: readersLevel(v.project) })
})
/** Drops the grades set in the prose settings, so the report follows the readers again. */
async function followReaders() {
  const v = workspace.vault
  if (!v || !editable.value) return
  const prose = { ...((v.project as { prose?: Record<string, unknown> }).prose ?? {}) }
  for (const k of READING_KEYS) delete prose[k]
  await v.saveProject({ prose: Object.keys(prose).length ? prose : undefined })
  workspace.touch()
  said.value = t('book.saved')
}
// Names (docs/book): what chapters and scenes are called, automatic until the writer picks one.
// Independent chapters are stories, essays or poems; Shiro numbers the chapters it named with it.
const names = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookNames(v.project, v.series) : null
})
const autoWords = computed(() => {
  const b = book.value
  return {
    chapter: b ? autoChapterWord(b) : ('chapter' as ChapterWord),
    scene: (b && !b.fiction ? 'section' : 'scene') as SceneWord,
  }
})
const namesHint = computed(() => {
  const v = workspace.vault
  const w = names.value?.chapter ?? 'chapter'
  const own = names.value?.ownWord
  const lang = v?.project.language
  return t('book.namesHint', {
    first: chapterTitle(lang, 1, w, own),
    second: chapterTitle(lang, 2, w, own),
  })
})
// The writer's own word for chapters ("Lesson", "Day {n}"): "Your own word…" in the menu opens a
// field beside it; the word is kept when the field is left or Enter is pressed.
const ownOpen = ref(false)
const ownField = ref<HTMLInputElement | null>(null)
const chapterChoice = computed(() =>
  ownOpen.value || names.value?.ownWord
    ? 'own'
    : names.value?.own.chapter
      ? names.value.chapter
      : '',
)
async function chooseChapter(w: string) {
  if (w === 'own') {
    ownOpen.value = true
    await nextTick()
    ownField.value?.focus()
    return
  }
  ownOpen.value = false
  await setNames({ chapter: (w || null) as ChapterWord | null })
}
async function keepOwn(e: Event) {
  const w = (e.target as HTMLInputElement).value.trim()
  if (w === (names.value?.ownWord ?? '')) return
  // An emptied field goes back to following the book.
  if (!w) ownOpen.value = false
  await setNames({ chapter: w || null })
}
// New scenes (docs/specs/2026-11-22-scene-names.md): how Shiro names a scene the writer has not
// named, by the book until the writer picks: numbers in prose fiction and memoir, titles elsewhere.
const autoNaming = computed<SceneNaming>(() =>
  book.value ? autoSceneNaming(book.value) : 'number',
)
const newScenesHint = computed(() => {
  const n = names.value
  if (!n) return ''
  const lang = workspace.vault?.project.language
  const at = (i: number) => autoSceneTitle(lang, n.newScenes, i, n.scene)
  return n.newScenes === 'title'
    ? t('book.newScenesTitleHint', { first: at(1) })
    : t('book.newScenesHint', { first: at(1), second: at(2) })
})
async function setNames(next: {
  chapter?: ChapterWord | string | null
  scene?: SceneWord | null
  newScenes?: SceneNaming | null
}) {
  const v = workspace.vault
  if (!v || !editable.value) return
  await saveNames(v, next)
  workspace.touch()
  said.value = t('book.saved')
}
// Chapter numbers: in a book with parts, on through the book or from 1 in each part, for the
// chapters Shiro names and for Export alike.
const chapterNumbers = computed<ChapterNumbers>(() => {
  void workspace.version
  return workspace.vault?.project.chapterNumbers ?? 'book'
})
async function setChapterNumbers(n: ChapterNumbers) {
  const v = workspace.vault
  if (!v || !editable.value) return
  await saveChapterNumbers(v, n)
  workspace.touch()
  said.value = t('book.saved')
}
const fictionGenres = GENRES.filter((g) => g.fiction)
const trueGenres = GENRES.filter((g) => !g.fiction)
const said = ref('')

async function set(next: Partial<BookSettings>) {
  const v = workspace.vault
  if (!v || !editable.value) return
  const { moved } = await saveBook(v, next)
  if (moved) {
    await workspace.refresh()
    await workspace.loadWorld()
  }
  workspace.touch()
  said.value = t('book.saved')
}
const setGenre = (g: string) => set({ genre: g === '' || g === 'none' ? null : g })
const setFiction = (f: boolean) => set({ fiction: f })

// The process the book follows (docs/book, "Processes"): any genre can follow any of them.
const processes = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? processesFor(v) : []
})
const process = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? (activeProcess(v)?.def.id ?? '') : ''
})
async function setProcess(id: string) {
  const v = workspace.vault
  if (!v || !editable.value) return
  const def = processes.value.find((p) => p.id === id)
  if (def) await startProcess(v, def)
  else await stopProcess(v)
  workspace.touch()
  said.value = t('book.saved')
}

// The book's AI Setup (docs/ai/setups.md): which models write and answer in it, Local keeping it
// on this computer, or no AI at all for it. It replaced Publish › AI's two switches.
const ai = useAiStore()
const setupName = useSetupName()
const openSettings = useOpenSettings()
const OFF = 'off'
const aiChoice = computed(() => (ai.project.off ? OFF : (ai.activeSetup?.id ?? '')))
const aiHint = computed(() => {
  if (ai.off) return t('setups.offEverywhere')
  if (ai.project.off) return t('setups.offHint')
  const s = ai.activeSetup
  return s ? t(`setups.about.${s.kind}`) : t('setups.bookHint')
})
async function setAi(id: string) {
  if (id === OFF) await ai.setProject({ off: true })
  else {
    if (ai.project.off) await ai.setProject({ off: false })
    await ai.useSetup(id)
  }
  said.value = t('book.saved')
}
const editModels = () =>
  openSettings({ section: 'tasks', query: ai.activeSetup ? { setup: ai.activeSetup.id } : {} })

// How this book sounds: the styles of the writer's library it is written in, kept in its
// .shiro/settings.json. Shiro's actions apply them and an agent's project card names them; an
// agent sets them too when the writer asks (the skill tool's `sound`). The book's own style, kept
// by With AI, and the writer's voices apply as well.
const skillStore = useSkillsStore()
const skillLabel = useSkillLabels()
onMounted(() => void skillStore.loadSound())
const ownStyle = computed(() => skillStore.project.find((s) => s.kind === 'style') ?? null)
const libraryStyles = computed(() =>
  skillStore.account.filter((s) => s.kind === 'style' && !s.gallery),
)
const unpicked = computed(() =>
  skillStore.account.filter((s) => s.kind === 'style' && !skillStore.sound.includes(s.name)),
)
async function addSound(name: string) {
  if (!name || skillStore.sound.includes(name)) return
  await skillStore.setSound([...skillStore.sound, name])
  said.value = t('book.saved')
}
async function removeSound(name: string) {
  await skillStore.setSound(skillStore.sound.filter((n) => n !== name))
  said.value = t('book.saved')
}
</script>

<template>
  <div v-if="book" class="book-settings" data-testid="book-settings">
    <p class="intro">{{ t('book.hint') }}</p>
    <div class="row">
      <div>
        <b>{{ t('book.format') }}</b>
        <small>{{ t('book.formatHint') }}</small>
      </div>
      <ShiroSelect
        :value="book.format"
        :disabled="!editable"
        :aria-label="t('book.format')"
        data-testid="book-format"
        @change="(f: string) => set({ format: f as BookFormat })"
      >
        <option v-for="f in BOOK_FORMATS" :key="f" :value="f" :disabled="f === 'poetry'">
          {{ t(`book.formats.${f}`) }}{{ f === 'poetry' ? ` · ${t('book.later')}` : '' }}
        </option>
      </ShiroSelect>
    </div>
    <div class="row">
      <div>
        <b>{{ t('book.madeUp') }}</b>
        <small>{{ book.genre ? t('book.madeUpGenre') : t('book.madeUpHint') }}</small>
      </div>
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('book.madeUp')">
        <button
          v-for="f in [true, false]"
          :key="String(f)"
          type="button"
          role="radio"
          :aria-checked="book.fiction === f"
          :class="{ on: book.fiction === f }"
          :disabled="!editable || !!book.genre"
          :data-testid="`book-fiction-${f}`"
          @click="setFiction(f)"
        >
          {{ f ? t('book.fiction') : t('book.nonFiction') }}
        </button>
      </div>
    </div>
    <div class="row">
      <div>
        <b>{{ t('book.genre') }}</b>
        <small>{{ genreFromSeries ? t('book.genreSeries') : t('book.genreHint') }}</small>
      </div>
      <ShiroSelect
        :value="book.genre ?? ''"
        :disabled="!editable || genreFromSeries"
        :aria-label="t('book.genre')"
        data-testid="book-genre"
        @change="setGenre"
      >
        <option value="">{{ t('book.noGenre') }}</option>
        <optgroup :label="t('book.fiction')">
          <option v-for="g in fictionGenres" :key="g.id" :value="g.id">
            {{ t(`book.genres.${g.id}`) }}
          </option>
        </optgroup>
        <optgroup :label="t('book.nonFiction')">
          <option v-for="g in trueGenres" :key="g.id" :value="g.id">
            {{ t(`book.genres.${g.id}`) }}
          </option>
        </optgroup>
      </ShiroSelect>
    </div>
    <!-- What's new in its template, above Set up again, only when there is something. -->
    <WhatsNewSection />
    <div v-if="bookTemplate" class="row" data-testid="book-setup">
      <div>
        <b>{{ t('templates.setupAgain.row') }} · {{ bookTemplate.name }}</b>
        <small>{{ t('templates.setupAgain.rowHint') }}</small>
      </div>
      <button
        type="button"
        class="shiro-button"
        :disabled="!editable"
        data-testid="book-setup-open"
        @click="settingUp = true"
      >
        {{ t('templates.setupAgain.open') }}
      </button>
      <SetupDialog v-model:open="settingUp" :template="bookTemplate" />
    </div>
    <div class="row" data-testid="book-templates">
      <div>
        <b>{{ t('templates.settings.row') }}</b>
        <small>{{ t('templates.settings.rowHint') }}</small>
      </div>
      <button
        type="button"
        class="shiro-button"
        data-testid="book-templates-open"
        @click="toTemplates"
      >
        {{ t('templates.settings.open') }}
      </button>
    </div>
    <div class="row">
      <div>
        <b>{{ t('book.shape') }}</b>
        <small>{{ t('book.shapeHint') }}</small>
      </div>
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('book.shape')">
        <button
          v-for="s in SHAPES"
          :key="s"
          type="button"
          role="radio"
          :aria-checked="book.shape === s"
          :class="{ on: book.shape === s }"
          :disabled="!editable"
          @click="set({ shape: s as Shape })"
        >
          {{ t(`book.shapes.${s}`) }}
        </button>
      </div>
    </div>
    <div v-if="names" class="row">
      <div>
        <b>{{ t('book.names') }}</b>
        <small data-testid="book-names-hint">{{ namesHint }}</small>
      </div>
      <div class="names">
        <ShiroSelect
          :value="chapterChoice"
          :disabled="!editable"
          :aria-label="t('book.chapterWordLabel')"
          data-testid="book-chapter-word"
          @change="chooseChapter"
        >
          <option value="">
            {{ t('book.auto', { word: t(`book.chapterWords.${autoWords.chapter}`) }) }}
          </option>
          <option v-for="w in CHAPTER_WORDS" :key="w" :value="w">
            {{ t(`book.chapterWords.${w}`) }}
          </option>
          <option value="own">{{ t('book.chapterWordOwn') }}</option>
        </ShiroSelect>
        <input
          v-if="chapterChoice === 'own'"
          ref="ownField"
          class="shiro-input own-word"
          :value="names.ownWord ?? ''"
          :disabled="!editable"
          :placeholder="t('book.chapterWordOwnPlaceholder')"
          :aria-label="t('book.chapterWordOwnLabel')"
          :lang="workspace.vault?.project.language"
          maxlength="40"
          data-testid="book-chapter-own"
          @change="keepOwn"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
        <ShiroSelect
          :value="names.own.scene ? names.scene : ''"
          :disabled="!editable"
          :aria-label="t('book.sceneWordLabel')"
          data-testid="book-scene-word"
          @change="(w: string) => setNames({ scene: (w || null) as SceneWord | null })"
        >
          <option value="">
            {{ t('book.auto', { word: t(`book.sceneWords.${autoWords.scene}`) }) }}
          </option>
          <option v-for="w in SCENE_WORDS" :key="w" :value="w">
            {{ t(`book.sceneWords.${w}`) }}
          </option>
        </ShiroSelect>
      </div>
    </div>
    <div v-if="names" class="row">
      <div>
        <b>{{ t('book.newScenes') }}</b>
        <small data-testid="book-new-scenes-hint">{{ newScenesHint }}</small>
      </div>
      <ShiroSelect
        :value="names.own.newScenes ? names.newScenes : ''"
        :disabled="!editable"
        :aria-label="t('book.newScenes')"
        data-testid="book-new-scenes"
        @change="(w: string) => setNames({ newScenes: (w || null) as SceneNaming | null })"
      >
        <option value="">
          {{ t('book.newScenesAuto', { mode: t(`book.newScenesModes.${autoNaming}`) }) }}
        </option>
        <option v-for="w in SCENE_NAMINGS" :key="w" :value="w">
          {{ t(`book.newScenesModes.${w}`) }}
        </option>
      </ShiroSelect>
    </div>
    <div class="row">
      <div>
        <b>{{ t('book.chapterNumbers') }}</b>
        <small>{{ t('book.chapterNumbersHint') }}</small>
      </div>
      <div
        class="shiro-segmented"
        role="radiogroup"
        :aria-label="t('book.chapterNumbers')"
        data-testid="book-chapter-numbers"
      >
        <button
          v-for="n in CHAPTER_NUMBERS"
          :key="n"
          type="button"
          role="radio"
          :aria-checked="chapterNumbers === n"
          :class="{ on: chapterNumbers === n }"
          :disabled="!editable"
          :data-testid="`book-chapter-numbers-${n}`"
          @click="setChapterNumbers(n)"
        >
          {{ t(`book.chapterNumbersBy.${n}`) }}
        </button>
      </div>
    </div>
    <div class="row">
      <div>
        <b>{{ t('book.audience') }}</b>
        <small data-testid="book-audience-hint">{{ audienceHint }}</small>
        <button
          v-if="ownLevel && editable"
          type="button"
          class="shiro-link follow"
          data-testid="book-follow-readers"
          @click="followReaders"
        >
          {{ t('book.audienceFollow') }}
        </button>
      </div>
      <ShiroSelect
        :value="book.audience ?? ''"
        :disabled="!editable"
        :aria-label="t('book.audience')"
        data-testid="book-audience"
        @change="(a: string) => set({ audience: (a || null) as Audience | null })"
      >
        <option value="">{{ t('book.noAudience') }}</option>
        <option v-for="a in audiences" :key="a" :value="a">{{ t(`book.audiences.${a}`) }}</option>
      </ShiroSelect>
    </div>
    <div class="row">
      <div>
        <b>{{ t('process.title') }}</b>
        <small>{{ t('process.hint') }}</small>
      </div>
      <ShiroSelect
        :value="process"
        :disabled="!editable"
        :aria-label="t('process.title')"
        data-testid="book-process"
        @change="setProcess"
      >
        <option value="">{{ t('process.none') }}</option>
        <option v-for="p in processes" :key="p.id" :value="p.id" :title="p.description">
          {{ p.name }}
        </option>
      </ShiroSelect>
    </div>
    <div class="row" data-testid="book-ai">
      <div>
        <b>{{ t('setups.name') }}</b>
        <small data-testid="book-ai-hint">{{ aiHint }}</small>
        <button
          v-if="!ai.off && !ai.project.off"
          type="button"
          class="shiro-link follow"
          data-testid="book-ai-edit"
          @click="editModels"
        >
          {{ t('setups.edit') }}
        </button>
      </div>
      <ShiroSelect
        :value="aiChoice"
        :disabled="!editable || ai.off"
        :aria-label="t('setups.name')"
        data-testid="book-ai-setup"
        @change="setAi"
      >
        <template #lead="{ value }">
          <component
            :is="setupIconComponent(ai.setupOf(String(value)))"
            v-if="value !== OFF"
            :size="14"
            :stroke-width="1.8"
          />
          <PowerOff v-else :size="14" :stroke-width="1.8" />
        </template>
        <option v-for="s in ai.setups" :key="s.id" :value="s.id">{{ setupName(s) }}</option>
        <option :value="OFF">{{ t('setups.off') }}</option>
      </ShiroSelect>
    </div>
    <div class="row" data-testid="book-sound">
      <div>
        <b>{{ t('book.sound') }}</b>
        <small>{{ t('book.soundHint') }}</small>
        <small v-if="ownStyle" data-testid="book-sound-own">{{
          t('book.soundOwn', { name: skillLabel.title(ownStyle) })
        }}</small>
      </div>
      <div class="sound">
        <span
          v-for="s in skillStore.soundStyles"
          :key="s.name"
          class="sound-style"
          data-testid="book-sound-style"
          >{{ skillLabel.title(s)
          }}<button
            v-if="editable"
            type="button"
            class="sound-off"
            :aria-label="t('book.soundRemove', { name: skillLabel.title(s) })"
            @click="removeSound(s.name)"
          >
            <X :size="12" :stroke-width="1.8" aria-hidden="true" /></button
        ></span>
        <small v-if="!skillStore.soundStyles.length" class="sound-none">{{
          libraryStyles.length || unpicked.length ? t('book.soundNone') : t('book.soundEmpty')
        }}</small>
        <ShiroSelect
          v-if="editable && unpicked.length"
          value=""
          :aria-label="t('book.soundAdd')"
          data-testid="book-sound-add"
          @change="addSound"
        >
          <option value="">{{ t('book.soundAdd') }}</option>
          <option v-for="s in unpicked" :key="s.name" :value="s.name">
            {{ skillLabel.title(s) }}
          </option>
        </ShiroSelect>
      </div>
    </div>
    <p class="sr-only" role="status">{{ said }}</p>
  </div>
</template>

<style scoped>
.intro {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.row {
  align-items: center;
}
.names {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.own-word {
  width: 160px;
}
.follow {
  display: block;
  margin-top: 4px;
}
.sound {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  max-width: 60%;
}
.sound-style {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px 2px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  font: var(--type-ui-body);
  color: var(--ink);
}
.sound-off {
  display: inline-flex;
  padding: 3px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
}
.sound-off:hover {
  background: var(--hover);
}
.sound-none {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.shiro-segmented button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
