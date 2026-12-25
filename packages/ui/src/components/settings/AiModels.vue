<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  displayName,
  fits,
  LOCAL_MODELS,
  PROVIDERS,
  recommend,
  sameRef,
  type Hardware,
  type LocalModel,
  type ProviderId,
} from '@shiro/ai'
import {
  Check,
  ChevronDown,
  Cpu,
  Download,
  Ellipsis,
  FileInput,
  MemoryStick,
  Pause,
  PenLine,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend, type Download as Dl } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ModelMark, { type ModelFamily } from './ModelMark.vue'
import ModelModeMenu from './ModelModeMenu.vue'
import ModelRow, { contextSize } from './ModelRow.vue'
import SpeechModels from './SpeechModels.vue'

// Settings, Local models (board AppSettings): the machine, the catalogue with one-click
// downloads grouped by family (one island each, like Hosted models), the user's own
// models, and the models of other apps running on this computer (Ollama, LM Studio), one island
// per app. Shiro's own server is not listed there: its model is already a row above.
// Rows read as in Hosted models (ModelRow): a switch offers an installed model in the model
// menus, "Write with this" and Remove wait in its ⋯ menu, and the model Shiro writes with wears
// the same tag on both pages.
const { t, locale } = useI18n()
const ai = useAiStore()
const backend = useBackend()
const local = backend.local
const hw = ref<Hardware | null>(null)
const installed = ref<{ file: string; size: number }[]>([])
const downloads = ref<Dl[]>([])
const running = ref<string | null>(null)
const busy = ref<string | null>(null)
const error = ref<string | null>(null)
let timer: ReturnType<typeof setInterval> | undefined
// Download speed per file, smoothed over the polls, for the time left.
const speed = ref(new Map<string, { done: number; at: number; rate: number }>())

async function refresh() {
  if (!local) return
  ;[installed.value, downloads.value, running.value] = await Promise.all([
    local.installed(),
    local.downloads(),
    local.running(),
  ])
  const now = Date.now()
  const next = new Map<string, { done: number; at: number; rate: number }>()
  for (const d of downloads.value) {
    if (d.state !== 'running') continue
    const prev = speed.value.get(d.file)
    if (!prev || d.done < prev.done) {
      next.set(d.file, { done: d.done, at: now, rate: 0 })
      continue
    }
    const seconds = (now - prev.at) / 1000
    const rate = seconds > 0 ? (d.done - prev.done) / seconds : 0
    next.set(d.file, {
      done: d.done,
      at: now,
      rate: prev.rate ? prev.rate * 0.8 + rate * 0.2 : rate,
    })
  }
  speed.value = next
}
onMounted(async () => {
  hw.value = (await backend.hardware?.().catch(() => null)) ?? null
  await refresh()
  void ai.discover(['llamacpp', 'ollama', 'lmstudio'])
  timer = setInterval(() => {
    if (downloads.value.some((d) => d.state === 'running' || d.state === 'checking')) void refresh()
  }, 1000)
})
onBeforeUnmount(() => clearInterval(timer))

const rec = computed(() => (hw.value ? recommend(hw.value) : null))
const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1)
const apps = computed(() =>
  (['ollama', 'lmstudio'] as const)
    .map((id) => ({ id, name: PROVIDERS[id].name, list: ai.found[id] ?? [] }))
    .filter((a) => a.list.length > 0),
)
function useApp(provider: 'ollama' | 'lmstudio', modelId: string, name: string) {
  ai.setMain({ route: 'local', provider, modelId })
  say(provider, t('settings.ai.models.nowWrites', { name }))
}

