import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { TipLightSpec } from '../onboarding/tipLight'
import { useAttentionStore, type AttentionLevel } from './attention'

/** The colours a notice's dot can take: the label colours, as on the mode pill. */
export type NoticeColour = 'moss' | 'slate' | 'ochre' | 'vermilion' | 'indigo' | 'plum'

/**
 * How a notice looks. `gift` is the welcome gift's (docs/onboarding/checklist.md): the Practice
 * Deck's night, its box with the band and seal at the left, which breaks as the notice comes in,
 * a short line over the text, and a cream action. With `steps` it is a line of the checklist done
 * instead: the seal holds, the box's colour rises a step, and the seven slots show under the text. `tip` is a tip's card (docs/onboarding, Tips):
 * a painted scene for the place it is about, a title, a few lines, and a ribbon to fold into.
 */
export type NoticeLook = 'plain' | 'gift' | 'tip'

/** The picture in a plain notice's tinted mark: what it is about. None shows a dot of its colour. */
export type NoticeIcon = 'model' | 'hidden' | 'enso'

/**
 * The scene a tip card is painted with: one for each place a tip is about, and rain for a card
 * that was declined (the payment notices use the tip's card too), and an evening bell for the offer
 * of a reminder at the writer's hour.
 */
export type TipScene = 'night' | 'moss' | 'plum' | 'ochre' | 'indigo' | 'day' | 'rain' | 'hour'

/** A piece of a tip's line: words, or a command's keys as shown ("⌘ F"). */
export type TipPiece = { text: string } | { keys: string }

/** What a tip card says, beyond a notice's text (which is its title). */
export interface NoticeTip {
  scene: TipScene
  /** The place it is about, over the title ("Write"). */
  place: string
  /** Its paragraphs. */
  body: TipPiece[][]
  /** Turns tips off, from the quiet button at the start of the card's footer. */
  off: NoticeAction
  /** The part of the app it is about, lit while the pointer rests on the card (onboarding/tipLight). */
  light?: TipLightSpec
  /**
   * Show me: goes where the part is when it is not on screen, and lights it there. Offered only
   * while the part is out of sight and `here()` says going would change place.
   */
  go?: NoticeAction & { here: () => boolean }
}

export interface NoticeAction {
  label: string
  run: () => void
}

export interface Notice {
  id: number
  text: string
  colour: NoticeColour
  action?: NoticeAction
  /** A second action before the first (Open, then Undo). */
  also?: NoticeAction
  /** A notice with the same key replaces the one before it (one notice per mode change, say). */
  key?: string
  look: NoticeLook
  /** How long it shows, for the line that drains under it; Infinity when it stays. */
  ms: number
  /** The picture in its mark (a plain notice). */
  icon?: NoticeIcon
  /** The short line over its text: what it is about ("Balanced"), or a gift's "A gift from Shiro". */
  eyebrow?: string
  /** A gift notice: what its seal says before it breaks ("7/7"). */
  seal?: string
  /** A gift notice for a checklist line done: the steps done, of how many, and what is left. */
  steps?: NoticeSteps
  /** A tip notice: the card's scene, place and lines. */
  tip?: NoticeTip
  /** How much it asks of the writer (stores/attention); none for feedback on what they just did. */
  level?: AttentionLevel
  /** The window's bottom right corner instead of the top right: a mode change, by the text. */
  corner?: 'bottom'
}

/** A checklist line done, in the gift's notice: "4" of "7", and "3 steps to the Practice Deck". */
export interface NoticeSteps {
  n: number
  of: number
  left: string
  /** What the writer just did, said once the step's light has gone into the seal. */
  cheer?: string
}

export interface NoticeInput {
  text: string
  colour?: NoticeColour
  action?: NoticeAction
  also?: NoticeAction
  key?: string
  /** How long it shows; 6 seconds unless set. */
  ms?: number
  /** Stays until the writer dismisses it or uses its action. */
  sticky?: boolean
  look?: NoticeLook
  icon?: NoticeIcon
  eyebrow?: string
  seal?: string
  steps?: NoticeSteps
  tip?: NoticeTip
  /** How much it asks of the writer (stores/attention); none for feedback on what they just did. */
  level?: AttentionLevel
  /** The window's bottom right corner instead of the top right: a mode change, by the text. */
  corner?: 'bottom'
}

/** At most this many cards stack; a newer one pushes the oldest out. */
export const MAX_NOTICES = 3
const DEFAULT_MS = 6000

/**
 * Short notices said to the writer ("Cut to the stash", "Now suggesting"), shown as a stack of cards
 * in the window's top right corner, tips in its bottom right, both fixed to the window (NoticeStack).
 * Each fades on its own timer; the pointer over the stack holds them all.
 */
