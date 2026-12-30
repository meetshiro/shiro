import { BUILTIN_SKILLS, BUILTIN_STRUCTURE_SKILLS, skillDescription, skillTitle } from '@shiro/ai'
import {
  BUILTIN_STYLES,
  currencyFor,
  type AvailableStructure,
  type AvailableTemplate,
  type CatalogueItem,
  type Currency,
  type KindId,
  type ProjectType,
  type SkillListing,
  langOf,
} from '@shiro/core'
import type { Collection, CollectionFiles } from '@shiro/core/focus'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { DICTIONARIES, sizeOf as dictionarySize } from '../dictionaries/store'
import {
  bookSubtemplates,
  DEFAULT_QUERY,
  fromListing,
  item,
  mergeItems,
  storeShelf,
  withOffers,
  type ExtraItem,
  type ExtrasContext,
  type ExtrasQuery,
} from '../extras/catalogue'
import { parseCollection, say } from '../focus/collection'
import { IN_PLAN } from '../focus/builtIn'
import { listInstalled } from '../focus/gallery'
import { useAiStore } from './ai'
import { useDictionariesStore } from './dictionaries'
import { useFocusStore } from './focus'
import { usePluginsStore } from './plugins'
import { usePublishStore } from './publish'
import { useSkillsStore } from './skills'
import { useTemplatesStore } from './templates'
import { useWorkspaceStore } from './workspace'

/** The online catalogue as last read, kept for offline: the listings and when. */
const CACHE = 'shiro.extras.catalogue'
interface Cached {
  at: string
  listings: SkillListing[]
  /** Shiro's live products, with their prices. */
  catalogue?: CatalogueItem[]
}
function readCache(): Cached | null {
  try {
    const raw = globalThis.localStorage?.getItem(CACHE)
    const c = raw ? (JSON.parse(raw) as Cached) : null
    return c && Array.isArray(c.listings) && typeof c.at === 'string' ? c : null
  } catch {
    return null
  }
}
/** The products a writer holds, kept per account so what they bought works offline. */
const OWNED = 'shiro.extras.owned.'
function readOwned(account: string): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(OWNED + account)
    const v = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
function writeOwned(account: string, skus: string[]) {
  try {
    globalThis.localStorage?.setItem(OWNED + account, JSON.stringify(skus))
  } catch {
    // Storage full or blocked: owned items still work while online.
  }
}
function writeCache(c: Cached) {
  try {
    globalThis.localStorage?.setItem(CACHE, JSON.stringify(c))
  } catch {
    // A full or blocked storage only loses the offline copy.
  }
}

/** A retreat listing's collection.json and files, read once to show its cover and contents. */
export interface RetreatDetail {
  collection: Collection | null
  files: CollectionFiles
  cover: string | null
}

/**
 * Extras (docs/extras.md): the shelf the modal shows. It gathers what is on this device from each
 * gallery's own store, and, only when allowed, what Shiro Cloud lists: signed in, when Extras opens;
 * signed out, after the writer's click on "See what's online", once a session. Nothing here
 * installs anything: the modal calls each gallery's own install code.
 */
