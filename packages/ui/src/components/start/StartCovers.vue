<script setup lang="ts">
import type { SetupQuestion } from '@shiro/core'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import {
  OWN_COVER,
  useStartCoverStore,
  type CoverCard,
  type CoverFailure,
} from '../../stores/startCover'
import AiMark from '../base/AiMark.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import CoverArt from '../publish/CoverArt.vue'

// The cover step (docs/start-with-ai, "The cover"): Shiro's three, made while the writer answered,
// each with the title and the pen name set over it in its own typeface, as the book will have it;
// a dashed card to describe one's own. Going on keeps Shiro's pick; Skip, at the sheet's foot, goes
// on without. While they are made, loading cards hold their places; what did not come says why, with Try again.
// The first time the step opens, the covers show as being made for a few seconds even when they are
// ready (`cover.revealing`), so they feel made now, for this book. Shown, the step makes what is
// missing, even after No cover in the background.
const props = defineProps<{ q?: SetupQuestion; picked?: string; pick?: (id: string) => void }>()
/** The cover showing picked, picked again: the step goes on, as Next does. */
const emit = defineEmits<{ again: [] }>()
const { t, locale } = useI18n()
const cover = useStartCoverStore()
const ai = useAiStore()

const own = ref('')

onMounted(() => {
  cover.reveal()
  void cover.prepare(false, true)
})

const picked = computed(() => props.picked || cover.picked)
function choose(key: string) {
  // The cover showing picked, picked: it is the writer's now, and the step goes on.
  if (key === picked.value) {
    cover.pick(key)
    return emit('again')
  }
  if (props.pick) props.pick(key)
  else cover.pick(key)
}
/** Arrows move along the covers, as in any radio group. */
function arrows(e: KeyboardEvent) {
  const all = [
    ...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(
      '[role=radio]:not(:disabled)',
    ),
  ]
  const i = all.indexOf(e.target as HTMLButtonElement)
  if (i < 0) return
  const d =
    e.key === 'ArrowDown' || e.key === 'ArrowRight'
      ? 1
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
        ? -1
        : 0
  if (!d) return
  e.preventDefault()
  all[(i + d + all.length) % all.length]?.focus()
}
const ownCard = computed(() => cover.list.find((c) => c.key === OWN_COVER))
/** Loading cards while Shiro describes the three, or before it has started to. */
const waiting = computed(() =>
  (cover.thinking || cover.pending || cover.revealing) && !cover.list.length ? 3 : 0,
)
const busy = computed(
  () => !!waiting.value || cover.revealing || cover.list.some((c) => c.state === 'busy'),
)
/** The picture a card shows: none yet while the step plays making them. */
const art = (c: CoverCard) => (cover.revealing ? undefined : cover.shown(c))
/** A card being made, or played as being made. */
const making = (c: CoverCard) => c.state === 'busy' || cover.revealing

/** What a failure says: the chat's words for a provider's error, the step's own for the rest. */
function why(f: CoverFailure | undefined) {
  if (!f) return t('start.cover.errors.other')
  if (f.kind === 'noModel' || f.kind === 'empty' || f.kind === 'plan' || f.kind === 'paused')
    return t(`start.cover.errors.${f.kind}`)
  // An app that spends no extra credits does not name them.
  if (f.kind === 'credits')
    return t(ai.spendsExtra ? 'start.cover.errors.credits' : 'start.cover.errors.creditsStore')
  return t(`shiro.errors.${f.kind}`)
}
/** The cards that did not come, and why: said once under the row, the same reason once. */
const failedCards = computed(() => cover.list.filter((c) => c.state === 'failed'))
const problem = computed(() => {
  if (cover.revealing) return null
  if (cover.ideasFailed) return { line: why(cover.ideasFailed), detail: cover.ideasFailed.detail }
  const f = failedCards.value
  if (!f.length) return null
  const first = f[0]!.failure
  const line =
    f.length === 1
      ? t('start.cover.oneFailed', { why: why(first) })
      : t('start.cover.someFailed', { n: f.length, why: why(first) })
  return { line, detail: first?.detail }
})

/**
 * Another model: made with at once, unless it costs more than the one before, when the step says
 * what three cost first and waits for Make them.
 */
const asking = ref<{ id: string; price: string } | null>(null)
const model = computed({
  get: () => asking.value?.id ?? cover.choice?.model.id ?? '',
  set: (id: string) => {
    const c = cover.costOf(id)
    if (!c?.dearer) {
      asking.value = null
      return cover.useModel(id)
    }
    const price =
      c.credits !== undefined
        ? t('start.cover.priceCredits', { n: c.credits }, c.credits)
        : t('start.cover.priceUsd', {
            usd: new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'USD' }).format(
              c.usd ?? 0,
            ),
          })
    asking.value = { id, price }
  },
})
const askingName = computed(
  () => cover.choices.find((c) => c.model.id === asking.value?.id)?.model.name ?? '',
)
function makeWith() {
  const id = asking.value?.id
  asking.value = null
  if (id) cover.useModel(id)
}

