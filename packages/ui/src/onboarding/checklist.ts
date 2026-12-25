import {
  CHECKLIST_DAYS,
  checklistLines,
  lineDone,
  ownWords,
  trackOf,
  type LineId,
} from '@shiro/core'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../backend/types'
import { useDecksStore } from '../stores/decks'
import type { HomeProject } from '../composables/useHome'
import { useNoticesStore } from '../stores/notices'
import { useOnboardingStore } from '../stores/onboarding'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { givenSamples, sampleOfKind } from './samples'

/**
 * The welcome checklist (docs/onboarding/checklist.md): seven lines across the top of Home that
 * tick themselves as the writer does each thing once, for registered accounts in their first
 * fourteen days. It teaches the app and asks nothing; once every line is done, Cloud gives the
 * Practice Deck (docs/decks.md). A line once done stays done (kept on the account,
 * `useOnboardingStore().checked`), even if what ticked it is undone. The lines and when they are
 * done are in core (checklist.ts), which Cloud reads too.
 */
export { CHECKLIST_DAYS, checklistLines, lineDone, type LineId }

/** Words of their own, across their own books, for the first-words line. */
export const FIRST_WORDS = 250

/**
 * The writer's own books: not a sample, not someone else's shared with them. A sample is told by
 * what Shiro Cloud keeps of the book (`sample`), so a sample made on another device or in another
 * browser is never taken for the writer's own; else by this device's list of the ones it made.
 */
export function ownBooks(items: HomeProject[], samples: readonly string[]): HomeProject[] {
  return items.filter(
    (p) => !p.summary.sample && !samples.includes(p.summary.id) && !p.summary.sharedBy,
  )
}

/**
 * The writer's own words in each of their own books, by project id: every day added up, cuts not
 * taken off, Shiro's words left out (`ownWords`), imports never counted (they save unrecorded).
 */
export function ownWordsByBook(
  items: HomeProject[],
  samples: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of ownBooks(items, samples)) {
    let words = 0
    for (const d of Object.values(p.activity.days)) words += ownWords(d)
    out[p.summary.id] = words
  }
  return out
}

/** Those words across all their books: what the first-words line counts toward FIRST_WORDS. */
export function wordsAcross(byBook: Record<string, number>): number {
  return Object.values(byBook).reduce((sum, n) => sum + n, 0)
}

/** What Home's books already say: a book of their own, its first words, a goal. */
export function derivedLines(items: HomeProject[], samples: readonly string[]): LineId[] {
  const own = ownBooks(items, samples)
  const out: LineId[] = []
  if (own.length) out.push('start')
  if (wordsAcross(ownWordsByBook(items, samples)) >= FIRST_WORDS) out.push('words')
  if (own.some((p) => (p.activity.goals.daily ?? 0) > 0 || (p.activity.goals.target ?? 0) > 0))
    out.push('goal')
  return out
}

/** Within the first `CHECKLIST_DAYS` days of an account made at `createdAt`. */
export function inFirstDays(createdAt: string | undefined, now = Date.now()): boolean {
  if (!createdAt) return false
  const at = Date.parse(createdAt)
  return Number.isFinite(at) && now - at < CHECKLIST_DAYS * 86_400_000
}

/**
 * Whole days left of the first `CHECKLIST_DAYS`, today counted while any of it is left; null when
 * the account's age is not known.
 */
export function daysLeft(createdAt: string | undefined, now = Date.now()): number | null {
  if (!createdAt) return null
  const at = Date.parse(createdAt)
  if (!Number.isFinite(at)) return null
  return Math.max(0, Math.ceil((at + CHECKLIST_DAYS * 86_400_000 - now) / 86_400_000))
}

/** In its last days the checklist says how many are left, so the gift is not lost unawares. */
export const LAST_DAYS = 3

/** The lines for the writer's first-run answers, in order. */
function linesFor(onboarding: ReturnType<typeof useOnboardingStore>): LineId[] {
  const a = onboarding.answers
  return a
    ? checklistLines({ first: a.level === 'first', ai: a.ai !== false, chat: !!a.aiChat })
    : []
}

/** The signed-in account, when there is one (the checklist is for registered writers only). */
function useAccount() {
  const cloud = useBackend().cloud ?? null
  return computed(() => (cloud?.signedIn ? cloud.state.account : null))
}

/**
 * The words a line is said in: its name, and what doing it gives the writer (shown under the next
 * line on Home). Non-fiction has its own sample and its own World.
 */
