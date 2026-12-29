import {
  openingHash,
  openingSummary,
  phaseHint,
  suggestOpening,
  type Opening,
  type OpeningSummary,
  type Phase,
} from '@shiro/ai'
import { localDay, ownWords, langOf } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { canOf, useProjectRole } from '../composables/useProjectRole'
import { detectLocale } from '../i18n/locale'
import { useAiStore } from './ai'
import { useRecentStore } from './recent'
import { useRhythmStore } from './rhythm'
import { useShiroStore } from './shiro'
import { useUiStore } from './ui'
import { useWriterStore } from './writer'
import { useWorkspaceStore } from './workspace'

/**
 * The new chat's opening (docs/new-chat): what its empty state shows, and the one call per open of
 * a project that writes it. The answer is kept per project on this device with a hash of the
 * summary it came from, so it shows at once next time and the call is skipped when nothing changed.
 */

/** The empty state the new chat shows. `basic` has no suggestions; `refill` has no allowance left. */
export type OpeningState = 'welcome' | 'basic' | 'refill'

interface Saved {
  hash: string
  opening: Opening
}

const KEY = 'shiro.opening'
/** Projects whose opening is kept; the oldest go first. */
const KEEP = 30

function readAll(): Record<string, Saved> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Record<string, Saved>
  } catch {
    return {}
  }
}
function writeOne(project: string, s: Saved) {
  try {
    const all = readAll()
    delete all[project]
    all[project] = s
    const keys = Object.keys(all)
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) delete all[k]
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all))
  } catch {
    // Storage can be unavailable: the opening is then asked for at each open.
  }
}

/**
 * Forgets the openings written for these books (encrypted ones, when the device locks): they are
 * the model's reading of the book, kept readable on this device.
 */
export function forgetOpenings(projects: readonly string[]) {
  try {
    const all = readAll()
    let gone = false
    for (const p of projects)
      if (Object.hasOwn(all, p)) {
        delete all[p]
        gone = true
      }
    if (gone) globalThis.localStorage?.setItem(KEY, JSON.stringify(all))
  } catch {
    // Storage unavailable: nothing was kept in it either.
  }
}

export const useOpeningStore = defineStore('opening', () => {
  const ai = useAiStore()
  const shiro = useShiroStore()
  const ui = useUiStore()
  const workspace = useWorkspaceStore()
  const recent = useRecentStore()
  const role = useProjectRole()

  /** The opening shown, saved or just written. */
  const opening = ref<Opening | null>(null)
  /** The writer started typing or clicked: a late answer no longer replaces what they see. */
  const held = ref(false)
  /** The call ran for this open of the project. */
  let asked = false
  let abort: AbortController | null = null

  // The interface's language, like the panel around the opening.
  const language = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() =>
    langOf(ui.locale ?? detectLocale()),
  )

  /** The day before today with words written: its date and the writer's own words. */
  function lastSession(): { day: string; words: number } | null {
    const today = localDay()
    const days = Object.keys(workspace.days)
      .filter((d) => d < today)
      .sort()
      .reverse()
    for (const d of days) {
      const w = ownWords(workspace.days[d])
      if (w > 0) return { day: d, words: w }
    }
    return null
  }

  /** The summary the model reads: the outline, today's words and the scene opened last. */
  function summary(): OpeningSummary | null {
    const b = shiro.book()
    const id = workspace.currentId
    if (!b || !id) return null
    const last = recent.of(id).find((x) => x.kind === 'doc')?.id ?? null
    return openingSummary(b, {
      language: language.value,
      today: { goal: workspace.dailyGoal, written: workspace.today },
      run: {
        n: useWriterStore().run.n,
        unit: useRhythmStore().weekly ? 'weeks' : 'days',
      },
      lastSession: lastSession(),
      lastScene: last,
    })
  }

  /** The phase, for the meta line and the bar: the model's, else the outline's own. */
  const phase = computed<Phase>(() => {
    void workspace.version
    if (opening.value) return opening.value.phase
    const s = summary()
    return s ? phaseHint(s) : 'drafting'
  })

  /** On Shiro Cloud, with nothing left to pay for a message: the chat cannot answer. */
  const outOfAi = computed(() => {
    const r = shiro.chatRef
    const b = ai.billing
    if (!r || r.provider !== 'shiro' || !b) return false
    // An account with no allowance at all has used nothing and has no day it comes back.
    if (!b.allowance) return false
    const allowanceUsed = b.used >= b.allowance
    // Credits are spent on a plan with hosted AI only: on the free allowance they do not count.
    // No lighter model runs past the allowance: credits are all that is left.
    const credits = ai.paidAi ? ai.extraCredits : 0
    return allowanceUsed && credits <= 0
  })

  /** The opening runs on the allowance only, never on credits (docs/new-chat, section 6.5). */
  const allowanceLeft = computed(() => {
    const r = ai.refFor('opening')
    if (!r || r.provider !== 'shiro') return true
    const b = ai.billing
    return !b || b.used < b.allowance
  })

  const online = () => globalThis.navigator?.onLine !== false

  const state = computed<OpeningState>(() => {
    if (outOfAi.value) return 'refill'
    if (ai.toolsOff || !ai.openingOn || !opening.value) return 'basic'
    return 'welcome'
  })

  function load(project: string | null) {
    abort?.abort()
    abort = null
    asked = false
    held.value = false
    opening.value = project ? (readAll()[project]?.opening ?? null) : null
  }

  async function ask() {
    const project = workspace.currentId
    if (asked || !project || shiro.turns.length) return
    if (ai.toolsOff || !ai.openingOn || !online()) return
    // With view or comment access there is no chat, so nothing to open it with.
    const can = canOf(role.top.value)
    if (can !== 'edit' && can !== 'suggest') return
    asked = true
    // The allowance decides whether the call may run: make sure it is known.
    if (ai.refFor('opening')?.provider === 'shiro' && !ai.billing) await ai.loadBilling()
    if (!allowanceLeft.value || workspace.currentId !== project) return
    const s = summary()
    if (!s) return
    const hash = openingHash(s)
    const saved = readAll()[project]
    if (saved?.hash === hash) {
      if (!held.value) opening.value = saved.opening
      return
    }
    const m = await ai.handle('opening', undefined, undefined, undefined, { quiet: true })
    if (!m || workspace.currentId !== project) return
    const a = new AbortController()
    abort = a
    const o = await suggestOpening(m, s, a.signal).catch((e: unknown) => {
      if (!a.signal.aborted) console.error('Shiro: no opening for the new chat', e)
      return null
    })
    if (a.signal.aborted || workspace.currentId !== project) return
    abort = null
    if (!o) {
      // A failed call leaves the basic state, not an answer saved for another day.
      if (!held.value) opening.value = null
      return
    }
    writeOne(project, { hash, opening: o })
    if (!held.value) opening.value = o
  }

  /** The writer typed or clicked a suggestion: what they see stays. */
  function hold() {
    held.value = true
  }

  // A new open of the project: the saved opening shows at once, and the call may run again.
  watch(
    () => workspace.currentId,
    (id) => load(id),
    { immediate: true },
  )
  // Asked for while the panel is open, once the project and its chats have loaded.
  watch(
    () =>
      [workspace.currentId, !!workspace.vault, ui.shiroOpen, ai.openingOn, ai.toolsOff] as const,
    ([id, loaded, open]) => {
      if (id && loaded && open) void ask()
    },
    { immediate: true },
  )

  return { opening, state, phase, outOfAi, hold, held, ask }
})
