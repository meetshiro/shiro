<script setup lang="ts">
import { bookNames, type ReadingLevel, type ReadingPart } from '@shiro/core'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoard } from '../../composables/useBoard'
import { useSchoolYear } from '../../composables/useSchoolYear'
import { useProseStore } from '../../stores/prose'
import { useWorkspaceStore } from '../../stores/workspace'

// Board › Charts › Reading level: how hard each chapter reads against the book's readers. Each chapter
// is graded as one text (prose store `reading`, counted in the prose worker), drawn as a bar on a
// scale of school years with the readers' band shaded behind it and its scenes as ticks. The
// chart is a table: its names open the chapter or the scene in Write, and its cells say the grade
// and the level in words. The Board's filter keeps the scenes it matches; grades stay those of
// the whole chapter.
const props = defineProps<{ sceneIds: string[] }>()
const emit = defineEmits<{ open: [id: string]; openChapter: [id: string] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const prose = useProseStore()
const board = useBoard()
const { schoolYear, levelOf } = useSchoolYear()

onBeforeUnmount(prose.watchGrades())

const reading = computed(() => prose.reading)
const target = computed(() => prose.settings.targetGrade)
const floor = computed(() => prose.settings.floorGrade)
const level = computed(() => levelOf(floor.value, target.value))
const sections = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !!v && bookNames(v.project, v.series).scene === 'section'
})
const showScenes = ref(false)

const titleOf = (id: string) => workspace.vault?.node(id)?.title ?? ''
const gradeName = (p: ReadingPart) => (p.grade === null ? '' : schoolYear(p.grade))

interface Row extends ReadingPart {
  title: string
  scenes: (ReadingPart & { title: string })[]
}
/** Chapters as shown: with the Board's filter, those with a scene it matches, and those scenes. */
const rows = computed<Row[]>(() => {
  const r = reading.value
  if (!r) return []
  const keep = new Set(props.sceneIds)
  const filtered = board.filtered.value
  return r.chapters
    .map((c) => ({
      ...c,
      title: titleOf(c.id),
      scenes: c.scenes
        .filter((s) => !filtered || keep.has(s.id))
        .map((s) => ({ ...s, title: titleOf(s.id) })),
    }))
    .filter((c) => !filtered || c.scenes.length)
})

// ---------------------------------------------------------------- the summary

const whole = computed(() => {
  const b = reading.value?.book
  if (!b) return ''
  return b.level === 'short'
    ? t('board.reading.whole.short')
    : t(`board.reading.whole.${b.level}`, { grade: gradeName(b), level: level.value })
})
/** How far a grade is from the readers' band, to put the furthest chapters first. */
const drift = (p: ReadingPart) =>
  p.grade === null
    ? 0
    : p.level === 'young'
      ? floor.value - p.grade
      : Math.max(0, p.grade - target.value)
const away = computed(() =>
  rows.value
    .filter((c) => c.level === 'fair' || c.level === 'hard' || c.level === 'young')
    .sort((a, b) => drift(b) - drift(a)),
)
const sentence = (c: Row) =>
  t(`board.reading.chapter.${c.level}`, {
    name: c.title,
    grade: gradeName(c),
    level: level.value,
  })

// ---------------------------------------------------------------- the scale

/** The scale's top grade: past the readers' band and the hardest part, within school years. */
const top = computed(() => {
  const grades = (reading.value?.chapters ?? [])
    .flatMap((c) => [c.grade, ...c.scenes.map((s) => s.grade)])
    .filter((g): g is number => g !== null)
  return Math.min(20, Math.max(12, target.value + 4, Math.ceil(Math.max(0, ...grades)) + 1))
})
const at = (grade: number) => `${(100 * Math.min(grade, top.value)) / top.value}%`
const band = computed(() => ({
  left: at(floor.value),
  width: `calc(${at(target.value)} - ${at(floor.value)})`,
}))

const LEVEL_WORDS: Record<ReadingLevel, string> = {
  good: 'board.reading.levels.good',
  fair: 'board.reading.levels.fair',
  hard: 'board.reading.levels.hard',
  young: 'board.reading.levels.young',
  short: 'board.reading.levels.short',
}
const levelWord = (p: ReadingPart) => t(LEVEL_WORDS[p.level])
const tick = (s: ReadingPart & { title: string }) =>
  t('board.reading.at', { name: s.title, grade: gradeName(s) })

/** A chapter opens its page in Write; the loose scenes before the first chapter, the first. */
function openChapter(c: Row) {
  if (c.id === workspace.vault?.manuscript.id) {
    const first = c.scenes[0]
    if (first) emit('open', first.id)
  } else emit('openChapter', c.id)
}
</script>