export function useLineWords() {
  const { t } = useI18n()
  const onboarding = useOnboardingStore()
  const nonfiction = computed(() => trackOf(onboarding.answers?.writes?.join(',')) === 'nonfiction')
  // The writer's own sample of their kind, from the set the first run gave them.
  const sampleTitle = computed(() =>
    t(`settings.start.samples.${sampleOfKind(givenSamples(onboarding.answers), nonfiction.value)}`),
  )
  return {
    nonfiction,
    label: (id: LineId) => t(`home.welcome.lines.${id}`, { title: sampleTitle.value }),
    why: (id: LineId) => t(`home.welcome.why.${id}`, { title: sampleTitle.value }),
    /** Said once the line is done: what the writer just did. */
    cheer: (id: LineId) => t(`home.welcome.cheer.${id}`),
  }
}

/** The checklist for Home: its lines, done or not, and whether it shows. */
export function useChecklist(items: () => HomeProject[]) {
  const onboarding = useOnboardingStore()
  const account = useAccount()
  const first = computed(() => (onboarding.answers?.level ?? 'some') === 'first')
  const ai = computed(() => onboarding.answers?.ai !== false)
  /** Non-fiction only: the non-fiction sample stands in for the novel. */
  const nonfiction = computed(() => trackOf(onboarding.answers?.writes?.join(',')) === 'nonfiction')

  // What the books already say is written down once, so it stays done.
  watch(
    // Not while samples are being put on the shelf: a sample is listed a moment before this device
    // knows it is one (onboarding/samples.ts, `openSample`), and would tick "Start your own book".
    () => (onboarding.shelving ? null : derivedLines(items(), onboarding.samples)),
    (lines) => {
      if (!lines || !account.value) return
      // Read from the books, not done just now: no notice for these (Home and Settings both read
      // them, and Settings is drawn over Home).
      for (const l of lines) onboarding.check(l, { quiet: true })
    },
    { immediate: true },
  )

  const lines = computed(() =>
    checklistLines({ first: first.value, ai: ai.value, chat: !!onboarding.answers?.aiChat }).map(
      (id) => ({
        id,
        done: lineDone(id, onboarding.checked),
      }),
    ),
  )
  const done = computed(() => lines.value.filter((l) => l.done).length)
  const all = computed(() => done.value === lines.value.length)
  /** The first line not done yet, which the card's headline names. */
  const next = computed(() => lines.value.find((l) => !l.done)?.id ?? null)
  /** Registered writers only, in their first fourteen days. */
  const live = computed(
    () => !!account.value && !!onboarding.answers && inFirstDays(account.value.createdAt),
  )
  /** On Home until put away. */
  const shown = computed(() => live.value && !onboarding.checklistHidden)
  /** Days left of the fourteen. */
  const left = computed(() => daysLeft(account.value?.createdAt))

  // The words of each book, kept so Write can count the first words on as they are typed.
  const byBook = computed(() => ownWordsByBook(items(), onboarding.samples))
  const words = computed(() => wordsAcross(byBook.value))
  watch(byBook, (m) => onboarding.setFirstWords(m), { immediate: true })

  /** The first words, while their line is still to do: Today's ring fills toward them. */
  const firstWords = computed(() =>
    live.value && !lineDone('words', onboarding.checked) ? words.value : null,
  )

  return { lines, done, all, next, live, shown, left, words, firstWords, nonfiction }
}

/**
 * The first-words line counted in Write, as the writer types: the open book's own days (when it is
 * a book of their own) and what Home last read of their other books. Null once the line is done,
 * or when the checklist is not theirs to see.
 */
export function useFirstWords() {
  const onboarding = useOnboardingStore()
  const workspace = useWorkspaceStore()
  const account = useAccount()
  return computed<number | null>(() => {
    const a = account.value
    if (!a || !onboarding.answers || !inFirstDays(a.createdAt)) return null
    if (lineDone('words', onboarding.checked)) return null
    const id = workspace.currentId
    if (!id || onboarding.isSample(id)) return null
    if (workspace.projects.find((p) => p.id === id)?.sharedBy !== undefined) return null
    let here = 0
    for (const d of Object.values(workspace.days)) here += ownWords(d)
    let elsewhere = 0
    for (const [book, n] of Object.entries(onboarding.firstWords)) if (book !== id) elsewhere += n
    return here + elsewhere
  })
}

/** Lines done inside a book: the first-words pill in Write can hand over to them. */
export const IN_BOOK: readonly LineId[] = [
  'board',
  'command',
  'version',
  'goal',
  'nook',
  'ask',
  'inbox',
]

/** How long the first-words pill shows its line done before it hands over to the next. */
export const HANDOVER_MS = 3200

/**
 * The first words just reached in Write: the pill beside the count shows the line done for a
 * moment, then turns into the next line when that one is done inside a book, for this session.
 */
