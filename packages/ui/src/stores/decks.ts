import {
  boxFiles,
  deckFiles,
  editionOf,
  parseDeckPack,
  type Currency,
  type DeckEdition,
  type DeckOffer,
  type DeckFile,
  type DeckPack,
  type Laid,
  type PracticeState,
  type TableLayout,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { download } from '../compile'
import { useCheckoutStore, type Paid } from './checkout'
import { hasFile, keepFile, keepPacks, keptPacks, readFile } from '../decks/device'

/** What a writer has laid on the table for one deck, kept on this device. */
export interface DeckTable {
  spine?: Laid[]
  interview?: { who: string; hand: Laid[] }
  path?: string[]
  flaws?: string[]
  diagnosis?: { chosen: string; done: string[] }
  /** The 3D tables (docs/decks.md, "The table"): several per deck, one open. */
  tables?: TableLayout[]
  current?: string
  /** The Practice Deck: what came out of each pile, and today's card. */
  practice?: PracticeState
}

const read = <T>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the table lasts this session.
  }
}

/**
 * Shiro Decks (docs/decks.md): the decks the writer holds, kept on this device so they open
 * offline. Nothing is asked of Cloud before sign-in, and nothing is read for a deck the writer
 * does not hold: there is no store here, only a shelf.
 */
