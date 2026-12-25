<script setup lang="ts">
import {
  activeMs,
  AUTHOR_KINDS,
  authorKindOf,
  editedPassages,
  readAuthorLog,
  Replay,
  SESSION_GAP,
  spliceRuns,
  tallyWords,
  verifyChain,
  type AuthorKind,
  type AuthorRun,
  type LogLine,
} from '@shiro/core'
import {
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { KIND_COLOR, percentOf } from '../../authorship'
import { useWorkspaceStore } from '../../stores/workspace'
import { pagePoint, pageRect } from '../../uiZoom'

// Replay: a scene's writing played back from the authorship log, the text rebuilding itself with
// each origin's colour, under a timeline of the writing sessions. Long pauses are squeezed out,
// so an afternoon plays in a minute; each saved change is typed out over its own moment.
const props = defineProps<{ scene: string | null; title: string }>()
const emit = defineEmits<{ close: [] }>()
const { t, d } = useI18n()
const workspace = useWorkspaceStore()

/** The longest a saved change takes to play at 1×, and the pause shown between sessions. */
const STEP_CAP = 4000
const BREAK = 1500
const SPEEDS = [1, 4, 16, 64] as const
const BUCKETS = 120

const open = computed({
  get: () => !!props.scene,
  set: (v) => {
    if (!v) emit('close')
  },
})

const lines = shallowRef<LogLine[]>([])
const replay = shallowRef<Replay | null>(null)
const loading = ref(false)
const intact = ref<boolean | null>(null)
/** Where each line starts on the squeezed timeline, how long it plays, and its session. */
const starts = shallowRef<number[]>([])
const durs = shallowRef<number[]>([])
const sessionOf = shallowRef<number[]>([])
const sessionStarts = shallowRef<number[]>([])
const total = ref(0)
// Playback state comes before the watcher below, which runs during setup and calls stop().
const pos = ref(0)
const playing = ref(false)
const speed = ref<(typeof SPEEDS)[number]>(4)
let raf = 0
let lastTick = 0

watch(
  () => props.scene,
  async (id) => {
    stop()
    lines.value = []
    replay.value = null
    intact.value = null
    if (!id || !workspace.vault) return
    loading.value = true
    try {
      const log = await readAuthorLog(workspace.vault.fs, id)
      layout(log)
      lines.value = log
      replay.value = new Replay(log)
      pos.value = total.value
      void verifyChain(log).then((r) => (intact.value = r.ok))
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

function layout(log: LogLine[]) {
  const s: number[] = []
  const du: number[] = []
  const so: number[] = []
  const ss: number[] = []
  let at = 0
  let session = -1
  log.forEach((l, i) => {
    const prev = log[i - 1]
    if (!prev || l.t - prev.t > SESSION_GAP) {
      session++
      if (prev) at += BREAK
      ss.push(i)
    }
    const next = log[i + 1]
    const gap = next && next.t - l.t <= SESSION_GAP ? next.t - l.t : 1000
    s.push(at)
    du.push(Math.max(250, Math.min(STEP_CAP, gap)))
    so.push(session)
    at += du[i]!
  })
  starts.value = s
  durs.value = du
  sessionOf.value = so
  sessionStarts.value = ss
  total.value = at
}

// ---------------------------------------------------------------- playback

function lineAt(p: number): number {
  const s = starts.value
  let lo = 0
  let hi = s.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (s[mid]! <= p) lo = mid
    else hi = mid - 1
  }
  return lo
}

function tick(now: number) {
  const dt = Math.min(100, now - lastTick)
  lastTick = now
  pos.value = Math.min(total.value, pos.value + dt * speed.value)
  if (pos.value >= total.value) playing.value = false
  if (playing.value) raf = requestAnimationFrame(tick)
}
function play() {
  if (!lines.value.length) return
  if (pos.value >= total.value) pos.value = 0
  playing.value = true
  lastTick = performance.now()
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(tick)
}
function stop() {
  playing.value = false
  cancelAnimationFrame(raf)
}
const toggle = () => (playing.value ? stop() : play())
onBeforeUnmount(stop)

function seekLine(i: number) {
  const n = lines.value.length
  if (!n) return
  i = Math.max(0, Math.min(n - 1, i))
  pos.value = starts.value[i]! + durs.value[i]! - 1
}
function seekSession(step: number) {
  const ss = sessionStarts.value
  const cur = sessionOf.value[index.value] ?? 0
  stop()
  // Back goes to the start of this session first, as a music player does.
  const here = starts.value[ss[cur]!]!
  const n = step < 0 && pos.value > here + 1000 ? cur : cur + step
  const target = ss[Math.max(0, Math.min(ss.length - 1, n))]
  if (target !== undefined) pos.value = starts.value[target]!
}

// ---------------------------------------------------------------- what shows

const index = computed(() => (lines.value.length ? lineAt(pos.value) : -1))

/** The text at the playhead: the line before, with this line's change typed out so far. */
const shown = computed(() => {
  const r = replay.value
  const i = index.value
  if (!r || i < 0) return null
  const line = lines.value[i]!
  const prev = i ? r.frame(i - 1) : { text: '', runs: [] as AuthorRun[], events: {} }
  const full = r.frame(i)
  const into = pos.value - starts.value[i]!
  const dur = durs.value[i]!
  // A deletion shows struck through for the first part of its moment, then goes.
  const striking = line.del > 0 && into < dur * 0.35
  // Only the writer's typing is typed out: a paste, Shiro's text or text from before the record
  // arrived all at once.
  const typed = (line.o ?? []).some(([, , o]) => o === 'typed')
  const typing = typed ? Math.min(dur * 0.9, Math.max(300, line.ins.length * 45)) : 1
  const typedFrom = line.del ? dur * 0.35 : 0
  const k = striking
    ? 0
    : Math.min(line.ins.length, Math.round(((into - typedFrom) / typing) * line.ins.length))
  if (striking)
    return {
      text: prev.text,
      runs: prev.runs,
      events: full.events,
      fresh: null as [number, number] | null,
      gone: [line.at, line.at + line.del] as [number, number],
      caret: line.at,
    }
  if (k >= line.ins.length)
    return {
      text: full.text,
      runs: full.runs,
      events: full.events,
      fresh: line.ins.length ? ([line.at, line.at + line.ins.length] as [number, number]) : null,
      gone: null,
      caret: line.at + line.ins.length,
    }
  const ins = (line.o ?? [])
    .filter(([from]) => from < k)
    .map(([from, to, o, id]) => ({ from, to: Math.min(to, k), o, ...(id ? { id } : {}) }))
  return {
    text: prev.text.slice(0, line.at) + line.ins.slice(0, k) + prev.text.slice(line.at + line.del),
    runs: spliceRuns(prev.runs, line.at, line.del, k, ins),
    events: full.events,
    fresh: [line.at, line.at + k] as [number, number],
    gone: null,
    caret: line.at + k,
  }
})

interface Piece {
  text: string
  kind: AuthorKind
  fresh: boolean
  gone: boolean
  caret: boolean
}

/** The text as paragraphs of pieces, each with one origin. */
const paragraphs = computed<Piece[][]>(() => {
  const s = shown.value
  if (!s) return []
  const edited = editedPassages(s.runs, s.events)
  const cuts = new Set<number>([0, s.text.length, s.caret])
  for (const r of s.runs) cuts.add(r.from).add(r.to)
  for (const x of [s.fresh, s.gone]) if (x) cuts.add(x[0]).add(x[1])
  const points = [...cuts].filter((c) => c >= 0 && c <= s.text.length).sort((a, b) => a - b)
  const out: Piece[][] = [[]]
  let ri = 0
  for (let j = 0; j < points.length; j++) {
    const a = points[j]!
    const b = points[j + 1]
    if (a === s.caret)
      out[out.length - 1]!.push({ text: '', kind: 'typed', fresh: false, gone: false, caret: true })
    if (b === undefined || b <= a) continue
    while (ri < s.runs.length && s.runs[ri]!.to <= a) ri++
    const run = s.runs[ri] && s.runs[ri]!.from <= a ? s.runs[ri] : undefined
    const base = {
      kind: authorKindOf(run, edited),
      fresh: !!s.fresh && a >= s.fresh[0] && b <= s.fresh[1],
      gone: !!s.gone && a >= s.gone[0] && b <= s.gone[1],
      caret: false,
    }
    s.text
      .slice(a, b)
      .split('\n')
      .forEach((part, n) => {
        if (n) out.push([])
        if (part) out[out.length - 1]!.push({ ...base, text: part })
      })
  }
  return out
})

const page = ref<HTMLElement>()
watch(
  () => shown.value?.caret,
  async () => {
    if (!playing.value) return
    await nextTick()
    page.value?.querySelector('.caret')?.scrollIntoView({ block: 'nearest' })
  },
)

// ---------------------------------------------------------------- the side and the timeline

const num = (x: number) => x.toLocaleString(workspace.vault?.project.language ?? 'en')
const current = computed(() => (index.value >= 0 ? lines.value[index.value]! : null))
const sessionCount = computed(() => sessionStarts.value.length)

/** Words by origin at the playhead, counted on the full line so it does not flicker. */
const tally = computed(() => {
  const r = replay.value
  const i = index.value
  if (!r || i < 0) return null
  const f = r.frame(i)
  return tallyWords(f.text, f.runs, f.events)
})
const tallyTotal = computed(() =>
  tally.value ? AUTHOR_KINDS.reduce((n, k) => n + tally.value![k], 0) : 0,
)

function duration(ms: number): string {
  const m = Math.round(ms / 60000)
  if (m < 1) return t('authorship.underMinute')
  return m >= 60
    ? t('authorship.hours', { h: Math.floor(m / 60), m: m % 60 })
    : t('authorship.minutes', { m }, m)
}
const stats = computed(() => {
  const l = lines.value
  if (!l.length) return null
  return {
    sessions: sessionCount.value,
    active: duration(activeMs(l.map((x) => x.t))),
    from: d(new Date(l[0]!.t), 'day'),
    to: d(new Date(l.at(-1)!.t), 'day'),
  }
})

const sessions = computed(() =>
  sessionStarts.value.map((first, n) => {
    const last = (sessionStarts.value[n + 1] ?? lines.value.length) - 1
    let added = 0
    let removed = 0
    for (let i = first; i <= last; i++) {
      added += lines.value[i]!.ins.length
      removed += lines.value[i]!.del
    }
    return {
      n,
      first,
      start: lines.value[first]!.t,
      end: lines.value[last]!.t,
      added,
      removed,
      left: (100 * starts.value[first]!) / (total.value || 1),
      width:
        (100 * (starts.value[last]! + durs.value[last]! - starts.value[first]!)) /
        (total.value || 1),
    }
  }),
)

type Origin = 'typed' | 'pasted' | 'generated' | 'assisted' | 'unrecorded'
const TRACK: Origin[] = ['typed', 'pasted', 'assisted', 'generated', 'unrecorded']

/** The timeline's bars: characters added by origin above the line, taken out below. */
const buckets = computed(() => {
  const n = BUCKETS
  const out = Array.from({ length: n }, () => ({
    add: { typed: 0, pasted: 0, generated: 0, assisted: 0, unrecorded: 0 } as Record<
      Origin,
      number
    >,
    del: 0,
  }))
  lines.value.forEach((l, i) => {
    const b = out[Math.min(n - 1, Math.floor((starts.value[i]! / (total.value || 1)) * n))]!
    let known = 0
    for (const [from, to, o] of l.o ?? []) {
      b.add[o] += to - from
      known += to - from
    }
    b.add.unrecorded += Math.max(0, l.ins.length - known)
    b.del += l.del
  })
  const max = Math.max(1, ...out.map((b) => Object.values(b.add).reduce((x, y) => x + y, 0)))
  const maxDel = Math.max(1, ...out.map((b) => b.del))
  return out.map((b) => {
    const sum = Object.values(b.add).reduce((x, y) => x + y, 0)
    const h = sum ? Math.max(8, 100 * Math.sqrt(sum / max)) : 0
    return {
      parts: TRACK.filter((o) => b.add[o]).map((o) => ({ o, h: (h * b.add[o]) / sum })),
      del: b.del ? Math.max(10, 100 * Math.sqrt(b.del / maxDel)) : 0,
    }
  })
})

const progress = computed(() => (total.value ? (100 * pos.value) / total.value : 0))
const track = ref<HTMLElement>()
const hoverAt = ref<{ x: number; label: string } | null>(null)
let dragging = false

function posFrom(e: PointerEvent): number {
  const box = track.value!.getBoundingClientRect()
  return Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * total.value
}
function onDown(e: PointerEvent) {
  if (!lines.value.length) return
  dragging = true
  stop()
  track.value?.setPointerCapture(e.pointerId)
  pos.value = posFrom(e)
}
function onMove(e: PointerEvent) {
  if (!lines.value.length || !track.value) return
  const p = posFrom(e)
  hoverAt.value = {
    x: pagePoint(e).x - pageRect(track.value).left,
    label: d(new Date(lines.value[lineAt(p)]!.t), 'long'),
  }
  if (dragging) pos.value = p
}
function onUp(e: PointerEvent) {
  dragging = false
  track.value?.releasePointerCapture(e.pointerId)
}

function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement).closest('input, select, textarea')) return
  if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) toggle()
  else if (e.key === 'ArrowRight') {
    stop()
    if (e.shiftKey) seekSession(1)
    else seekLine(index.value + 1)
  } else if (e.key === 'ArrowLeft') {
    stop()
    if (e.shiftKey) seekSession(-1)
    else seekLine(index.value - 1)
  } else if (e.key === 'Home') {
    stop()
    pos.value = 0
  } else if (e.key === 'End') {
    stop()
    pos.value = total.value
  } else return
  e.preventDefault()
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="replay" data-testid="authorship-replay-dialog" @keydown="onKey">
        <header class="head">
          <div class="titles">
            <p class="kicker">{{ t('authorship.replay.title') }}</p>
            <DialogTitle class="scene">{{ title || t('write.untitled') }}</DialogTitle>
            <DialogDescription class="meta">
              <template v-if="stats">
                {{
                  t(
                    stats.from === stats.to
                      ? 'authorship.replay.metaDay'
                      : 'authorship.replay.meta',
                    {
                      sessions: t(
                        'authorship.replay.sessions',
                        { n: stats.sessions },
                        stats.sessions,
                      ),
                      active: stats.active,
                      from: stats.from,
                      to: stats.to,
                    },
                  )
                }}
              </template>
              <template v-else>{{ t('authorship.replay.lede') }}</template>
            </DialogDescription>
          </div>
          <span
            v-if="intact !== null"
            class="badge"
            :class="{ bad: !intact }"
            data-testid="replay-intact"
          >
            <ShieldCheck v-if="intact" :size="14" :stroke-width="1.8" aria-hidden="true" />
            <ShieldAlert v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ intact ? t('authorship.intact') : t('authorship.broken') }}
          </span>
          <DialogClose class="close" :aria-label="t('write.close')">
            <X :size="20" :stroke-width="1.8" aria-hidden="true" />
          </DialogClose>
        </header>

        <div class="body">
          <div ref="page" class="page" :lang="workspace.vault?.project.language">
            <p v-if="loading" class="empty">{{ t('states.loading') }}</p>
            <p v-else-if="!lines.length" class="empty">{{ t('authorship.replay.empty') }}</p>
            <div v-else class="text" data-testid="replay-text">
              <p v-for="(para, i) in paragraphs" :key="i">
                <template v-for="(piece, j) in para" :key="j">
                  <span
                    v-if="piece.caret"
                    class="caret"
                    :class="{ live: playing }"
                    aria-hidden="true"
                  />
                  <span
                    v-else
                    :class="['pc', `k-${piece.kind}`, { fresh: piece.fresh, gone: piece.gone }]"
                    >{{ piece.text }}</span
                  >
                </template>
              </p>
            </div>
          </div>

          <aside v-if="lines.length" class="side pane-edge-start">
            <section class="now">
              <p class="kicker">{{ t('authorship.replay.now') }}</p>
              <p v-if="current" class="when" aria-live="off">
                {{ d(new Date(current.t), 'long') }}
              </p>
              <p v-if="current" class="small">
                {{
                  t('authorship.replay.sessionOf', {
                    n: (sessionOf[index] ?? 0) + 1,
                    of: sessionCount,
                  })
                }}
              </p>
            </section>
            <section v-if="tally" class="mix">
              <p class="kicker">
                {{ t('authorship.replay.mix', { n: num(tallyTotal) }, tallyTotal) }}
              </p>
              <div class="bar" aria-hidden="true">
                <span
                  v-for="k in AUTHOR_KINDS.filter((x) => tally![x])"
                  :key="k"
                  :style="{ flexGrow: tally[k], background: KIND_COLOR[k] }"
                />
              </div>
              <ul>
                <li v-for="k in AUTHOR_KINDS.filter((x) => tally![x])" :key="k">
                  <span class="dot" :style="{ background: KIND_COLOR[k] }" aria-hidden="true" />
                  <span class="label">{{ t(`authorship.kinds.${k}`) }}</span>
                  <span class="n">{{
                    t('authorship.percent', { n: percentOf(tally[k], tallyTotal) })
                  }}</span>
                </li>
              </ul>
            </section>
            <section class="sessions">
              <p class="kicker">{{ t('authorship.replay.sessionsTitle') }}</p>
              <ol>
                <li v-for="s in sessions" :key="s.n">
                  <button
                    type="button"
                    :class="{ on: (sessionOf[index] ?? -1) === s.n }"
                    @click="(stop(), (pos = starts[s.first]!))"
                  >
                    <span class="date">{{ d(new Date(s.start), 'long') }}</span>
                    <span class="small">
                      {{ duration(s.end - s.start) }} ·
                      {{ t('authorship.replay.added', { n: num(s.added) }, s.added) }}
                    </span>
                  </button>
                </li>
              </ol>
            </section>
          </aside>
        </div>

        <footer v-if="lines.length" class="transport">
          <div class="buttons">
            <button
              type="button"
              class="round"
              :aria-label="playing ? t('authorship.replay.pause') : t('authorship.replay.play')"
              data-testid="replay-play"
              @click="toggle"
            >
              <Pause v-if="playing" :size="16" :stroke-width="1.8" aria-hidden="true" />
              <Play v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="ghost"
              :aria-label="t('authorship.replay.previous')"
              @click="seekSession(-1)"
            >
              <SkipBack :size="16" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="ghost"
              :aria-label="t('authorship.replay.next')"
              @click="seekSession(1)"
            >
              <SkipForward :size="16" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="ghost"
              :aria-label="t('authorship.replay.restart')"
              @click="(stop(), (pos = 0), play())"
            >
              <RotateCcw :size="16" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </div>
          <div
            ref="track"
            class="track"
            role="slider"
            tabindex="0"
            :aria-label="t('authorship.replay.timeline')"
            :aria-valuemin="1"
            :aria-valuemax="lines.length"
            :aria-valuenow="index + 1"
            :aria-valuetext="current ? d(new Date(current.t), 'long') : ''"
            @pointerdown="onDown"
            @pointermove="onMove"
            @pointerup="onUp"
            @pointerleave="hoverAt = null"
          >
            <span
              v-for="s in sessions"
              :key="s.n"
              class="band"
              :style="{ left: `${s.left}%`, width: `${s.width}%` }"
            />
            <div class="bars">
              <div v-for="(b, i) in buckets" :key="i" class="col">
                <div class="up">
                  <span
                    v-for="p in b.parts"
                    :key="p.o"
                    :style="{ height: `${p.h}%`, background: KIND_COLOR[p.o] }"
                  />
                </div>
                <div class="down"><span v-if="b.del" :style="{ height: `${b.del}%` }" /></div>
              </div>
            </div>
            <span class="played" :style="{ width: `${progress}%` }" />
            <span class="head-line" :style="{ left: `${progress}%` }" />
            <span v-if="hoverAt" class="tip" :style="{ left: `${hoverAt.x}px` }">{{
              hoverAt.label
            }}</span>
          </div>
          <div class="speeds" role="radiogroup" :aria-label="t('authorship.replay.speed')">
            <button
              v-for="s in SPEEDS"
              :key="s"
              type="button"
              role="radio"
              :aria-checked="speed === s"
              :class="{ on: speed === s }"
              @click="speed = s"
            >
              {{ t('authorship.replay.times', { n: s }) }}
            </button>
          </div>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.replay {
  position: fixed;
  inset: 24px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  max-width: 1180px;
  margin: 0 auto;
  overflow: hidden;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  animation: replay-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.replay:focus {
  outline: none;
}
.head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 20px 24px 16px 32px;
}
.titles {
  flex: 1;
  min-width: 0;
}
.kicker {
  margin: 0 0 4px;
  font: var(--type-overline);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.scene {
  /* Room for the serif's descenders, which an ellipsis crops at its edge; the margin keeps the layout. */
  margin: -0.2em 0;
  padding-block: 0.2em;
  font: var(--type-book-title);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
  font: var(--type-ui-meta);
  font-weight: 500;
  white-space: nowrap;
}
.badge.bad {
  background: color-mix(in srgb, var(--warning) 14%, transparent);
  color: var(--warning);
}
.close {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
}
.close:hover {
  background: var(--hover);
  color: var(--ink);
}
.body {
  flex: 1;
  display: flex;
  min-height: 0;
}
.page {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 40px 48px 80px;
  background: var(--sheet);
}
.text {
  max-width: var(--page-measure);
  margin: 0 auto;
  font: var(--type-manuscript-body);
  color: var(--ink);
  font-kerning: normal;
  hyphens: auto;
}
.text p {
  margin: 0 0 16px;
  min-height: 1em;
}
.pc {
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  transition: background-color 600ms ease;
}
.k-pasted {
  background: color-mix(in srgb, var(--label-ochre) 15%, transparent);
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--label-ochre) 75%, transparent);
}
.k-generated {
  background: color-mix(in srgb, var(--ai) 14%, transparent);
  box-shadow: inset 0 -2px 0 var(--ai);
}
.k-assisted {
  background: color-mix(in srgb, var(--label-indigo) 8%, transparent);
  box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--label-indigo) 70%, transparent);
}
.k-edited {
  background: color-mix(in srgb, var(--label-plum) 13%, transparent);
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--label-plum) 70%, transparent);
}
.k-unrecorded {
  color: var(--ink-muted);
}
.fresh {
  background: color-mix(in srgb, var(--ruler) 100%, transparent);
  animation: fresh 1.2s ease-out;
}
.fresh.k-pasted,
.fresh.k-generated,
.fresh.k-assisted {
  animation: none;
}
.gone {
  color: var(--danger);
  text-decoration: line-through;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  box-shadow: none;
}
.caret {
  display: inline-block;
  width: 2px;
  height: 1.1em;
  margin: 0 -1px;
  vertical-align: text-bottom;
  border-radius: 1px;
  background: var(--vermilion);
}
.caret.live {
  animation: blink 1s steps(2) infinite;
}
.empty {
  max-width: var(--page-measure);
  margin: 80px auto;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: center;
}
.side {
  width: 280px;
  flex: none;
  overflow-y: auto;
  padding: 24px;
  background-color: var(--panel);
}
.side section + section {
  margin-top: 24px;
}
.when {
  margin: 0;
  font: var(--type-card-title);
  color: var(--ink);
}
.small {
  display: block;
  margin: 2px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.bar {
  display: flex;
  gap: 2px;
  height: 8px;
  margin: 8px 0 10px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.bar span {
  flex-basis: 0;
  min-width: 3px;
  transition: flex-grow 300ms ease;
}
.mix ul,
.sessions ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
.mix li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.mix .label {
  flex: 1;
}
.mix .n {
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
}
.sessions button {
  display: block;
  width: 100%;
  margin: 0 0 2px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  text-align: left;
}
.sessions button:hover {
  background: var(--hover);
}
.sessions button.on {
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.sessions .date {
  font: var(--type-ui-body-strong);
  font-size: 15px;
  color: var(--ink);
}
.transport {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 24px 18px;
  background: var(--sheet);
}
.buttons {
  display: flex;
  align-items: center;
  gap: 4px;
}
.round {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: var(--ink);
  color: var(--on-ink);
}
.ghost {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink-muted);
}
.ghost:hover {
  background: var(--hover);
  color: var(--ink);
}
.track {
  position: relative;
  flex: 1;
  height: 56px;
  cursor: pointer;
  touch-action: none;
  border-radius: var(--radius-md);
}
.band {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
}
.bars {
  position: absolute;
  inset: 4px 0;
  display: flex;
  gap: 1px;
  pointer-events: none;
}
.col {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.up {
  flex: 3;
  display: flex;
  flex-direction: column-reverse;
  border-bottom: 1px solid var(--line-strong);
}
.up span {
  display: block;
  min-height: 1px;
  border-radius: 1px;
}
.down {
  flex: 1;
}
.down span {
  display: block;
  border-radius: 1px;
  background: var(--ink-faint);
  opacity: 0.5;
}
.played {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: var(--radius-md) 0 0 var(--radius-md);
  background: color-mix(in srgb, var(--ink) 5%, transparent);
  pointer-events: none;
}
.head-line {
  position: absolute;
  top: -4px;
  bottom: -4px;
  width: 2px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--vermilion);
  pointer-events: none;
}
.head-line::before {
  content: '';
  position: absolute;
  top: -3px;
  left: -4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--vermilion);
}
.tip {
  position: absolute;
  bottom: calc(100% + 10px);
  transform: translateX(-50%);
  padding: 4px 8px;
  border-radius: var(--radius-md);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
  pointer-events: none;
}
.speeds {
  display: flex;
  padding: 2px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.speeds button {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 28px;
  font-variant-numeric: tabular-nums;
}
.speeds button.on {
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-card);
}
button:focus-visible,
.track:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
@keyframes replay-in {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.99);
  }
}
@keyframes fresh {
  from {
    background: color-mix(in srgb, var(--vermilion) 22%, transparent);
  }
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .replay,
  .fresh,
  .caret.live {
    animation: none;
  }
  .pc,
  .bar span {
    transition: none;
  }
}
@media (max-width: 699px) {
  .replay {
    inset: 0;
    border-radius: 0;
  }
  .side {
    display: none;
  }
  .page {
    padding: 24px 20px 60px;
  }
  .transport {
    flex-wrap: wrap;
    gap: 10px;
  }
  .track {
    order: -1;
    flex-basis: 100%;
  }
}
</style>
