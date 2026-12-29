import { SUBTEMPLATE_LISTS } from '@shiro/core'
import type {
  BookTemplate,
  CatalogueItem,
  Currency,
  ListingBrings,
  ListingSubtemplates,
  PluginCategory,
  ProjectType,
  SkillListing,
} from '@shiro/core'

// Extras (docs/extras.md): one shelf for everything a writer can add to Shiro. Each source (the
// focus retreats, templates, structures, export styles, dictionaries, plugins and skills) is turned
// into the same item here, what is on this device and what Shiro Cloud lists are merged, and the
// modal filters and sorts the result. Nothing here reads the network or a store: the Extras store
// gathers the sources and this file only shapes them, so it is tested on its own.

/** The modal's tabs, in order. Discover and Yours gather items from the others. */
export const EXTRAS_TABS = [
  'discover',
  'retreats',
  'templates',
  'structures',
  'styles',
  'languages',
  'tools',
  'ai',
  'yours',
] as const
export type ExtrasTab = (typeof EXTRAS_TABS)[number]
/** The tab an item lives in. */
export type ShelfTab = Exclude<ExtrasTab, 'discover' | 'yours'>

export type ExtraKind =
  'retreat' | 'template' | 'structure' | 'style' | 'dictionary' | 'plugin' | 'skill'

/** What a template or structure item makes, for its chip and for the project filter. */
export type ExtraSub =
  'chapter' | 'scene' | 'entry' | 'note' | 'book' | 'spelling' | 'thesaurus' | null

export interface ExtraItem {
  /** Unique in the shelf: `<kind>:<id>`. */
  key: string
  kind: ExtraKind
  tab: ShelfTab
  sub: ExtraSub
  /** The id the item's own code knows it by: a collection, template, structure, style… */
  id: string
  title: string
  description: string
  /** Who made it; null for Shiro. */
  maker: string | null
  languages: ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[]
  tags: string[]
  ai: boolean
  runsCode: boolean
  /** On this device (or in the writer's library), ready to use. */
  installed: boolean
  /** Ships with Shiro: it cannot be removed. */
  builtIn: boolean
  /** The version on this device, to offer an update when the listing is newer. */
  localVersion: number | null
  /** Project types it suits; empty when it suits any. */
  for: ProjectType[]
  /**
   * A book template's subtemplates by list, shown in its detail (docs/templates/README.md,
   * “In the gallery”): from the template on this device, else from its listing.
   */
  subtemplates: ListingSubtemplates | null
  /** Installing it needs a Shiro account (plugins, skills and styles from Cloud). */
  needsAccount: boolean
  installs: number
  createdAt: string
  updatedAt: string
  /** Its listing on Shiro Cloud, when the online catalogue has it. */
  listing: SkillListing | null
  /** A picture for the card, from a listing already fetched or from this device. */
  cover: string | null
  /** "Illustration by X, music by Y" for Shiro's retreats, when the retreat says. */
  credits: { art?: string; music?: string } | null
  /**
   * Other names the same thing goes by, so a listing meets what is installed from it:
   * `listing:<id>`, `plugin:<reverse-dns>`, `collection:<id>`.
   */
  aliases: string[]
  /**
   * A product of Shiro's: its sku, its price in each currency (minor units) when sold once, and
   * the files that stay free. Null for everything free, which is everything community-made.
   */
  offer: {
    sku: string
    prices: Record<Currency, number>
    /** In every paid Shiro Cloud plan, Core included, and never sold on its own. */
    included: boolean
    freePaths: string[]
    /** False when nothing of it can be used without buying it (docs/extras.md). */
    freePart: boolean
  } | null
  /** The writer holds it, bought, given or in their plan: all of it is theirs, on every device. */
  owned: boolean
  /** Only a paid nook's free part is on this device. */
  partial: boolean
}

/** Fills in what most sources leave out. */
export function item(
  p: Pick<ExtraItem, 'kind' | 'tab' | 'id' | 'title'> & Partial<ExtraItem>,
): ExtraItem {
  return {
    key: `${p.kind}:${p.id}`,
    sub: null,
    description: '',
    maker: null,
    languages: [],
    tags: [],
    ai: false,
    runsCode: false,
    installed: false,
    builtIn: false,
    localVersion: null,
    for: [],
    subtemplates: null,
    needsAccount: false,
    installs: 0,
    createdAt: '',
    updatedAt: '',
    listing: null,
    cover: null,
    credits: null,
    aliases: [],
    offer: null,
    owned: false,
    partial: false,
    ...p,
  }
}

