<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { SPEECH_MODELS } from '../../dictation'
import { DICTATION_CREDITS_PER_MINUTE as CREDITS_PER_MINUTE } from '@shiro/core'
import { WRITE_VIEWS } from '../../composables/useWriteView'
import HindiKeys from '../write/HindiKeys.vue'
import ReadAloudVoices from './ReadAloudVoices.vue'
import { useRoute, useRouter } from 'vue-router'
import { SPEECH_RATES, useUiStore, type EditorPrefs } from '../../stores/ui'
import { useAiStore } from '../../stores/ai'
import { useWorkspaceStore } from '../../stores/workspace'
import { useDictionariesStore } from '../../stores/dictionaries'
import { kbOf, percentOf, type DictionaryKind } from '../../dictionaries/store'

// Settings › Editor: how Write shows the manuscript (one scene, its chapter or the whole book as
// one text), and how it looks, types, reads aloud and takes dictation, on this device.
const { t, n } = useI18n()
/** Dictionaries for spelling and synonyms: downloaded here or from Write, kept on this device. */
const dictionaries = useDictionariesStore()
const percent = (p: { done: number; total: number }) => n(percentOf(p))
/** The two kinds, each under its own heading in Dictionaries. */
const kinds: DictionaryKind[] = ['spelling', 'thesaurus']
const ui = useUiStore()
const backend = useBackend()

type Choice = 'dimBy' | 'typewriterAt' | 'view' | 'outline'
const choices: { key: Choice; values: string[] }[] = [{ key: 'outline', values: ['lines', 'tree'] }]
const focusChoices: { key: Choice; values: string[] }[] = [
  { key: 'dimBy', values: ['paragraph', 'sentence'] },
  { key: 'typewriterAt', values: ['top', 'middle', 'bottom'] },
]
// Reading aids that change how Write behaves; the fonts and spacing are in Appearance.
type Toggle =
  | 'typography'
  | 'dashes'
  | 'spellcheck'
  | 'grammar'
  | 'typewriter'
  | 'dim'
  | 'ruler'
  | 'focusAnywhere'
  | 'pasteTypography'
  | 'tabIndents'
  | 'systemSpellcheck'
  | 'thesaurusMenu'
  | 'continueHint'
  | 'liveCount'
  | 'autocorrect'
// Continue and Shiro's replies are AI: with AI off in the app, their rows are not shown.
const ai = useAiStore()
const typing = computed<Toggle[]>(() => [
  'typography',
  'dashes',
  'pasteTypography',
  'spellcheck',
  'systemSpellcheck',
  'thesaurusMenu',
  'grammar',
  'autocorrect',
  'tabIndents',
  ...(ai.toolsOff ? [] : (['continueHint'] as const)),
])
// Japanese: for a writer who works in it, or whose Shiro is in it.
const workspace = useWorkspaceStore()
const japanese = computed(() => ui.locale === 'ja' || workspace.vault?.project.language === 'ja')
const hindi = computed(() => ui.locale === 'hi' || workspace.vault?.project.language === 'hi')
const focus: Toggle[] = ['typewriter', 'dim', 'focusAnywhere']
const aids: Toggle[] = ['ruler', 'liveCount']

