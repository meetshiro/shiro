<script setup lang="ts">
import { courseMinutes, watched } from '@shiro/core'
import { ArrowLeft, Check, Lock, Play } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import CoursePlayer from '../components/courses/CoursePlayer.vue'
import CoursePoster from '../components/courses/CoursePoster.vue'
import { useCoursesStore } from '../stores/courses'

// A course's page (docs/courses.md), read like the contents of a book: the poster beside it, the
// lessons with their lengths, a tick for each one watched, and Continue where the writer stopped.
// A course the writer does not hold shows its trailer and its locked lessons, and the ways to
// make it theirs: the code from the deck it comes with, or buying it on its own.
const props = defineProps<{ courseId: string }>()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const courses = useCoursesStore()

const listing = computed(() => courses.listing(props.courseId))
const edition = computed(() => (listing.value ? courses.edition(listing.value.course) : null))
const held = computed(() => !!listing.value?.held)
const progress = computed(() => listing.value?.progress?.lessons ?? {})
const next = computed(() => (listing.value ? courses.next(listing.value) : null))
const seen = computed(() => (edition.value ? watched(edition.value, listing.value?.progress) : 0))
const fromDeck = computed(() => listing.value?.course.unlockedBy.some((s) => s.startsWith('deck-')))
watch(listing, (l) => l && courses.warm(l.course), { immediate: true })

/** The lesson playing, or the trailer, from the address: `?lesson=`. */
const playing = computed(() => {
  const l = route.query.lesson
  if (typeof l !== 'string' || !listing.value || !edition.value) return null
  if (l === 'trailer') return edition.value.trailer ? l : null
  return held.value && edition.value.lessons.some((x) => x.id === l) ? l : null
})
const play = (lesson: string) => router.replace({ query: { ...route.query, lesson } })
const stop = () => router.replace({ query: { ...route.query, lesson: undefined } })

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const continueLabel = computed(() => {
  const n = next.value
  if (!n) return t('courses.again')
  if (!listing.value?.progress) return t('courses.start')
  return n.at > 5
    ? t('courses.continueAt', { at: n.index + 1, time: clock(n.at) })
    : t('courses.continueLesson', { at: n.index + 1 })
})
function continueCourse() {
  if (!edition.value) return
  play(next.value?.lesson.id ?? edition.value.lessons[0]!.id)
}

const buying = ref<'idle' | 'busy' | 'failed'>('idle')
async function buy() {
  buying.value = 'busy'
  const opened = await courses.buy(props.courseId, {
    label: t('pay.course.act'),
    run: () => continueCourse(),
  })
  buying.value = opened === 'opened' ? 'idle' : 'failed'
}

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || playing.value) return
  if ((e.target as HTMLElement | null)?.closest('input, textarea')) return
  void router.push({ name: 'courses' })
}
</script>

<template>
  <div class="course-view" data-testid="course-view" tabindex="-1" @keydown="onKey">
    <header class="top">
      <RouterLink :to="{ name: 'courses' }" class="back">
        <ArrowLeft :size="16" aria-hidden="true" />
        {{ t('courses.title') }}
      </RouterLink>
    </header>

    <main v-if="listing && edition" class="page">
      <aside class="side">
        <button
          v-if="held || edition.trailer"
          type="button"
          class="poster-button"
          :aria-label="held ? continueLabel : t('courses.trailer')"
          data-testid="course-poster"
          @click="held ? continueCourse() : play('trailer')"
        >
          <CoursePoster
            :course="listing.course"
            :locked="!held"
            :play="true"
            :done="held ? seen / edition.lessons.length : null"
          />
        </button>
        <CoursePoster v-else :course="listing.course" :locked="true" />
        <span v-if="!held && edition.trailer" class="quiet">{{
          t('courses.trailerLength', { time: clock(edition.trailer.seconds) })
        }}</span>
        <p v-if="edition.patron.name" class="patron">
          {{ t('courses.with', { name: edition.patron.name }) }}
          <span v-if="edition.patron.years">· {{ edition.patron.years }}</span>
        </p>
        <p v-if="edition.tagline" class="tagline">{{ edition.tagline }}</p>
        <span v-if="listing.held" class="held" data-testid="course-held">
          <Check :size="13" aria-hidden="true" />
          {{
            listing.held === 'unlocked'
              ? t('courses.held.unlocked')
              : t(`courses.held.${listing.held}`)
          }}
        </span>
      </aside>

      <section class="contents">
        <span class="kicker">{{ t('courses.contents') }}</span>
        <h1>{{ edition.title }}</h1>
        <p class="total">
          {{
            t(
              'courses.total',
              { minutes: courseMinutes(edition), n: edition.lessons.length },
              edition.lessons.length,
            )
          }}
          <template v-if="held && seen">
            · {{ t('courses.watched', { n: seen, of: edition.lessons.length }) }}</template
          >
        </p>
        <ol class="lessons" data-testid="course-lessons">
          <li v-for="(l, i) in edition.lessons" :key="l.id">
            <button
              type="button"
              class="leader"
              :class="{ done: progress[l.id]?.done }"
              :disabled="!held"
              :data-lesson="l.id"
              @click="play(l.id)"
            >
              <span class="n">
                <Check v-if="progress[l.id]?.done" :size="13" :aria-label="t('courses.done')" />
                <Lock v-else-if="!held" :size="12" aria-hidden="true" />
                <template v-else>{{ i + 1 }}</template>
              </span>
              <span class="t">{{ l.title }}</span>
              <span class="dots" aria-hidden="true" />
              <span class="m">{{ t('courses.minutes', { minutes: l.minutes }) }}</span>
            </button>
          </li>
        </ol>

        <div v-if="held" class="actions">
          <button type="button" class="solid" data-testid="course-continue" @click="continueCourse">
            <Play :size="14" aria-hidden="true" />
            {{ continueLabel }}
          </button>
        </div>
        <div v-else class="actions locked" data-testid="course-locked">
          <button
            v-if="edition.trailer"
            type="button"
            class="ghost"
            data-testid="course-trailer"
            @click="play('trailer')"
          >
            <Play :size="14" aria-hidden="true" />
            {{ t('courses.trailer') }}
          </button>
          <div class="ways">
            <RouterLink v-if="fromDeck && !courses.store" :to="{ name: 'decks-add' }" class="solid">
              {{ t('courses.addCode') }}
            </RouterLink>
            <button
              v-if="listing.prices && !courses.store"
              type="button"
              :class="fromDeck ? 'ghost' : 'solid'"
              :disabled="buying === 'busy'"
              data-testid="course-buy"
              @click="buy"
            >
              {{ t('courses.buy', { price: courses.priceOf(listing) }) }}
            </button>
          </div>
          <p v-if="fromDeck && !courses.store" class="quiet">{{ t('courses.withDeck') }}</p>
          <p v-if="courses.store" class="quiet">{{ t('courses.storeBuild') }}</p>
          <p v-else-if="listing.prices" class="quiet">{{ t('courses.refund') }}</p>
          <p v-if="buying === 'failed'" class="quiet" role="alert">{{ t('courses.buyFailed') }}</p>
        </div>
        <p class="quiet">{{ t('courses.online') }}</p>
      </section>
    </main>
    <div v-else class="missing" data-testid="course-missing">
      <p>
        {{
          !courses.signedIn
            ? t('courses.signIn')
            : courses.state === 'loading'
              ? t('courses.loading')
              : t(courses.appStore ? 'appStore.course' : 'courses.missing')
        }}
      </p>
    </div>

    <CoursePlayer
      v-if="listing && playing"
      :listing="listing"
      :start="playing"
      @go="play"
      @close="stop"
    />
  </div>