function fileOf(m: LocalModel) {
  return m.files[0]!
}
const progressLabel = {
  running: 'settings.ai.models.downloading',
  checking: 'settings.ai.models.checking',
  paused: 'settings.ai.models.paused',
  error: 'settings.ai.models.failed',
} as const
function dl(m: LocalModel) {
  return downloads.value.find((d) => d.file === fileOf(m).file)
}
/** The server's size once the response starts, the catalogue's until then. */
function totalOf(m: LocalModel) {
  return dl(m)?.total || fileOf(m).size
}
function timeLeft(m: LocalModel) {
  const d = dl(m)
  const rate = d && speed.value.get(d.file)?.rate
  if (!d || d.state !== 'running' || !rate) return null
  const minutes = (totalOf(m) - d.done) / rate / 60
  if (minutes < 1) return t('settings.ai.models.leftSoon')
  if (minutes < 90) {
    const n = Math.round(minutes)
    return t('settings.ai.models.leftMinutes', { n }, n)
  }
  const n = Math.round(minutes / 60)
  return t('settings.ai.models.leftHours', { n }, n)
}
function has(m: LocalModel) {
  return installed.value.some((f) => f.file === fileOf(m).file)
}
async function act(file: string, fn: () => Promise<void>) {
  busy.value = file
  error.value = null
  try {
    await fn()
    await refresh()
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
  } finally {
    busy.value = null
  }
}
function download(m: LocalModel) {
  const f = fileOf(m)
  return act(f.file, () =>
    local!.download(
      `https://huggingface.co/${m.repo}/resolve/main/${f.file}`,
      f.file,
      f.sha256 || undefined,
    ),
  )
}
/** Starts the server with this model and makes it the one Shiro writes with. */
function use(file: string, context = 32768, where = 'own') {
  return act(file, async () => {
    await local!.start(file, context)
    await ai.discover(['llamacpp'])
    ai.setMain({ route: 'local', provider: 'llamacpp', modelId: file })
    say(where, t('settings.ai.models.nowWrites', { name: displayName('llamacpp', file) }))
  })
}

// ---------------------------------------------------------------- rows

const refOf = (provider: ProviderId, modelId: string) => ({
  route: PROVIDERS[provider].route,
  provider,
  modelId,
})
function writesWith(provider: ProviderId, modelId: string) {
  return sameRef(ai.main, refOf(provider, modelId))
}
// What moved, said once under the island it happened in: "Shiro now writes with Gemma 4 E4B."
const notice = ref<{ where: string; text: string } | null>(null)
function say(where: string, text: string | null) {
  notice.value = text ? { where, text } : null
}
/** Switches a model in or out of the model menus; Shiro stops writing with one switched out. */
function offer(where: string, provider: ProviderId, modelId: string, on: boolean) {
  ai.setLocalShown(provider, modelId, on)
  const moved = on ? null : ai.moveMainOff(refOf(provider, modelId))
  say(where, moved && t('settings.ai.models.nowWrites', { name: moved }))
}
function facts(m: LocalModel) {
  const c = contextSize(m.context)
  return [
    (m.note as Partial<Record<string, string>>)[lang.value] ?? m.note.en,
    'm' in c ? t('settings.ai.models.contextM', c) : t('settings.ai.models.context', c),
    t('settings.ai.models.size', { gb: gb(fileOf(m).size) }),
  ].join(' · ')
}
function percent(m: LocalModel) {
  return Math.floor(((dl(m)?.done ?? 0) / totalOf(m)) * 100)
}
function progressText(m: LocalModel) {
  const d = dl(m)!
  if (d.state === 'error') return t(progressLabel.error)
  return [
    t(progressLabel[d.state]),
    t('settings.ai.models.progress', { done: gb(d.done), total: gb(totalOf(m)) }),
    timeLeft(m),
  ]
    .filter(Boolean)
    .join(' · ')
}
/** "1 installed · 2.6 GB" on a family's header, like the key on a provider's. */
function installedOf(list: LocalModel[]) {
  const have = list.filter(has)
  const bytes = have.reduce((sum, m) => sum + fileOf(m).size, 0)
  return have.length
    ? t('settings.ai.models.installedCount', { n: have.length, gb: gb(bytes) }, have.length)
    : ''
}