// Read aloud: the voices live in ReadAloudVoices; speed and what is shown while reading here.
const READING = [
  { key: 'words', label: 'readWords' },
  { key: 'follow', label: 'readFollow' },
  { key: 'replies', label: 'readReplies' },
  { key: 'notes', label: 'readNotes' },
] as const
const reading = computed(() => READING.filter((x) => !(ai.toolsOff && x.key === 'replies')))
// Dictation: Whisper in the desktop shell, with a model downloaded here, the phone's own
// recogniser, or Shiro Cloud's (Deepgram) in the web app, which has neither.
const whisper = backend.dictation?.kind === 'whisper' ? backend.dictation : null
const throughCloud = !backend.dictation
/** The Whisper model dictation listens with; the models themselves are in Local models. */
const speechInstalled = ref<{ file: string; size: number }[]>([])
onMounted(async () => {
  if (!whisper) return
  speechInstalled.value = await (whisper.models?.() ?? Promise.resolve([])).catch(() => [])
  if (!ui.dictation.model || !speechInstalled.value.some((m) => m.file === ui.dictation.model))
    ui.setDictation({ model: speechInstalled.value[0]?.file ?? null })
})
const speechModel = computed(() => SPEECH_MODELS.find((m) => m.file === ui.dictation.model) ?? null)
const route = useRoute()
const router = useRouter()
// A note elsewhere ("No French voice on this device") lands on the card that fixes it: ?show=.
const readAloudIsland = ref<HTMLElement | null>(null)
const dictationIsland = ref<HTMLElement | null>(null)
onMounted(async () => {
  const island = { readAloud: readAloudIsland, dictation: dictationIsland }[
    String(route.query.show)
  ]
  if (!island) return
  await nextTick()
  island.value?.scrollIntoView({ block: 'start' })
})
function toModels() {
  void router.push({
    name: route.name!,
    params: { ...route.params, section: 'models' },
    query: { ...route.query, show: 'speech' },
  })
}

function pick(key: Choice, value: string) {
  ui.setEditor({ [key]: value } as Partial<EditorPrefs>)
}
/** The page's look (fonts, size, spacing) lives in Appearance now. */
function toAppearance() {
  void router.push({
    name: route.name!,
    params: { ...route.params, section: 'appearance' },
    query: route.query,
  })
}
</script>