</template>

<style scoped>
.course-view {
  min-height: 100%;
  background: var(--desk);
  color: var(--ink);
  outline: none;
  /* The phone apps draw under the status bar and the home indicator: keep clear of both (0 on
     desktop and the web). */
  box-sizing: border-box;
  padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
    env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
}
.top {
  display: flex;
  align-items: center;
  padding: 14px 24px;
}
.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-decoration: none;
}
.back:hover {
  background: var(--hover);
  color: var(--ink);
}
.page {
  max-width: 1040px;
  margin: 0 auto;
  padding: 24px 32px 64px;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 56px;
  align-items: start;
}
.side {
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: sticky;
  top: 24px;
}
.poster-button {
  display: block;
  padding: 0;
  border: 0;
  background: none;
  border-radius: var(--radius-md);
  cursor: pointer;
}
.poster-button:focus-visible,
.leader:focus-visible,
.solid:focus-visible,
.ghost:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 3px;
}
.patron {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tagline {
  margin: 0;
  font: italic 16px/1.4 var(--font-serif);
  color: var(--ink-muted);
}
.held {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: var(--radius-pill);
  font: var(--type-ui-meta);
  font-weight: 600;
  color: var(--ink);
  background: var(--sheet-sunken);
}
.contents {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.kicker {
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
h1 {
  margin: 0;
  font: 500 34px/1.15 var(--font-serif);
  text-wrap: balance;
}
.total {
  margin: 0 0 18px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.lessons {
  margin: 0;
  padding: 0;
  list-style: none;
}
.leader {
  display: grid;
  grid-template-columns: 28px auto minmax(24px, 1fr) auto;
  gap: 10px;
  align-items: baseline;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.leader:not(:disabled):hover {
  background: var(--hover);
}
.leader:disabled {
  cursor: default;
}
.leader .n {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
  align-self: center;
  display: inline-flex;
}
.leader .t {
  font: 19px/1.45 var(--font-serif);
}
.leader:disabled .t,
.leader.done .t {
  color: var(--ink-muted);
}
.leader .dots {
  border-bottom: 1px dotted var(--ink-faint);
  transform: translateY(-5px);
}
.leader .m {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  margin-top: 22px;
}
.ways {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.solid,
.ghost {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: var(--radius-md);
  padding: 8px 14px;
  font: var(--type-ui-body-strong);
  text-decoration: none;
  cursor: pointer;
}
.solid {
  background: var(--ink);
  color: var(--on-ink);
}
.ghost {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.quiet {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  max-width: 60ch;
}
.contents > .quiet:last-child {
  margin-top: 18px;
}
.missing {
  display: grid;
  place-items: center;
  min-height: calc(60 * var(--vh));
  color: var(--ink-muted);
}
@media (max-width: 799px) {
  .page {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
    padding: 8px 16px 48px;
  }
  .side {
    position: static;
    max-width: 420px;
  }
}
</style>
