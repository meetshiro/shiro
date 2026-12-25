import { langOf } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import type { Locale } from '../i18n/locale'
import { useAiStore } from './ai'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'

/** How much the writer has written, asked on the first run for Shiro's emails. */
export type WriterLevel = 'first' | 'some' | 'pro'
/** What the writer writes, asked on the first run for Shiro's emails: one or more. */
export const WRITER_KINDS = ['fiction', 'nonfiction', 'script', 'other'] as const
export type WriterKind = (typeof WRITER_KINDS)[number]

/**
 * How the writer heard of Shiro, asked on the first run when nothing else says where they came
 * from (no campaign tag on their first visit): one answer, and it may be left out. Every answer the
 * first run has ever offered, so the ones kept on accounts stay valid (the console counts them).
 */
export const HEARD = [
  'search',
  'friend',
  'social',
  'video',
  'newsletter',
  'ai',
  'store',
  'other',
] as const
export type Heard = (typeof HEARD)[number]
/**
 * The answers the first run offers, in the order shown (two by two): six since 2026-11-29. A
 * newsletter or an article and an app store or a directory went into "Somewhere else"; the video
 * answer is YouTube, where Shiro has its own channel.
 */
export const HEARD_ASKED = [
  'search',
  'ai',
  'video',
  'social',
  'friend',
  'other',
] as const satisfies readonly Heard[]
export type HeardAsked = (typeof HEARD_ASKED)[number]
/**
 * Where exactly, for the answers that have a next question: one tap more, and optional. Brand names
 * are kept as they are; the others are words of the first run (onboarding.heard.from).
 */
export const HEARD_FROM: Partial<Record<HeardAsked, readonly string[]>> = {
  ai: ['chatgpt', 'claude', 'gemini', 'perplexity', 'copilot'],
  video: ['channel', 'creator'],
  social: ['reddit', 'tiktok', 'instagram', 'x', 'facebook', 'discord', 'forum'],
  friend: ['writer', 'group', 'family', 'teacher', 'colleague'],
}
/** Where exactly, as earlier first runs asked it: still read from the answers accounts keep. */
const HEARD_FROM_BEFORE: Partial<Record<Heard, readonly string[]>> = {
  video: ['youtube', 'tiktok', 'instagram', 'podcast'],
  newsletter: ['newsletter', 'blog', 'magazine'],
  store: ['producthunt', 'appstore', 'directory'],
}
const heardFromOk = (h: Heard, f: string) =>
  !!HEARD_FROM[h as HeardAsked]?.includes(f) || !!HEARD_FROM_BEFORE[h]?.includes(f)

/** The answers of the first run (FirstRun.vue), as the account keeps them for every device. */
export interface FirstRunAnswers {
  /** What the writer wants to be called: the account's name by default, and comments' author. */
  name?: string
  locale: Locale
  /** AI on or off app-wide (the AI store's `off`). */
  ai: boolean
  /** AI on in the chat only (the AI store's `chatOnly`): `ai` is true with it. */
  aiChat?: boolean
  /**
   * The writer answered the AI question (Customize); absent when they took the defaults, which
   * leave AI on without asking. Counted by Shiro admin only.
   */
  aiChosen?: boolean
  level: WriterLevel
  /** What they write; none when they answered before Shiro asked. */
  writes?: WriterKind[]
  /** How they heard of Shiro, when it was asked and answered. */
  heard?: Heard
  /** Where exactly (HEARD_FROM), when they said. */
  heardFrom?: string
  /**
   * How they chose to count their writing, and sessions a week when weekly (docs/goals). The rhythm
   * itself lives in the rhythm store; these are kept as answered, for Shiro admin.
   */
  rhythm?: 'daily' | 'weekly' | 'free'
  perWeek?: number
  /**
   * The sample books the first run gave, by sample id (onboarding/samples.ts), kept as given
   * whatever AI is later. None for a writer who answered before Shiro kept it (they were given the
   * older set).
   */
  samples?: string[]
  /** When the writer answered or last changed one of these, to tell which side is newer. */
  at: string
}

