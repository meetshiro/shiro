import {
  lastNote,
  lastSentence,
  localDay,
  minuteCounts,
  sprintBase,
  sprintWords,
  usualPace,
  type Sprint,
  type SprintBase,
  type Vault,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { usePresenceStore } from './presence'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

const KEY = 'shiro.sprint'

/** What the writer chose last time, offered again on this device. */
export interface SprintPlan {
  minutes: number
  /** Words to reach; none for a sprint against the clock only. */
  target?: number
  /** Pomodoro: a break after each sprint, then the next sprint, for `rounds` sprints. */
  breaks: boolean
  breakMinutes: number
  rounds: number
  /** A soft chime when a sprint or a break ends. */
  chime: boolean
}

export const SPRINT_DEFAULTS: SprintPlan = {
  minutes: 25,
  breaks: false,
  breakMinutes: 5,
  rounds: 4,
  chime: true,
}
export const SPRINT_MINUTES = [10, 15, 25, 45, 60] as const

/** The sprint or break under way. Times are in milliseconds. */
interface Run {
  project: string
  phase: 'sprint' | 'break'
  /** 1 for the first sprint of a cycle. */
  round: number
  /** When this sprint started, for the history. */
  at: string
  /** When the phase ends; null while paused. */
  endsAt: number | null
  /** Time left when paused. */
  left: number
  /** The phase's whole length. */
  length: number
  base: SprintBase
  /** The scene the sprint is on, when it was started on one. */
  scene?: string
  /** Joined from another writer's sprint: it ends with theirs, with no break after. */
  joined?: boolean
  /** Words written during pauses, which do not count. */
  paused: number
  /** The words counted at the end of each full minute of writing, for the summary's minutes. */
  marks?: number[]
  /** This sprint's target: the plan's, or what the last sprint left to write. */
  target?: number
  /** Words when the pause started. */
  pausedAt?: number
}

interface Saved {
  plan?: Partial<SprintPlan>
  run?: Run | null
}

function load(): Saved {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
    // A sprint left running when the app closed is dropped once it is long over.
    const r = saved.run
    if (r && r.endsAt !== null && r.endsAt < Date.now() - 3_600_000) saved.run = null
    return saved
  } catch {
    return {}
  }
}

/**
 * The plan last used on this device, read now: another window of the app may have changed it
 * since this one started (the desk's tray offers it, docs/desk). Null before the first sprint.
 */
export function savedSprintPlan(): SprintPlan | null {
  const plan = load().plan
  return plan ? { ...SPRINT_DEFAULTS, ...plan } : null
}

/** Two soft notes, made on the spot: no sound file, nothing fetched. */
function twoNotes() {
  try {
    const ctx = new AudioContext()
    for (const [i, f] of [660, 880].entries()) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      const t = ctx.currentTime + i * 0.18
      o.frequency.value = f
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.12, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 1)
    }
    setTimeout(() => void ctx.close(), 1500)
  } catch {
    // No audio on this device: the summary still opens.
  }
}

/**
 * When time is up mid-sentence, the sprint waits for the sentence's end: a full stop or a new line,
 * or a pause in typing, and never longer than this. The words written meanwhile count.
 */
export const GRACE = 30_000
const QUIET = 3_000
let typedAt = 0
/** The last key typed ended a sentence. */
let typedEnd = true
if (typeof document !== 'undefined')
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.isComposing) return
      if (e.key.length !== 1 && e.key !== 'Enter' && e.key !== 'Backspace') return
      typedAt = Date.now()
      typedEnd = e.key === 'Enter' || /[.!?…]/.test(e.key)
    },
    { capture: true, passive: true },
  )

let chimeWith: (() => void) | null = null
/** Lets focus ring its own chime (a singing bowl, in with its music) while it is on; null undoes it. */
export function setSprintChime(fn: (() => void) | null) {
  chimeWith = fn
}
function chime() {
  if (chimeWith) chimeWith()
  else twoNotes()
}

/**
 * Writing sprints: a timed run with an optional word target, and with breaks, Pomodoro cycles.
 * Words come from the same daily tally as the goal ring, so a sprint counts toward the daily goal
 * and the streak like any other writing. Finished sprints go to `.shiro/stats/sprints.json`.
 */
