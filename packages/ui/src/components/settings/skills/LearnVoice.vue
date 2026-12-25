<script setup lang="ts">
import { langOf } from '@shiro/core'
import DialogHeron from '../../base/DialogHeron.vue'
import ShiroSelect from '../../base/ShiroSelect.vue'
import {
  learnVoice,
  MIN_SAMPLE_WORDS,
  outline,
  povCharacters,
  readProvenance,
  SAMPLE_WORDS,
  voiceIsFor,
  voiceSample,
  countWords,
} from '@shiro/ai'
import { planWord, type ImportNode } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../../stores/ai'
import { useShiroStore } from '../../../stores/shiro'
import type { SkillDraft } from '../../../stores/skills'
import { useWorkspaceStore } from '../../../stores/workspace'
import ModelNote from '../../shell/ModelNote.vue'

// Learn your voice (AI spec section 5.6): pick whose voice (the book's, or a POV character's),
// the scenes to learn from and any text to add. Shiro measures the text, leaves out what it wrote
// itself, and drafts a voice skill that opens in the skill editor. Nothing is saved here.
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ learned: [draft: SkillDraft] }>()

const { t, n } = useI18n()
const ai = useAiStore()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()

const who = ref('')
const picked = ref<Set<string>>(new Set())
const pasted = ref('')
const files = ref<string[]>([])
const leaveOutAi = ref(true)
const state = ref<'idle' | 'busy' | 'failed' | 'no-model' | 'empty'>('idle')
const file = ref<HTMLInputElement>()

const book = computed(() => {
  void workspace.version
  return shiro.book()
})
const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() =>
  langOf(book.value?.vault.project.language),
)
// Scenes hidden from Shiro are never read to learn a voice.
const rows = computed(() =>
  book.value ? outline(book.value).filter((r) => r.words > 0 && !r.hidden) : [],
)
const povs = computed(() => (book.value ? povCharacters(book.value) : []))
/** World characters who tell no scene yet: a voice can be learned from pasted text. */
const others = computed(() => {
  const told = new Set(povs.value.map((p) => p.name.toLowerCase()))
  return (book.value?.world?.list('character') ?? [])
    .map((e) => e.name)
    .filter((name) => !told.has(name.toLowerCase()))
})

/** The scenes a voice is for: the POV character's, or every scene for the book's voice. */
function scenesFor(name: string): string[] {
  const b = book.value
  if (!b) return []
  if (!name) return rows.value.map((r) => r.id)
  return rows.value
    .filter((r) => r.pov && voiceIsFor({ pov: [name] }, r.pov, b.world))
    .map((r) => r.id)
}

watch(open, (o) => {
  if (!o) return
  who.value = ''
  pasted.value = ''
  files.value = []
  leaveOutAi.value = true
  state.value = 'idle'
  picked.value = new Set(scenesFor(''))
})
watch(who, (w) => (picked.value = new Set(scenesFor(w))))

