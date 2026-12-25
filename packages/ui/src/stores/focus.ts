import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { isPaidPlan } from '@shiro/core'
import { useBackend } from '../backend/types'
import { BUILT_IN, IN_PLAN } from '../focus/builtIn'
import {
  install as installFrom,
  listInstalled,
  materialize,
  setOnly,
  uninstall,
  type GallerySource,
  type InstalledCollection,
} from '../focus/gallery'
import { isPublished } from '../focus/music'
import {
  KEY_SETS,
  TYPING_EFFECTS,
  type Collection,
  type CollectionScene,
  type CollectionTrack,
  type KeySet,
  type TypingEffect,
} from '../focus/collection'
import { lookFrom, placeFrom, type PageLook, type PagePlace } from '../focus/page'
import {
  addItem,
  available,
  kindOf,
  listItems,
  removeItem,
  titleOf,
  type MyItem,
} from '../focus/myspace'
import { DRIVERS, SKY_HOLDS, type Driver, type SkyHold } from '../focus/synthwave'
import { TRAIN_CRUISE } from '../focus/midnightTrain'

// Focus's scenes and sound on this device (docs/focus/README.md): which collection and scene,
// the three levels, the key sounds and typing effect, Hush. The collection's own choices apply
// until the writer picks their own.

const KEY = 'shiro.focus'

/** `plain` is focus as it was: the sheet only, no scene, no sound. */
export type CollectionId = string | 'plain'

export interface FocusPrefs {
  collection: CollectionId
  /** The scene last shown, per collection. */
  scenes: Record<string, string>
  music: number
  keys: number
  ambience: number
  /** How opaque the veil of glass behind the text is, over a scene: 0 is none. */
  veil: number
  musicOn: boolean
  /** Null: the collection's own. */
  keySet: KeySet | null
  effect: TypingEffect | null
  hushed: boolean
  /** The track last playing, per collection, so focus comes back to it. */
  tracks: Record<string, string>
  /** Focus fills the screen (the window's own full screen on the desktop). */
  fullscreen: boolean
  /** Shiro opens in focus when it was left in focus. */
  resume: boolean
  /** Focus was on when Shiro last closed. */
  wasIn: boolean
  /** Nooks picked lately, the latest first, for the panel's quick switches. */
  recents: string[]
  /** Where the writer put the page, and how they dressed it, per nook. */
  places: Record<string, PagePlace>
  looks: Record<string, PageLook>
  /** Who drives in the Synthwave nook, and whether its sky turns or holds. */
  driver: Driver
  sky: SkyHold
  /** How fast the train goes in the Midnight train nook, whether the writing pushes it, the sway. */
  trainSpeed: number
  trainFollows: boolean
  trainSway: boolean
  /** While a sprint runs, the heron wades along the top of the page toward the target. */
  sprintHeron: boolean
}

export const FOCUS_DEFAULTS: FocusPrefs = {
  collection: 'still-water',
  scenes: {},
  music: 0.55,
  keys: 0.4,
  ambience: 0.45,
  veil: 0.66,
  musicOn: true,
  keySet: null,
  effect: null,
  hushed: false,
  tracks: {},
  fullscreen: true,
  resume: true,
  wasIn: false,
  recents: [],
  places: {},
  looks: {},
  driver: 'car',
  sky: 'turn',
  trainSpeed: TRAIN_CRUISE,
  trainFollows: true,
  trainSway: true,
  sprintHeron: true,
}

const clamp = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d)