export function handOver(onboarding: ReturnType<typeof useOnboardingStore>) {
  onboarding.handover = { phase: 'done' }
  window.setTimeout(() => {
    if (onboarding.handover?.phase !== 'done') return
    const line = linesFor(onboarding).find((l) => !lineDone(l, onboarding.checked))
    onboarding.handover = line && IN_BOOK.includes(line) ? { phase: 'next', line } : null
  }, HANDOVER_MS)
}

/** What the first-words pill beside the count in Write shows (FirstWords.vue). */
export type FirstWordsPill =
  | { kind: 'count'; words: number }
  | { kind: 'done'; n: number; of: number }
  | { kind: 'next'; line: LineId }

/**
 * The first-words pill: the count toward the first 250 words while that line is to do; then, on
 * this device and in this session, the line done for a moment and the next line it hands over to,
 * until that line is done, hidden, or the writer is in a nook (which is for writing only). Only in
 * a book of the writer's own, where the lines count.
 */
export function useFirstWordsPill() {
  const onboarding = useOnboardingStore()
  const workspace = useWorkspaceStore()
  const ui = useUiStore()
  const first = useFirstWords()
  return computed<FirstWordsPill | null>(() => {
    const words = first.value
    if (words !== null && words < FIRST_WORDS) return { kind: 'count', words }
    const h = onboarding.handover
    if (!h || onboarding.checklistHidden) return null
    const id = workspace.currentId
    if (!id || onboarding.isSample(id)) return null
    if (workspace.projects.find((p) => p.id === id)?.sharedBy !== undefined) return null
    const lines = linesFor(onboarding)
    if (h.phase === 'done')
      return {
        kind: 'done',
        n: lines.filter((l) => lineDone(l, onboarding.checked)).length,
        of: lines.length,
      }
    const line = h.line as LineId
    if (ui.focus || lineDone(line, onboarding.checked)) return null
    return { kind: 'next', line }
  })
}

/**
 * Ticks the lines done away from Home: a sample looked around, an own book on the Board, focus
 * mode in an own book. An AI command, a version kept, an Inbox note, Ask Shiro and an import tick
 * where they happen (ShiroInline, VersionsPanel and WriteLens, stores/inbox, stores/shiro,
 * ImportDialog). Once every line is done, asks Cloud for the gift, the Practice Deck.
 * Mounted once, in App.
 */