const TEMPLATE_SUB: Partial<Record<PluginCategory, ExtraSub>> = {
  'template-books': 'book',
  'template-chapters': 'chapter',
  'template-scenes': 'scene',
  'template-entries': 'entry',
  'template-notes': 'note',
}

/** The subtemplate lists a book template's listing shows, in order. */
export const SUBTEMPLATE_ORDER = ['chapters', 'scenes', 'entries', 'notes'] as const

/**
 * What a book template brings, by list, as its listing shows it (docs/templates/README.md,
 * “In the gallery”): its subtemplates whatever the answers, then those its answers and tropes add,
 * each once, named as the template carries it. Empty lists are left out.
 */
export function bookSubtemplates(
  t: Pick<BookTemplate, 'subtemplates' | 'templates' | 'ask'>,
): ListingSubtemplates {
  const out: ListingSubtemplates = {}
  for (const list of SUBTEMPLATE_ORDER) {
    const kind = SUBTEMPLATE_LISTS[list]
    const ids = [
      ...t.subtemplates[list],
      ...t.ask.flatMap((q) => q.choices.flatMap((c) => c.subtemplates?.[list] ?? [])),
    ]
    for (const id of new Set(ids)) {
      const x = t.templates.find((y) => (y.kind as string) === kind && y.id === id)
      ;(out[list] ??= []).push({ id, name: x?.name ?? id })
    }
  }
  return out
}

/** A listing's subtemplates by list, each name in the writer's language, for the detail view. */
export function subtemplateLines(
  s: ListingSubtemplates | undefined,
  locale: string,
): { list: (typeof SUBTEMPLATE_ORDER)[number]; names: string[] }[] {
  const fr = locale.startsWith('fr')
  return SUBTEMPLATE_ORDER.flatMap((list) => {
    const names = (s?.[list] ?? []).map((x) => (fr && x.nameFr) || x.name)
    return names.length ? [{ list, names }] : []
  })
}

/**
 * What else a book template's listing brings, in order (docs/templates/README.md, “In the gallery”
 * and “Sharing by link”).
 */
export const BRINGS_ORDER = ['cast', 'notes', 'kinds', 'styles', 'editions'] as const

/** A listing's cast, notes, kinds, styles and editions, each name in the writer's language. */
export function shareLines(
  b: ListingBrings | undefined,
  locale: string,
): { list: (typeof BRINGS_ORDER)[number]; names: string[] }[] {
  const fr = locale.startsWith('fr')
  return BRINGS_ORDER.flatMap((list) => {
    const names = (b?.[list] ?? []).map((x) => (fr && x.nameFr) || x.name)
    return names.length ? [{ list, names }] : []
  })
}

/** The tab a listing shows in: a plugin by what it brings, AI first so AI off hides it. */
export function tabOfListing(l: Pick<SkillListing, 'type' | 'categories'>): ShelfTab {
  if (l.type === 'collection') return 'retreats'
  if (l.type === 'style') return 'styles'
  if (l.type === 'skill') return 'ai'
  const c = l.categories ?? []
  if (c.includes('skills') || c.includes('actions')) return 'ai'
  if (c.includes('templates') || c.some((x) => x.startsWith('template-'))) return 'templates'
  if (c.includes('structures')) return 'structures'
  return 'tools'
}

/**
 * Whether an app from a phone store may install this listing: it runs no code that did not come
 * with it, so never a plugin with a script or a panel, and none of the plugins the Tools and Shiro
 * AI shelves hold. Templates, structures, styles, nooks and skills are data and text.
 */
export const storeTakes = (
  l: Pick<SkillListing, 'type'> & Partial<Pick<SkillListing, 'categories' | 'runsCode'>>,
) =>
  !l.runsCode &&
  // An update asks by the listing's id alone, once its manifest was read (stores/plugins.ts).
  !(
    l.type === 'plugin' &&
    l.categories &&
    ['tools', 'ai'].includes(tabOfListing(l as SkillListing))
  )

