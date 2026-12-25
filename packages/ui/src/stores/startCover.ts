import {
  coverPrompt,
  explainError,
  isCloudStop,
  mediaCredits,
  mediaUsd,
  proposeCovers,
  sidecarPath,
  writtenIn,
  type CloudStopKind,
  type CoverIdea,
  type CoverTypeface,
  type ErrorKind,
  type Generated,
} from '@shiro/ai'
import { authorOf, newId, readPublish } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { canvasBlob, setCoverType, type CoverText } from '../components/publish/coverType'
import { forgetCover, keepCover, keptCovers } from '../coverPictures'
import { useAiStore } from './ai'
import { useMediaStore, type MediaChoice, type MediaTry } from './media'
import { usePublishStore } from './publish'
import { useStartStore } from './start'
import { useWorkspaceStore } from './workspace'

/** The cover step's question, its step and its answer (docs/start-with-ai, "The cover"). */
export const COVER_STEP = 'cover'
/** The card the writer describes themselves. */
export const OWN_COVER = 'own'
/** No cover: the book is made without one. */
export const NO_COVER = 'none'
/**
 * How long the step plays making the covers the first time the writer reaches it, though they were
 * made while the questions were answered: so they feel made for this book, now.
 */
export const COVER_REVEAL_MS = 3000
/** How long Make the book waits for the picked cover still on its way. */
export const COVER_WAIT_MS = 20_000

/**
 * Why covers did not come, said on the step: a provider's error in its kind (the words the chat
 * uses), or one of the step's own. `detail` is the raw text, for a Details line. A picture Shiro
 * Cloud stopped says which stop (`plan`, `credits`, `paused`) here, never with the corner's card:
 * nobody pressed for it.
 */
export interface CoverFailure {
  kind: ErrorKind | 'noModel' | 'empty' | CloudStopKind
  detail?: string
}
function failureOf(e: unknown): CoverFailure {
  const raw = e instanceof Error ? e.message : String(e)
  const x = explainError(raw)
  return { kind: x.kind, ...(x.detail ? { detail: x.detail } : {}) }
}

/** A try, with its picture fetched once: shown from here, and kept from here at Make. */
export interface CoverTry extends MediaTry {
  art: Blob
  /** An object URL of `art`: the provider's link does not last. */
  shown: string
  generated: Generated
}

/** One cover of the step: its tries, the newest shown. */
export interface CoverCard {
  key: string
  look: string
  /** What the tries were made from: Shiro's idea, or the writer's words. */
  idea: string
  /** The typeface the title is set in on this cover. */
  type: CoverTypeface
  state: 'idle' | 'busy' | 'failed'
  /** Why the last picture did not come, while `state` is failed. */
  failure?: CoverFailure
  tries: CoverTry[]
}

/**
 * With AI's cover (docs/start-with-ai, "The cover"), a step of its own before the last look. Once
 * the steps are written, Shiro describes three covers, each in a look and a typeface of its own,
 * and makes them while the writer answers the questions, so the step opens on them ready, with a
 * card to describe one's own. The title and the pen name are set over the art by the app, never
 * drawn by the model. Make the book keeps the picked one as the book's cover.
 *
 * Who pays is the model's route, as for every image: the writer's own key, else Shiro Cloud on a
 * plan's credits. With neither nothing runs, not even the ideas, and there is no cover step; nor
 * in a book set to Local.
 * Nothing here ever stops the book being made.
 */