interface Saved {
  answers?: FirstRunAnswers
  /**
   * The account these answers belong to; none when they were given signed out and no account has
   * taken them yet. An account only ever counts its own answers, never another's on this device.
   */
  account?: string
  /** The sample books this device put on the shelf, by project id. */
  samples?: string[]
  /**
   * Which sample each of those is, by project id: the sample id (onboarding/samples.ts). Books put
   * there by an older build are missing, and are told by their title.
   */
  sampleIds?: Record<string, string>
  /** The account the samples were made in, where books live in the account (web and phones). */
  samplesAccount?: string
  /** Lens tours already shown, by lens: the account's when signed in (`GuideState`). */
  toured?: string[]
  /** Tips already shown or turned off, by id: the account's when signed in. */
  tipsSeen?: string[]
  /** No more tips at all: the account's when signed in. */
  tipsOff?: boolean
  /**
   * When tips last showed: launch (ms), and the writer's day (YYYY-MM-DD) of the last book and
   * context tip. The account's too when signed in, the latest of either side.
   */
  tipAt?: TipAt
  /** The welcome checklist's lines done so far, by id (onboarding/checklist.ts). */
  checked?: string[]
  /** The writer put the welcome checklist away. */
  checklistHidden?: boolean
  /** The checklist's lines this device has shown done on Home, by id: the box fills from there. */
  seen?: string[]
  /** The welcome checklist made small on Home (its −), on this device. */
  checklistCompact?: boolean
  /** The gift found later has been said once, in a notice (onboarding/checklist.ts). */
  giftNoticed?: boolean
  /**
   * The writer's own words in each of their own books, by project id, as Home last read them: the
   * first-words line counts on in Write from these and the open book's days (useFirstWords).
   */
  firstWords?: Record<string, number>
}

export interface TipAt {
  launch?: number
  book?: string
  context?: string
}