<template>
  <section class="reading" :aria-label="t('board.reading.title')" data-testid="board-reading">
    <p v-if="!reading" class="muted" role="status">{{ t('board.reading.counting') }}</p>
    <template v-else>
      <div class="summary">
        <p class="whole" :class="reading.book.level" data-testid="reading-whole">{{ whole }}</p>
        <p v-if="away.length" class="away">
          {{ t('board.reading.drifting', { n: away.length }, away.length) }}
        </p>
        <p v-else-if="reading.book.level !== 'short'" class="away">
          {{ t('board.reading.allGood') }}
        </p>
        <ul v-if="away.length" class="drifts" data-testid="reading-drifts">
          <li v-for="c in away.slice(0, 3)" :key="c.id">
            <button type="button" class="link" @click="openChapter(c)">{{ sentence(c) }}</button>
          </li>
        </ul>
        <p class="muted">{{ t('board.reading.how') }}</p>
      </div>

      <div class="bar">
        <button
          type="button"
          class="shiro-button"
          :aria-pressed="showScenes"
          data-testid="reading-scenes"
          @click="showScenes = !showScenes"
        >
          {{ sections ? t('board.reading.showSections') : t('board.reading.showScenes') }}
        </button>
      </div>

      <div class="scroll">
        <table class="chart" data-testid="reading-chart">
          <caption class="sr-only">
            {{
              t('board.reading.chart', { level })
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                {{ sections ? t('board.reading.nameSections') : t('board.reading.name') }}
              </th>
              <th scope="col">{{ t('board.reading.grade') }}</th>
              <th scope="col" class="track-head">
                <span class="sr-only">{{ t('board.reading.bar') }}</span>
                <span class="scale" aria-hidden="true">
                  <span class="mark" :style="{ left: at(target) }">{{ schoolYear(target) }}</span>
                  <span v-if="floor > 0" class="mark floor" :style="{ left: at(floor) }">{{
                    schoolYear(floor)
                  }}</span>
                </span>
              </th>
              <th scope="col" class="num">{{ t('board.reading.words') }}</th>
            </tr>
          </thead>
          <tbody v-for="c in rows" :key="c.id">
            <tr class="chapter" :data-chapter="c.id" :data-level="c.level">
              <th scope="row">
                <button type="button" class="name" @click="openChapter(c)">{{ c.title }}</button>
              </th>
              <td class="grade" :class="c.level">
                <span v-if="c.grade !== null" class="g">{{ gradeName(c) }}</span>
                <span class="lv">{{ levelWord(c) }}</span>
              </td>
              <td class="track-cell">
                <div class="track" aria-hidden="true">
                  <span class="band" :style="band" />
                  <span
                    v-if="c.grade !== null"
                    class="fill"
                    :class="c.level"
                    :style="{ width: at(c.grade) }"
                  />
                  <span
                    v-for="s in c.scenes.filter((x) => x.grade !== null)"
                    :key="s.id"
                    class="tick"
                    :style="{ left: at(s.grade!) }"
                    :title="tick(s)"
                    @click="emit('open', s.id)"
                  />
                </div>
              </td>
              <td class="num">{{ n(c.words, 'count') }}</td>
            </tr>
            <template v-if="showScenes">
              <tr
                v-for="s in c.scenes"
                :key="s.id"
                class="scene"
                :data-scene="s.id"
                :data-level="s.level"
              >
                <th scope="row">
                  <button type="button" class="name" @click="emit('open', s.id)">
                    {{ s.title }}
                  </button>
                </th>
                <td class="grade" :class="s.level">
                  <span v-if="s.grade !== null" class="g">{{ gradeName(s) }}</span>
                  <span class="lv">{{ levelWord(s) }}</span>
                </td>
                <td class="track-cell">
                  <div class="track thin" aria-hidden="true">
                    <span class="band" :style="band" />
                    <span
                      v-if="s.grade !== null"
                      class="fill"
                      :class="s.level"
                      :style="{ width: at(s.grade) }"
                    />
                  </div>
                </td>
                <td class="num">{{ n(s.words, 'count') }}</td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<style scoped>
.reading {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  overflow: auto;
}
.summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 72ch;
}
.summary p,
.drifts {
  margin: 0;
}
.whole {
  font: var(--type-ui-heading);
  color: var(--ink);
}
.away {
  font: var(--type-ui-body);
  color: var(--ink);
}
.drifts {
  padding-left: 18px;
  font: var(--type-ui-body);
}
.drifts .link {
  text-align: left;
}
.muted {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.bar {
  display: flex;
  gap: 8px;
}
.scroll {
  overflow-x: auto;
  max-width: 100%;
}
.chart {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  font: var(--type-ui-body);
  color: var(--ink);
}
.chart th,
.chart td {
  padding: 4px 8px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: middle;
}
.chart thead th {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.chart tbody th {
  font-weight: normal;
  width: 28%;
}
.num {
  text-align: right !important;
  font: var(--type-mono-count);
  color: var(--ink-muted);
  white-space: nowrap;
}
.name {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.name:hover {
  text-decoration: underline;
}
.chapter .name {
  font: var(--type-ui-body-strong);
}
.scene th {
  padding-left: 24px;
}
.grade {
  white-space: nowrap;
}
.grade .g {
  font: var(--type-ui-body-strong);
  margin-right: 6px;
}
.grade .lv {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.grade.good .g {
  color: var(--success);
}
.grade.fair .g,
.grade.young .g {
  color: var(--warning);
}
.grade.hard .g {
  color: var(--danger);
}
.track-head {
  width: 40%;
}
.scale {
  position: relative;
  display: block;
  height: 16px;
}
.scale .mark {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}
.track {
  position: relative;
  height: 14px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
}
.track.thin {
  height: 8px;
}
.band {
  position: absolute;
  top: 0;
  bottom: 0;
  background: color-mix(in srgb, var(--success) 22%, transparent);
  border-left: 1px solid var(--success);
  border-right: 1px solid var(--success);
}
.fill {
  position: absolute;
  left: 0;
  top: 3px;
  bottom: 3px;
  border-radius: var(--radius-sm);
}
.thin .fill {
  top: 2px;
  bottom: 2px;
}
.fill.good {
  background: var(--success);
}
.fill.fair,
.fill.young {
  background: var(--warning);
}
.fill.hard {
  background: var(--danger);
}
.tick {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 3px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--ink);
  cursor: pointer;
}
</style>