<template>
  <div class="shiro-islands">
    <section class="shiro-island">
      <p class="hint moved">
        {{ t('settings.editor.lookMoved') }}
        <button type="button" class="link" @click="toAppearance">
          {{ t('settings.editor.lookMovedLink') }}
        </button>
      </p>

      <div class="row" data-testid="write-view-setting">
        <div>
          <b>{{ t('settings.editor.view') }}</b>
          <small>{{ t('settings.editor.viewHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.editor.view')">
          <button
            v-for="v in WRITE_VIEWS"
            :key="v"
            type="button"
            role="radio"
            :aria-checked="ui.editor.view === v"
            :class="{ on: ui.editor.view === v }"
            @click="ui.setEditor({ view: v, viewChosen: true })"
          >
            {{ t(`settings.editor.viewValues.${v}`) }}
          </button>
        </div>
      </div>

      <div v-for="c in choices" :key="c.key" class="row">
        <div>
          <b>{{ t(`settings.editor.${c.key}`) }}</b>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t(`settings.editor.${c.key}`)">
          <button
            v-for="v in c.values"
            :key="v"
            type="button"
            role="radio"
            :aria-checked="ui.editor[c.key] === v"
            :class="{ on: ui.editor[c.key] === v }"
            @click="pick(c.key, v)"
          >
            {{ t(`settings.editor.${c.key}Values.${v}`) }}
          </button>
        </div>
      </div>
    </section>
    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.editor.reading') }}</h3>
      <div v-for="k in aids" :key="k" class="row">
        <div>
          <b>{{ t(`settings.editor.${k}`) }}</b>
          <small>{{ t(`settings.editor.${k}Hint`) }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.editor[k]"
          :aria-label="t(`settings.editor.${k}`)"
          @click="ui.setEditor({ [k]: !ui.editor[k] })"
        />
      </div>
    </section>
    <section v-if="hindi" class="shiro-island" data-testid="hindi-settings">
      <h3 class="t-section-title">{{ t('hindi.title') }}</h3>
      <HindiKeys />
    </section>
    <section v-if="japanese" class="shiro-island" data-testid="japanese-settings">
      <h3 class="t-section-title">{{ t('japanese.title') }}</h3>
      <div v-for="k in ['vertical', 'indentJapanese'] as const" :key="k" class="row">
        <div>
          <b>{{ t(`japanese.settings.${k}`) }}</b>
          <small>{{ t(`japanese.settings.${k}Hint`) }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.editor[k]"
          :aria-label="t(`japanese.settings.${k}`)"
          @click="ui.setEditor({ [k]: !ui.editor[k] })"
        />
      </div>
    </section>
    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.editor.typing') }}</h3>
      <div v-for="k in typing" :key="k" class="row">
        <div>
          <b>{{ t(`settings.editor.${k}`) }}</b>
          <small>{{ t(`settings.editor.${k}Hint`) }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.editor[k]"
          :aria-label="t(`settings.editor.${k}`)"
          :disabled="k === 'dashes' && !ui.editor.typography"
          @click="ui.setEditor({ [k]: !ui.editor[k] })"
        />
      </div>

      <label class="row replacements">
        <div>
          <b>{{ t('settings.editor.replacements') }}</b>
          <small>{{ t('settings.editor.replacementsHint') }}</small>
        </div>
        <textarea
          class="shiro-input"
          rows="3"
          :value="ui.editor.replacements"
          :placeholder="t('settings.editor.replacementsExample')"
          spellcheck="false"
          @change="ui.setEditor({ replacements: ($event.target as HTMLTextAreaElement).value })"
        />
      </label>

      <div class="row">
        <div>
          <b>{{ t('settings.editor.local') }}</b>
          <small>{{ t('settings.editor.localHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.editorLocal"
          :aria-label="t('settings.editor.local')"
          @click="ui.editorLocal = !ui.editorLocal"
        />
      </div>
    </section>
    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.editor.dictionaries') }}</h3>
      <section
        v-for="kind in kinds"
        :key="kind"
        class="dictionary-kind"
        :aria-labelledby="`dictionaries-${kind}`"
      >
        <h4 :id="`dictionaries-${kind}`" class="shiro-group-label">
          {{ t(`settings.editor.dictionaryKinds.${kind}`) }}
        </h4>
        <div
          v-for="d in dictionaries.catalogue.filter((x) => x.kind === kind)"
          :key="d.id"
          class="row"
          :data-testid="`dictionary-${d.id}`"
        >
          <div>
            <b>{{ t(`settings.editor.dictionaryNames.${d.id}`) }}</b>
            <small>{{
              t(`settings.editor.${d.kind === 'thesaurus' ? 'thesaurusHint' : 'dictionaryHint'}`, {
                size: n(kbOf(d)),
                license: d.license,
              })
            }}</small>
          </div>
          <button
            v-if="dictionaries.installed?.includes(d.id)"
            type="button"
            class="action"
            @click="dictionaries.remove(d)"
          >
            {{ t('settings.editor.dictionaryRemove') }}
          </button>
          <span
            v-else-if="dictionaries.progress[d.id] && dictionaries.progress[d.id] !== 'error'"
            class="value"
            role="status"
          >
            {{
              t('settings.editor.dictionaryLoading', {
                percent: percent(dictionaries.progress[d.id] as { done: number; total: number }),
              })
            }}
          </span>
          <template v-else>
            <span v-if="dictionaries.progress[d.id] === 'error'" class="value" role="status">{{
              t('settings.editor.dictionaryFailed')
            }}</span>
            <button type="button" class="action" @click="dictionaries.download(d)">
              {{ t('settings.editor.dictionaryDownload', { size: n(kbOf(d)) }) }}
            </button>
          </template>
        </div>
      </section>
    </section>
    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.editor.focus') }}</h3>
      <div v-for="k in focus" :key="k" class="row">
        <div>
          <b>{{ t(`settings.editor.${k}`) }}</b>
          <small>{{ t(`settings.editor.${k}Hint`) }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.editor[k]"
          :aria-label="t(`settings.editor.${k}`)"
          @click="ui.setEditor({ [k]: !ui.editor[k] })"
        />
      </div>

      <div v-for="c in focusChoices" :key="c.key" class="row">
        <div>
          <b>{{ t(`settings.editor.${c.key}`) }}</b>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t(`settings.editor.${c.key}`)">
          <button
            v-for="v in c.values"
            :key="v"
            type="button"
            role="radio"
            :aria-checked="ui.editor[c.key] === v"
            :class="{ on: ui.editor[c.key] === v }"
            @click="pick(c.key, v)"
          >
            {{ t(`settings.editor.${c.key}Values.${v}`) }}
          </button>
        </div>
      </div>
    </section>
    <section ref="readAloudIsland" class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.editor.readAloud') }}</h3>
      <p class="shiro-island-hint">{{ t('settings.editor.readAloudHint') }}</p>
      <ReadAloudVoices />
      <div class="row">
        <div>
          <b>{{ t('settings.editor.speed') }}</b>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.editor.speed')">
          <button
            v-for="r in SPEECH_RATES"
            :key="r"
            type="button"
            role="radio"
            :aria-checked="ui.speech.rate === r"
            :class="{ on: ui.speech.rate === r }"
            @click="ui.setSpeech({ rate: r })"
          >
            {{ t('settings.editor.rate', { rate: n(r) }) }}
          </button>
        </div>
      </div>
      <div v-for="x in reading" :key="x.key" class="row">
        <div>
          <b>{{ t(`settings.editor.${x.label}`) }}</b>
          <small>{{ t(`settings.editor.${x.label}Hint`) }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.speech[x.key]"
          :aria-label="t(`settings.editor.${x.label}`)"
          @click="ui.setSpeech({ [x.key]: !ui.speech[x.key] })"
        />
      </div>
    </section>
    <section ref="dictationIsland" class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.editor.dictation') }}</h3>
      <p class="shiro-island-hint">
        {{
          t(throughCloud ? 'settings.editor.dictationHintCloud' : 'settings.editor.dictationHint')
        }}
      </p>
      <div v-if="whisper" class="row" data-testid="speech-model">
        <div>
          <b>{{ t('settings.editor.speechModelRow') }}</b>
          <small>{{ t('settings.editor.speechModelRowHint') }}</small>
        </div>
        <span class="value model">{{
          speechModel
            ? t(`settings.ai.models.speech.size.${speechModel.id}`)
            : t('settings.editor.speechModelNone')
        }}</span>
        <button type="button" class="action" @click="toModels">
          {{ t('settings.editor.speechModelOpen') }}
        </button>
      </div>
      <div v-if="throughCloud" class="row" data-testid="dictation-cloud">
        <div>
          <b>{{ t('settings.editor.cloudRecogniser') }}</b>
          <small>{{ t('settings.editor.cloudRecogniserHint', { n: CREDITS_PER_MINUTE }) }}</small>
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.editor.spokenCommands') }}</b>
          <small>{{ t('settings.editor.spokenCommandsHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.dictation.commands"
          :aria-label="t('settings.editor.spokenCommands')"
          @click="ui.setDictation({ commands: !ui.dictation.commands })"
        />
      </div>
    </section>
  </div>

  <div class="buttons">
    <button type="button" class="action" @click="ui.resetEditor()">
      {{ t('settings.editor.reset') }}
    </button>
  </div>
</template>

<style scoped>
.dictionary-kind + .dictionary-kind {
  margin-top: 12px;
}
.value {
  min-width: 44px;
  text-align: right;
}
.value.model {
  padding: 6px 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  white-space: nowrap;
}
.switch:disabled {
  opacity: 0.4;
}
.tag {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--lift);
  font: var(--type-ui-body);
  font-weight: 400;
  color: var(--ink-muted);
}
.buttons {
  display: flex;
  justify-content: flex-end;
}
.action:disabled {
  opacity: 0.4;
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.shiro-select {
  max-width: 280px;
}
.hint.moved {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: baseline;
}
</style>
