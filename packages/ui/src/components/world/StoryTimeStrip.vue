<script setup lang="ts">
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

// Story time under the relationship map (docs/world/relationship-map.md): one cell per scene of
// the book, grouped by chapter, a dot where a relationship begins, changes or ends. It is a
// slider for the keyboard; Previous and Next change jump between dots; Play steps through.

export interface TimeScene {
  id: string
  /** "14.2 The Storm". */
  label: string
  /** The chapter's number from 1, when the book has chapters. */
  chapter: number | null
  firstOfChapter: boolean
  dot: boolean
}

const props = defineProps<{ scenes: TimeScene[]; chapters: number }>()
const at = defineModel<number>({ required: true })
const follow = defineModel<boolean>('follow', { required: true })
const { t } = useI18n()

const last = computed(() => Math.max(0, props.scenes.length - 1))
const here = computed(() => props.scenes[at.value])
function go(i: number) {
  const n = Math.min(last.value, Math.max(0, i))
  if (n !== at.value) {
    follow.value = false
    at.value = n
  }
}
const dots = computed(() => props.scenes.flatMap((s, i) => (s.dot ? [i] : [])))
const prev = computed(() => [...dots.value].reverse().find((i) => i < at.value))
const next = computed(() => dots.value.find((i) => i > at.value))

/** First scene of the chapter before or after this one, for Page Up and Page Down. */
function chapterStep(dir: 1 | -1): number {
  const s = props.scenes
  const c = s[at.value]?.chapter
  if (c === null || c === undefined) return at.value + dir * 5
  if (dir === 1) {
    const i = s.findIndex((x, k) => k > at.value && x.chapter !== c)
    return i < 0 ? last.value : i
  }
  const start = s.findIndex((x) => x.chapter === c)
  if (start < at.value) return start
  const before = s[start - 1]?.chapter
  return s.findIndex((x) => x.chapter === before)
}
function onKey(e: KeyboardEvent) {
  const to: Record<string, () => number> = {
    ArrowLeft: () => at.value - 1,
    ArrowDown: () => at.value - 1,
    ArrowRight: () => at.value + 1,
    ArrowUp: () => at.value + 1,
    PageUp: () => chapterStep(-1),
    PageDown: () => chapterStep(1),
    Home: () => 0,
    End: () => last.value,
  }
  const f = to[e.key]
  if (!f) return
  e.preventDefault()
  stop()
  go(f())
}

const valueText = computed(() => {
  const s = here.value
  if (!s) return ''
  return s.chapter !== null && props.chapters
    ? t('world.map.time.value', { where: s.label, c: s.chapter, n: props.chapters })
    : t('world.map.time.valueScene', {
        where: s.label,
        s: at.value + 1,
        n: props.scenes.length,
      })
})

// Pointer on the track: the cell under it.
const track = ref<HTMLElement | null>(null)
let dragging = false
function cellAt(e: PointerEvent) {
  const r = track.value?.getBoundingClientRect()
  if (!r || !props.scenes.length) return at.value
  return Math.floor(((e.clientX - r.left) / r.width) * props.scenes.length)
}
function down(e: PointerEvent) {
  if (e.button !== 0) return
  dragging = true
  stop()
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  go(cellAt(e))
}
function move(e: PointerEvent) {
  if (dragging) go(cellAt(e))
}

// ---------------------------------------------------------------- play

const playing = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
function stop() {
  playing.value = false
  clearInterval(timer)
}
function play() {
  if (playing.value) return stop()
  if (at.value >= last.value) go(0)
  playing.value = true
  timer = setInterval(() => {
    if (at.value >= last.value) return stop()
    go(at.value + 1)
  }, 700)
}
onBeforeUnmount(stop)
watch(follow, (f) => f && stop())

const tagLeft = computed(() =>
  props.scenes.length ? `${((at.value + 0.5) / props.scenes.length) * 100}%` : '0%',
)
const tagAlign = computed(() => {
  const k = props.scenes.length ? at.value / props.scenes.length : 0
  return k < 0.15 ? 'start' : k > 0.85 ? 'end' : 'middle'
})
/** Chapter numbers under the track, thinned out when there are many. */
const every = computed(() => Math.max(1, Math.ceil(props.chapters / 24)))
</script>