export const useSprintStore = defineStore('sprint', () => {
  const workspace = useWorkspaceStore()
  const shiro = useShiroStore()
  const saved = load()

  const plan = ref<SprintPlan>({ ...SPRINT_DEFAULTS, ...saved.plan })
  /** True once the writer has started a sprint on this device: "like last time" means something. */
  const known = ref(!!saved.plan)
  /** The open project's finished sprints, oldest first, for the usual pace. */
  const history = ref<Sprint[]>([])
  /** Words a minute over recent sprints; null until there are a few. */
  const usual = computed(() => usualPace(history.value))
  watch(
    () => workspace.vault,
    async (v) => {
      history.value = []
      const list = v ? await v.readSprints().catch(() => []) : []
      if (workspace.vault === v) history.value = list
    },
    { immediate: true },
  )
  const run = ref<Run | null>(saved.run ?? null)
  /** Sprints finished in this cycle, for the summary. */
  const cycle = ref<Sprint[]>([])
  /** The last sentence of the scene when the last sprint ended: where the writer stopped. */
  const lastLine = ref('')
  /** Sprints of this cycle that were not recorded (ended in their first minute with nothing written). */
  const dropped = ref<string[]>([])
  /** A note can be left on the last sprint: it ran on a scene and was recorded. */
  const canNote = computed(() => {
    const last = cycle.value.at(-1)
    return !!last?.scene && !dropped.value.includes(last.at)
  })
  /** The summary after a sprint; stays open through the break that follows. */
  const summaryOpen = ref(false)
  const now = ref(Date.now())

  watch(
    [plan, run],
    () => {
      try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify({ plan: plan.value, run: run.value }))
      } catch {
        // Storage can be unavailable; the sprint then lasts for the session only.
      }
    },
    { deep: true },
  )

  /** The vault the sprint is recorded in, held so a switch to another project can still save it. */
  let vault: Vault | null = null
  watch(
    () => workspace.currentId,
    (id) => {
      const r = run.value
      if (!r) return
      if (id === r.project) vault = workspace.vault
      // Opening another project ends the sprint where it is.
      else if (id) void stop(true)
    },
    { immediate: true },
  )

  const here = computed(() => !!run.value && run.value.project === workspace.currentId)
  const paused = computed(() => !!run.value && run.value.endsAt === null)
  /** Time is up and the sprint waits for the end of the sentence being typed. */
  const grace = computed(() => {
    const r = run.value
    return !!r && r.phase === 'sprint' && r.endsAt !== null && now.value >= r.endsAt
  })
  /** The target of the sprint under way; none against the clock. */
  const target = computed(() => {
    const r = run.value
    return r?.phase === 'sprint' ? (r.target ?? plan.value.target) : undefined
  })
  /** Milliseconds left in the phase. */
  const left = computed(() => {
    const r = run.value
    if (!r) return 0
    return r.endsAt === null ? r.left : Math.max(0, r.endsAt - now.value)
  })
  const rawWords = () => (run.value ? sprintWords(workspace.days, run.value.base) : 0)
  const counted = (r: Run, raw: number) => Math.max(0, (r.pausedAt ?? raw) - r.paused)
  /** Words written in this sprint so far, as of the last save. */
  const words = computed(() => {
    const r = run.value
    return r && r.phase === 'sprint' && here.value ? counted(r, rawWords()) : 0
  })

  let timer: ReturnType<typeof setInterval> | undefined
  /** Set while a phase ends or begins, so the ticks in between do nothing. */
  let busy = false
  function tick() {
    now.value = Date.now()
    const r = run.value
    if (busy || !r || r.endsAt === null || !here.value) return
    if (r.phase === 'sprint') mark(r)
    if (r.endsAt > now.value) return
    if (r.phase === 'sprint' && midSentence(r)) return
    busy = true
    void timeUp().finally(() => (busy = false))
  }
  watch(
    () => !!run.value && !paused.value,
    (on) => {
      clearInterval(timer)
      if (on) timer = setInterval(tick, 250)
    },
    { immediate: true },
  )
  onScopeDispose(() => clearInterval(timer))

  /** Takes the count at each full minute of writing; the last minute is counted when it ends. */
  function mark(r: Run) {
    if (r.endsAt === null) return
    const full = Math.floor((r.length - Math.max(0, r.endsAt - now.value)) / 60_000)
    const marks = (r.marks ??= [])
    while (marks.length < full && (marks.length + 1) * 60_000 < r.length)
      marks.push(counted(r, rawWords()))
  }
  /** Still typing a sentence when time ran out, and not yet past the grace. */
  function midSentence(r: Run): boolean {
    if (r.endsAt === null || now.value >= r.endsAt + GRACE) return false
    return now.value - typedAt < QUIET && !typedEnd
  }

  async function baseNow(v: Vault): Promise<SprintBase> {
    await shiro.flushWriting()
    return sprintBase(await v.dayStats(), localDay())
  }

  async function begin(round: number, scene?: string, until?: number, aim?: number) {
    const v = workspace.vault
    const id = workspace.currentId
    if (!v || !id) return
    vault = v
    const length = until ? Math.max(1000, until - Date.now()) : plan.value.minutes * 60_000
    run.value = {
      project: id,
      phase: 'sprint',
      round,
      at: new Date().toISOString(),
      endsAt: Date.now() + length,
      left: length,
      length,
      base: await baseNow(v),
      paused: 0,
      marks: [],
      ...(aim || plan.value.target ? { target: aim || plan.value.target } : {}),
      ...(scene ? { scene } : {}),
      ...(until ? { joined: true } : {}),
    }
    now.value = Date.now()
  }

  /**
   * Starts a sprint, or a cycle of sprints and breaks, with this plan; on a scene when given. `carry`
   * is a target for this sprint only (what the last one left to write); the plan keeps its own.
   */
  async function start(p: Partial<SprintPlan> = {}, scene?: string, carry?: number) {
    plan.value = { ...plan.value, ...p }
    if (!plan.value.target) delete plan.value.target
    known.value = true
    cycle.value = []
    dropped.value = []
    summaryOpen.value = false
    // A sprint started in Write is on the scene open there, so its note finds it again.
    await begin(1, scene ?? workspace.lastScene ?? undefined, undefined, carry)
  }

  function pause() {
    const r = run.value
    if (!r || r.endsAt === null) return
    r.left = Math.max(0, r.endsAt - Date.now())
    r.endsAt = null
    if (r.phase === 'sprint') r.pausedAt = rawWords()
  }
  function resume() {
    const r = run.value
    if (!r || r.endsAt !== null) return
    r.endsAt = Date.now() + r.left
    if (r.pausedAt !== undefined) r.paused += Math.max(0, rawWords() - r.pausedAt)
    r.pausedAt = undefined
    now.value = Date.now()
  }

  /** Ends the sprint, records it and opens the summary; with breaks, the break starts. */
  async function finish(early: boolean) {
    const r = run.value
    if (!r || r.phase !== 'sprint') return
    const v = vault
    const inProject = here.value
    // Time in the grace after 0:00 counts as writing time too.
    const elapsed = Math.min(
      r.length + GRACE,
      r.length - (r.endsAt === null ? r.left : r.endsAt - Date.now()),
    )
    if (inProject) await shiro.flushWriting()
    const words = v ? counted(r, sprintWords(await v.dayStats(), r.base)) : 0
    const aim = r.target ?? plan.value.target
    const sprint: Sprint = {
      at: r.at,
      minutes: Math.max(1, Math.round(r.length / 60_000)),
      seconds: Math.round(elapsed / 1000),
      words,
      ...(aim ? { target: aim } : {}),
      ...(r.scene ? { scene: r.scene } : {}),
      ...(elapsed >= 120_000 ? { perMinute: minuteCounts(r.marks ?? [], words) } : {}),
    }
    lastLine.value = v && r.scene ? lastSentence(v.bodyOf(r.scene)) : ''
    if (inProject) await workspace.refreshToday()
    // A sprint stopped in its first minute with nothing written is not kept.
    if (v && (sprint.words > 0 || sprint.seconds >= 60)) {
      await v.addSprint(sprint)
      if (workspace.vault === v) history.value = [...history.value, sprint]
    } else dropped.value = [...dropped.value, sprint.at]
    cycle.value = [...cycle.value, sprint]
    if (!early && !r.joined && plan.value.breaks && r.round < plan.value.rounds) {
      const length = plan.value.breakMinutes * 60_000
      run.value = {
        ...r,
        phase: 'break',
        endsAt: Date.now() + length,
        left: length,
        length,
        pausedAt: undefined,
        marks: [],
      }
    } else run.value = null
    if (!early && plan.value.chime) chime()
    summaryOpen.value = inProject
  }

  async function timeUp() {
    const r = run.value
    if (!r) return
    if (r.phase === 'sprint') return finish(false)
    if (plan.value.chime) chime()
    summaryOpen.value = false
    await begin(r.round + 1, r.scene)
  }

  /** Ends now: a sprint is recorded with what was written; a break ends the cycle. */
  async function stop(leaving = false) {
    const r = run.value
    if (!r || busy) return
    busy = true
    try {
      if (r.phase === 'sprint') await finish(true)
      else {
        run.value = null
        summaryOpen.value = false
      }
      if (leaving) summaryOpen.value = false
    } finally {
      busy = false
    }
  }

  /**
   * Joins another writer's sprint in a cloud book: a sprint that ends when theirs does, with no
   * break after. The writer's own plan is left as it was.
   */
  async function join(endsAt: number) {
    if (run.value || endsAt - Date.now() < 30_000) return
    cycle.value = []
    dropped.value = []
    summaryOpen.value = false
    await begin(1, undefined, endsAt)
  }

  /** Takes over a sprint started outside the page (an iPhone widget), from when it started. */
  async function pickUp(at: number, endsAt: number) {
    if (run.value || endsAt - Date.now() < 1000) return
    known.value = true
    cycle.value = []
    dropped.value = []
    summaryOpen.value = false
    await begin(1, workspace.lastScene ?? undefined)
    const r = run.value as Run | null
    if (!r) return
    r.at = new Date(at).toISOString()
    r.length = endsAt - at
    r.endsAt = endsAt
    r.left = Math.max(0, endsAt - Date.now())
  }

  // In a cloud book, the sprint is shared with the others in it, so they can see it and join.
  const presence = usePresenceStore()
  watch(
    () => {
      const r = run.value
      return r && r.phase === 'sprint' && r.endsAt !== null && here.value
        ? {
            endsAt: r.endsAt,
            minutes: Math.max(1, Math.round(r.length / 60_000)),
            words: words.value,
          }
        : null
    },
    (s) => presence.sprinting(s),
    { deep: true },
  )

  /**
   * Leaves a note for next time on the last sprint: where the writer stopped, what comes next.
   * It shows when the scene opens again, and on Home.
   */
  async function saveNote(note: string) {
    const last = cycle.value.at(-1)
    const v = vault ?? workspace.vault
    if (!last || !canNote.value || !v) return
    await v.noteSprint(last.at, note)
    const text = note.trim().slice(0, 500)
    if (text) last.note = text
    else delete last.note
    history.value = [...history.value]
  }
  /** The last note left on a scene, with when. */
  const noteFor = (scene: string) => lastNote(history.value, scene)

  /** Ends the break and starts the next sprint now. */
  async function skipBreak() {
    const r = run.value
    if (!r || r.phase !== 'break' || busy) return
    summaryOpen.value = false
    await begin(r.round + 1, r.scene)
  }

  return {
    plan,
    known,
    history,
    lastLine,
    canNote,
    grace,
    target,
    usual,
    run,
    cycle,
    summaryOpen,
    here,
    paused,
    left,
    words,
    start,
    join,
    pickUp,
    saveNote,
    noteFor,
    pause,
    resume,
    stop,
    skipBreak,
  }
})

/** Time left as minutes and seconds, rounded up so a sprint never shows 0:00 while it runs. */
export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
