<script setup lang="ts">
import { ATTACH_ACCEPT } from '@shiro/ai'
import { useProjectRole } from '../../composables/useProjectRole'
import { droppedFiles } from '../../drop/scan'
import { useStartStore } from '../../stores/start'
import { activePass, localDay, ownWords, passProgress, PLANS } from '@shiro/core'
import { ArrowRight, History, Sunrise, Upload, X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import { useUiStore } from '../../stores/ui'
import { useCreditStop } from '../../composables/useCreditStop'
import { useOpeningStore } from '../../stores/opening'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWriterStore } from '../../stores/writer'
import { chatDate } from './chatDate'

// The new chat's empty state (docs/new-chat, section 3): Resume, then the opening Shiro wrote for
// this open of the project, the basic line when there is none, or the refill state when Shiro
// Cloud has nothing left to answer with. A suggestion only sends its words as the writer's message.
const { t, n, d } = useI18n()
const ai = useAiStore()
const shiro = useShiroStore()
const opening = useOpeningStore()
const workspace = useWorkspaceStore()
const writer = useWriterStore()
const router = useRouter()
const backend = useBackend()

const resume = computed(() => shiro.resumeTarget)
const resumeWhen = computed(() => (resume.value ? chatDate(resume.value.updatedAt, t, d) : ''))

/** A phone has room for three. */
const phone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 699px)').matches
const suggestions = computed(() => (opening.opening?.suggestions ?? []).slice(0, phone() ? 3 : 4))

function send(text: string) {
  opening.hold()
  void shiro.send(text)
}

// ---------------------------------------------------------------- meta line and bar

const weekday = (day: string) => d(new Date(`${day}T12:00:00`), { weekday: 'long' })

/** The day before today with words written, and those words. */
const lastSession = computed(() => {
  const today = localDay()
  const days = Object.keys(workspace.days)
    .filter((x) => x < today)
    .sort()
    .reverse()
  for (const x of days) {
    const w = ownWords(workspace.days[x])
    if (w > 0) return { day: x, words: w }
  }
  return null
})

const pass = computed(() => {
  void workspace.version
  const v = workspace.vault
  const p = v ? activePass(v.project) : null
  return v && p ? { def: p, progress: passProgress(v, p) } : null
})

const scenes = computed(() => {
  void workspace.version
  return workspace.vault?.scenes() ?? []
})

const meta = computed(() => {
  const ph = opening.phase
  if (ph === 'empty') return workspace.vault?.project.title ?? ''
  if (ph === 'revising' && pass.value) {
    const started = pass.value.def.startedAt
    return t('shiro.start.passSince', {
      pass: pass.value.def.name,
      day: started ? weekday(localDay(new Date(started))) : '',
    })
  }
  if (ph === 'outlining') {
    const written = scenes.value.filter((s) => s.words > 0).length
    return t('shiro.start.outlined', { n: n(scenes.value.length), m: n(written) })
  }
  const parts: string[] = []
  // The writer's run, in their unit: from two days in a row, or two weeks.
  const run = writer.run.n
  if (run > 1)
    parts.push(
      writer.run.mode === 'weekly'
        ? t('shiro.start.weeks', { n: run }, run)
        : t('shiro.start.streak', { n: run }, run),
    )
  if (lastSession.value)
    parts.push(
      t('shiro.start.lastSession', {
        day: weekday(lastSession.value.day),
        n: n(lastSession.value.words),
      }),
    )
  return parts.join(' · ')
})

/** How far the book is, as the phase measures it; null hides the bar. */
const bar = computed<{ ratio: number; label: string } | null>(() => {
  const ph = opening.phase
  if (ph === 'outlining') {
    const total = scenes.value.length
    const prose = scenes.value.filter((s) => s.words > 0).length
    return total
      ? { ratio: prose / total, label: t('shiro.start.barProse', { n: n(prose), total: n(total) }) }
      : null
  }
  if (ph === 'revising' && pass.value) {
    const p = pass.value.progress
    const done = p.done + p.skip
    return p.total
      ? { ratio: p.ratio, label: t('shiro.start.barPass', { n: n(done), total: n(p.total) }) }
      : null
  }
  if (ph === 'drafting') {
    const target = workspace.vault?.project.goals?.target
    const words = workspace.vault?.words ?? 0
    return typeof target === 'number' && target > 0
      ? {
          ratio: Math.min(1, words / target),
          label: t('shiro.start.barWords', { words: n(words), target: n(target) }),
        }
      : null
  }
  return null
})

// ---------------------------------------------------------------- refill

