<script setup lang="ts">
import { courseMinutes, type CourseListing } from '@shiro/core'
import { Check, Lock, Play, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCoursesStore } from '../../stores/courses'
import { courseVars } from './courseStyle'

// The course player, a theatre (docs/courses.md): the window goes dark, the lesson plays large,
// the lessons run down the side with the one up next. A lesson streams from Cloud through a
// short-lived address, so it needs a connection. Where the writer stops is kept as they watch
// and follows them to their other devices. `trailer` plays the course's trailer instead, which
// anyone signed in may watch.
const props = defineProps<{ listing: CourseListing; start: string }>()
const emit = defineEmits<{ close: []; go: [lesson: string] }>()
const { t } = useI18n()
const courses = useCoursesStore()

const course = computed(() => props.listing.course)
const edition = computed(() => courses.edition(course.value))
const trailer = computed(() => props.start === 'trailer')
const index = computed(() => edition.value.lessons.findIndex((l) => l.id === props.start))
const lesson = computed(() => (index.value >= 0 ? edition.value.lessons[index.value]! : null))
const upNext = computed(() =>
  props.listing.held && index.value >= 0 ? (edition.value.lessons[index.value + 1] ?? null) : null,
)
const progress = computed(() => props.listing.progress?.lessons ?? {})
const title = computed(() =>
  trailer.value
    ? t('courses.player.trailer', { title: edition.value.title })
    : lesson.value
      ? t('courses.lesson', { at: index.value + 1, title: lesson.value.title })
      : edition.value.title,
)
const file = computed(() => (trailer.value ? edition.value.trailer?.video : lesson.value?.video))
const still = computed(() =>
  courses.url(
    (trailer.value ? edition.value.trailer?.poster : lesson.value?.poster) ?? edition.value.poster,
  ),
)

const video = ref<HTMLVideoElement>()
const src = ref<string | null>(null)
const state = ref<'loading' | 'ready' | 'offline' | 'soon' | 'ended'>('loading')

async function load() {
  src.value = null
  if (!file.value) return void (state.value = 'soon')
  state.value = 'loading'
  const want = file.value
  const url = await courses.streamUrl(want)
  if (want !== file.value) return
  src.value = url
  state.value = url ? 'ready' : 'offline'
  if (!url) return
  await nextTick()
  // Back where the writer stopped, unless the lesson was watched to its end.
  const p = lesson.value ? progress.value[lesson.value.id] : undefined
  if (video.value && p && !p.done && p.at > 5) video.value.currentTime = p.at
}
watch(
  () => props.start,
  () => void load(),
)
onMounted(() => void load())

// ------------------------------------------------------------------ keeping where they are

function keep(now = false) {
  const v = video.value
  if (!v || trailer.value || !lesson.value || !props.listing.held) return
  courses.mark(course.value.id, lesson.value.id, v.currentTime, v.duration || 0, now)
}
let lastKept = 0
function onTime() {
  if (Date.now() - lastKept < 5000) return
  lastKept = Date.now()
  keep()
}
function onEnded() {
  keep(true)
  state.value = 'ended'
}

// ------------------------------------------------------------------ closing

const closeEl = ref<HTMLButtonElement>()
function close() {
  keep(true)
  courses.flush()
  emit('close')
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  e.preventDefault()
  close()
}
onMounted(() => {
  window.addEventListener('keydown', onKey, true)
  closeEl.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  keep(true)
  courses.flush()
})
function go(id: string) {
  keep(true)
  emit('go', id)
}
</script>