/** The writer's own day, YYYY-MM-DD in their time zone (not UTC's, which turns mid-morning in Nouméa). */
export function dayOf(at: Date | number = new Date()): string {
  const d = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The later of two records of when tips showed, kind by kind, so a tip seen anywhere counts. */
export function latestTipAt(a: TipAt, b: TipAt): TipAt {
  const later = <T extends number | string>(x?: T, y?: T) =>
    x === undefined ? y : y === undefined || x >= y ? x : y
  const launch = later(a.launch, b.launch)
  const book = later(a.book, b.book)
  const context = later(a.context, b.context)
  return {
    ...(launch !== undefined ? { launch } : {}),
    ...(book !== undefined ? { book } : {}),
    ...(context !== undefined ? { context } : {}),
  }
}

const KEY = 'shiro.onboarding'
/** The in-memory build (dev, e2e) skips the first run unless this is set, or `?firstrun` is in the URL. */
export const TRY_KEY = 'shiro.firstRun'

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

/** The welcome checklist's state, kept on the account beside the answers. */
export interface ChecklistState {
  checked: string[]
  hidden: boolean
}

/**
 * The guidance a writer has been through: the lens tours shown and the tips seen or turned off.
 * Kept on the account beside the answers, so a new account on a browser someone else used gets
 * its own tours, and a writer who took them once is not shown them again on another device.
 */
export interface GuideState {
  toured: string[]
  tipsSeen: string[]
  tipsOff: boolean
  /** When tips last came, so a writer gets one a day on all their devices, not one on each. */
  tipAt?: TipAt
}

/**
 * The account keeps the answers as a flat object of plain values (as the editor settings), with
 * the welcome checklist's lines done (`checked`, "start,goal") and whether it was put away, and
 * the tours and tips (`toured`, "home,board"; `tipsSeen`; `tipsOff`).
 */
export function answersToAccount(
  a: FirstRunAnswers,
  list?: ChecklistState,
  guide?: GuideState,
): Record<string, string | number | boolean> {
  return {
    ...(list?.checked.length ? { checked: list.checked.join(',') } : {}),
    ...(list?.hidden ? { checklistHidden: true } : {}),
    ...(guide?.toured.length ? { toured: guide.toured.join(',') } : {}),
    ...(guide?.tipsSeen.length ? { tipsSeen: guide.tipsSeen.join(',') } : {}),
    ...(guide?.tipsOff ? { tipsOff: true } : {}),
    ...(guide?.tipAt?.launch ? { tipLaunch: guide.tipAt.launch } : {}),
    ...(guide?.tipAt?.book ? { tipBook: guide.tipAt.book } : {}),
    ...(guide?.tipAt?.context ? { tipContext: guide.tipAt.context } : {}),
    ...(a.name ? { name: a.name } : {}),
    locale: a.locale,
    ai: a.ai,
    ...(a.ai && a.aiChat ? { aiChat: true } : {}),
    ...(a.aiChosen ? { aiChosen: true } : {}),
    level: a.level,
    ...(a.writes?.length ? { writes: a.writes.join(',') } : {}),
    ...(a.heard ? { heard: a.heard } : {}),
    ...(a.heard && a.heardFrom ? { heardFrom: a.heardFrom } : {}),
    ...(a.rhythm ? { rhythm: a.rhythm } : {}),
    ...(a.rhythm === 'weekly' && a.perWeek ? { perWeek: String(a.perWeek) } : {}),
    ...(a.samples?.length ? { samples: a.samples.join(',') } : {}),
    at: a.at,
  }
}

/** The kinds the account keeps as "fiction,script" (and this device as a list), known ones only. */
function writesFrom(raw: unknown): WriterKind[] {
  const list = typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw : []
  return WRITER_KINDS.filter((k) => list.includes(k))
}

/** The welcome checklist as the account keeps it. */
export function checklistFromAccount(
  raw: Record<string, string | number | boolean> | undefined | null,
): ChecklistState {
  const checked =
    typeof raw?.checked === 'string' ? raw.checked.split(',').filter((x) => /^[a-z]+$/.test(x)) : []
  return { checked, hidden: raw?.checklistHidden === true }
}

/** Ids as the account keeps them, "home,board": plain ids only. */
function idsFrom(raw: unknown): string[] {
  return typeof raw === 'string'
    ? raw.split(',').filter((x) => /^[a-zA-Z][a-zA-Z0-9-]*$/.test(x))
    : []
}

/** The tours and tips as the account keeps them. */
export function guideFromAccount(
  raw: Record<string, string | number | boolean> | undefined | null,
): GuideState {
  const day = (v: unknown) =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined
  const launch =
    typeof raw?.tipLaunch === 'number' && Number.isFinite(raw.tipLaunch) ? raw.tipLaunch : undefined
  const book = day(raw?.tipBook)
  const context = day(raw?.tipContext)
  return {
    toured: idsFrom(raw?.toured),
    tipsSeen: idsFrom(raw?.tipsSeen),
    tipsOff: raw?.tipsOff === true,
    ...(launch || book || context
      ? {
          tipAt: {
            ...(launch ? { launch } : {}),
            ...(book ? { book } : {}),
            ...(context ? { context } : {}),
          },
        }
      : {}),
  }
}

export function answersFromAccount(
  raw: Record<string, string | number | boolean> | undefined | null,
): FirstRunAnswers | null {
  if (!raw || typeof raw.at !== 'string') return null
  const level = raw.level === 'first' || raw.level === 'pro' ? raw.level : 'some'
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 100) : ''
  const writes = writesFrom(raw.writes)
  // The account keeps them as "practical,heron", this device as a list.
  const samples = idsFrom(Array.isArray(raw.samples) ? raw.samples.join(',') : raw.samples)
  return {
    ...(name ? { name } : {}),
    locale: langOf(typeof raw.locale === 'string' ? raw.locale : undefined),
    ai: raw.ai !== false,
    ...(raw.ai !== false && raw.aiChat === true ? { aiChat: true } : {}),
    ...(raw.aiChosen === true ? { aiChosen: true } : {}),
    level,
    ...(writes.length ? { writes } : {}),
    ...((HEARD as readonly unknown[]).includes(raw.heard) ? { heard: raw.heard as Heard } : {}),
    ...((HEARD as readonly unknown[]).includes(raw.heard) &&
    typeof raw.heardFrom === 'string' &&
    heardFromOk(raw.heard as Heard, raw.heardFrom)
      ? { heardFrom: raw.heardFrom }
      : {}),
    ...(raw.rhythm === 'daily' || raw.rhythm === 'weekly' || raw.rhythm === 'free'
      ? { rhythm: raw.rhythm }
      : {}),
    ...(raw.rhythm === 'weekly' && Number.isInteger(Number(raw.perWeek))
      ? { perWeek: Number(raw.perWeek) }
      : {}),
    ...(samples.length ? { samples } : {}),
    at: raw.at,
  }
}

/**
 * The guided first run (docs/onboarding): the answers to the first-run questions, the sample books,
 * and which lens tours and tips have shown. The answers follow the writer to every device once they
 * sign in (or sign up after answering); the rest belongs to this device.
 */