const renews = computed(() =>
  ai.billing?.renewsAt ? d(new Date(ai.billing.renewsAt), { month: 'long', day: 'numeric' }) : '',
)
const ui = useUiStore()
const credit = useCreditStop()
// The way on from a used month: the plans sheet on the free allowance, a pack on a plan. The iOS
// app sells no pack: the plan above.
function buy() {
  if (ai.freeAi) ui.plans = {}
  else if (backend.store) ui.plans = credit.next.value ? { pick: credit.next.value } : {}
  else void credit.buy.pack('small')
}

// The month's credits are back after running out last period (pick 7A): said once a period, on
// the chat's first page, until the writer hides it or starts using them.
const BACK_KEY = 'shiro.back'
const backHidden = ref<string | null>(readBack())
function readBack() {
  try {
    return localStorage.getItem(BACK_KEY)
  } catch {
    return null
  }
}
const back = computed(() => {
  const b = ai.billing
  if (!b || b.wall !== 'last' || !b.allowance || !(ai.paidAi || ai.freeAi)) return null
  if (b.used > b.allowance * 0.05 || backHidden.value === (b.periodStart ?? '')) return null
  // The credit card says the same once a period ("Your credits are back", `Account.refillSaid`):
  // where it said so, this line would say it a second time.
  const said = backend.cloud?.state.account?.refillSaid ?? ''
  if (b.periodStart && said >= b.periodStart) return null
  return t('credit.back.text', { n: n(b.allowance) })
})
function hideBack() {
  const key = ai.billing?.periodStart ?? ''
  backHidden.value = key
  try {
    localStorage.setItem(BACK_KEY, key)
  } catch {
    // Private mode: hidden for this session only.
  }
}
function ownModel() {
  void router.push({ name: 'settings', params: { section: 'models' } })
}

/**
 * From an idea with the files dropped or chosen (docs/start-with-ai, "Where it starts"): the idea
 * step opens at once and takes them as its own Add files does, saving each and saying why one is
 * refused. A bare click only opens the file picker: a book is never put into its setting up by a
 * click that meant to look. Shown with AI on beyond the chat, to a writer who may change the
 * book's settings (setting up writes them for everyone who shares it).
 */
const startStore = useStartStore()
const role = useProjectRole()
const canStart = computed(() => !ai.toolsOff && role.full.value)
const pickEl = ref<HTMLInputElement>()
function startFrom(files: File[]) {
  if (!files.length || !canStart.value) return
  void startStore.begin([], files)
}
function onDropStart(e: DragEvent) {
  startFrom(droppedFiles(e.dataTransfer))
}
function onPickStart(e: Event) {
  const el = e.target as HTMLInputElement
  startFrom([...(el.files ?? [])])
  el.value = ''
}
</script>