export const useDecksStore = defineStore('decks', () => {
  const backend = useBackend()
  const cloud = backend.cloud ?? null
  const { locale } = useI18n({ useScope: 'global' })
  const accountId = computed(() => cloud?.state.account?.id ?? null)

  const packs = shallowRef<DeckPack[]>([])
  /** `idle` only while signed out: from sign-in to Cloud's answer, the shelf is `loading`. */
  const state = ref<'idle' | 'loading' | 'ready' | 'offline'>('idle')
  let asking = false
  let lastAsked = 0
  /**
   * Decks are kept whole on the device only where the app itself opens offline (desktop, phones).
   * A web tab cannot, so there each card face comes down as it shows, and nothing says
   * "Downloading".
   */
  const whole = !!backend.opensOffline
  /** Files still to come down for each deck, while it downloads (only where kept whole). */
  const progress = reactive<Record<string, { done: number; of: number }>>({})

  const order = (list: DeckPack[]) =>
    [...list].sort((a, b) => roman(a.numeral) - roman(b.numeral) || a.id.localeCompare(b.id))

  watch(
    accountId,
    async (id) => {
      packs.value = []
      state.value = id ? 'loading' : 'idle'
      if (!id) return
      try {
        const kept = await keptPacks(id)
        if (accountId.value === id) packs.value = order(kept)
      } catch {
        // No storage here: the shelf fills from Cloud.
      }
      void refresh()
    },
    { immediate: true },
  )

  /** Reads the decks the writer holds and keeps them on this device. */
  async function refresh() {
    const id = accountId.value
    if (!cloud || !id || asking) return
    asking = true
    lastAsked = Date.now()
    if (state.value !== 'ready') state.value = 'loading'
    try {
      const { decks } = await cloud.api.myDecks()
      if (accountId.value !== id) return
      const got = order(decks.map(parseDeckPack).filter((p): p is DeckPack => !!p))
      packs.value = got
      state.value = 'ready'
      await keepPacks(id, got).catch(() => undefined)
      // The boxes first, so the shelf fills, then (where the app opens offline) every card face,
      // then the workbooks.
      for (const p of got) await fetchAll(p.id, boxFiles(p))
      if (!whole) return
      for (const p of got) await fetchAll(p.id, deckFiles(p).light)
      for (const p of got) await fetchAll(p.id, workbooks(p))
    } catch {
      if (accountId.value === id && state.value !== 'ready') state.value = 'offline'
    } finally {
      asking = false
    }
  }

  // The shelf is read again when the connection comes back, and when the app comes back to the
  // front after a while: a deck added on another device, or taken back, shows without a restart.
  const AGAIN_AFTER = 5 * 60_000
  const onOnline = () => void refresh()
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastAsked > AGAIN_AFTER)
      void refresh()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    onScopeDispose(() => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    })
  }

  // ---------------------------------------------------------------------------- files

  /** Object URLs of the files on this device, by sha256. */
  const urls = reactive<Record<string, string>>({})
  const pending = new Map<string, Promise<Blob | null>>()

  async function fetchFile(sha: DeckFile): Promise<Blob | null> {
    const kept = await readFile(sha).catch(() => null)
    if (kept) return kept
    if (!cloud || !accountId.value) return null
    try {
      return await keepFile(sha, await cloud.api.deckFile(sha))
    } catch {
      return null
    }
  }

  function file(sha: DeckFile): Promise<Blob | null> {
    let p = pending.get(sha)
    if (!p) {
      p = fetchFile(sha).then((b) => {
        if (b && !urls[sha]) urls[sha] = URL.createObjectURL(b)
        if (!b) pending.delete(sha)
        return b
      })
      pending.set(sha, p)
    }
    return p
  }

  async function fetchAll(deck: string, files: DeckFile[]) {
    const missing: DeckFile[] = []
    for (const f of files) if (!urls[f] && !(await hasFile(f).catch(() => false))) missing.push(f)
    if (!missing.length) return
    // Its own counter: a second download of the same deck (signed out and in again meanwhile)
    // replaces the one shown, and neither trips on the other.
    const mine = reactive({ done: 0, of: missing.length })
    if (whole) progress[deck] = mine
    for (const f of missing) {
      await file(f)
      mine.done++
    }
    if (progress[deck] === mine) delete progress[deck]
  }

  /** A deck just added: its box, then, where the app opens offline, its cards and workbooks. */
  async function keepDeck(p: DeckPack) {
    await fetchAll(p.id, boxFiles(p))
    if (!whole) return
    await fetchAll(p.id, deckFiles(p).light)
    await fetchAll(p.id, workbooks(p))
  }

  /** A file's URL once on this device; asks for it the first time. Reactive. */
  function url(sha: DeckFile | undefined): string | null {
    if (!sha) return null
    if (!urls[sha]) void file(sha)
    return urls[sha] ?? null
  }

  // ---------------------------------------------------------------------------- the decks

  const pack = (id: string) => packs.value.find((p) => p.id === id) ?? null
  const edition = (p: DeckPack): DeckEdition => editionOf(p, locale.value)

  /** Decks opened at least once on this device: a new one opens with its lid lifting. */
  const openedKey = computed(() => `shiro.decks.opened.${accountId.value ?? 'guest'}`)
  const opened = ref<string[]>([])
  watch(openedKey, (k) => (opened.value = read<string[]>(k, [])), { immediate: true })
  const isNew = (id: string) => !opened.value.includes(id)
  function markOpened(id: string) {
    if (opened.value.includes(id)) return
    opened.value = [...opened.value, id]
    write(openedKey.value, opened.value)
  }

  /**
   * The deck just added with the code from its box, until its first opening: that opening starts
   * with the box turning over, face up, as it arrives (DeckOpening).
   */
  const arrived = ref<string | null>(null)

  /** Adds a deck with the code from its box; returns the deck, or an error code to show. */
  async function redeem(code: string): Promise<{ deck: DeckPack } | { error: string }> {
    if (!cloud || !accountId.value) return { error: 'signedOut' }
    try {
      const { deck } = await cloud.api.redeemDeck(code)
      const p = parseDeckPack(deck)
      if (!p) return { error: 'error' }
      packs.value = order([...packs.value.filter((x) => x.id !== p.id), p])
      void keepPacks(accountId.value, packs.value).catch(() => undefined)
      void keepDeck(p)
      arrived.value = p.id
      return { deck: p }
    } catch (e) {
      const c = (e as { code?: string; status?: number }).code
      const known = ['code', 'used', 'owned', 'not_live', 'too_many', 'unconfirmed']
      return { error: c && known.includes(c) ? c : 'error' }
    }
  }

  /** A deck on sale, before anyone holds it (its buying page); null when it is not sold. */
  async function offer(id: string): Promise<DeckOffer | null | 'offline'> {
    if (!cloud) return null
    try {
      return (await cloud.api.deckOffer(id)).offer
    } catch (e) {
      return (e as { status?: number }).status === 404 ? null : 'offline'
    }
  }

  /**
   * Buys a deck on its own (docs/decks.md, "Buying a deck"): Stripe's page in the browser, the
   * waiting sheet here, then the thank you once the deck is on the shelf. `then` is its one action.
   */
  async function buy(
    id: string,
    name: string,
    currency: Currency,
    then?: Paid['action'],
  ): Promise<'opened' | 'owned' | 'failed'> {
    if (!cloud || !accountId.value || backend.store) return 'failed'
    // In a browser, the tab is taken during the click: after the request it would be blocked.
    const pay = useCheckoutStore()
    const at = pay.reserve()
    try {
      const r = await cloud.api.checkoutDeck(id, currency)
      pay.start(
        {
          kind: 'deck',
          name,
          url: r.url,
          session: r.id,
          check: async () => {
            await refresh()
            return packs.value.some((p) => p.id === id)
              ? { kind: 'deck', name, action: then }
              : null
          },
        },
        at,
      )
      return 'opened'
    } catch (e) {
      at.drop()
      if ((e as { code?: string }).code === 'owned') {
        void refresh()
        return 'owned'
      }
      return 'failed'
    }
  }

  /** The welcome gift is being asked for: once at a time. */
  let claiming: Promise<DeckPack | null> | null = null
  /**
   * Asks Cloud for the welcome gift, the Practice Deck, once the welcome checklist is done
   * (docs/decks.md, "The Practice Deck"). Null while it can't be given yet (lines open, the deck
   * not out, offline); asking again later is safe, and gives the deck held.
   */
  function claimWelcome(): Promise<DeckPack | null> {
    if (!cloud || !accountId.value) return Promise.resolve(null)
    const id = accountId.value
    claiming ??= cloud.api
      .claimWelcomeDeck()
      .then(({ deck }) => {
        const p = parseDeckPack(deck)
        if (!p || accountId.value !== id) return null
        if (!packs.value.some((x) => x.id === p.id)) {
          packs.value = order([...packs.value, p])
          void keepPacks(id, packs.value).catch(() => undefined)
        }
        void keepDeck(p)
        return p
      })
      .catch(() => null)
      .finally(() => (claiming = null))
    return claiming
  }

  /**
   * Saves the workbook where the writer chooses (or downloads it on the web): `cancelled` when
   * they closed the dialog, `failed` when it is not on this device and Cloud cannot be reached.
   */
  async function saveWorkbook(p: DeckPack): Promise<'saved' | 'cancelled' | 'failed'> {
    try {
      const e = edition(p)
      if (!e.workbook) return 'failed'
      const blob = await file(e.workbook.file)
      if (!blob) return 'failed'
      const data = new Uint8Array(await blob.arrayBuffer())
      const name = `${e.title}.pdf`
      if (backend.saveFile) return (await backend.saveFile(name, data)) ? 'saved' : 'cancelled'
      download(name, data, 'application/pdf')
      return 'saved'
    } catch {
      return 'failed'
    }
  }

  // ---------------------------------------------------------------------------- the table

  // Kept by account and deck: two writers on one device each find their own table.
  const tableKey = (id: string) => `shiro.decks.table.${accountId.value ?? 'guest'}.${id}`
  const tables = reactive<Record<string, DeckTable>>({})
  function table(id: string): DeckTable {
    const key = tableKey(id)
    return (tables[key] ??= read<DeckTable>(key, {}))
  }
  function setTable(id: string, patch: Partial<DeckTable>) {
    const key = tableKey(id)
    tables[key] = { ...table(id), ...patch }
    write(key, tables[key])
  }

  // ------------------------------------------------------------------------ the worksheets

  // What's wrong: each worksheet's answers, by account, deck and worksheet (a recipe's id, or
  // `card:<id>` for a template card), kept as they are typed.
  const answersKey = (id: string) => `shiro.decks.answers.${accountId.value ?? 'guest'}.${id}`
  const answerSets = reactive<Record<string, Record<string, string[]>>>({})
  const answerSet = (id: string) =>
    (answerSets[answersKey(id)] ??= read<Record<string, string[]>>(answersKey(id), {}))
  const answers = (id: string, sheet: string): string[] => answerSet(id)[sheet] ?? []
  function setAnswers(id: string, sheet: string, list: string[]) {
    const key = answersKey(id)
    answerSets[key] = { ...answerSet(id), [sheet]: list }
    write(key, answerSets[key])
  }

  return {
    packs,
    state,
    progress,
    whole,
    /**
     * The iPhone and iPad app: Shiro Cloud lists only the decks Shiro gave there, never one bought or
     * added with a code.
     */
    appStore: !!backend.appStore,
    signedIn: computed(() => !!accountId.value),
    refresh,
    pack,
    edition,
    url,
    file,
    isNew,
    markOpened,
    arrived,
    redeem,
    offer,
    buy,
    claimWelcome,
    saveWorkbook,
    table,
    setTable,
    answers,
    setAnswers,
  }
})

/** Each edition's workbook: kept on the device too where decks are, so it can be saved offline. */
const workbooks = (p: DeckPack): DeckFile[] => [
  ...new Set(Object.values(p.editions).flatMap((e) => (e?.workbook ? [e.workbook.file] : []))),
]

/** A deck's place on the shelf: the starter deck ("0") first, then I to V. */
function roman(s: string): number {
  if (s === '0') return 0
  const v: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 }
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const a = v[s[i]!] ?? 0
    const b = v[s[i + 1]!] ?? 0
    n += a < b ? -a : a
  }
  return n || 99
}