/** The shelf of an app from a phone store: what it cannot run is not shown at all. */
export const storeShelf = (items: ExtraItem[]) =>
  items.filter(
    (x) => x.builtIn || (!x.runsCode && (x.installed || !x.listing || storeTakes(x.listing))),
  )

const KIND_OF: Record<SkillListing['type'], ExtraKind> = {
  collection: 'retreat',
  style: 'style',
  skill: 'skill',
  plugin: 'plugin',
}

/** A Shiro Cloud listing as an item of the shelf. Community listings are always free. */
export function fromListing(l: SkillListing, locale: string): ExtraItem {
  const fr = locale.startsWith('fr')
  // Older listings may leave lists out; read them as empty.
  l = { ...l, categories: l.categories ?? [], languages: l.languages ?? [] }
  const sub = l.categories.map((c) => TEMPLATE_SUB[c]).find(Boolean) ?? null
  return item({
    kind: KIND_OF[l.type],
    tab: tabOfListing(l),
    sub,
    id: l.id,
    key: `listing:${l.id}`,
    title: (fr && l.titleFr) || l.title,
    description: (fr && l.descriptionFr) || l.description,
    maker: l.tier === 'official' ? null : (l.author?.name ?? ''),
    languages: l.languages,
    tags: [...l.categories, l.kind].filter((x) => x && !x.startsWith('template-')),
    ai: l.ai || l.type === 'skill',
    runsCode: l.runsCode,
    subtemplates: l.subtemplates ?? null,
    // Retreats install without an account (docs/focus); the rest go into the writer's library.
    needsAccount: l.type !== 'collection',
    installs: l.installs,
    createdAt: l.createdAt ?? '',
    updatedAt: l.updatedAt ?? '',
    listing: l,
    aliases: [`listing:${l.id}`, ...(l.pluginId ? [`plugin:${l.pluginId}`] : [])],
  })
}

/**
 * What is on this device and what Cloud lists, as one list. A listing that meets an installed
 * item by one of its aliases adds what it knows (the maker, installs, a newer version, its cover)
 * to the installed one; listings nothing on the device matches come after.
 */
export function mergeItems(local: ExtraItem[], online: ExtraItem[]): ExtraItem[] {
  const used = new Set<string>()
  const out = local.map((x) => {
    const names = new Set([x.key, ...x.aliases])
    const l = online.find(
      (o) => !used.has(o.key) && [o.key, ...o.aliases].some((a) => names.has(a)),
    )
    if (!l) return x
    used.add(l.key)
    return {
      ...x,
      maker: x.builtIn ? x.maker : l.maker,
      description: x.description || l.description,
      languages: x.languages.length ? x.languages : l.languages,
      tags: [...new Set([...x.tags, ...l.tags])],
      ai: x.ai || l.ai,
      runsCode: x.runsCode || l.runsCode,
      installs: l.installs,
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
      listing: l.listing,
      subtemplates: x.subtemplates ?? l.subtemplates,
      cover: x.cover ?? l.cover,
      credits: x.credits ?? l.credits,
      aliases: [...new Set([...x.aliases, ...l.aliases])],
    }
  })
  return [...out, ...online.filter((o) => !used.has(o.key))]
}

/**
 * Shiro's live products laid over the shelf: the item a product sells gets its price and its free
 * part, and is marked as the writer's when they hold it. Only Shiro's own listings are ever sold
 * (decision D4), so a product on a community listing is ignored.
 */
export function withOffers(
  items: ExtraItem[],
  catalogue: CatalogueItem[],
  owned: ReadonlySet<string>,
  locale: string,
  store = false,
): ExtraItem[] {
  const out = [...items]
  for (const c of catalogue) {
    const p = c.product
    if (p.status !== 'live' || c.listing.tier !== 'official') continue
    const alias = `listing:${c.listing.id}`
    const i = out.findIndex((x) => x.key === alias || x.aliases.includes(alias))
    // A store build sells nothing: with nothing free in it either, it has nothing to show.
    if (store && c.freePart === false && !owned.has(p.sku)) {
      if (i >= 0) out.splice(i, 1)
      continue
    }
    const base = i >= 0 ? out[i]! : fromListing(c.listing, locale)
    const next: ExtraItem = {
      ...base,
      offer: {
        sku: p.sku,
        prices: c.prices,
        included: p.access === 'plan',
        freePaths: p.freePaths,
        freePart: c.freePart !== false,
      },
      owned: owned.has(p.sku),
    }
    if (i >= 0) out[i] = next
    else out.push(next)
  }
  return out
}