async function makeOwn() {
  const words = own.value.trim()
  if (!words) return
  own.value = ''
  await cover.own(words)
}
/** The writer's own cover, back in its box to reword. */
function rewordOwn() {
  own.value = ownCard.value?.idea ?? ''
  cover.dropOwn()
}
</script>

<template>
  <section class="covers" data-testid="start-covers" :aria-busy="busy">
    <p v-if="waiting" class="note" role="status" data-testid="start-cover-thinking">
      {{ t('start.cover.thinking') }}
    </p>
    <!-- The kind of book changed since the three were imagined: offered, never on its own. -->
    <p v-if="cover.stale && !cover.revealing" class="stale" data-testid="start-cover-stale">
      <span>{{ t('start.cover.stale') }}</span>
      <button type="button" class="link" data-testid="start-cover-again" @click="cover.again()">
        <AiMark :size="13" />
        {{ t('start.cover.again') }}
      </button>
    </p>
    <div
      class="cards"
      role="radiogroup"
      :aria-label="q?.question ?? t('start.cover.title')"
      @keydown="arrows"
    >
      <div
        v-for="i in waiting"
        :key="`wait-${i}`"
        class="card"
        aria-hidden="true"
        data-testid="start-cover-waiting"
      >
        <div class="frame blank loading"><AiMark :size="20" busy /></div>
        <span class="look">&nbsp;</span>
      </div>
      <!-- Shiro's three could not be described: why, Try again, and the own card still beside. -->
      <div
        v-if="cover.ideasFailed && !cover.revealing"
        class="card problem-card"
        role="alert"
        data-testid="start-cover-ideas-failed"
      >
        <p class="problem-line">{{ problem?.line }}</p>
        <button
          type="button"
          class="link"
          data-testid="start-cover-retry"
          :disabled="cover.thinking"
          @click="cover.retry()"
        >
          <AiMark :size="13" :busy="cover.thinking" />
          {{ t('start.cover.retry') }}
        </button>
      </div>
      <button
        v-for="c in cover.list"
        :key="c.key"
        type="button"
        role="radio"
        class="card"
        :aria-checked="picked === c.key"
        :aria-label="c.look || t('start.cover.own')"
        :disabled="!art(c)"
        :data-testid="`start-cover-${c.key}`"
        @click="choose(c.key)"
      >
        <div
          class="frame"
          :class="{
            blank: !art(c),
            loading: making(c) && !art(c),
            dim: making(c) && !!art(c),
          }"
        >
          <CoverArt
            v-if="art(c)"
            class="appear"
            :url="art(c)!.shown"
            :art="art(c)!.art"
            :text="cover.textFor(c)"
          />
          <span v-if="making(c)" class="over">
            <AiMark :size="20" busy />
            <span class="making">{{ t('start.cover.making') }}</span>
          </span>
          <span
            v-else-if="c.state === 'failed' && !art(c)"
            class="failed"
            :data-testid="`start-cover-${c.key}-failed`"
          >
            {{ t('start.cover.failed') }}
          </span>
        </div>
        <span class="look">{{ c.look || t('start.cover.own') }}</span>
      </button>

      <!-- The writer's own, until it is made: a dashed card to describe it. -->
      <label v-if="!ownCard" class="card own" data-testid="start-cover-describe">
        <span class="sr-only">{{ t('start.cover.own') }}</span>
        <textarea
          v-model="own"
          data-aside
          rows="6"
          :placeholder="t('start.cover.ownPlaceholder')"
          @keydown.enter.exact.prevent.stop="makeOwn"
        />
        <button
          type="button"
          class="link"
          :disabled="!own.trim()"
          data-testid="start-cover-own-make"
          @click="makeOwn"
        >
          <AiMark :size="13" />
          {{ t('start.cover.ownMake') }}
        </button>
      </label>
    </div>

    <!-- What did not come, and why, with Try again for the pictures (the ideas' is on the row). -->
    <div
      v-if="problem && !cover.ideasFailed"
      class="problem"
      role="alert"
      data-testid="start-cover-failed"
    >
      <p class="problem-line">{{ problem.line }}</p>
      <button type="button" class="link" data-testid="start-cover-retry" @click="cover.retry()">
        <AiMark :size="13" />
        {{ t('start.cover.retry') }}
      </button>
    </div>
    <details v-if="problem?.detail" class="details" data-testid="start-cover-details">
      <summary>{{ t('shiro.errors.details') }}</summary>
      <p>{{ problem.detail }}</p>
    </details>

    <div class="foot">
      <!-- The writer's own, made: reworded in its box again, or taken away. -->
      <span v-if="ownCard" class="own-links">
        <button type="button" class="link" data-testid="start-cover-own-reword" @click="rewordOwn">
          {{ t('start.cover.ownReword') }}
        </button>
        <button
          type="button"
          class="link"
          data-testid="start-cover-own-remove"
          @click="cover.dropOwn()"
        >
          {{ t('start.cover.ownRemove') }}
        </button>
      </span>
      <label v-if="cover.choices.length > 1" class="model">
        <span>{{ t('start.cover.model') }}</span>
        <ShiroSelect v-model="model" name="cover-model" data-testid="start-cover-model">
          <option v-for="c in cover.choices" :key="c.model.id" :value="c.model.id">
            {{ c.model.name }}
          </option>
        </ShiroSelect>
      </label>
    </div>
    <!-- A dearer model: what three cost, before they are made. -->
    <p v-if="asking" class="price" role="status" data-testid="start-cover-price">
      <span>{{ t('start.cover.price', { model: askingName, price: asking.price }) }}</span>
      <button type="button" class="link" data-testid="start-cover-price-make" @click="makeWith">
        <AiMark :size="13" />
        {{ t('start.cover.priceMake') }}
      </button>
      <button
        type="button"
        class="link quiet"
        data-testid="start-cover-price-cancel"
        @click="asking = null"
      >
        {{ t('start.cover.priceCancel') }}
      </button>
    </p>
  </section>
</template>

<style scoped>
.covers {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: min(760px, 100%);
  margin: 0 auto;
}
.note {
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}
.card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0;
  font: inherit;
  text-align: left;
  color: var(--ink);
  background: none;
  border: 0;
  cursor: pointer;
}
.card:disabled {
  cursor: default;
}
.frame {
  position: relative;
  aspect-ratio: 1600 / 2560;
  overflow: hidden;
  border-radius: 4px;
  background: var(--lift);
  border: 1px solid var(--field-edge);
}
.frame.blank {
  display: grid;
  place-items: center;
  color: var(--ai);
}
.over {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--ai);
}
.making {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
/* Being made: a slow sheen across the empty frame, still for reduced motion. */
.frame.loading {
  background: linear-gradient(
    100deg,
    var(--lift) 30%,
    color-mix(in srgb, var(--ai) 8%, var(--lift)) 50%,
    var(--lift) 70%
  );
  background-size: 300% 100%;
  animation: cover-sheen 1.8s ease-in-out infinite;
}
.frame.dim :deep(*:not(.over, .over *)) {
  opacity: 0.55;
}
/* A picture comes in softly, as the step's making ends. */
.appear {
  animation: cover-appear 0.5s ease-out;
}
@keyframes cover-appear {
  from {
    opacity: 0;
  }
}
@keyframes cover-sheen {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: 0 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .frame.loading,
  .appear {
    animation: none;
  }
}
.problem-card {
  grid-column: span 3;
  justify-content: center;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--field-edge);
  border-radius: 4px;
  cursor: default;
}
.problem {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-3);
}
.problem-line {
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink);
}
.details {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.details summary {
  cursor: pointer;
}
.details p {
  margin: var(--space-1) 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.card:not(:disabled):hover .frame {
  border-color: var(--field-edge-hover);
}
.card[aria-checked='true'] .frame {
  border-color: var(--ink);
  box-shadow: 0 0 0 2px var(--ink);
}
.look {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.failed {
  padding: var(--space-2);
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  text-align: center;
}
.own {
  aspect-ratio: 1600 / 2560;
  padding: var(--space-2);
  border: 1px dashed var(--field-edge);
  border-radius: 4px;
  cursor: text;
}
.own:focus-within {
  border-style: solid;
  border-color: var(--focus, var(--ink-muted));
}
.own textarea {
  flex: 1;
  width: 100%;
  resize: none;
  border: 0;
  background: transparent;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ink);
}
.own textarea:focus {
  outline: none;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.own-links {
  display: inline-flex;
  gap: var(--space-3);
}
.stale,
.price {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-3);
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.link.quiet {
  color: var(--ink-muted);
}
.model {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: none;
  padding: 0;
  font: var(--type-ui-caption);
  color: var(--ai);
  cursor: pointer;
}
.link:disabled {
  opacity: 0.6;
  cursor: default;
}
@media (max-width: 600px) {
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .problem-card {
    grid-column: 1 / -1;
  }
}
</style>