// Removing asks first: a model is gigabytes to download again.
const removing = ref<{ file: string; name: string; size: number; own: boolean } | null>(null)
const removeOpen = computed({
  get: () => !!removing.value,
  set: (v) => {
    if (!v) removing.value = null
  },
})
function confirmRemove() {
  const r = removing.value
  removing.value = null
  if (r) void act(r.file, () => local!.remove(r.file))
}

// Add from Hugging Face: "org/repo" or a link; the Q4_K_M file when there is one. The field
// opens from the Add a model menu.
const hf = ref('')
const hfOpen = ref(false)
const hfInput = ref<HTMLInputElement | null>(null)
async function openHf() {
  hfOpen.value = true
  await nextTick()
  hfInput.value?.focus()
}
function closeHf() {
  hfOpen.value = false
  hf.value = ''
}
async function addHf() {
  const m = /(?:huggingface\.co\/)?([\w.-]+\/[\w.-]+)/.exec(hf.value.trim())
  if (!m || !local) return
  const repo = m[1]!
  await act(repo, async () => {
    const f = backend.fetch ?? fetch
    const res = await f(`https://huggingface.co/api/models/${repo}/tree/main`)
    if (!res.ok) throw new Error(`${res.status}`)
    const files = ((await res.json()) as { path: string }[])
      .map((x) => x.path)
      .filter((p) => p.endsWith('.gguf'))
    const pick = files.find((p) => /q4_k_m/i.test(p)) ?? files[0]
    if (!pick) throw new Error('No GGUF file')
    await local.download(`https://huggingface.co/${repo}/resolve/main/${pick}`, pick)
    closeHf()
  })
}
async function addFile() {
  if (!local) return
  await act('file', async () => {
    await local.addFile()
  })
}
const catalogueFiles = new Set(LOCAL_MODELS.map((m) => fileOf(m).file))
const extra = computed(() => installed.value.filter((f) => !catalogueFiles.has(f.file)))
const lang = computed(() => langOf(locale.value))

/** The maker's family from a catalogue family ("gemma-4") or a file name. */
function familyOf(name: string): ModelFamily {
  if (/gemma/i.test(name)) return 'gemma'
  if (/qwen/i.test(name)) return 'qwen'
  if (/mistral|ministral|mixtral|magistral/i.test(name)) return 'mistral'
  if (/llama/i.test(name)) return 'llama'
  if (/deepseek/i.test(name)) return 'deepseek'
  return 'other'
}
// One island per family in catalogue order, smallest model first; models that find
// passages get their own island whatever their family.
const groups = computed(() => {
  const out: { id: ModelFamily | 'embeddings'; list: LocalModel[] }[] = []
  for (const m of LOCAL_MODELS) {
    const id = m.tier === 'embeddings' ? 'embeddings' : familyOf(m.family)
    const g = out.find((x) => x.id === id) ?? out[out.push({ id, list: [] }) - 1]!
    g.list.push(m)
  }
  for (const g of out) g.list.sort((a, b) => fileOf(a).size - fileOf(b).size)
  // Passage search goes last, after the writing models.
  return out.sort((a, b) => Number(a.id === 'embeddings') - Number(b.id === 'embeddings'))
})
</script>