/** A newer version waits on Cloud for an item installed from it. */
export const hasUpdate = (x: ExtraItem) =>
  !!x.installed && !!x.listing && x.localVersion !== null && x.listing.version > x.localVersion

/**
 * The one label a card shows (docs/extras.md): an update, the writer's own, a price, "In Shiro
 * Cloud" for what plans include, or free. A phone store build never shows a price or a plan
 * (decision D10), only that the free part is free.
 */
export type CardLabel =
  'update' | 'yours' | 'price' | 'inCloud' | 'freePart' | 'builtIn' | 'installed' | 'free'
export function labelOf(x: ExtraItem, store: boolean): CardLabel {
  if (hasUpdate(x)) return 'update'
  if (x.owned) return 'yours'
  if (x.offer) return store ? 'freePart' : x.offer.included ? 'inCloud' : 'price'
  if (x.builtIn) return 'builtIn'
  if (x.installed) return 'installed'
  return 'free'
}

/** Buy shows for an item sold once that the writer does not hold, never on a phone store build. */
export const canBuy = (x: ExtraItem, store: boolean) =>
  !!x.offer && !x.offer.included && !x.owned && !store

/** See plans shows for an item plans include, to a writer without one; never on a store build. */
export const canJoin = (x: ExtraItem, store: boolean) =>
  !!x.offer && x.offer.included && !x.owned && !store

// ------------------------------------------------------------------ filters

export interface ExtrasQuery {
  tab: ExtrasTab
  text: string
  /** Free only, in Shiro Cloud plans, or paid once. */
  price: '' | 'free' | 'cloud' | 'paid'
  installed: boolean
  maker: '' | 'shiro' | 'community'
  language: '' | 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  noAi: boolean
  sort: 'popular' | 'new' | 'updated'
}

export const DEFAULT_QUERY: ExtrasQuery = {
  tab: 'discover',
  text: '',
  price: '',
  installed: false,
  maker: '',
  language: '',
  noAi: false,
  sort: 'popular',
}

export interface ExtrasContext {
  /** The writer turned AI off (Privacy): AI items and the Shiro AI tab disappear. */
  aiOff: boolean
  /** Inside a project, items are kept to its kind (fiction, or non-fiction and memoir). */
  projectType: ProjectType | null
}

const NON_FICTION: ProjectType[] = ['non-fiction', 'memoir']
const fictionOf = (t: ProjectType) => !NON_FICTION.includes(t)