export const useOnboardingStore = defineStore('onboarding', () => {
  const backend = useBackend()
  const saved = load()
  // Read as the account's are, so a field an older build saved and Shiro no longer reads is dropped.
  const answers = ref<FirstRunAnswers | null>(
    answersFromAccount(saved.answers as Record<string, string | boolean> | undefined),
  )
  const owner = ref<string | undefined>(saved.account)
  const samples = ref<string[]>(saved.samples ?? [])
  const samplesAccount = ref<string | undefined>(saved.samplesAccount)
  const sampleIds = ref<Record<string, string>>(saved.sampleIds ?? {})
  const toured = ref<string[]>(saved.toured ?? [])
  const tipsSeen = ref<string[]>(saved.tipsSeen ?? [])
  const tipsOff = ref(saved.tipsOff ?? false)
  /** The lens tour running now, if any (LensTour.vue): other cards wait for it. */
  const touring = ref<string | null>(null)
  const tipAt = ref<TipAt>(saved.tipAt ?? {})
  const checked = ref<string[]>(saved.checked ?? [])
  const checklistHidden = ref(saved.checklistHidden ?? false)
  const seen = ref<string[]>(saved.seen ?? [])
  const checklistCompact = ref(saved.checklistCompact ?? false)
  const giftNoticed = ref(saved.giftNoticed ?? false)
  const firstWords = ref<Record<string, number>>(saved.firstWords ?? {})

  /**
   * The in-memory build is for development and the tests, which start on a full shelf: there the
   * first run, the tours and the tips wait until asked for.
   */
  const demo = !!backend.demo && !asked()
  function asked() {
    try {
      return (
        globalThis.localStorage?.getItem(TRY_KEY) === 'show' ||
        new URLSearchParams(globalThis.location?.search ?? '').has('firstrun')
      )
    } catch {
      return false
    }
  }

  /**
   * The first run is asked at sign-up only: a writer with an account who has not answered yet.
   * Someone who opens the desktop app without an account is never asked; they are once they
   * register (2026-12-21). The in-memory build shows it when asked, with or without an account.
   */
  const signedIn = computed(() => !!backend.cloud?.state.account?.id)
  const tried = !!backend.demo && asked()
  /** The first run shows until the writer has answered, on this device or on their account. */
  const needed = computed(() => !demo && !answers.value && (signedIn.value || tried))
  /**
   * Tours and tips run once the first run is behind, or, on the desktop app without an account,
   * from the start (with the defaults' answers); never in the in-memory build unless asked.
   */
  const guided = computed(
    () => !demo && (!!answers.value || (!backend.cloudOnly && !signedIn.value && !tried)),
  )
  const level = computed<WriterLevel>(() => answers.value?.level ?? 'some')

  watch(
    [
      answers,
      owner,
      samples,
      samplesAccount,
      sampleIds,
      toured,
      tipsSeen,
      tipsOff,
      tipAt,
      checked,
      checklistHidden,
      seen,
      checklistCompact,
      giftNoticed,
      firstWords,
    ],
    () => {
      try {
        const s: Saved = {
          ...(answers.value ? { answers: answers.value } : {}),
          ...(answers.value && owner.value ? { account: owner.value } : {}),
          samples: samples.value,
          ...(Object.keys(sampleIds.value).length ? { sampleIds: sampleIds.value } : {}),
          ...(samplesAccount.value ? { samplesAccount: samplesAccount.value } : {}),
          toured: toured.value,
          tipsSeen: tipsSeen.value,
          tipsOff: tipsOff.value,
          tipAt: tipAt.value,
          checked: checked.value,
          checklistHidden: checklistHidden.value,
          seen: seen.value,
          checklistCompact: checklistCompact.value,
          giftNoticed: giftNoticed.value,
          firstWords: firstWords.value,
        }
        globalThis.localStorage?.setItem(KEY, JSON.stringify(s))
      } catch {
        // Private windows: the first run asks again next time.
      }
    },
    { deep: true },
  )

  const ai = useAiStore()
  const ui = useUiStore()
  /** Puts answers in place on this device: the language and AI on or off. */
  function apply(a: FirstRunAnswers) {
    answers.value = a
    ui.locale = a.locale
    ai.reach = !a.ai ? 'off' : a.aiChat ? 'chat' : 'all'
  }

  // AI switched on or off (Shiro AI › Overview, or Privacy), or the language changed in Settings: the answers follow, so
  // the account keeps the writer's latest choice.
  watch(
    () => [ai.chosenReach, ui.locale] as const,
    ([reach, locale]) => {
      const a = answers.value
      if (!a) return
      const chat = reach === 'chat'
      if (a.ai === (reach !== 'off') && !!a.aiChat === chat && (!locale || a.locale === locale))
        return
      answer({ ai: reach !== 'off', aiChat: chat, ...(locale ? { locale } : {}) })
    },
  )

  /** The writer answered the first run, or changed one of its answers in Settings. */
  function answer(patch: Partial<Omit<FirstRunAnswers, 'at'>>) {
    const base: Omit<FirstRunAnswers, 'at'> = answers.value ?? {
      locale: ui.locale ?? 'en',
      ai: ai.chosenReach !== 'off',
      ...(ai.chosenReach === 'chat' ? { aiChat: true } : {}),
      level: 'some',
    }
    apply({ ...base, ...patch, at: new Date().toISOString() })
    void push()
  }

  // Signed in, the first run belongs to the account: answered once for it, on any device, and
  // asked again for an account that has not answered, whatever this device answered before.
  // Signed out (the desktop app without an account) this device keeps them.
  const cloud = backend.cloud ?? null
  let pushing = 0
  async function push() {
    const a = answers.value
    const id = cloud?.state.account?.id
    if (!cloud?.signedIn || !a || !id) return
    owner.value = id
    pushing++
    try {
      await cloud.updateAccount({
        onboarding: answersToAccount(
          a,
          { checked: checked.value, hidden: checklistHidden.value },
          {
            toured: toured.value,
            tipsSeen: tipsSeen.value,
            tipsOff: tipsOff.value,
            tipAt: tipAt.value,
          },
        ),
      })
    } catch {
      // Offline: the next sign-in or change sends them.
    } finally {
      pushing--
    }
  }
  if (cloud)
    watch(
      () => cloud.state.account,
      (account) => {
        if (!account || pushing) return
        const theirs = answersFromAccount(account.onboarding)
        // Answers on this device count for this account only when they were given for it (and
        // may be newer, made offline); anything else here belongs to someone else.
        const mine = owner.value === account.id ? answers.value : null
        const list = checklistFromAccount(account.onboarding)
        // Lines done on either side stay done; this device's are dropped when they were someone
        // else's.
        const ours = mine ? checked.value : []
        const both = [...new Set([...list.checked, ...ours])]
        const more = both.length > list.checked.length
        checked.value = both
        // The tours and tips go with the answers: the newer side's, and never someone else's.
        const guide = guideFromAccount(account.onboarding)
        // When tips last came: the latest of either side, whichever is newer, so one tip a day
        // holds across the writer's devices (never someone else's: they were dropped above).
        if (theirs && guide.tipAt) tipAt.value = latestTipAt(mine ? tipAt.value : {}, guide.tipAt)
        if (theirs) {
          owner.value = account.id
          if (!mine || theirs.at > mine.at) {
            apply(theirs)
            checklistHidden.value = list.hidden
            setGuide(guide)
            if (more) void push()
          } else if (mine.at > theirs.at || more) void push()
        } else if (mine) void push()
        else {
          answers.value = null
          owner.value = undefined
          checklistHidden.value = false
          setGuide(guide)
        }
        // The name given on the first run becomes the account's, unless it already has one.
        const name = answers.value?.name
        if (name && !account.name) void cloud.updateAccount({ name }).catch(() => {})
      },
      { immediate: true },
    )

  /** The line this device ticked last, as it happened (not lines brought from the account). */
  const ticked = ref<{ id: string; at: number } | null>(null)
  /**
   * The first-words pill's ending in Write, for this session only: done for a moment, then the
   * line it hands over to, while that line is to do (onboarding/checklist.ts, `handOver`).
   */
  const handover = ref<{ phase: 'done' } | { phase: 'next'; line: string } | null>(null)
  /**
   * Samples being put on the shelf now (onboarding/samples.ts, `openSample`): each is listed before
   * `addSample` knows it, so the checklist waits rather than take it for the writer's own book.
   */
  const shelving = ref(0)
  /**
   * A line of the welcome checklist is done: kept done from then on, on every device. `quiet` for
   * a line read from what Home's books already say, rather than done by the writer just now.
   */
  function check(id: string, o: { quiet?: boolean } = {}) {
    if (checked.value.includes(id)) return
    checked.value = [...checked.value, id]
    if (!o.quiet) ticked.value = { id, at: Date.now() }
    void push()
  }
  /** The welcome checklist put away (Hide, or Close once done), or brought back from Settings. */
  function hideChecklist(hidden: boolean) {
    checklistHidden.value = hidden
    // Newer than the account's, so it wins on the writer's other devices.
    if (answers.value) apply({ ...answers.value, at: new Date().toISOString() })
    void push()
  }

  /** Lines shown done on Home: each fills its part of the box once, on the visit after. */
  function markSeen(ids: string[]) {
    const more = ids.filter((id) => !seen.value.includes(id))
    if (more.length) seen.value = [...seen.value, ...more]
  }
  /** The gift found later has been said. */
  function noticeGift() {
    giftNoticed.value = true
  }
  /** The checklist made small (−) or whole again (+). */
  function compactChecklist(on: boolean) {
    checklistCompact.value = on
  }
  /** The writer's own words per book, as Home just read them. */
  function setFirstWords(byBook: Record<string, number>) {
    const same =
      Object.keys(byBook).length === Object.keys(firstWords.value).length &&
      Object.entries(byBook).every(([id, n]) => firstWords.value[id] === n)
    if (!same) firstWords.value = byBook
  }

  function setGuide(g: GuideState) {
    toured.value = g.toured
    tipsSeen.value = g.tipsSeen
    tipsOff.value = g.tipsOff
  }
  /**
   * A tour shown, a tip seen or tips turned on or off: newer than the account's, so it wins on the
   * writer's other devices. Several in a row (Skip all tours) go up once.
   */
  let guideQueued = false
  function guideChanged() {
    if (guideQueued) return
    guideQueued = true
    queueMicrotask(() => {
      guideQueued = false
      if (answers.value) apply({ ...answers.value, at: new Date().toISOString() })
      void push()
    })
  }
  function markToured(lens: string) {
    if (toured.value.includes(lens)) return
    toured.value = [...toured.value, lens]
    guideChanged()
  }
  function resetTour(lens: string) {
    toured.value = toured.value.filter((l) => l !== lens)
    guideChanged()
  }
  /** Settings › Getting started: every tour shows again. */
  function resetTours() {
    toured.value = []
    guideChanged()
  }
  function setTipsSeen(ids: string[]) {
    tipsSeen.value = ids
    guideChanged()
  }
  function setTipsOff(off: boolean) {
    tipsOff.value = off
    guideChanged()
  }
  /** A tip of this kind came now: the day's one for it, here and on the writer's other devices. */
  function stampTip(kind: keyof TipAt) {
    const now = Date.now()
    tipAt.value = { ...tipAt.value, [kind]: kind === 'launch' ? now : dayOf(now) }
    guideChanged()
  }

  /**
   * Whether the samples are on the shelf already. Where books live on this computer they were put
   * there once for this device; where they live in the account, once for that account.
   */
  function shelved(): boolean {
    if (!samples.value.length) return false
    if (!backend.cloudOnly) return true
    return samplesAccount.value === cloud?.state.account?.id
  }
  /**
   * Whether a book is one of the samples: this device made it, or Shiro Cloud keeps it as one (a
   * sample made on another device or in another browser, which this device's list never had).
   */
  function isSample(id: string): boolean {
    if (samples.value.includes(id)) return true
    return !!useWorkspaceStore().projects.find((p) => p.id === id)?.sample
  }
  /** A sample just made, by project id, and which sample it is (its sample id). */
  function addSample(id: string, sample?: string) {
    const account = backend.cloudOnly ? cloud?.state.account?.id : undefined
    if (account !== samplesAccount.value) {
      samples.value = []
      sampleIds.value = {}
    }
    samplesAccount.value = account
    samples.value = [...samples.value, id]
    if (sample) sampleIds.value = { ...sampleIds.value, [id]: sample }
  }
  /**
   * The first run gave these samples (by sample id): kept with the answers, so Home and Settings
   * offer the same ones on every device, whatever AI is later. Only once the first run is answered.
   */
  function giveSamples(ids: string[]) {
    if (!answers.value) return
    answer({ samples: ids })
  }

  return {
    answers,
    samples,
    sampleIds,
    shelved,
    addSample,
    giveSamples,
    toured,
    tipsSeen,
    tipsOff,
    tipAt,
    demo,
    needed,
    guided,
    level,
    answer,
    apply,
    checked,
    checklistHidden,
    check,
    ticked,
    handover,
    shelving,
    isSample,
    hideChecklist,
    seen,
    markSeen,
    checklistCompact,
    compactChecklist,
    giftNoticed,
    noticeGift,
    firstWords,
    setFirstWords,
    markToured,
    resetTour,
    resetTours,
    setTipsSeen,
    setTipsOff,
    stampTip,
    touring,
  }
})