function toggle(id: string) {
  const next = new Set(picked.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  picked.value = next
}

const shown = computed(() => {
  const mine = new Set(scenesFor(who.value))
  // The voice's own scenes first, then the rest for the writer to add.
  return [...rows.value.filter((r) => mine.has(r.id)), ...rows.value.filter((r) => !mine.has(r.id))]
})
const words = computed(
  () =>
    rows.value.filter((r) => picked.value.has(r.id)).reduce((a, r) => a + r.words, 0) +
    countWords(pasted.value),
)

/** The bodies of every scene in a Word file, in order. */
function bodies(nodes: ImportNode[]): string[] {
  return nodes.flatMap((x) => [
    ...(x.body && x.kind === 'scene' ? [x.body] : []),
    ...bodies(x.children),
  ])
}

async function pickedFiles(ev: Event) {
  const input = ev.target as HTMLInputElement
  const list = [...(input.files ?? [])]
  input.value = ''
  for (const f of list) {
    const text = /\.docx$/i.test(f.name)
      ? bodies((await planWord(f.name, new Uint8Array(await f.arrayBuffer()))).manuscript).join(
          '\n\n',
        )
      : await f.text()
    if (!text.trim()) continue
    pasted.value = pasted.value.trim() ? `${pasted.value.trim()}\n\n${text.trim()}` : text.trim()
    files.value = [...files.value, f.name]
  }
}

async function learn() {
  const b = book.value
  if (!b || state.value === 'busy') return
  const m = await ai.handle('learn-voice')
  if (!m) {
    state.value = 'no-model'
    return
  }
  const provenance = leaveOutAi.value ? await readProvenance(b.vault).catch(() => []) : []
  const sample = voiceSample(
    b,
    rows.value.filter((r) => picked.value.has(r.id)).map((r) => r.id),
    { text: pasted.value, provenance },
  )
  if (sample.words < 40) {
    state.value = 'empty'
    return
  }
  state.value = 'busy'
  const name = who.value
  const entry = name ? b.world?.find(name) : undefined
  const notes = typeof entry?.data.voice === 'string' ? entry.data.voice : ''
  const r = await learnVoice({
    model: m,
    sample: sample.text,
    lang: lang.value,
    ...(name ? { pov: { name: entry?.name ?? name, ...(notes ? { notes } : {}) } } : {}),
  }).catch(() => null)
  if (!r) {
    state.value = 'failed'
    return
  }
  state.value = 'idle'
  open.value = false
  emit('learned', r.skill)
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog voice-dialog" data-testid="learn-voice">
        <!-- While Shiro reads the scenes, the heron stands still and listens. -->
        <DialogHeron v-if="state === 'busy'" name="heron-waiting" place="corner" />
        <DialogTitle class="shiro-dialog-title">{{ t('settings.skills.learn.title') }}</DialogTitle>
        <DialogDescription class="note">{{ t('settings.skills.learn.intro') }}</DialogDescription>
        <p v-if="!book" class="note">{{ t('settings.skills.learn.noProject') }}</p>
        <form v-else @submit.prevent="learn">
          <label class="shiro-field">
            {{ t('settings.skills.learn.who') }}
            <ShiroSelect v-model="who" name="who">
              <option value="">{{ t('settings.skills.learn.book') }}</option>
              <option v-for="p in povs" :key="p.name" :value="p.name">
                {{ t('settings.skills.learn.pov', { name: p.name, n: p.scenes.length }) }}
              </option>
              <option v-for="c in others" :key="c" :value="c">{{ c }}</option>
            </ShiroSelect>
            <small>{{
              who
                ? t('settings.skills.learn.povHint', { name: who })
                : t('settings.skills.learn.bookHint')
            }}</small>
          </label>

          <fieldset class="shiro-field scenes">
            <legend class="split shiro-group-label">
              {{ t('settings.skills.learn.scenes') }}
              <span class="count t-mono" data-testid="learn-words">{{
                t('settings.skills.learn.words', { n: n(words) })
              }}</span>
            </legend>
            <div class="list">
              <label v-for="r in shown" :key="r.id" class="check">
                <input type="checkbox" :checked="picked.has(r.id)" @change="toggle(r.id)" />
                <span class="title">{{ r.title }}</span>
                <small>{{ [r.chapter, r.pov].filter(Boolean).join(' · ') }}</small>
                <small class="t-mono">{{ n(r.words) }}</small>
              </label>
              <p v-if="!shown.length" class="none">{{ t('settings.skills.learn.noScenes') }}</p>
            </div>
            <small>{{ t('settings.skills.learn.cap', { n: n(SAMPLE_WORDS) }) }}</small>
          </fieldset>

          <label class="shiro-field">
            <span class="split"
              >{{ t('settings.skills.learn.paste') }}
              <button type="button" class="link" @click="file?.click()">
                {{ t('settings.skills.learn.upload') }}
              </button></span
            >
            <textarea v-model="pasted" class="shiro-input area" name="pasted" rows="3" />
            <small v-if="files.length">{{
              t('settings.skills.learn.files', { names: files.join(', ') })
            }}</small>
            <input
              ref="file"
              type="file"
              hidden
              multiple
              accept=".txt,.md,.docx,text/plain,text/markdown"
              data-testid="learn-voice-file"
              @change="pickedFiles"
            />
          </label>

          <label class="check own">
            <input v-model="leaveOutAi" type="checkbox" name="leaveOutAi" />
            {{ t('settings.skills.learn.leaveOutAi') }}
          </label>

          <p v-if="words > 0 && words < MIN_SAMPLE_WORDS" class="warn">
            {{ t('settings.skills.learn.thin', { n: n(MIN_SAMPLE_WORDS) }) }}
          </p>
          <p v-if="state === 'failed'" class="error" role="alert">
            {{ t('settings.skills.learn.failed') }}
          </p>
          <p v-else-if="state === 'empty'" class="error" role="alert">
            {{ t('settings.skills.learn.empty') }}
          </p>
          <ModelNote v-else-if="state === 'no-model'" @settings="open = false" />
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="state === 'busy' || !words"
              data-testid="learn-voice-run"
            >
              {{
                state === 'busy'
                  ? t('settings.skills.learn.learning')
                  : t('settings.skills.learn.run')
              }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.voice-dialog {
  width: min(640px, calc(100 * var(--vw) - 32px));
}
.note {
  margin: 0 0 var(--space-4);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.scenes {
  margin: 0 0 var(--space-4);
  padding: 0;
  border: 0;
}
.scenes legend {
  width: 100%;
  margin-bottom: 6px;
  padding: 0;
}
.split {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.count {
  color: var(--ink-faint);
}
.list {
  max-height: 220px;
  overflow-y: auto;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.list .check {
  padding: 6px 10px;
}
.list .check:last-child {
  border-bottom: 0;
}
.list .title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.list small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}
.none {
  margin: 0;
  padding: 10px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.area {
  height: auto;
  padding: 8px 10px;
  resize: vertical;
  font: var(--type-ui-body);
}
.own {
  margin-bottom: var(--space-4);
}
.warn {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--warning);
}
.error {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
