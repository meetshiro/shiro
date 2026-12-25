import { usePreferredReducedMotion } from '@vueuse/core'
import { onBeforeUnmount, ref, watch } from 'vue'

/**
 * Extra credits arriving after a top-up, on Settings › Plan and usage. Buying notes the balance
 * before (`noteTopUp`); Stripe's page sends a web writer back with `?paid=credits` (the service's
 * paid page), often before Stripe's webhook has added the credits. So the page reads the balance
 * again until it grows, then counts the number up from the old balance to the new one, with a
 * soft wash on the tile and how many came in. The same happens wherever the page sees the
 * balance grow while it is open (back from paying in another tab or in the browser), but only
 * once the thank you over it (PaidMoment) is closed. Reduced motion: the number is simply there.
 */

const KEY = 'shiro.credits.topUp'
/** A noted top-up is forgotten after this long: Stripe's page has long since closed. */
const KEEP_MS = 30 * 60_000
/** Reading the balance again: quickly at first, then slower, then giving up. */
const FAST_MS = 2500
const FAST_FOR = 90_000
const SLOW_MS = 10_000
const WAIT_FOR = 10 * 60_000
/** The count up, after a short breath so the eye lands on the tile first. */
const DELAY_MS = 350
const COUNT_MS = 1600

interface TopUp {
  who: string
  before: number
  at: number
}

function read(who: string): TopUp | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TopUp | null
    if (!t || t.who !== who || typeof t.before !== 'number') return null
    if (Date.now() - t.at > KEEP_MS) return (forget(), null)
    return t
  } catch {
    return null
  }
}
function forget() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** Called at the click on a pack: the balance the arrival counts up from. */
export function noteTopUp(who: string | undefined, before: number) {
  if (!who) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ who, before, at: Date.now() } satisfies TopUp))
  } catch {
    // Storage blocked: the page still shows the new balance, without counting from the old one.
  }
}

export type ArrivalWait = 'none' | 'waiting' | 'slow' | 'late'

export function useCreditsArrival(o: {
  /** The account's email, which a noted top-up belongs to. */
  who: () => string | undefined
  /** The extra credits balance, undefined until read. */
  balance: () => number | undefined
  /** Reads the balance again. */
  reload: () => Promise<unknown>
  /** Back from Stripe's page with credits paid (`?paid=credits`): wait for them to land. */
  expecting: boolean
  /** The thank you is over the page: hold the count until it closes. */
  held: () => boolean
}) {
  const motion = usePreferredReducedMotion()
  /** The number the tile shows, null to show the balance as it is. */
  const shown = ref<number | null>(null)
  /** How many credits just came in, for the line under the number. */
  const added = ref(0)
  /** Bumped at each arrival, so the wash plays again. */
  const wave = ref(0)
  const wait = ref<ArrivalWait>('none')

  let last: number | undefined
  let frame = 0
  let poll: ReturnType<typeof setTimeout> | undefined
  let since = 0

  function count(from: number, to: number) {
    cancelAnimationFrame(frame)
    added.value = to - from
    wave.value++
    if (motion.value === 'reduce') {
      shown.value = null
      return
    }
    shown.value = from
    const start = performance.now() + DELAY_MS
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / COUNT_MS))
      shown.value = Math.round(from + (to - from) * (1 - (1 - k) ** 3))
      if (k < 1) frame = requestAnimationFrame(step)
      else shown.value = null
    }
    frame = requestAnimationFrame(step)
  }

  function stopWaiting(to: ArrivalWait = 'none') {
    clearTimeout(poll)
    poll = undefined
    wait.value = to
  }

  function tick() {
    const gone = Date.now() - since
    if (gone > WAIT_FOR) return stopWaiting('late')
    if (gone > FAST_FOR) wait.value = 'slow'
    poll = setTimeout(
      () => void o.reload().finally(() => poll !== undefined && tick()),
      gone > FAST_FOR ? SLOW_MS : FAST_MS,
    )
  }

  watch(
    () => [o.balance(), o.held()] as const,
    ([now, held]) => {
      if (now === undefined || held) return
      const who = o.who()
      const noted = who ? read(who) : null
      // The first read on this page: from the balance noted at the click, when there is one.
      const from = last ?? noted?.before
      last = now
      if (from !== undefined && now > from) {
        forget()
        stopWaiting()
        count(from, now)
      } else if (o.expecting && noted && poll === undefined && wait.value === 'none') {
        since = Date.now()
        wait.value = 'waiting'
        tick()
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    clearTimeout(poll)
  })

  return { shown, added, wave, wait }
}