<template>
  <p class="intro">{{ t('settings.ai.models.intro') }}</p>
  <p v-if="!local" class="note">{{ t('settings.ai.models.web') }}</p>

  <div class="shiro-islands">
    <section v-if="hw" class="shiro-island">
      <div class="machine">
        <Cpu :size="16" :stroke-width="1.8" aria-hidden="true" />
        <div class="what">
          <b>{{
            t('settings.ai.models.machine', { chip: hw.gpu ?? hw.machine, gb: hw.memory })
          }}</b>
          <small v-if="rec">{{
            rec.write.id === rec.quick.id
              ? t('settings.ai.models.recommendOne', { name: rec.write.name })
              : t('settings.ai.models.recommend', { write: rec.write.name, quick: rec.quick.name })
          }}</small>
        </div>
      </div>
    </section>
    <template v-if="local">
      <section v-for="g in groups" :key="g.id" class="shiro-island" :data-family="g.id">
        <div class="source">
          <ModelMark :family="g.id === 'embeddings' ? 'other' : g.id" />
          <div class="what">
            <b role="heading" aria-level="3">{{ t(`settings.ai.models.families.${g.id}`) }}</b>
            <small>{{ t('settings.ai.models.onDevice') }}</small>
          </div>
          <span v-if="installedOf(g.list)" class="chip">{{ installedOf(g.list) }}</span>
        </div>
        <ModelRow
          v-for="m in g.list"
          :key="m.id"
          :data-model="m.id"
          :name="m.name"
          :current="
            writesWith('llamacpp', fileOf(m).file) ? t('settings.ai.models.writesWith') : undefined
          "
          :recommended="!has(m) && (rec?.write.id === m.id || rec?.quick.id === m.id)"
          :dim="!!hw && !fits(m, hw) && !has(m)"
          :off="has(m) && m.tier !== 'embeddings' && !ai.localShown('llamacpp', fileOf(m).file)"
        >
          <template #meta>{{ facts(m) }}</template>
          <template v-if="dl(m)" #below>
            <div
              class="progress"
              :class="{ paused: dl(m)!.state === 'paused', failed: dl(m)!.state === 'error' }"
              role="status"
              :title="dl(m)!.error"
            >
              <span class="bar"><i :style="{ width: `${percent(m)}%` }" /></span>
              <small>{{ progressText(m) }}</small>
            </div>
          </template>
          <template #end>
            <template v-if="dl(m)">
              <button
                v-if="dl(m)!.state === 'running'"
                type="button"
                class="icon"
                :aria-label="t('settings.ai.models.pause')"
                @click="act(fileOf(m).file, () => local!.pause(fileOf(m).file))"
              >
                <Pause :size="14" :stroke-width="1.8" />
              </button>
              <button
                v-else-if="dl(m)!.state === 'paused' || dl(m)!.state === 'error'"
                type="button"
                class="icon"
                :aria-label="t('settings.ai.models.resume')"
                @click="download(m)"
              >
                <Play :size="14" :stroke-width="1.8" />
              </button>
              <button
                type="button"
                class="icon"
                :aria-label="t('settings.ai.models.cancel')"
                @click="act(fileOf(m).file, () => local!.cancel(fileOf(m).file))"
              >
                <X :size="14" :stroke-width="1.8" />
              </button>
            </template>
            <template v-else-if="has(m)">
              <span v-if="m.tier === 'embeddings'" class="ok"
                ><Check :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('settings.ai.models.installed')
                }}</span
              >
              <button
                v-else
                type="button"
                role="switch"
                class="switch"
                :aria-checked="ai.localShown('llamacpp', fileOf(m).file)"
                :aria-label="m.name"
                @click="
                  offer(
                    g.id,
                    'llamacpp',
                    fileOf(m).file,
                    !ai.localShown('llamacpp', fileOf(m).file),
                  )
                "
              />
              <DropdownMenuRoot :modal="false">
                <DropdownMenuTrigger
                  class="icon reveal"
                  :aria-label="t('settings.ai.models.more', { name: m.name })"
                >
                  <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                    <template v-if="m.tier !== 'embeddings'">
                      <DropdownMenuItem
                        class="shiro-menu-item with-icon"
                        :disabled="
                          busy === fileOf(m).file ||
                          writesWith('llamacpp', fileOf(m).file) ||
                          !ai.localShown('llamacpp', fileOf(m).file)
                        "
                        @select="use(fileOf(m).file, m.profile.context, g.id)"
                      >
                        <PenLine :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                          t('settings.ai.models.writeWith')
                        }}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator class="shiro-menu-sep" />
                    </template>
                    <DropdownMenuItem
                      class="shiro-menu-item with-icon danger"
                      :disabled="busy === fileOf(m).file"
                      @select="
                        removing = {
                          file: fileOf(m).file,
                          name: m.name,
                          size: fileOf(m).size,
                          own: false,
                        }
                      "
                    >
                      <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                        t('settings.ai.models.remove')
                      }}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
            </template>
            <span
              v-else-if="hw && !fits(m, hw)"
              class="need"
              :title="t('settings.ai.models.memoryHere', { gb: hw.memory })"
              ><MemoryStick :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('settings.ai.models.needs', { gb: m.ram })
              }}</span
            >
            <button
              v-else
              type="button"
              class="action"
              :disabled="busy === fileOf(m).file"
              @click="download(m)"
            >
              <Download :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('settings.ai.models.download')
              }}
            </button>
          </template>
        </ModelRow>
        <p v-if="notice?.where === g.id" class="notice" role="status">{{ notice.text }}</p>
      </section>
      <SpeechModels />
      <section class="shiro-island" data-family="own">
        <div class="island-head">
          <h3 class="t-section-title">{{ t('settings.ai.models.families.own') }}</h3>
          <DropdownMenuRoot :modal="false">
            <DropdownMenuTrigger class="action" data-testid="add-model">
              <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('settings.ai.models.add')
              }}<ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                <DropdownMenuItem class="shiro-menu-item with-icon" @select="openHf">
                  <Download :size="16" :stroke-width="1.8" aria-hidden="true" />
                  {{ t('settings.ai.models.fromHf') }}
                </DropdownMenuItem>
                <DropdownMenuItem class="shiro-menu-item with-icon" @select="addFile">
                  <FileInput :size="16" :stroke-width="1.8" aria-hidden="true" />
                  {{ t('settings.ai.models.fromFile') }}
                  <span class="shiro-menu-hint">.gguf</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </div>
        <p v-if="!extra.length && !hfOpen" class="empty">{{ t('settings.ai.models.ownEmpty') }}</p>
        <ModelRow
          v-for="f in extra"
          :key="f.file"
          :data-model="f.file"
          :name="f.file.replace(/\.gguf$/i, '')"
          :current="writesWith('llamacpp', f.file) ? t('settings.ai.models.writesWith') : undefined"
          :off="!ai.localShown('llamacpp', f.file)"
        >
          <template #lead><ModelMark :family="familyOf(f.file)" /></template>
          <template #meta>{{ t('settings.ai.models.size', { gb: gb(f.size) }) }}</template>
          <template #end>
            <button
              type="button"
              role="switch"
              class="switch"
              :aria-checked="ai.localShown('llamacpp', f.file)"
              :aria-label="f.file.replace(/\.gguf$/i, '')"
              @click="offer('own', 'llamacpp', f.file, !ai.localShown('llamacpp', f.file))"
            />
            <DropdownMenuRoot :modal="false">
              <DropdownMenuTrigger
                class="icon reveal"
                :aria-label="t('settings.ai.models.more', { name: f.file.replace(/\.gguf$/i, '') })"
              >
                <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                  <DropdownMenuItem
                    class="shiro-menu-item with-icon"
                    :disabled="
                      busy === f.file ||
                      writesWith('llamacpp', f.file) ||
                      !ai.localShown('llamacpp', f.file)
                    "
                    @select="use(f.file)"
                  >
                    <PenLine :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                      t('settings.ai.models.writeWith')
                    }}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator class="shiro-menu-sep" />
                  <DropdownMenuItem
                    class="shiro-menu-item with-icon danger"
                    :disabled="busy === f.file"
                    @select="
                      removing = {
                        file: f.file,
                        name: f.file.replace(/\.gguf$/i, ''),
                        size: f.size,
                        own: true,
                      }
                    "
                  >
                    <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                      t('settings.ai.models.remove')
                    }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </template>
        </ModelRow>
        <p v-if="notice?.where === 'own'" class="notice" role="status">{{ notice.text }}</p>
        <form v-if="hfOpen" class="add" @submit.prevent="addHf" @keydown.esc="closeHf">
          <Download :size="16" :stroke-width="1.8" aria-hidden="true" />
          <input
            ref="hfInput"
            v-model="hf"
            :placeholder="t('settings.ai.models.hfPlaceholder')"
            :aria-label="t('settings.ai.models.fromHf')"
          />
          <button type="submit" class="action" :disabled="!hf.trim() || busy === hf.trim()">
            {{ t('settings.ai.models.download') }}
          </button>
          <button
            type="button"
            class="icon"
            :aria-label="t('settings.ai.models.cancel')"
            @click="closeHf"
          >
            <X :size="14" :stroke-width="1.8" />
          </button>
        </form>
      </section>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <section v-for="app in apps" :key="app.id" class="shiro-island" :data-family="app.id">
      <h3 class="t-section-title">{{ t('settings.ai.models.fromApp', { name: app.name }) }}</h3>
      <p class="shiro-island-hint">{{ t('settings.ai.models.appHint', { name: app.name }) }}</p>
      <ModelRow
        v-for="m in app.list"
        :key="m.id"
        :data-model="m.id"
        :name="m.name"
        :current="writesWith(app.id, m.id) ? t('settings.ai.models.writesWith') : undefined"
        :off="!ai.localShown(app.id, m.id)"
      >
        <template #lead><ModelMark :family="familyOf(m.id)" /></template>
        <template #end>
          <!-- Not tested on its own: each test loads the model in the app. -->
          <ModelModeMenu :provider="app.id" :model-id="m.id" :name="m.name" />
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="ai.localShown(app.id, m.id)"
            :aria-label="m.name"
            @click="offer(app.id, app.id, m.id, !ai.localShown(app.id, m.id))"
          />
          <DropdownMenuRoot :modal="false">
            <DropdownMenuTrigger
              class="icon reveal"
              :aria-label="t('settings.ai.models.more', { name: m.name })"
            >
              <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                <DropdownMenuItem
                  class="shiro-menu-item with-icon"
                  :disabled="writesWith(app.id, m.id) || !ai.localShown(app.id, m.id)"
                  @select="useApp(app.id, m.id, m.name)"
                >
                  <PenLine :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                    t('settings.ai.models.writeWith')
                  }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </template>
      </ModelRow>
      <p v-if="notice?.where === app.id" class="notice" role="status">{{ notice.text }}</p>
    </section>
    <p v-if="!apps.length" class="apps-none" data-family="servers">
      {{ t('settings.ai.models.appsNone') }}
      <button
        type="button"
        class="link"
        :disabled="ai.checking"
        @click="ai.discover(['llamacpp', 'ollama', 'lmstudio'])"
      >
        {{ t('settings.ai.models.check') }}
      </button>
    </p>
  </div>

  <ConfirmDialog
    v-model:open="removeOpen"
    :title="removing ? t('settings.ai.models.removeTitle', { name: removing.name }) : ''"
    :message="
      removing
        ? t(removing.own ? 'settings.ai.models.removeOwn' : 'settings.ai.models.removeHint', {
            gb: gb(removing.size),
          })
        : ''
    "
    :action="t('settings.ai.models.remove')"
    danger
    @confirm="confirmRemove"
  />
</template>

<style scoped>
.intro,
.note {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.note {
  font: var(--type-ui-meta);
}
/* The machine, and each family's header, read like a provider in Hosted models. */
.machine,
.source {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  color: var(--ink-muted);
}
.source {
  padding: 0 0 6px;
}
.what {
  flex: 1;
  min-width: 0;
}
.what b {
  display: block;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.what small {
  display: block;
  font: var(--type-ui-meta);
}
.chip {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-mono-count);
  white-space: nowrap;
}
.action:disabled {
  color: var(--ink-faint);
}
.notice {
  margin: 2px 0 4px 28px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.add {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  color: var(--ink-muted);
}
.add input {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.add .icon {
  display: inline-flex;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
}
.add .icon:hover {
  background: var(--hover);
}
.island-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 4px;
}
.island-head .t-section-title {
  margin: 0;
}
.empty {
  margin: 0;
  padding: 10px 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.apps-none {
  margin: 0;
  padding: 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.error {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