/** Saved choices, each checked, anything Shiro no longer has set back to its default. */
export function prefsFrom(raw: unknown): FocusPrefs {
  const o = (raw ?? {}) as Partial<Record<keyof FocusPrefs, unknown>>
  const rec = (v: unknown) =>
    v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string'))
      : {}
  return {
    collection: typeof o.collection === 'string' ? o.collection : FOCUS_DEFAULTS.collection,
    scenes: rec(o.scenes) as Record<string, string>,
    music: clamp(o.music, FOCUS_DEFAULTS.music),
    keys: clamp(o.keys, FOCUS_DEFAULTS.keys),
    ambience: clamp(o.ambience, FOCUS_DEFAULTS.ambience),
    veil: clamp(o.veil, FOCUS_DEFAULTS.veil),
    musicOn: typeof o.musicOn === 'boolean' ? o.musicOn : true,
    keySet: (KEY_SETS as readonly unknown[]).includes(o.keySet) ? (o.keySet as KeySet) : null,
    effect: (TYPING_EFFECTS as readonly unknown[]).includes(o.effect)
      ? (o.effect as TypingEffect)
      : null,
    hushed: o.hushed === true,
    tracks: rec(o.tracks) as Record<string, string>,
    fullscreen: typeof o.fullscreen === 'boolean' ? o.fullscreen : FOCUS_DEFAULTS.fullscreen,
    resume: typeof o.resume === 'boolean' ? o.resume : FOCUS_DEFAULTS.resume,
    wasIn: o.wasIn === true,
    recents: Array.isArray(o.recents)
      ? o.recents.filter((r): r is string => typeof r === 'string').slice(0, RECENTS)
      : [],
    places: checked(o.places, placeFrom),
    looks: checked(o.looks, lookFrom),
    driver: (DRIVERS as readonly unknown[]).includes(o.driver)
      ? (o.driver as Driver)
      : FOCUS_DEFAULTS.driver,
    sky: (SKY_HOLDS as readonly unknown[]).includes(o.sky)
      ? (o.sky as SkyHold)
      : FOCUS_DEFAULTS.sky,
    trainSpeed: clamp(o.trainSpeed, FOCUS_DEFAULTS.trainSpeed),
    trainFollows:
      typeof o.trainFollows === 'boolean' ? o.trainFollows : FOCUS_DEFAULTS.trainFollows,
    trainSway: typeof o.trainSway === 'boolean' ? o.trainSway : FOCUS_DEFAULTS.trainSway,
    sprintHeron: typeof o.sprintHeron === 'boolean' ? o.sprintHeron : FOCUS_DEFAULTS.sprintHeron,
  }
}

const RECENTS = 8
function checked<T>(v: unknown, read: (raw: unknown) => T | null): Record<string, T> {
  if (!v || typeof v !== 'object') return {}
  const out: Record<string, T> = {}
  for (const [k, raw] of Object.entries(v)) {
    const x = read(raw)
    if (x) out[k] = x
  }
  return out
}

function load(): FocusPrefs {
  try {
    return prefsFrom(JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}'))
  } catch {
    return { ...FOCUS_DEFAULTS }
  }
}

