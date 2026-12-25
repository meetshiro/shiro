<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import { suggestGlossary, translationEstimate } from '@shiro/ai'
import {
  BOOK_LANGUAGES,
  glossary,
  setGlossaryTerm,
  type BookLanguage,
  type GlossaryTerm,
  type LanguageProgress,
} from '@shiro/core'
import { MoreHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAiStore } from '../../stores/ai'
import { useShiroStore } from '../../stores/shiro'
import { useTranslateStore, type TranslationLink } from '../../stores/translate'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import IconButton from '../base/IconButton.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import ModelNote from '../shell/ModelNote.vue'

// Publish › Translations (docs/translations.md): the book's languages, each inside the book and
// following the original paragraph by paragraph, and the glossary they share with the World.
const { t, n } = useI18n()
const ai = useAiStore()
const shiro = useShiroStore()
const tr = useTranslateStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const name = (code: string) => t(`publish.translate.names.${code}`)
const original = computed<BookLanguage>(() => workspace.vault?.project.language ?? 'en')
const langs = computed(() => tr.languages())
const addable = computed(() =>
  BOOK_LANGUAGES.filter((c) => c !== original.value && !langs.value.some((l) => l.code === c)).sort(
    (a, b) => name(a).localeCompare(name(b)),
  ),
)
const adding = ref('')
async function add(code: string) {
  adding.value = ''
  if (code) await tr.add(code as BookLanguage)
}

const progress = ref<Record<string, LanguageProgress | null>>({})
watch(
  () =>
    [
      langs.value.map((l) => l.code).join(),
      workspace.version,
      workspace.worldVersion,
      tr.version,
    ] as const,
  async () => {
    for (const l of langs.value) progress.value[l.code] = await tr.progressOf(l.code)
  },
  { immediate: true },
)

const model = ref<{
  name: string
  estimates: Record<string, Awaited<ReturnType<typeof translationEstimate>>>
} | null>(null)
watch(
  () =>
    [langs.value.map((l) => l.code).join(), workspace.version, tr.running, ai.toolsOff] as const,
  async () => {
    const b = shiro.book()
    const m = b && !ai.toolsOff ? await ai.handle('translate') : null
    if (!b || !m) {
      model.value = null
      return
    }
    const estimates: Record<string, Awaited<ReturnType<typeof translationEstimate>>> = {}
    for (const l of langs.value) estimates[l.code] = await translationEstimate(b, m, l.code)
    model.value = { name: m.name, estimates }
  },
  { immediate: true },
)
/** What a translation would cost, or null when the model runs free on this computer. */
function cost(code: string) {
  const e = model.value?.estimates[code]
  if (!e || !e.costUnit) return null
  return e.costUnit === 'usd'
    ? t('publish.translate.usd', { n: e.cost < 0.01 ? '0.01' : e.cost.toFixed(2) })
    : t('publish.translate.credits', { n: n(Math.max(1, Math.round(e.cost))) })
}

function state(code: string) {
  const p = progress.value[code]
  if (!p || (!p.ok && !p.changed && !p.removed && p.untouched === p.scenes))
    return t('publish.translate.notStarted')
  const parts = [t('publish.translate.upToDate', { ok: n(p.ok), total: n(p.total) })]
  if (p.changed) parts.push(t('publish.translate.changed', { n: n(p.changed) }))
  if (p.missing && p.ok) parts.push(t('publish.translate.toDo', { n: n(p.missing) }))
  if (p.removed) parts.push(t('publish.translate.removedN', { n: n(p.removed) }))
  return parts.join(' · ')
}
const share = (code: string) => {
  const p = progress.value[code]
  return p && p.total ? Math.round((p.ok / p.total) * 100) : 0
}
const started = (code: string) => {
  const p = progress.value[code]
  return !!p && (p.ok > 0 || p.changed > 0)
}
const mine = (code: string) =>
  tr.running?.project === workspace.currentId && tr.running?.lang === code && !tr.running.scene

function openSide(code: string) {
  const first = workspace.vault?.scenes()[0]?.id
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { ...(first ? { scene: first } : {}), tl: code },
  })
}
function openLink(l: TranslationLink) {
  void router.push({ name: 'lens', params: { projectId: l.id, lens: 'write' } })
}

const removing = ref<BookLanguage | null>(null)
const removeOpen = computed({
  get: () => !!removing.value,
  set: (o: boolean) => {
    if (!o) removing.value = null
  },
})

// ---------------------------------------------------------------- glossary
const glossaryTick = ref(0)
const terms = computed<GlossaryTerm[]>(() => {
  void workspace.worldVersion
  void glossaryTick.value
  return glossary(workspace.world)
})
const kindLabel = (k: string) =>
  k === 'word' ? t('publish.translate.word') : t(`world.kind.${k}`, k)