<template>
  <section class="strip" :aria-label="t('world.map.time.label')" data-testid="story-time">
    <div class="buttons">
      <button
        type="button"
        class="shiro-button icon"
        :aria-label="t('world.map.time.prev')"
        :disabled="prev === undefined"
        data-testid="time-prev"
        @click="(stop(), prev !== undefined && go(prev))"
      >
        <ChevronLeft :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="shiro-button primary icon"
        :aria-label="playing ? t('world.map.time.pause') : t('world.map.time.play')"
        :aria-pressed="playing"
        @click="play"
      >
        <Pause v-if="playing" :size="16" aria-hidden="true" />
        <Play v-else :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="shiro-button icon"
        :aria-label="t('world.map.time.next')"
        :disabled="next === undefined"
        data-testid="time-next"
        @click="(stop(), next !== undefined && go(next))"
      >
        <ChevronRight :size="16" aria-hidden="true" />
      </button>
    </div>
    <div class="body">
      <p class="legend">
        <span>{{ t('world.map.time.book') }}</span>
        <span v-if="dots.length">{{ t('world.map.time.marks') }}</span>
      </p>
      <div class="track-wrap">
        <span class="tag" :class="tagAlign" :style="{ left: tagLeft }" aria-hidden="true">
          {{ here?.label }}
        </span>
        <div
          ref="track"
          class="track"
          role="slider"
          tabindex="0"
          :aria-label="t('world.map.time.label')"
          aria-valuemin="0"
          :aria-valuemax="last"
          :aria-valuenow="at"
          :aria-valuetext="valueText"
          data-testid="time-track"
          @keydown="onKey"
          @pointerdown="down"
          @pointermove="move"
          @pointerup="dragging = false"
          @pointercancel="dragging = false"
        >
          <span
            v-for="(s, i) in scenes"
            :key="s.id"
            class="cell"
            :class="{ on: i <= at, here: i === at, chapter: s.firstOfChapter && i > 0 }"
            :data-dot="s.dot || undefined"
          >
            <i v-if="s.dot" class="dot" />
            <b class="bar" />
            <small v-if="s.firstOfChapter && s.chapter !== null && (s.chapter - 1) % every === 0">
              {{ s.chapter }}
            </small>
          </span>
        </div>
      </div>
    </div>
    <label class="follow">
      <input v-model="follow" type="checkbox" class="switch" role="switch" />
      <span>{{ t('world.map.time.follow') }}</span>
    </label>
  </section>
</template>

<style scoped>
.strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 18px;
  padding: 12px 16px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.buttons {
  display: flex;
  gap: 6px;
}
.icon {
  width: 36px;
  height: 36px;
  padding: 0;
  display: grid;
  place-items: center;
}
.body {
  flex: 999 1 360px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.legend {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.track-wrap {
  position: relative;
  padding-top: 26px;
}
.tag {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-caption);
  white-space: nowrap;
  pointer-events: none;
}
.tag.start {
  transform: translateX(-12px);
}
.tag.end {
  transform: translateX(calc(-100% + 12px));
}
.track {
  display: flex;
  align-items: flex-end;
  gap: 1px;
  height: 34px;
  cursor: pointer;
  border-radius: var(--radius-sm);
  touch-action: none;
}
.track:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 4px;
}
.cell {
  position: relative;
  flex: 1 1 0;
  min-width: 2px;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.cell.chapter {
  margin-left: 3px;
}
.bar {
  display: block;
  height: 6px;
  background: var(--line-strong);
}
.cell.on .bar {
  background: var(--ink);
}
.cell.here .bar {
  height: 12px;
  border-radius: 2px;
}
.dot {
  position: absolute;
  top: 2px;
  left: 50%;
  width: 7px;
  height: 7px;
  margin-left: -3.5px;
  border-radius: 50%;
  background: var(--ink);
}
small {
  position: absolute;
  bottom: -6px;
  left: 0;
  font: var(--type-ui-caption);
  font-size: 10px;
  color: var(--ink-faint);
}
.follow {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.switch {
  appearance: none;
  position: relative;
  flex: none;
  width: 34px;
  height: 20px;
  margin: 0;
  border-radius: var(--radius-pill);
  background: var(--line-control);
  cursor: pointer;
}
.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--sheet);
  transition: transform 0.15s;
}
.switch:checked {
  background: var(--ink);
}
.switch:checked::after {
  transform: translateX(14px);
}
.switch:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