export const useFocusStore = defineStore('focus', () => {
  const prefs = ref<FocusPrefs>(load())
  watch(
    prefs,
    (p) => {
      try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify(p))
      } catch {
        // Storage can be unavailable; the choices then last for the session.
      }
    },
    { deep: true },
  )
  function set(patch: Partial<FocusPrefs>) {
    prefs.value = { ...prefs.value, ...patch }
  }

  /** What the writer brought to My space, with an object URL for each while focus shows them. */
  const mine = ref<(MyItem & { url: string })[]>([])
  let loaded = false
  async function loadMine() {
    if (loaded || !available()) return
    loaded = true
    try {
      mine.value = (await listItems()).map((i) => ({ ...i, url: URL.createObjectURL(i.blob) }))
    } catch {
      loaded = false
    }
  }
  /** Adds the writer's files; returns the names Shiro could not use. */
  async function addMine(files: File[], as: 'background' | 'music'): Promise<string[]> {
    const refused: string[] = []
    let last: string | null = null
    for (const f of files) {
      const kind = kindOf(f)
      if (!kind || (as === 'music') !== (kind === 'audio')) {
        refused.push(f.name)
        continue
      }
      const item: MyItem = {
        id: `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        name: titleOf(f.name),
        type: f.type,
        blob: f,
        added: Date.now(),
      }
      try {
        await addItem(item)
      } catch {
        refused.push(f.name)
        continue
      }
      mine.value = [...mine.value, { ...item, url: URL.createObjectURL(f) }]
      last = item.id
    }
    if (last && as === 'background') {
      set({ collection: 'my-space', scenes: { ...prefs.value.scenes, 'my-space': last } })
    }
    if (last && as === 'music') set({ tracks: { ...prefs.value.tracks, 'my-space': last } })
    return refused
  }
  async function removeMine(id: string) {
    const it = mine.value.find((i) => i.id === id)
    await removeItem(id).catch(() => {})
    if (it) URL.revokeObjectURL(it.url)
    mine.value = mine.value.filter((i) => i.id !== id)
    const scenes = { ...prefs.value.scenes }
    if (scenes['my-space'] === id) delete scenes['my-space']
    const tracks = { ...prefs.value.tracks }
    if (tracks['my-space'] === id) delete tracks['my-space']
    set({ scenes, tracks })
  }

  /** Collections installed from the gallery, each ready to show, kept on this device. */
  const installed = ref<{ rec: InstalledCollection; collection: Collection; urls: string[] }[]>([])
  let galleryLoaded = false
  async function loadInstalled() {
    if (galleryLoaded) return
    galleryLoaded = true
    try {
      const out: typeof installed.value = []
      for (const rec of await listInstalled()) {
        const m = await materialize(rec)
        if (m) out.push({ rec, ...m })
      }
      installed.value = out
    } catch {
      galleryLoaded = false
    }
  }
  /** Installs or updates a gallery listing, then shows it; `only` keeps a paid nook's free part. */
  async function install(
    src: GallerySource,
    listing: { id: string; version: number },
    progress?: (done: number, of: number) => void,
    only?: string[],
  ) {
    const rec = await installFrom(
      src,
      listing,
      BUILT_IN.map((c) => c.id),
      progress,
      only,
    )
    const m = await materialize(rec)
    const old = installed.value.find((i) => i.rec.id === rec.id)
    old?.urls.forEach((u) => URL.revokeObjectURL(u))
    installed.value = [
      ...installed.value.filter((i) => i.rec.id !== rec.id),
      ...(m ? [{ rec, ...m }] : []),
    ]
    if (m) pickCollection(rec.id)
    return rec
  }
  /**
   * A nook Shiro Cloud plans include narrows to its free part when the writer's plan ends, and
   * opens again when it comes back (docs/extras.md). Its files stay on the device either way.
   * False when the whole nook is not on this device to open again: Download the rest fetches it.
   */
  async function keepOnly(id: string, only: string[] | null) {
    const rec = await setOnly(id, only)
    if (!rec) return false
    const m = await materialize(rec)
    const old = installed.value.find((i) => i.rec.id === id)
    if (!m && !only) {
      // A file is missing: the free part stays in use until the rest is downloaded.
      await setOnly(id, old?.rec.only ?? null)
      return false
    }
    old?.urls.forEach((u) => URL.revokeObjectURL(u))
    installed.value = [
      ...installed.value.filter((i) => i.rec.id !== id),
      ...(m ? [{ rec, ...m }] : []),
    ]
    return true
  }
  async function remove(id: string) {
    await uninstall(id)
    const old = installed.value.find((i) => i.rec.id === id)
    old?.urls.forEach((u) => URL.revokeObjectURL(u))
    installed.value = installed.value.filter((i) => i.rec.id !== id)
    if (prefs.value.collection === id) set({ collection: FOCUS_DEFAULTS.collection })
  }

  /**
   * The writer holds what Shiro Cloud plans include (`IN_PLAN`): a paid plan, Core too. Until the
   * account is known (a session being restored), the nooks stay whole, so a paying writer never
   * sees them narrow for a moment; a cached account counts offline.
   */
  const cloud = useBackend().cloud ?? null
  const holdsPlan = computed(() => {
    if (cloud && !cloud.state.ready && !cloud.state.account) return true
    return isPaidPlan(cloud?.state.account?.plan)
  })
  /**
   * The built-in nooks narrowed to their free part, for a writer without a plan: its free
   * backdrop and that backdrop's track. Only what is shown narrows; the writer's picks stay in
   * `prefs`, so the backdrop and track they chose come back with the plan.
   */
  const narrowed = computed<ReadonlySet<string>>(
    () => new Set(holdsPlan.value ? [] : Object.keys(IN_PLAN)),
  )
  const narrow = (c: Collection): Collection => {
    const free = c.scenes.find((s) => s.id === IN_PLAN[c.id]) ?? c.scenes[0]
    if (!free) return c
    const track = c.music.find((m) => m.id === free.track) ?? c.music[0]
    return { ...c, scenes: [free], music: track ? [track] : [] }
  }

  /** Collections, with My space holding the writer's own backgrounds and music. */
  const collections = computed<Collection[]>(() =>
    [...BUILT_IN, ...installed.value.map((i) => i.collection)].map((c) => {
      if (c.builtIn && narrowed.value.has(c.id)) return narrow(c)
      if (c.id !== 'my-space') return c
      const backgrounds: CollectionScene[] = mine.value
        .filter((i) => i.kind !== 'audio')
        .map((i) => ({
          id: i.id,
          name: { en: i.name },
          source: { kind: i.kind as 'image' | 'video' | 'html', file: i.url },
        }))
      const music: CollectionTrack[] = mine.value
        .filter((i) => i.kind === 'audio')
        .map((i) => ({ id: i.id, title: { en: i.name }, file: i.url }))
      return { ...c, scenes: [...c.scenes, ...backgrounds], music: [...music, ...c.music] }
    }),
  )
  const collection = computed<Collection | null>(() =>
    prefs.value.collection === 'plain'
      ? null
      : (collections.value.find((c) => c.id === prefs.value.collection) ?? collections.value[0]!),
  )
  const sceneOf = (c: Collection | null) =>
    c ? (c.scenes.find((s) => s.id === prefs.value.scenes[c.id]) ?? c.scenes[0] ?? null) : null
  const scene = computed<CollectionScene | null>(() => sceneOf(collection.value))
  /** A nook the chooser shows behind itself while the writer hovers it; nothing else changes. */
  const preview = ref<CollectionId | null>(null)
  /** The chooser is open: the page steps aside so the nooks show. */
  const choosing = ref(false)
  /** Another nook than the writer's is shown behind, outside the chooser: the page fades for it. */
  const peeking = computed(
    () => preview.value !== null && preview.value !== prefs.value.collection && !choosing.value,
  )
  /** The scene on screen: the one previewed, else the nook's. */
  const shownScene = computed<CollectionScene | null>(() => {
    const p = preview.value
    if (p === null) return scene.value
    return p === 'plain' ? null : sceneOf(collections.value.find((c) => c.id === p) ?? null)
  })
  /** The track chosen: the writer's pick in this collection, else the scene's own, else the first. */
  const track = computed<CollectionTrack | null>(() => {
    const c = collection.value
    if (!c || !c.music.length) return null
    const pick = (id?: string) => (id ? c.music.find((m) => m.id === id) : undefined)
    return pick(prefs.value.tracks[c.id]) ?? pick(scene.value?.track) ?? c.music[0]!
  })
  /** Downloads of Shiro's tracks under way, or that failed this session, by track id. */
  const downloads = ref<Record<string, 'loading' | 'failed'>>({})
  function downloadState(id: string, state: 'loading' | 'failed' | null) {
    const next = { ...downloads.value }
    if (state) next[id] = state
    else delete next[id]
    downloads.value = next
  }
  /**
   * What plays: the chosen track, or while it cannot be downloaded the collection's first track
   * that is already on the device.
   */
  const playing = computed<CollectionTrack | null>(() => {
    const t = track.value
    if (!t || downloads.value[t.id] !== 'failed') return t
    return collection.value?.music.find((m) => !isPublished(m.file)) ?? null
  })
  const keySet = computed<KeySet>(() => prefs.value.keySet ?? collection.value?.keys ?? 'off')
  const effect = computed<TypingEffect>(() =>
    collection.value ? (prefs.value.effect ?? collection.value.typing) : 'none',
  )

  function pickCollection(id: CollectionId) {
    // The nook left behind becomes the latest recent, so going back is one click.
    const prev = prefs.value.collection
    const recents = [id, prev, ...prefs.value.recents]
      .filter((r, i, all) => all.indexOf(r) === i)
      .slice(0, RECENTS)
    set({ collection: id, recents })
  }
  /** The nooks picked lately that are still here, the current one left out. */
  const recent = computed<Collection[]>(() =>
    prefs.value.recents
      .filter((id) => id !== prefs.value.collection)
      .map((id) => collections.value.find((c) => c.id === id))
      .filter((c): c is Collection => !!c),
  )

  /** The page's place and look in this nook, or null where the writer has not set them. */
  const nookKey = computed(() => prefs.value.collection)
  const place = computed<PagePlace | null>(() => prefs.value.places[nookKey.value] ?? null)
  const look = computed<PageLook | null>(() => prefs.value.looks[nookKey.value] ?? null)
  function setPlace(p: PagePlace | null) {
    const places = { ...prefs.value.places }
    if (p) places[nookKey.value] = p
    else delete places[nookKey.value]
    set({ places })
  }
  function setLook(patch: Partial<PageLook> | null, base: PageLook) {
    const looks = { ...prefs.value.looks }
    if (patch) looks[nookKey.value] = { ...base, ...(looks[nookKey.value] ?? {}), ...patch }
    else delete looks[nookKey.value]
    set({ looks })
  }
  function pickScene(id: string) {
    const c = collection.value
    // A narrowed nook has one backdrop: the writer's own pick waits for the plan to come back.
    if (c && !narrowed.value.has(c.id)) set({ scenes: { ...prefs.value.scenes, [c.id]: id } })
  }
  function nextTrack() {
    const c = collection.value
    if (!c || c.music.length < 2) return
    const i = c.music.findIndex((m) => m.id === track.value?.id)
    const next = c.music[(i + 1) % c.music.length]!
    set({ tracks: { ...prefs.value.tracks, [c.id]: next.id } })
  }

  return {
    holdsPlan,
    narrowed,
    prefs,
    set,
    mine,
    loadMine,
    addMine,
    removeMine,
    installed,
    loadInstalled,
    install,
    keepOnly,
    remove,
    collections,
    collection,
    scene,
    track,
    playing,
    downloads,
    downloadState,
    keySet,
    effect,
    pickCollection,
    pickScene,
    nextTrack,
    preview,
    choosing,
    peeking,
    shownScene,
    recent,
    place,
    look,
    setPlace,
    setLook,
  }
})