export function useChecklistTracking() {
  const onboarding = useOnboardingStore()
  useWelcomeGift()
  const route = useRoute()
  const router = useRouter()
  const ui = useUiStore()
  const { t } = useI18n()
  const notices = useNoticesStore()
  const account = useAccount()
  const words = useLineWords()

  // The first words reached while typing: the line ticks there and then, not on the next visit to
  // Home.
  // The pill beside the count ends on the line done, then hands over to the next (FirstWords.vue).
  const first = useFirstWords()
  watch(first, (n) => {
    if (n === null || n < FIRST_WORDS) return
    onboarding.check('words')
    if (!onboarding.checklistHidden) handOver(onboarding)
  })

  // A goal in a book of their own ticks its line where it is set (Publish › Goals, the goal ring).
  // Home reads goals only from the books on this computer, and only when it lists them again, so a
  // goal on a Cloud book would never tick there. A book opened with a goal already set ticks it
  // quietly: the writer did nothing just now.
  const workspace = useWorkspaceStore()
  watch(
    () => {
      const g = workspace.goals
      return { vault: workspace.vault, has: (g.daily ?? 0) > 0 || (g.target ?? 0) > 0 }
    },
    (now, before) => {
      const id = workspace.currentId
      if (!now.has || !id || onboarding.isSample(id)) return
      if (workspace.projects.find((p) => p.id === id)?.sharedBy !== undefined) return
      onboarding.check('goal', { quiet: !before || before.vault !== now.vault })
    },
    { immediate: true },
  )

  // A line done away from Home says so where it happened, in a notice that leads to the card, in
  // the gift's night: the box rising a seventh under its seal, the seven slots, and how many steps
  // are left to the deck. Only lines ticked on this device as the writer does them, not those the
  // account brings in, and not while the card is put away: the writer asked for quiet. The last
  // line's notice is the gift's own: its seal breaks, it stays until dismissed, and it waits for the
  // writer to leave a nook, which is for writing only. The reveal itself plays on the next visit to
  // Home.
  const decks = useDecksStore()
  function sayGift() {
    notices.say({
      key: 'checklist',
      look: 'gift',
      eyebrow: t('home.welcome.giftTitle'),
      seal: t('home.welcome.seal', {
        n: linesFor(onboarding).length,
        of: linesFor(onboarding).length,
      }),
      text: t('home.welcome.giftNotice'),
      sticky: true,
      level: 'moment',
      action: {
        label: t('home.welcome.giftOpen'),
        run: () => {
          const pack = decks.packs.find((p) => p.play === 'practice')
          void router.push(pack ? { name: 'deck', params: { deckId: pack.id } } : { name: 'home' })
        },
      },
    })
  }
  let giftWaiting = false
  watch(
    () => onboarding.ticked,
    (tick) => {
      const a = account.value
      if (!tick || !a || !inFirstDays(a.createdAt) || onboarding.checklistHidden) return
      if (route.name === 'home') return
      const lines = linesFor(onboarding)
      // `start` ticks the import line too: the notice names the line the writer sees.
      const id = lines.find((l) => l === tick.id || (tick.id === 'start' && l === 'imported'))
      if (!id) return
      const n = lines.filter((l) => lineDone(l, onboarding.checked)).length
      if (n === lines.length) {
        if (ui.focus) giftWaiting = true
        else sayGift()
        return
      }
      const rest = lines.length - n
      notices.say({
        key: 'checklist',
        look: 'gift',
        eyebrow: t('home.welcome.title'),
        text: t('home.welcome.ticked', { line: words.label(id), n, of: lines.length }),
        steps: {
          n,
          of: lines.length,
          left: t('home.welcome.toGoDeck', { n: rest }, rest),
          cheer: words.cheer(id),
        },
        ms: 8000,
        action: {
          label: t('home.welcome.tickedSee'),
          run: () => void router.push({ name: 'home' }),
        },
      })
    },
  )
  watch(
    () => ui.focus,
    (on) => {
      if (on || !giftWaiting) return
      giftWaiting = false
      sayGift()
    },
  )

  // The gift found later: the deck is on the shelf, never opened, and the card that would have shown
  // it is gone (put away, or its fourteen days are over). One notice, once, says it's there.
  watch(
    () => {
      const pack = decks.packs.find((p) => p.play === 'practice')
      const a = account.value
      const cardShows = !!a && !onboarding.checklistHidden && inFirstDays(a.createdAt)
      return pack && decks.isNew(pack.id) && !cardShows && !onboarding.giftNoticed ? pack : null
    },
    (pack) => {
      if (!pack) return
      onboarding.noticeGift()
      notices.say({
        key: 'checklist',
        look: 'gift',
        eyebrow: t('home.welcome.giftTitle'),
        text: t('home.welcome.giftShelf'),
        sticky: true,
        level: 'moment',
        action: {
          label: t('home.welcome.giftOpen'),
          run: () => void router.push({ name: 'deck', params: { deckId: pack.id } }),
        },
      })
    },
    { immediate: true },
  )

  const book = () =>
    route.name === 'lens' || route.name === 'lens-settings'
      ? String(route.params.projectId ?? '')
      : ''
  watch(
    () => [book(), route.params.lens] as const,
    ([id, lens]) => {
      if (!id) return
      if (onboarding.isSample(id)) onboarding.check('sample')
      else if (lens === 'board') onboarding.check('board')
    },
    { immediate: true },
  )
  watch(
    () => ui.focus,
    (on) => {
      const id = book()
      if (on && id && !onboarding.isSample(id)) onboarding.check('nook')
    },
  )
}

/** After the last line is ticked, how long Cloud is given to have it before the gift is asked. */
const GIFT_AFTER = [1500, 8000]

/**
 * The welcome gift (docs/decks.md, "The Practice Deck"): once every line of the checklist is
 * done, signed in, and the deck is not on the shelf yet, Cloud is asked for it. The last line
 * reaches the account a moment after it is ticked, so the gift is asked a little later, and once
 * more if Cloud did not have it yet. A deck not out yet is asked again on the next launch.
 */
export function useWelcomeGift() {
  const onboarding = useOnboardingStore()
  const decks = useDecksStore()
  const complete = computed(() => {
    const a = onboarding.answers
    if (!a || !decks.signedIn) return false
    const lines = checklistLines({
      first: a.level === 'first',
      ai: a.ai !== false,
      chat: !!a.aiChat,
    })
    return lines.every((l) => lineDone(l, onboarding.checked))
  })
  const held = computed(() => decks.packs.some((p) => p.play === 'practice'))
  let timer = 0
  watch(
    () => complete.value && !held.value && decks.state === 'ready',
    (ask) => {
      window.clearTimeout(timer)
      if (!ask) return
      const tryAt = (i: number) => {
        timer = window.setTimeout(async () => {
          const got = await decks.claimWelcome()
          if (!got && i + 1 < GIFT_AFTER.length) tryAt(i + 1)
        }, GIFT_AFTER[i])
      }
      tryAt(0)
    },
    { immediate: true },
  )
}

/** Ticks a line done inside the book open now, unless that book is a sample. */
export function checkInBook(id: LineId) {
  const onboarding = useOnboardingStore()
  const workspace = useWorkspaceStore()
  const current = workspace.currentId
  if (current && !onboarding.isSample(current)) onboarding.check(id)
}