export const useStartCoverStore = defineStore('startCover', () => {
  const ai = useAiStore()
  const media = useMediaStore()
  const start = useStartStore()
  const workspace = useWorkspaceStore()

  const cards = reactive(new Map<string, CoverCard>())
  /** Shiro is describing the covers. */
  const thinking = ref(false)
  /** Why Shiro's three could not be described: the step says so, with Try again. */
  const ideasFailed = ref<CoverFailure | null>(null)
  /** The step's first few seconds: the covers show as being made, ready or not. */
  const revealing = ref(false)
  let revealTimer: ReturnType<typeof setTimeout> | undefined
  let abort: AbortController | null = null
  /**
   * Each card's ask on its way: a newer one (another model, words changed) cancels it, and a reply
   * to it that still comes is dropped. A closed book cancels them all.
   */
  const asks = new Map<string, AbortController>()

  // Another book: what was being made is the other book's.
  watch(
    () => workspace.currentId,
    () => reset(),
  )
  function reset() {
    abort?.abort()
    abort = null
    thinking.value = false
    ideasFailed.value = null
    clearTimeout(revealTimer)
    revealTimer = undefined
    revealing.value = false
    for (const a of asks.values()) a.abort()
    asks.clear()
    for (const c of cards.values()) for (const t of c.tries) URL.revokeObjectURL(t.shown)
    cards.clear()
  }

  /**
   * The model the covers are made with, or null when no image model runs for the writer, AI is off
   * or on in the chat only (With AI runs nothing then), or the book is set to Local: its notes
   * never leave the computer for a picture nobody pressed for.
   */
  const choice = computed<MediaChoice | null>(() =>
    ai.toolsOff || ai.activeKind === 'local' ? null : media.coverChoice(),
  )
  /** Every image model the writer can make a cover with, to change it. */
  const choices = computed(() => (choice.value ? media.choices('image') : []))
  const available = computed(() => !!choice.value)

  const saved = computed(() => start.state?.cover)
  const ideas = computed<CoverIdea[]>(() => saved.value?.ideas ?? [])

  /** The cards in order: Shiro's three, then the writer's own once described. */
  const list = computed<CoverCard[]>(() => {
    const types = saved.value?.types ?? {}
    const out = ideas.value.map((x, i) => card(String(i), x.look, x.prompt, types[i] ?? x.type))
    const own = saved.value?.own?.trim()
    if (own) out.push(card(OWN_COVER, '', own, types[OWN_COVER] ?? 'serif'))
    return out
  })
  function card(key: string, look: string, idea: string, type: CoverTypeface): CoverCard {
    let c = cards.get(key)
    if (!c || c.idea !== idea) {
      c = { key, look, idea, type, state: c?.state === 'busy' ? 'busy' : 'idle', tries: [] }
      // A card made again from new words starts clean: its old failure was the old idea's.
      cards.set(key, c)
    }
    c.look = look
    c.type = type
    return cards.get(key)!
  }

  const shown = (c: CoverCard | undefined) => c?.tries[c.tries.length - 1]
  /** The writer's answer to the step, when they gave one. */
  const answer = computed(() => start.answers[COVER_STEP])
  /**
   * The card picked: the writer's, else Shiro's first idea (the next when it did not come); `none`
   * for no cover. Never the first picture to arrive: the pick would move as they land.
   */
  const picked = computed<string | null>(() => {
    const a = answer.value
    if (a === NO_COVER) return NO_COVER
    if (a && list.value.some((c) => c.key === a)) return a
    return list.value.find((c) => shown(c) || c.state !== 'failed')?.key ?? null
  })
  const pickedCard = computed(() => list.value.find((c) => c.key === picked.value))
  const pickedTry = computed(() => shown(pickedCard.value))
  /**
   * Make the book will keep the picked cover: one is picked, its picture is here or can still
   * come, and a book that has a cover already keeps its own unless the writer picked one here.
   */
  const keeps = computed(() => {
    const c = pickedCard.value
    if (!c || picked.value === NO_COVER) return false
    const v = workspace.vault
    if (v && readPublish(v.project).cover && !answer.value) return false
    return !!shown(c) || (available.value && c.state !== 'failed')
  })

  function pick(key: string) {
    start.setAnswers({ [COVER_STEP]: key })
  }
  /**
   * The first time the writer reaches the step, the covers show as being made for a few seconds
   * (`COVER_REVEAL_MS`), even when they are ready: the step feels like it makes them now. Kept in
   * `setting-up.json` (`cover.seen`), so going back and forth, or coming back to the book, shows
   * them at once. Covers still being made show as such for as long as they take, as before. Called
   * by the step's cards as they show: never by the last look, which carries the same step's id.
   */
  function reveal() {
    const s = start.state
    if (!s || s.cover?.seen || !available.value) return
    start.patch({ cover: { ...s.cover, seen: true } })
    revealing.value = true
    clearTimeout(revealTimer)
    revealTimer = setTimeout(() => {
      revealing.value = false
      revealTimer = undefined
    }, COVER_REVEAL_MS)
  }
  /**
   * Shiro's three are on their way: being described, or not yet asked for though the step can
   * run. The step shows its loading cards for this, never an empty row.
   */
  const pending = computed(
    () => available.value && !!start.state?.written && !ideas.value.length && !ideasFailed.value,
  )

  /** The kind of book the ideas were described for. */
  const kindNow = () => (start.fiction ? 'fiction' : 'non-fiction')

  /**
   * Shiro's three, as soon as the steps are written, then their pictures. Runs once a book; the
   * dialog calls it again as it opens, which makes what is missing. Pictures already fetched are
   * kept on this device for the book, so a book opened again shows them without making them again.
   * After a failure it waits for Try again (`again`), which asks once more, and makes the pictures
   * that failed too. In the background (`onStep` false), No cover makes nothing, and a cover
   * picked makes only that one: the others are made when the writer is on the step.
   */
  async function prepare(again = false, onStep = false) {
    if (!available.value || !start.state?.written || thinking.value) return
    if (ideasFailed.value && !again) return
    if (answer.value === NO_COVER && !onStep && !again) return
    ideasFailed.value = null
    if (!ideas.value.length) {
      const got = await describe()
      if (!start.state) return
      if (!got?.length) {
        ideasFailed.value ??= { kind: 'empty' }
        return
      }
      start.patch({ cover: { ...start.state.cover, ideas: got, kind: kindNow() } })
    }
    await restore()
    const a = answer.value
    const only =
      !onStep && !again && a && list.value.some((c) => c.key === a && a !== NO_COVER) ? a : null
    for (const c of list.value)
      if (
        (!only || c.key === only) &&
        !c.tries.length &&
        (c.state === 'idle' || (again && c.state === 'failed'))
      )
        void make(c.key)
  }
  /** The pictures kept on this device for the book, back on their cards. */
  async function restore() {
    const book = workspace.currentId
    if (!book) return
    const kept = await keptCovers(book)
    if (workspace.currentId !== book) return
    for (const c of list.value) {
      const k = kept[c.key]
      if (!k || c.tries.length || c.state === 'busy' || k.idea !== c.idea) continue
      const art = new Blob([k.data], { type: k.type })
      c.tries.push({ ...k.try, art, shown: URL.createObjectURL(art) })
    }
  }
  /**
   * The kind of book changed since Shiro described the three: the step offers to describe them
   * again, never on its own (they were made, and paid for).
   */
  const stale = computed(() => {
    const k = saved.value?.kind
    return !!k && !!ideas.value.length && k !== kindNow()
  })
  /** Describe the three again, for the book as it is now; the writer's own stays. */
  function again() {
    const s = start.state
    if (!s) return
    const book = workspace.currentId
    for (const c of list.value) {
      if (c.key === OWN_COVER) continue
      asks.get(c.key)?.abort()
      asks.delete(c.key)
      for (const t of c.tries) URL.revokeObjectURL(t.shown)
      cards.delete(c.key)
      if (book) void forgetCover(book, c.key, sealed())
    }
    const own = s.cover?.types?.[OWN_COVER]
    start.patch({
      cover: { ...s.cover, ideas: [], types: own ? { [OWN_COVER]: own } : {} },
    })
    void prepare(true, true)
  }
  const sealed = () => !!workspace.current?.e2e
  /** Try again on the step: the ideas if they failed, else every picture that did not come. */
  function retry() {
    void prepare(true)
  }

  async function describe(): Promise<CoverIdea[] | null> {
    const s = start.state
    const v = workspace.vault
    if (!s?.reading || !v) return null
    thinking.value = true
    const a = new AbortController()
    abort = a
    try {
      const m = await ai.handle('cover-ideas')
      if (a.signal.aborted) return null
      if (!m) {
        ideasFailed.value = { kind: 'noModel' }
        return null
      }
      const sub = readPublish(v.project).subtitle
      return await proposeCovers(
        m,
        {
          material: {
            // The files' text too, once read: the notes alone are often a line.
            text: start.material || s.braindump,
            parts: [],
            ...(v.project.title ? { title: v.project.title } : {}),
            ...(sub ? { subtitle: sub } : {}),
          },
          fiction: start.fiction,
          genre: s.reading.genre,
          ...(start.logline ? { about: start.logline } : {}),
          language: writtenIn(v.project),
        },
        a.signal,
      )
    } catch (e) {
      // A cover is a gift, never a stop: the step says why, with Try again, and Skip goes on.
      // Nobody pressed for the ideas: Shiro Cloud's stop is said on the step, as the pictures'
      // is, never with the corner's credit card (`UNPRESSED` in the AI store).
      if (!a.signal.aborted) {
        console.warn('Shiro: cover ideas failed', e)
        ideasFailed.value = isCloudStop(e) ? { kind: e.kind } : failureOf(e)
      }
      return null
    } finally {
      if (abort === a) abort = null
      thinking.value = false
    }
  }

  /**
   * One picture for a card, from its idea. Fetched at once, so it outlives the provider's link and
   * is ready to keep. Asked without a press: no extra credits, no credit card, and its model is not
   * the one last used. `over` asks again for a card on its way (another model): the ask before is
   * cancelled and its reply dropped.
   */
  async function make(key: string, over = false) {
    const c = list.value.find((x) => x.key === key)
    const ch = choice.value
    if (!c || !ch || (c.state === 'busy' && !over)) return
    asks.get(key)?.abort()
    const mine = new AbortController()
    asks.set(key, mine)
    c.state = 'busy'
    delete c.failure
    const book = workspace.currentId
    /** Still this card's latest ask, in the book it was made for. */
    const ours = () => asks.get(key) === mine && workspace.currentId === book
    try {
      // The writer's own words go whole: they said what they want.
      const prompt = coverPrompt(c.idea, key === OWN_COVER)
      const r = await media.run(
        ch,
        { prompt, shape: '2:3' },
        { signal: mine.signal, pressed: false },
      )
      if (!ours()) return
      if (!r?.urls[0]) {
        // No runner for the model's route (its key gone, the keychain locked), or nothing back.
        c.state = 'failed'
        c.failure = { kind: r ? 'empty' : 'noModel' }
        return
      }
      const t: MediaTry = {
        id: newId(),
        url: r.urls[0],
        ask: { model: ch.model.id, prompt },
        model: ch.model,
        route: ch.route,
        seed: r.seed,
      }
      const { data, ext, generated } = await media.fetchTry(t)
      if (!ours()) return
      const type = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
      const bytes = new Uint8Array(data)
      const art = new Blob([bytes], { type })
      c.tries.push({ ...t, art, shown: URL.createObjectURL(art), generated })
      c.state = 'idle'
      if (book)
        void keepCover(
          book,
          key,
          { idea: c.idea, try: { ...t, generated }, data: bytes.slice().buffer, type },
          sealed(),
        )
    } catch (e) {
      if (!ours()) return
      // Nobody pressed for it: Shiro Cloud's stop is said on the step, never with the corner's
      // card. Any other failure says why on the step too.
      c.state = 'failed'
      if (isCloudStop(e)) c.failure = { kind: e.kind }
      else {
        c.failure = failureOf(e)
        console.warn('Shiro: cover failed', e)
      }
    } finally {
      if (asks.get(key) === mine) asks.delete(key)
    }
  }

  /** The writer's own cover: described, picked and made. */
  async function own(words: string) {
    if (!start.state || !words.trim()) return
    start.patch({ cover: { ...start.state.cover, own: words.trim() } })
    pick(OWN_COVER)
    const c = list.value.find((x) => x.key === OWN_COVER)
    if (c && !c.tries.length) await make(OWN_COVER, true)
  }
  /**
   * The writer's own cover taken away, to reword it or to have none: its picture goes, and the
   * pick with it, back to Shiro's.
   */
  function dropOwn() {
    const s = start.state
    if (!s?.cover?.own) return
    asks.get(OWN_COVER)?.abort()
    asks.delete(OWN_COVER)
    for (const t of cards.get(OWN_COVER)?.tries ?? []) URL.revokeObjectURL(t.shown)
    cards.delete(OWN_COVER)
    const { own: _own, ...rest } = s.cover
    void _own
    start.patch({ cover: rest })
    if (answer.value === OWN_COVER) start.setAnswers({ [COVER_STEP]: '' })
    const book = workspace.currentId
    if (book) void forgetCover(book, OWN_COVER, sealed())
  }

  /** Another model for covers: it stays the writer's, and the covers are made again with it. */
  function useModel(id: string) {
    media.setCoverModel(id)
    for (const c of list.value) {
      // The pictures of the model before are let go of, and its asks on their way cancelled.
      for (const t of c.tries) URL.revokeObjectURL(t.shown)
      c.tries = []
      void make(c.key, true)
    }
  }
  /**
   * What three covers cost with a model the writer can pick, when its price is known: credits on
   * Shiro Cloud, dollars on their own key. `dearer` when it costs more than the one making them now:
   * the step then says the price before making them.
   */
  function costOf(id: string): { dearer: boolean; credits?: number; usd?: number } | null {
    const to = choices.value.find((c) => c.model.id === id)
    if (!to) return null
    const ask = (m: MediaChoice['model']) => ({ model: m.id, prompt: '', shape: '2:3' })
    const usd = mediaUsd(to.model, ask(to.model))
    if (usd === undefined) return null
    const now = choice.value ? mediaUsd(choice.value.model, ask(choice.value.model)) : undefined
    return {
      dearer: now !== undefined && usd > now,
      ...(to.route === 'shiro'
        ? { credits: 3 * mediaCredits(to.model, ask(to.model)) }
        : { usd: 3 * usd }),
    }
  }

  /** The book's title, subtitle and pen name, as a card sets them. */
  function textFor(c: CoverCard | undefined): CoverText {
    const v = workspace.vault
    const info = v ? readPublish(v.project) : {}
    return {
      title: v?.project.title ?? '',
      subtitle: info.subtitle,
      author: authorOf(info, v?.project.language ?? 'en').name,
      face: c?.type ?? 'serif',
    }
  }

  /** Until the card's picture is no longer on its way, `ms` at most. */
  function arrival(c: CoverCard, ms: number): Promise<void> {
    if (c.state !== 'busy') return Promise.resolve()
    return new Promise((done) => {
      const timer = setTimeout(() => {
        stop()
        done()
      }, ms)
      const stop = watch(
        () => c.state !== 'busy',
        (over) => {
          if (!over) return
          clearTimeout(timer)
          stop()
          done()
        },
      )
    })
  }

  /**
   * Make the book's part: the picked cover, with the title and the pen name set over it as the step
   * showed them, becomes the book's cover (Publish › Cover), its sidecar saying how it was made. A
   * book that has a cover keeps it unless the writer picked one here. A picture still on its way is
   * waited for (`COVER_WAIT_MS` at most), and one not asked for yet is asked now. Never throws.
   */
  async function keep(ms = COVER_WAIT_MS): Promise<boolean> {
    const c = pickedCard.value
    const v = workspace.vault
    const book = workspace.currentId
    if (!c || !v || !keeps.value) return false
    if (!shown(c)) {
      if (c.state === 'idle') void make(c.key)
      await arrival(c, ms)
    }
    const t = shown(c)
    if (!t || workspace.currentId !== book) return false
    try {
      const canvas = await setCoverType(t.art, textFor(c))
      const blob = await canvasBlob(canvas)
      await usePublishStore().setCover(new File([blob], 'cover.png', { type: 'image/png' }))
      const path = readPublish(v.project).cover
      if (!path) return false
      await v.fs.write(
        sidecarPath(path),
        `${JSON.stringify({ generated: t.generated }, null, 2)}\n`,
      )
      return true
    } catch (e) {
      console.warn('Shiro: the cover was not kept', e)
      return false
    }
  }

  return {
    available,
    choice,
    choices,
    thinking,
    pending,
    revealing,
    ideasFailed,
    list,
    picked,
    pickedCard,
    pickedTry,
    keeps,
    stale,
    shown,
    pick,
    textFor,
    reveal,
    prepare,
    retry,
    again,
    own,
    dropOwn,
    useModel,
    costOf,
    keep,
    reset,
  }
})