/** Whether an item suits a project: it says nothing, or it is for the same side of fiction. */
export function suits(x: ExtraItem, type: ProjectType | null): boolean {
  if (!type || !x.for.length) return true
  // A Carnet is no book: only what says it is for one (docs/specs/2026-12-06-carnet.md).
  if (type === 'carnet' || x.for.includes('carnet')) return x.for.includes(type)
  return x.for.some((f) => fictionOf(f) === fictionOf(type))
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Every word of the search is in the title, description, maker or tags. */
export function matches(x: ExtraItem, text: string): boolean {
  const words = fold(text).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = fold([x.title, x.description, x.maker ?? 'Shiro', ...x.tags].join(' '))
  return words.every((w) => hay.includes(w))
}

/** A product of Shiro's (in plans or sold once), whether or not the writer holds it. */
export const isPaid = (x: ExtraItem) => !!x.offer

/** How an item is had: free, in Shiro Cloud plans, or paid once. */
export const accessOf = (x: ExtraItem): 'free' | 'cloud' | 'paid' =>
  !x.offer ? 'free' : x.offer.included ? 'cloud' : 'paid'

/** The items a writer may see at all here: AI items go when AI is off, and the project's kind. */
export function visible(items: ExtraItem[], ctx: ExtrasContext): ExtraItem[] {
  return items.filter((x) => !(ctx.aiOff && (x.ai || x.tab === 'ai')) && suits(x, ctx.projectType))
}

/** The items a tab shows: on its shelf, or installed for Yours. */
export function inTab(x: ExtraItem, tab: ExtrasTab): boolean {
  if (tab === 'discover') return true
  if (tab === 'yours') return (x.installed && !x.builtIn) || x.owned
  return x.tab === tab
}

const BY: Record<ExtrasQuery['sort'], (a: ExtraItem, b: ExtraItem) => number> = {
  popular: (a, b) => b.installs - a.installs,
  new: (a, b) => b.createdAt.localeCompare(a.createdAt),
  updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
}

/**
 * What the grid shows for a query: the tab, the search across every tab when there is text,
 * then the filters. Free items come before paid ones, then installed ones before the rest, then
 * the chosen order; ties keep the order the sources gave.
 */
export function filterItems(items: ExtraItem[], q: ExtrasQuery, ctx: ExtrasContext): ExtraItem[] {
  const text = q.text.trim()
  return visible(items, ctx)
    .filter((x) => (text && q.tab === 'discover') || inTab(x, q.tab))
    .filter((x) => matches(x, text))
    .filter((x) => !q.price || q.price === accessOf(x))
    .filter((x) => !q.installed || x.installed)
    .filter((x) => !q.maker || (q.maker === 'shiro') === (x.maker === null))
    .filter((x) => !q.language || !x.languages.length || x.languages.includes(q.language))
    .filter((x) => !(q.noAi || ctx.aiOff) || !x.ai)
    .map((x, i) => ({ x, i }))
    .sort((a, b) => Number(isPaid(a.x)) - Number(isPaid(b.x)) || BY[q.sort](a.x, b.x) || a.i - b.i)
    .map((a) => a.x)
}

/**
 * Tabs with at least one item to show; Shiro AI goes entirely when AI is off. Yours is always
 * there, so what the heron carries has somewhere to land, and an empty Yours says what goes in it.
 */
export function tabsWith(items: ExtraItem[], ctx: ExtrasContext): ExtrasTab[] {
  const v = visible(items, ctx)
  if (!v.length) return []
  return EXTRAS_TABS.filter(
    (t) =>
      (t === 'discover' || t === 'yours' || v.some((x) => inTab(x, t))) &&
      !(t === 'ai' && ctx.aiOff),
  )
}

/** The shelves, in the order Discover shows a row for each. */
export const SHELVES: ShelfTab[] = [
  'retreats',
  'templates',
  'structures',
  'styles',
  'languages',
  'tools',
  'ai',
]

/** The colour of a kind (tokens kind-*), on a card's top edge, its kind dot and its shelf's tab. */
export const KIND_COLOR: Record<ShelfTab, string> = {
  retreats: 'var(--kind-nook)',
  templates: 'var(--kind-template)',
  structures: 'var(--kind-structure)',
  styles: 'var(--kind-style)',
  languages: 'var(--kind-language)',
  tools: 'var(--kind-tool)',
  ai: 'var(--kind-ai)',
}

export interface DiscoverSection {
  id: ShelfTab
  items: ExtraItem[]
  /** How many the shelf holds, for its "See all". */
  total: number
}

/**
 * Discover's rows, one per shelf: Shiro's own first, then what more writers use. Free items only
 * (paid ones live on their shelves, never on Discover).
 */
export function discover(items: ExtraItem[], ctx: ExtrasContext, size = 8): DiscoverSection[] {
  const v = visible(items, ctx).filter((x) => !isPaid(x))
  return SHELVES.map((id) => {
    const all = v
      .filter((x) => x.tab === id)
      .map((x, i) => ({ x, i }))
      .sort(
        (a, b) =>
          Number(a.x.maker !== null) - Number(b.x.maker !== null) ||
          BY.popular(a.x, b.x) ||
          a.i - b.i,
      )
      .map((a) => a.x)
    return { id, items: all.slice(0, size), total: all.length }
  }).filter((s) => s.items.length > 0)
}

// ------------------------------------------------------------------ the window

const DAY = 24 * 60 * 60 * 1000

/** Monday at midnight, local time, of the week holding `now`: when the window last changed. */
export function weekStart(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

/** Weeks since 1970, counted in whole local days so a change of clock does not move it. */
function weekOf(now: Date): number {
  const s = weekStart(now)
  return Math.floor(Math.round(Date.UTC(s.getFullYear(), s.getMonth(), s.getDate()) / DAY) / 7)
}

/** The Monday the window changes next. */
export function nextWindow(now: Date): Date {
  const d = weekStart(now)
  d.setDate(d.getDate() + 7)
  return d
}

/**
 * A nook with a picture to show: what leads the window. My space has none of its own (it is the
 * writer's picture, or an empty frame waiting for one), so it never leads the window or Home.
 */
const pictured = (x: ExtraItem) =>
  x.kind === 'retreat' && x.id !== 'my-space' && (x.installed || !!x.cover)

const turn = <T>(list: T[], by: number) => {
  if (!list.length) return list
  const n = ((by % list.length) + list.length) % list.length
  return [...list.slice(n), ...list.slice(0, n)]
}

/**
 * The week's window (docs/extras.md): up to seven free items, nooks with a picture first, that
 * change each Monday and are the same for everyone that week. Nothing leaves its shelf when it
 * leaves the window, and no paid item is ever in it.
 */
export function windowOf(items: ExtraItem[], ctx: ExtrasContext, now: Date, size = 7): ExtraItem[] {
  const v = visible(items, ctx).filter((x) => !isPaid(x) && x.tab !== 'languages')
  const week = weekOf(now)
  const nooks = turn(v.filter(pictured), week).slice(0, 4)
  const rest = turn(
    v.filter((x) => !pictured(x)),
    week * 3,
  ).slice(0, size - nooks.length)
  return [...nooks, ...rest]
}

/** A deep link's value, `?extras=<tab>` or `?extras=<tab>/<id>`; unknown tabs open Discover. */
export function parseLink(v: unknown): { tab: ExtrasTab; id: string | null } | null {
  if (typeof v !== 'string') return null
  const [raw, ...rest] = v.split('/')
  // Writers read "nooks" for retreats; a link may say either.
  const tab = raw === 'nooks' ? 'retreats' : raw
  const id = rest.join('/') || null
  return {
    tab: (EXTRAS_TABS as readonly string[]).includes(tab!) ? (tab as ExtrasTab) : 'discover',
    id,
  }
}

export const linkOf = (tab: ExtrasTab, id?: string | null) => (id ? `${tab}/${id}` : tab)

// ------------------------------------------------------------------ on Home

/**
 * The one nook Home shows (docs/extras.md, "On Home"): a nook to buy or one Shiro Cloud plans
 * include, that the writer does not hold yet, taking turns each Monday like the window. While Shiro sells no nook (or on a phone store
 * build, which sells nothing) it is the window's lead nook instead. Only a nook with a picture.
 */
export function homeNook(
  items: ExtraItem[],
  ctx: ExtrasContext,
  now: Date,
  store = false,
): ExtraItem | null {
  const week = weekOf(now)
  const forSale = visible(items, ctx).filter(
    (x) => pictured(x) && (canBuy(x, store) || canJoin(x, store)),
  )
  if (forSale.length) return turn(forSale, week)[0]!
  const lead = windowOf(items, ctx, now, 1)[0]
  return lead && pictured(lead) ? lead : null
}

/** A tile's size in the Nooks bento: columns × rows on a four-column grid. */
export type BentoSize = 'big' | 'wide' | 'one' | 'band'

/**
 * The Nooks shelf as a bento: tiles of mixed sizes that always close into a full rectangle, on
 * four columns and on two. Nooks come in blocks of four over two rows, a big tile (2×2), a wide
 * one (2×1) and two small ones, the big tile changing sides from block to block; what is left
 * fills one last row (a band, two wide, or a wide and two small).
 */
export function bentoOf(n: number): BentoSize[] {
  const out: BentoSize[] = []
  const left: BentoSize[] = ['big', 'wide', 'one', 'one']
  const right: BentoSize[] = ['one', 'one', 'big', 'wide']
  for (let b = 0; b + 4 <= n; b += 4) out.push(...((b / 4) % 2 ? right : left))
  const rest = n - out.length
  if (rest === 1) out.push('band')
  if (rest === 2) out.push('wide', 'wide')
  if (rest === 3) out.push('wide', 'one', 'one')
  return out
}