async function setTerm(term: GlossaryTerm, lang: BookLanguage, value: string) {
  const w = workspace.world
  if (!w || (term.values[lang] ?? '') === value.trim()) return
  await setGlossaryTerm(w, term, lang, value)
  glossaryTick.value++
  workspace.touchWorld()
}
const suggesting = ref<BookLanguage | null>(null)
const suggestNote = ref('')
async function suggest(lang: BookLanguage) {
  const b = shiro.book()
  const m = await ai.handle('translate')
  if (!b || !m || suggesting.value) return
  suggesting.value = lang
  suggestNote.value = ''
  try {
    const got = await suggestGlossary(m, b, lang)
    let count = 0
    for (const term of terms.value) {
      const v = got[term.term]
      if (!v || term.values[lang] || v === term.term) continue
      await setGlossaryTerm(workspace.world!, term, lang, v)
      count++
    }
    glossaryTick.value++
    workspace.touchWorld()
    suggestNote.value = count
      ? t('publish.translate.suggested', { n: count })
      : t('publish.translate.nothingToSuggest')
  } catch {
    suggestNote.value = t('publish.translate.failed')
  } finally {
    suggesting.value = null
  }
}
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.translate')" data-testid="translate">
    <p class="lede">{{ t('publish.translate.lede') }}</p>
    <p v-if="ai.toolsOff" class="note top">{{ t('publish.translate.off') }}</p>

    <div class="shiro-islands">
      <section class="shiro-island">
        <div v-for="l in langs" :key="l.code" class="lang" :data-testid="`language-${l.code}`">
          <div class="row">
            <span class="code" aria-hidden="true">{{ l.code.toUpperCase() }}</span>
            <div class="what">
              <b>{{ name(l.code) }}</b>
              <small>{{ state(l.code) }}</small>
              <small v-if="progress[l.code]?.ai || progress[l.code]?.edited">
                {{
                  t('publish.translate.aiLine', {
                    ai: n(progress[l.code]!.ai),
                    edited: n(progress[l.code]!.edited),
                  })
                }}
              </small>
            </div>
            <span class="meter" aria-hidden="true"
              ><i :style="{ width: `${share(l.code)}%` }"
            /></span>
            <template v-if="!ai.toolsOff">
              <button v-if="mine(l.code)" type="button" class="shiro-button" @click="tr.stop()">
                {{ t('publish.translate.stop') }}
              </button>
              <AiButton
                v-else
                small
                :disabled="!!tr.running || !model || !model.estimates[l.code]?.scenes"
                :data-testid="`translate-${l.code}`"
                @click="tr.start(l.code)"
              >
                {{
                  model && !model.estimates[l.code]?.scenes
                    ? t('publish.translate.done')
                    : started(l.code)
                      ? t('publish.translate.update')
                      : t('publish.translate.translate')
                }}
              </AiButton>
            </template>
            <button type="button" class="shiro-button" @click="openSide(l.code)">
              {{ t('publish.translate.open') }}
            </button>
            <DropdownMenuRoot>
              <DropdownMenuTrigger as-child>
                <IconButton :label="t('publish.translate.more', { language: name(l.code) })">
                  <MoreHorizontal :size="16" :stroke-width="1.8" />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                  <DropdownMenuItem class="shiro-menu-item danger" @select="removing = l.code">
                    {{ t('publish.translate.remove', { language: name(l.code) }) }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </div>
          <p v-if="mine(l.code)" class="note" role="status" data-testid="translate-progress">
            {{
              tr.progress?.scene
                ? t('publish.translate.working', {
                    done: tr.progress.done,
                    total: tr.progress.total,
                  })
                : t('publish.translate.titles')
            }}
          </p>
          <p v-else-if="!ai.toolsOff && model?.estimates[l.code]?.words" class="note est">
            {{
              t(
                cost(l.code) === null
                  ? 'publish.translate.estimateFree'
                  : 'publish.translate.estimate',
                {
                  words: n(model.estimates[l.code]!.words),
                  scenes: n(model.estimates[l.code]!.scenes),
                  model: model.name,
                  cost: cost(l.code) ?? '',
                },
              )
            }}
          </p>
        </div>

        <div class="row">
          <span class="code" aria-hidden="true">+</span>
          <div class="what">
            <b>{{ t('publish.translate.add') }}</b>
            <small>{{ t('publish.translate.addHint') }}</small>
          </div>
          <ShiroSelect
            :model-value="adding"
            class="add-select"
            :aria-label="t('publish.translate.add')"
            data-testid="add-language"
            @update:model-value="add($event as unknown as string)"
          >
            <option value="" disabled>{{ t('publish.translate.choose') }}</option>
            <option v-for="c in addable" :key="c" :value="c">{{ name(c) }}</option>
          </ShiroSelect>
        </div>

        <p v-if="tr.error === 'failed'" class="note err" role="alert">
          {{ t('publish.translate.failed') }}
        </p>
        <ModelNote
          v-else-if="!ai.toolsOff && langs.length && (tr.error === 'no-model' || !model)"
        />
        <p class="note">{{ t('publish.translate.hint') }}</p>
      </section>

      <section v-if="langs.length" class="shiro-island" data-testid="glossary">
        <h3 class="t-section-title">{{ t('publish.translate.glossary') }}</h3>
        <p class="note first">{{ t('publish.translate.glossaryHint') }}</p>
        <p v-if="!terms.length" class="note">{{ t('publish.translate.glossaryEmpty') }}</p>
        <div v-else class="table-wrap">
          <table class="gloss">
            <thead>
              <tr>
                <th>{{ t('publish.translate.term') }}</th>
                <th>{{ t('publish.translate.from') }}</th>
                <th v-for="l in langs" :key="l.code">{{ name(l.code) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="term in terms" :key="`${term.entry}:${term.word ?? ''}`">
                <td class="term">{{ term.term }}</td>
                <td class="from">{{ kindLabel(term.kind) }}</td>
                <td v-for="l in langs" :key="l.code">
                  <input
                    :value="term.values[l.code] ?? ''"
                    :placeholder="t('publish.translate.keep')"
                    :aria-label="`${term.term}, ${name(l.code)}`"
                    @change="setTerm(term, l.code, ($event.target as HTMLInputElement).value)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="terms.length && !ai.toolsOff" class="suggest">
          <button
            v-for="l in langs"
            :key="l.code"
            type="button"
            class="shiro-button"
            :disabled="!!suggesting || !model"
            @click="suggest(l.code)"
          >
            {{
              suggesting === l.code
                ? t('publish.translate.suggesting')
                : t('publish.translate.suggest', { language: name(l.code) })
            }}
          </button>
          <span v-if="suggestNote" class="note inline" role="status">{{ suggestNote }}</span>
        </div>
      </section>

      <section v-if="tr.links().length" class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.translate.older') }}</h3>
        <div v-for="l in tr.links()" :key="l.id" class="row">
          <div class="what">
            <b>{{ l.title }}</b>
            <small>{{ name(l.to) }}</small>
          </div>
          <button type="button" class="shiro-button" @click="openLink(l)">
            {{ t('publish.translate.olderOpen') }}
          </button>
        </div>
      </section>
    </div>

    <ConfirmDialog
      v-model:open="removeOpen"
      :title="t('publish.translate.removeTitle', { language: removing ? name(removing) : '' })"
      :message="t('publish.translate.removeBody')"
      :action="t('publish.translate.remove', { language: removing ? name(removing) : '' })"
      @confirm="removing && tr.remove(removing)"
    />
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.lang + .lang,
.lang + .row {
  margin-top: 4px;
}
.code {
  flex: none;
  width: 34px;
  height: 24px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
.meter {
  flex: none;
  width: 96px;
  height: 4px;
  border-radius: 2px;
  background: var(--line);
  overflow: hidden;
}
.meter i {
  display: block;
  height: 100%;
  background: var(--success, var(--ai));
}
.add-select {
  width: 170px;
}
.note {
  margin: 4px 0 0 54px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note.top {
  margin: -12px 0 20px;
}
.note.first {
  margin: 4px 0 10px;
}
.note.inline {
  margin: 0;
}
.note.err {
  color: var(--danger);
}
.shiro-island > .note:last-child {
  margin-bottom: 8px;
}
.table-wrap {
  overflow-x: auto;
}
.gloss {
  width: 100%;
  border-collapse: collapse;
  font: var(--type-ui-body);
}
.gloss th {
  text-align: left;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  padding: 6px 8px 6px 0;
  border-bottom: 1px solid var(--line);
}
.gloss td {
  padding: 4px 8px 4px 0;
  border-bottom: 1px solid var(--line);
}
.gloss tr:last-child td {
  border-bottom: 0;
}
.gloss .from {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.gloss input {
  width: 100%;
  min-width: 120px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
}
.gloss input:hover,
.gloss input:focus {
  border-color: var(--field-edge);
  background: var(--lift);
}
.gloss input::placeholder {
  color: var(--ink-faint, var(--ink-muted));
}
.suggest {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 12px 0 6px;
}
</style>