<template>
  <div class="start" data-testid="shiro-start" :data-state="opening.state">
    <div
      v-if="back && opening.state !== 'refill'"
      class="back"
      role="status"
      data-testid="credits-back"
    >
      <Sunrise :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span class="back-text"
        ><b>{{ t('credit.back.title') }}</b> {{ back }}</span
      >
      <button
        type="button"
        class="back-x"
        :aria-label="t('credit.hide')"
        data-testid="credits-back-hide"
        @click="hideBack"
      >
        <X :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </div>
    <button
      v-if="resume"
      type="button"
      class="resume"
      data-testid="shiro-resume"
      @click="shiro.open(resume.id)"
    >
      <History :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span class="resume-title">{{
        t('shiro.start.resume', { title: resume.title || t('shiro.newTitle') })
      }}</span>
      <span class="resume-when">{{ resumeWhen }}</span>
    </button>

    <template v-if="opening.state === 'refill'">
      <!-- The free allowance has no credits to buy: it says when it renews and what a plan has. -->
      <template v-if="ai.freeAi">
        <p class="headline">{{ t('cloudStop.free.usedTitle') }}</p>
        <p class="text" data-testid="shiro-refill-free">
          {{
            !credit.offers.value
              ? t('credit.store.back', { date: renews })
              : t('cloudStop.free.used', {
                  date: renews,
                  credits: n(PLANS.cloud.allowance),
                  cloud: t('settings.plan.plans.cloud'),
                })
          }}
        </p>
      </template>
      <template v-else>
        <p class="headline">{{ t('shiro.start.refillTitle', { date: renews }) }}</p>
        <p class="text">
          {{
            t(
              !credit.offers.value
                ? 'credit.store.back'
                : backend.store
                  ? 'appStore.out'
                  : 'cloudStop.credits.noCredits',
              { date: renews },
            )
          }}
        </p>
      </template>
      <div class="actions">
        <button
          v-if="credit.offers.value"
          type="button"
          class="action primary"
          data-testid="shiro-refill-buy"
          @click="buy"
        >
          {{ t(ai.freeAi || backend.store ? 'settings.ai.tasks.sources.plan' : 'cloudStop.buy') }}
        </button>
        <button type="button" class="action" @click="ownModel">
          {{ t('shiro.start.refillOwn') }}
        </button>
      </div>
    </template>

    <template v-else-if="opening.state === 'welcome' && opening.opening">
      <div class="heads">
        <p v-if="meta" class="meta">{{ meta }}</p>
        <p class="headline" data-testid="shiro-headline">{{ opening.opening.headline }}</p>
      </div>
      <div v-if="bar" class="bar">
        <span class="track" aria-hidden="true"
          ><span class="fill" :style="{ width: `${Math.round(bar.ratio * 100)}%` }"
        /></span>
        <span class="bar-label">{{ bar.label }}</span>
      </div>
      <!-- An empty book: notes or files dropped here start From an idea with them
           (docs/start-with-ai, "Where it starts"). -->
      <input
        v-if="opening.phase === 'empty' && canStart"
        ref="pickEl"
        type="file"
        multiple
        hidden
        :accept="ATTACH_ACCEPT"
        data-testid="shiro-drop-pick"
        @change="onPickStart"
      />
      <button
        v-if="opening.phase === 'empty' && canStart"
        type="button"
        class="drop"
        data-testid="shiro-drop-start"
        @click="pickEl?.click()"
        @dragover.prevent
        @drop.prevent="onDropStart"
      >
        <Upload :size="18" :stroke-width="1.8" aria-hidden="true" />
        <span class="drop-title">{{ t('shiro.start.dropTitle') }}</span>
        <span class="drop-hint">{{ t('shiro.start.dropHint') }}</span>
      </button>
      <div class="suggestions" data-testid="shiro-opening">
        <button
          v-for="s in suggestions"
          :key="s.text"
          type="button"
          class="suggestion"
          @click="send(s.text)"
        >
          <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span class="suggestion-text">
            <span>{{ s.text }}</span>
            <small v-if="s.why">{{ s.why }}</small>
          </span>
        </button>
      </div>
    </template>

    <p v-else class="headline">{{ t('shiro.empty') }}</p>
  </div>
</template>

<style scoped>
.start {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.back {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 8px 10px 12px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--warning) 12%, var(--sheet));
  color: var(--ink);
  font: var(--type-ui-body);
}
.back > svg {
  flex: none;
  margin-top: 2px;
  color: var(--vermilion);
}
.back-text {
  flex: 1;
  min-width: 0;
  color: var(--ink-muted);
  text-wrap: pretty;
}
.back-text b {
  color: var(--ink);
  font-weight: 600;
}
.back-x {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.back-x:hover {
  background: var(--hover);
  color: var(--ink);
}
.resume {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 8px;
  max-width: 100%;
  min-height: 32px;
  padding: 0 12px 0 10px;
  border: 1px solid var(--line-strong);
  border-radius: 16px;
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 500;
}
.resume:hover {
  background: var(--hover);
}
.resume-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.resume-when {
  flex: none;
  color: var(--ink-faint);
  font-weight: 400;
}
.heads {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.meta {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.headline {
  margin: 0;
  font: var(--type-book-title);
  color: var(--ink);
}
.text {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.bar {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.track {
  display: block;
  height: 4px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--rail);
}
.fill {
  display: block;
  height: 100%;
  background: var(--ink);
}
.bar-label {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 16px;
  border: 1.5px dashed var(--line-strong);
  border-radius: var(--radius-lg);
  background: none;
  color: var(--ink-muted);
  font: inherit;
  text-align: center;
  cursor: pointer;
}
.drop:hover,
.drop:focus-visible {
  border-color: var(--ai);
  color: var(--ai);
}
.drop-title {
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--ink);
}
.drop-hint {
  font: var(--type-ui-meta);
}
.suggestions {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 -8px;
}
.suggestion {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 7px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ai);
  font: var(--type-ui-body);
  text-align: left;
}
.suggestion svg {
  flex: none;
  margin-top: 4px;
}
.suggestion:hover {
  background: var(--ai-soft);
}
.suggestion-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.suggestion-text small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.action {
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  font-weight: 500;
}
.action:hover {
  background: var(--hover);
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
</style>