export const useNoticesStore = defineStore('notices', () => {
  const list = ref<Notice[]>([])
  /** A tip folded into its ribbon: it waits there, out of the stack, until unfolded. */
  const folded = ref<Notice | null>(null)
  const timers = new Map<
    number,
    { left: number; started: number; handle?: ReturnType<typeof setTimeout> }
  >()
  let next = 1
  let held = false
  const attention = useAttentionStore()
  const claimId = (id: number) => `notice-${id}`
  function claim(n: Notice) {
    if (n.level) attention.claim(claimId(n.id), n.level)
  }

  function arm(id: number) {
    const t = timers.get(id)
    if (!t || held || !Number.isFinite(t.left)) return
    t.started = Date.now()
    t.handle = setTimeout(() => dismiss(id), t.left)
  }

  function say(input: NoticeInput | string): number {
    const n = typeof input === 'string' ? { text: input } : input
    if (n.key) list.value.filter((x) => x.key === n.key).forEach((x) => dismiss(x.id))
    if (n.key && folded.value?.key === n.key) folded.value = null
    const id = next++
    list.value = [
      ...list.value,
      {
        id,
        text: n.text,
        colour: n.colour ?? 'slate',
        ...(n.action ? { action: n.action } : {}),
        ...(n.also ? { also: n.also } : {}),
        ...(n.key ? { key: n.key } : {}),
        look: n.look ?? 'plain',
        ms: n.sticky ? Infinity : (n.ms ?? DEFAULT_MS),
        ...(n.icon ? { icon: n.icon } : {}),
        ...(n.eyebrow ? { eyebrow: n.eyebrow } : {}),
        ...(n.seal ? { seal: n.seal } : {}),
        ...(n.steps ? { steps: n.steps } : {}),
        ...(n.tip ? { tip: n.tip } : {}),
        ...(n.level ? { level: n.level } : {}),
        ...(n.corner ? { corner: n.corner } : {}),
      },
    ]
    claim(list.value[list.value.length - 1]!)
    while (list.value.length > MAX_NOTICES) dismiss(list.value[0]!.id)
    timers.set(id, { left: n.sticky ? Infinity : (n.ms ?? DEFAULT_MS), started: Date.now() })
    arm(id)
    return id
  }

  function dismiss(id: number) {
    const t = timers.get(id)
    if (t?.handle) clearTimeout(t.handle)
    timers.delete(id)
    list.value = list.value.filter((n) => n.id !== id)
    attention.release(claimId(id))
  }

  /** Changes the words of a notice that still shows, in place: a count going up. */
  function update(id: number, text: string) {
    list.value = list.value.map((n) => (n.id === id ? { ...n, text } : n))
  }

  /** Takes away the notice with this key, if it still shows. */
  function dismissKey(key: string) {
    list.value.filter((n) => n.key === key).forEach((n) => dismiss(n.id))
  }

  /** Folds a notice (a tip) into its ribbon: it leaves the stack and waits there, with no timer. */
  function fold(id: number) {
    const n = list.value.find((x) => x.id === id)
    if (!n) return
    dismiss(id)
    folded.value = n
  }

  /** Brings the folded notice back into the stack; it stays until the writer is done with it. */
  function unfold() {
    const n = folded.value
    if (!n) return
    folded.value = null
    if (n.key) list.value.filter((x) => x.key === n.key).forEach((x) => dismiss(x.id))
    list.value = [...list.value, n]
    claim(n)
    while (list.value.length > MAX_NOTICES) dismiss(list.value[0]!.id)
    timers.set(n.id, { left: Infinity, started: Date.now() })
  }

  // Something needed or a moment came while a tip is open: the tip folds into its ribbon, out of
  // its way, and waits there to be unfolded.
  watch(
    () => attention.pressing,
    (on) => {
      if (!on) return
      const tip = [...list.value].reverse().find((n) => n.level === 'tip' && n.look === 'tip')
      if (tip) fold(tip.id)
    },
  )

  /** Lets go of the folded notice: the ribbon goes. */
  function dropFolded() {
    folded.value = null
  }

  /** The pointer is over the stack: the timers wait, and start again from where they were. */
  function hold(on: boolean) {
    if (held === on) return
    held = on
    for (const [id, t] of timers) {
      if (on) {
        if (t.handle) clearTimeout(t.handle)
        t.handle = undefined
        t.left = Math.max(1500, t.left - (Date.now() - t.started))
      } else arm(id)
    }
  }

  return { list, folded, say, update, dismiss, dismissKey, fold, unfold, dropFolded, hold }
})