export const useExtrasStore = defineStore('extras', () => {
  const backend = useBackend()
  const cloud = backend.cloud ?? null
  const workspace = useWorkspaceStore()

  const locale = ref('en')
  const query = ref<ExtrasQuery>({ ...DEFAULT_QUERY })

  // ---------------------------------------------------------------- online

  const signedIn = computed(() => !!cloud?.state.account)
  /** The listings read this session; covers and files come only from these. */
  const fresh = shallowRef<SkillListing[] | null>(null)
  /** Shiro's live products read this session (docs/extras.md, one-time purchases). */
  const freshCatalogue = shallowRef<CatalogueItem[] | null>(null)
  /** The last listings read on this device, shown with their date when offline. */
  const cached = shallowRef<Cached | null>(null)
  const state = ref<'idle' | 'loading' | 'ready' | 'offline'>('idle')
  /** The writer asked for what is online this session (signed out), or is signed in. */
  const asked = ref(false)
  const retreats = shallowRef<Record<string, RetreatDetail>>({})

  const allowed = computed(() => asked.value || signedIn.value)

  /** Reads the catalogue: once a session, unless `again`. */
  async function load(again = false) {
    if (!cloud || !allowed.value) return
    if (state.value === 'loading' || (state.value === 'ready' && !again)) return
    state.value = 'loading'
    try {
      // Cloud's gallery lists skills and plugins unless asked: nooks and styles are shelves of their
      // own, so each is asked for by name.
      const [general, nooks, styles, catalogue] = await Promise.all([
        cloud.api.publicGallery(),
        cloud.api.publicGallery({ type: 'collection' }),
        cloud.api.publicGallery({ type: 'style' }),
        // A server without products yet answers 404: nothing is for sale.
        cloud.api.catalogue().catch(() => [] as CatalogueItem[]),
      ])
      const listings = [
        ...new Map([...general, ...nooks, ...styles].map((l) => [l.id, l])).values(),
      ]
      fresh.value = listings
      freshCatalogue.value = catalogue
      const at = new Date().toISOString()
      writeCache({ at, listings, catalogue })
      cached.value = { at, listings, catalogue }
      void loadOwned()
      state.value = 'ready'
      void readRetreats(listings.filter((l) => l.type === 'collection'))
    } catch {
      cached.value = readCache()
      state.value = 'offline'
    }
  }

  // ---------------------------------------------------------------- what the writer holds

  const accountId = computed(() => cloud?.state.account?.id ?? null)
  /** Skus the writer holds, from Cloud or, offline, as last read on this device. */
  const owned = ref<string[]>([])
  watch(accountId, (id) => (owned.value = id ? readOwned(id) : []), { immediate: true })
  /** Reads what the writer holds; after a checkout, when the window comes back. */
  async function loadOwned() {
    const id = accountId.value
    if (!cloud || !id) return
    try {
      const { entitlements } = await cloud.api.entitlements()
      const skus = entitlements.filter((e) => !e.revokedAt).map((e) => e.sku)
      if (accountId.value !== id) return
      owned.value = skus
      writeOwned(id, skus)
    } catch {
      // Offline: keep what was last read.
    }
  }

  /** The currency prices show in: the account's once it paid anything, else the region's. */
  const currency = computed<Currency>(
    () =>
      useAiStore().billing?.currency ??
      currencyFor(typeof navigator === 'undefined' ? locale.value : navigator.language),
  )

  /** Signed out on desktop: nothing leaves the device until this click (decision D11). */
  function seeOnline() {
    asked.value = true
    return load()
  }

  /** Called when Extras opens: signed in, the catalogue loads at once. */
  function opened() {
    if (signedIn.value && state.value === 'ready') void loadOwned()
    if (signedIn.value) void load()
    else if (asked.value && state.value !== 'ready') void load()
  }

  async function readRetreats(listings: SkillListing[]) {
    if (!cloud) return
    const out: Record<string, RetreatDetail> = { ...retreats.value }
    await Promise.all(
      listings.map(async (l) => {
        try {
          const got = await cloud.api.focusCollection(l.id)
          const p = parseCollection(got.collection)
          const c = p.ok ? p.collection : null
          const sha = c?.cover ? got.files[c.cover]?.sha256 : undefined
          out[l.id] = {
            collection: c,
            files: got.files,
            cover: sha ? cloud.api.focusFileUrl(sha) : null,
          }
        } catch {
          out[l.id] = { collection: null, files: {}, cover: null }
        }
      }),
    )
    retreats.value = out
  }

  /** Listings to show: this session's, or the last ones kept when offline. */
  const listings = computed(
    () => fresh.value ?? (state.value === 'offline' ? (cached.value?.listings ?? []) : []),
  )
  const catalogue = computed(
    () =>
      freshCatalogue.value ?? (state.value === 'offline' ? (cached.value?.catalogue ?? []) : []),
  )
  // ---------------------------------------------------------------- nooks plans include

  /**
   * A nook Shiro Cloud plans include follows the writer's plan (docs/extras.md, decided
   * 2026-11-23): once the plan ends it narrows to its free part, and it opens again when a plan
   * comes back. Signed in only: what is held is read once the account (and its plan) is known, and
   * again whenever the plan changes.
   */
  const plan = computed(() => cloud?.state.account?.plan ?? null)
  watch(plan, (p) => p && void loadOwned(), { immediate: true })
  watch(
    () => [owned.value, freshCatalogue.value, useFocusStore().installed] as const,
    () => void followPlan(),
  )
  let following = false
  async function followPlan() {
    if (!accountId.value || following) return
    const products = (freshCatalogue.value ?? readCache()?.catalogue ?? []).filter(
      (c) => c.product.access === 'plan' && c.product.kind === 'retreat',
    )
    if (!products.length) return
    const focus = useFocusStore()
    following = true
    try {
      // From the device's own list: a nook with no free part is out of focus's list while closed.
      const recs = await listInstalled()
      for (const c of products) {
        const rec = recs.find((r) => r.listing === c.listing.id)
        if (!rec) continue
        const held = owned.value.includes(c.product.sku)
        if (!held && !rec.only) await focus.keepOnly(rec.id, c.product.freePaths)
        else if (held && rec.only) await focus.keepOnly(rec.id, null)
      }
    } finally {
      following = false
    }
  }

  /** When the listings shown were read, for "As of {date}" when offline. */
  const asOf = computed(() => (state.value === 'offline' ? (cached.value?.at ?? null) : null))
  const offline = computed(
    () => state.value === 'offline' || (!!cloud && !cloud.state.online && !!cloud.state.account),
  )

  const onlineItems = computed(() =>
    listings.value.map((l) => {
      const x = fromListing(l, locale.value)
      const r = fresh.value ? retreats.value[l.id] : undefined
      if (!r?.collection) return x
      return {
        ...x,
        cover: r.cover,
        credits: r.collection.credits ?? null,
        aliases: [...x.aliases, `collection:${r.collection.id}`],
      }
    }),
  )

  // ---------------------------------------------------------------- on this device

  const fr = computed(() => locale.value.startsWith('fr'))
  const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(
    () => workspace.vault?.project.language ?? langOf(locale.value),
  )

  function localRetreats(): ExtraItem[] {
    const focus = useFocusStore()
    void focus.loadInstalled()
    return focus.collections.map((c) => {
      const rec = focus.installed.find((i) => i.rec.id === c.id)?.rec
      return item({
        kind: 'retreat',
        tab: 'retreats',
        id: c.id,
        title: say(c.name, locale.value),
        description: say(c.description, locale.value),
        maker: c.builtIn || c.author === 'Shiro' ? null : c.author || '',
        languages: [],
        installed: true,
        builtIn: !!c.builtIn,
        localVersion: rec?.version ?? null,
        partial: !!rec?.only || focus.narrowed.has(c.id),
        // A built-in nook Shiro Cloud plans include (IN_PLAN): never sold, held with any plan.
        ...(c.builtIn && c.id in IN_PLAN
          ? {
              offer: {
                sku: `nook-${c.id}`,
                prices: {} as Record<Currency, number>,
                included: true,
                freePaths: [],
                freePart: true,
              },
              owned: focus.holdsPlan,
            }
          : {}),
        cover: c.cover ?? null,
        credits: c.credits ?? null,
        aliases: [`collection:${c.id}`, ...(rec ? [`listing:${rec.listing}`] : [])],
      })
    })
  }

  function localTemplates(): ExtraItem[] {
    // Shiro's own and the library plugins', never the project's copies (they are the writer's).
    const tpl = useTemplatesStore()
    const offer = tpl.forNewProject(lang.value)
    const list: AvailableTemplate[] = [...offer.projects, ...offer.items]
    const seen = new Set<string>()
    return list
      .filter((x) => x.where !== 'own')
      .filter((x) => !seen.has(`${x.kind}:${x.id}`) && !!seen.add(`${x.kind}:${x.id}`))
      .map((x) =>
        item({
          kind: 'template',
          tab: 'templates',
          sub: x.kind,
          id: `${x.kind}:${x.id}`,
          title: x.name,
          description: x.description,
          maker: x.where === 'plugin' ? (x.plugin?.name ?? '') : null,
          languages: x.where === 'builtin' ? ['en', 'fr', 'de', 'es', 'hi', 'ja'] : [x.language],
          installed: true,
          builtIn: x.where === 'builtin',
          for: x.kind === 'book' ? [x.type] : x.kind === 'entry' ? entryFor(x.entryKind) : [],
          // A book template's listing shows what it brings (docs/templates/README.md,
          // “In the gallery”).
          subtemplates: x.kind === 'book' ? bookSubtemplates(x) : null,
        }),
      )
  }

  function localStructures(): ExtraItem[] {
    const offer = useTemplatesStore().structuresForNewProject(lang.value)
    const list: AvailableStructure[] = [...offer.books, ...offer.scenes]
    return list
      .filter((s) => s.where !== 'project')
      .map((s) =>
        item({
          kind: 'structure',
          tab: 'structures',
          sub: s.kind === 'book' ? 'book' : 'scene',
          id: `${s.kind}:${s.id}`,
          title: s.name,
          description: s.by ? s.by.charAt(0).toUpperCase() + s.by.slice(1) : '',
          maker: s.where === 'plugin' ? '' : null,
          languages: s.where === 'builtin' ? ['en', 'fr', 'de', 'es', 'hi', 'ja'] : [s.language],
          installed: true,
          builtIn: s.where === 'builtin',
          for: s.kind === 'book' ? s.for : [],
        }),
      )
  }

  function localStyles(): ExtraItem[] {
    const own = workspace.vault ? usePublishStore().styles.filter((s) => s.style.gallery) : []
    return [
      ...BUILTIN_STYLES.map((s) =>
        item({
          kind: 'style',
          tab: 'styles',
          id: s.id,
          title: s.name,
          description: `${s.fonts.heading} · ${s.fonts.body}`,
          installed: true,
          builtIn: true,
        }),
      ),
      ...own.map((s) =>
        item({
          kind: 'style',
          tab: 'styles',
          id: s.style.id,
          title: s.style.name,
          description: `${s.style.fonts.heading} · ${s.style.fonts.body}`,
          maker: '',
          installed: true,
          localVersion: s.style.gallery!.version,
          aliases: [`listing:${s.style.gallery!.listing}`],
        }),
      ),
    ]
  }

  function localDictionaries(names: (id: string) => string): ExtraItem[] {
    const dict = useDictionariesStore()
    return DICTIONARIES.map((d) =>
      item({
        kind: 'dictionary',
        tab: 'languages',
        sub: d.kind,
        id: d.id,
        title: names(d.id),
        description: d.license,
        languages: [d.id.replace('thesaurus-', '').startsWith('fr') ? 'fr' : 'en'],
        installed: !!dict.installed?.includes(d.id),
        tags: [d.package, String(dictionarySize(d))],
      }),
    )
  }

  function localPlugins(): ExtraItem[] {
    const plugins = usePluginsStore()
    return [...plugins.builtins, ...plugins.installed].map((p) => {
      const m = p.manifest
      const ai = !!(m.ai || m.skills?.length || m.actions?.length)
      return item({
        kind: 'plugin',
        tab: ai ? 'ai' : 'tools',
        id: m.id,
        title: (fr.value && m.nameFr) || m.name,
        description: (fr.value && m.descriptionFr) || m.description,
        maker: p.origin === 'builtin' ? null : m.author,
        installed: true,
        builtIn: p.origin === 'builtin',
        ai,
        languages: m.languages ?? [],
        runsCode: !!p.held || !!m.main || !!m.contributes.panels?.length,
        localVersion: p.listing?.version ?? null,
        aliases: [`plugin:${m.id}`, ...(p.listing ? [`listing:${p.listing.id}`] : [])],
      })
    })
  }

  function localSkills(): ExtraItem[] {
    const skills = useSkillsStore()
    // Structures are skills too, but they live on the Structures shelf.
    const builtin = BUILTIN_SKILLS.filter((s) => !BUILTIN_STRUCTURE_SKILLS.includes(s))
    return [
      ...builtin.map((s) =>
        item({
          kind: 'skill',
          tab: 'ai',
          id: s.name,
          title: skillTitle(s, locale.value),
          description: skillDescription(s, locale.value),
          languages: s.languages,
          tags: [s.kind],
          ai: true,
          installed: true,
          builtIn: true,
        }),
      ),
      ...skills.installed.map((s) =>
        item({
          kind: 'skill',
          tab: 'ai',
          id: s.name,
          title: skillTitle(s, locale.value),
          description: skillDescription(s, locale.value),
          maker: '',
          languages: s.languages,
          tags: [s.kind],
          ai: true,
          installed: true,
          localVersion: s.gallery!.version,
          aliases: [`listing:${s.gallery!.listing}`],
        }),
      ),
    ]
  }

  /** Dictionary names, from the modal (the store has no translations). */
  const dictionaryName = ref<(id: string) => string>((id) => id)

  const local = computed<ExtraItem[]>(() => [
    ...localRetreats(),
    ...localTemplates(),
    ...localStructures(),
    ...localStyles(),
    ...localDictionaries(dictionaryName.value),
    ...localPlugins(),
    ...localSkills(),
  ])

  const ownedSet = computed(() => new Set(owned.value))
  const items = computed(() => {
    const all = withOffers(
      mergeItems(local.value, onlineItems.value),
      catalogue.value,
      ownedSet.value,
      locale.value,
      !!backend.store,
    )
    return backend.store ? storeShelf(all) : all
  })

  /** A nook can be tried when its scene is on this device, or its listing has a picture. */
  function tryable(x: ExtraItem) {
    return (
      x.kind === 'retreat' && (useFocusStore().collections.some((c) => c.id === x.id) || !!x.cover)
    )
  }
  /**
   * An item to try as soon as Extras opens on it: Try it now from outside the modal (Home's
   * Extras column) sets it, then opens Extras on the item.
   */
  const pendingTry = ref<string | null>(null)

  const context = computed<ExtrasContext>(() => ({
    aiOff: useAiStore().disabled,
    projectType: workspace.vault ? (workspace.current?.type ?? null) : null,
  }))

  return {
    locale,
    query,
    signedIn,
    state,
    asked,
    allowed,
    offline,
    asOf,
    retreats,
    items,
    listings,
    owned,
    currency,
    loadOwned,
    context,
    dictionaryName,
    load,
    seeOnline,
    opened,
    tryable,
    pendingTry,
  }
})

/** Entry templates suit every book: a kind is there whenever its extension is on. */
function entryFor(_k: KindId): ProjectType[] {
  return []
}