<template>
  <div
    class="course-player"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    :style="courseVars(course)"
    data-testid="course-player"
  >
    <button
      ref="closeEl"
      type="button"
      class="close"
      :aria-label="t('courses.player.close')"
      @click="close"
    >
      <X :size="18" aria-hidden="true" />
    </button>
    <div class="stage">
      <div class="screen" :style="still ? { backgroundImage: `url(${still})` } : undefined">
        <video
          v-if="state !== 'soon' && state !== 'offline' && src"
          ref="video"
          :src="src"
          controls
          autoplay
          playsinline
          @timeupdate="onTime"
          @pause="keep(true)"
          @ended="onEnded"
        />
        <p v-if="state !== 'ready' && state !== 'ended'" class="over">
          {{ t(`courses.player.${state}`) }}
        </p>
        <div v-if="state === 'ended' && upNext" class="next-card">
          <span class="kicker">{{ t('courses.player.upNext') }}</span>
          <b>{{ t('courses.lesson', { at: index + 2, title: upNext.title }) }}</b>
          <button type="button" class="solid" data-testid="course-next" @click="go(upNext.id)">
            <Play :size="14" aria-hidden="true" />
            {{ t('courses.player.playNext') }}
          </button>
        </div>
      </div>
      <div class="caption">
        <h2>{{ title }}</h2>
        <span v-if="lesson" class="len">{{
          t('courses.player.length', {
            minutes: lesson.minutes,
            at: index + 1,
            of: edition.lessons.length,
          })
        }}</span>
      </div>
      <p v-if="lesson?.summary" class="sum">{{ lesson.summary }}</p>
    </div>
    <aside class="side" :aria-label="t('courses.contents')">
      <span class="kicker">{{ edition.title }}</span>
      <span class="total">{{
        t(
          'courses.total',
          { minutes: courseMinutes(edition), n: edition.lessons.length },
          edition.lessons.length,
        )
      }}</span>
      <ol class="lessons">
        <li v-for="(l, i) in edition.lessons" :key="l.id">
          <button
            type="button"
            class="row"
            :class="{ on: l.id === start }"
            :disabled="!listing.held"
            :aria-current="l.id === start ? 'true' : undefined"
            @click="go(l.id)"
          >
            <span class="dot" :class="{ done: progress[l.id]?.done }">
              <Check v-if="progress[l.id]?.done" :size="10" aria-hidden="true" />
              <Lock v-else-if="!listing.held" :size="10" aria-hidden="true" />
            </span>
            <span class="name">{{ t('courses.lesson', { at: i + 1, title: l.title }) }}</span>
            <span class="min">{{ t('courses.minutes', { minutes: l.minutes }) }}</span>
          </button>
        </li>
      </ol>
    </aside>
  </div>
</template>

<style scoped>
.course-player {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: var(--space-5);
  padding: 56px var(--space-6) var(--space-6);
  /* The theatre: night whatever the theme, in the course's own colours. */
  background:
    radial-gradient(
      90% 60% at 30% 0%,
      color-mix(in srgb, var(--course-glow) 18%, transparent),
      transparent 70%
    ),
    color-mix(in srgb, var(--course-deep) 96%, black);
  color: var(--focus-dusk-ink);
  overflow: auto;
}
.close {
  position: absolute;
  top: 14px;
  right: 16px;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: inherit;
  background: color-mix(in srgb, var(--focus-dusk-ink) 12%, transparent);
  cursor: pointer;
}
.close:focus-visible,
.row:focus-visible,
.solid:focus-visible {
  outline: 2px solid var(--focus-dusk-ink);
  outline-offset: 2px;
}
.stage {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  align-self: center;
}
.screen {
  position: relative;
  aspect-ratio: 16 / 9;
  max-height: calc(100 * var(--vh) - 220px);
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--course-night) center 30% / cover no-repeat;
  box-shadow: 0 30px 80px -20px rgb(0 0 0 / 0.7);
}
video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  background: black;
}
.over {
  position: absolute;
  inset: auto 0 0;
  margin: 0;
  padding: var(--space-6) var(--space-4) var(--space-4);
  font: var(--type-ui-body);
  background: linear-gradient(transparent, rgb(0 0 0 / 0.7));
}
.next-card {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: var(--space-2);
  text-align: center;
  background: rgb(0 0 0 / 0.6);
}
.next-card b {
  font: 500 22px/1.25 var(--font-serif);
}
.kicker {
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.65;
}
.solid {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: var(--space-2);
  border: 0;
  border-radius: var(--radius-pill);
  padding: 8px 16px;
  font: var(--type-ui-body-strong);
  color: var(--course-deep);
  background: var(--focus-dusk-ink);
  cursor: pointer;
}
.caption {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
}
h2 {
  margin: 0;
  font: 500 24px/1.2 var(--font-serif);
  text-wrap: balance;
}
.len,
.sum,
.total {
  margin: 0;
  font: var(--type-ui-small);
  opacity: 0.7;
}
.len,
.min {
  font-variant-numeric: tabular-nums;
}
.side {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  align-self: center;
}
.lessons {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}
.row {
  display: grid;
  grid-template-columns: 18px 1fr auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: inherit;
  font: var(--type-ui-small);
  text-align: left;
  cursor: pointer;
}
.row:disabled {
  cursor: default;
  opacity: 0.65;
}
.row:not(:disabled):hover,
.row.on {
  background: color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
}
.row.on .name {
  font-weight: 600;
}
.dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--focus-dusk-ink) 55%, transparent);
  display: grid;
  place-items: center;
}
.dot.done {
  border-color: var(--focus-dusk-ink);
  background: var(--focus-dusk-ink);
  color: var(--course-deep);
}
.min {
  opacity: 0.6;
}
@media (max-width: 899px) {
  .course-player {
    grid-template-columns: minmax(0, 1fr);
    padding: 56px var(--space-4) var(--space-5);
  }
  .stage,
  .side {
    align-self: start;
  }
}
</style>
