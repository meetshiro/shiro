import {
  builtinTemplates,
  ITEM_PRICES,
  type BookTemplate,
  type CatalogueItem,
  type SkillListing,
} from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  bentoOf,
  bookSubtemplates,
  subtemplateLines,
  type BentoSize,
  DEFAULT_QUERY,
  discover,
  filterItems,
  fromListing,
  hasUpdate,
  homeNook,
  canBuy,
  canJoin,
  isPaid,
  labelOf,
  item,
  matches,
  mergeItems,
  parseLink,
  suits,
  tabOfListing,
  tabsWith,
  weekStart,
  nextWindow,
  windowOf,
  withOffers,
  type ExtrasContext,
  type ExtrasQuery,
} from '../src/extras/catalogue'

const listing = (p: Partial<SkillListing> & Pick<SkillListing, 'id' | 'type'>): SkillListing => ({
  pluginId: null,
  categories: [],
  permissions: [],
  runsCode: false,
  reviewed: false,
  ai: false,
  repository: null,
  semver: null,
  name: p.id,
  title: p.id,
  titleFr: null,
  description: '',
  descriptionFr: null,
  kind: 'craft',
  languages: ['en'],
  status: 'community',
  tier: 'community',
  author: { name: 'Ada' },
  inspiredBy: null,
  installs: 0,
  version: 1,
  hash: 'h',
  note: null,
  mine: false,
  pendingVersion: null,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
  ...p,
})

const ctx: ExtrasContext = { aiOff: false, projectType: null }

const heron = item({
  kind: 'retreat',
  tab: 'retreats',
  id: 'still-water',
  title: 'The Heron',
  installed: true,
  builtIn: true,
  aliases: ['collection:still-water'],
})
const train = item({
  kind: 'retreat',
  tab: 'retreats',
  id: 'night-train',
  title: 'Night train',
  installed: true,
  localVersion: 1,
  maker: 'Ada',
  aliases: ['collection:night-train', 'listing:L1'],
})
const novel = item({
  kind: 'template',
  tab: 'templates',
  sub: 'book',
  id: 'book:novel',
  title: 'Novel',
  installed: true,
  builtIn: true,
  for: ['novel'],
})
const thesis = item({
  kind: 'template',
  tab: 'templates',
  sub: 'book',
  id: 'book:thesis',
  title: 'Thèse',
  installed: true,
  builtIn: true,
  for: ['non-fiction'],
})
const skill = item({ kind: 'skill', tab: 'ai', id: 'kdp-blurb', title: 'Blurb', ai: true })

describe('the Extras catalogue', () => {
  it('puts each listing on its shelf, AI first for plugins', () => {
    expect(tabOfListing({ type: 'collection', categories: [] })).toBe('retreats')
    expect(tabOfListing({ type: 'style', categories: [] })).toBe('styles')
    expect(tabOfListing({ type: 'skill', categories: [] })).toBe('ai')
    expect(tabOfListing({ type: 'plugin', categories: ['templates', 'template-scenes'] })).toBe(
      'templates',
    )
    expect(tabOfListing({ type: 'plugin', categories: ['structures'] })).toBe('structures')
    expect(tabOfListing({ type: 'plugin', categories: ['actions', 'templates'] })).toBe('ai')
    expect(tabOfListing({ type: 'plugin', categories: ['exporters'] })).toBe('tools')
  })

  it('reads a listing in the writer’s language, Shiro’s as made by Shiro', () => {
    const l = listing({
      id: 'L9',
      type: 'plugin',
      title: 'Letters',
      titleFr: 'Lettres',
      tier: 'official',
      categories: ['templates', 'template-scenes'],
      pluginId: 'com.x.letters',
    })
    const x = fromListing(l, 'fr')
    expect(x.title).toBe('Lettres')
    expect(x.maker).toBeNull()
    expect(x.sub).toBe('scene')
    expect(x.needsAccount).toBe(true)
    expect(x.aliases).toEqual(['listing:L9', 'plugin:com.x.letters'])
    expect(fromListing(listing({ id: 'L1', type: 'collection' }), 'en').needsAccount).toBe(false)
  })

  it('shows a book template’s subtemplates, from the template here or its listing (docs/templates/README.md, “In the gallery”)', () => {
    const romance = builtinTemplates('en').find((x) => x.id === 'romance') as BookTemplate
    const own = bookSubtemplates(romance)
    // Its scenes, entries and notes, those its answers bring included, named as it names them.
    expect(own.scenes?.map((x) => x.name)).toContain('Meet cute')
    expect(own.entries?.map((x) => x.name)).toContain('Lead: grumpy')
    expect(own.notes?.map((x) => x.name)).toContain('Premise')
    const l = listing({
      id: 'L7',
      type: 'plugin',
      categories: ['templates', 'template-books', 'template-chapters', 'template-scenes'],
      subtemplates: {
        scenes: [{ id: 'storm', name: 'Storm', nameFr: 'Tempête' }],
        notes: [{ id: 'tides', name: 'Tides' }],
      },
    })
    const x = fromListing(l, 'fr')
    expect(x.sub).toBe('book')
    expect(subtemplateLines(x.subtemplates ?? undefined, 'fr')).toEqual([
      { list: 'scenes', names: ['Tempête'] },
      { list: 'notes', names: ['Tides'] },
    ])
    expect(fromListing(listing({ id: 'L8', type: 'plugin' }), 'en').subtemplates).toBeNull()
  })

  it('merges a listing into what is installed from it, and offers its update', () => {
    const online = [
      fromListing(listing({ id: 'L1', type: 'collection', version: 2, installs: 40 }), 'en'),
      fromListing(listing({ id: 'L2', type: 'collection', title: 'Lighthouse' }), 'en'),
    ]
    const all = mergeItems([heron, train], online)
    expect(all.map((x) => x.title)).toEqual(['The Heron', 'Night train', 'Lighthouse'])
    const merged = all[1]!
    expect(merged.installed).toBe(true)
    expect(merged.installs).toBe(40)
    expect(hasUpdate(merged)).toBe(true)
    expect(hasUpdate(all[2]!)).toBe(false)
    // A built-in keeps Shiro as its maker even when a listing matches it.
    const sw = fromListing(listing({ id: 'L3', type: 'collection' }), 'en')
    const m = mergeItems([heron], [{ ...sw, aliases: [...sw.aliases, 'collection:still-water'] }])
    expect(m).toHaveLength(1)
    expect(m[0]!.maker).toBeNull()
  })

  it('searches every word in the title, description, maker and tags, without accents', () => {
    expect(matches(thesis, 'these')).toBe(true)
    expect(matches(train, 'ada night')).toBe(true)
    expect(matches(heron, 'shiro')).toBe(true)
    expect(matches(train, 'lighthouse')).toBe(false)
  })

  it('keeps a project to items of its kind', () => {
    expect(suits(novel, 'short-stories')).toBe(true)
    expect(suits(novel, 'memoir')).toBe(false)
    expect(suits(thesis, 'memoir')).toBe(true)
    expect(suits(heron, 'non-fiction')).toBe(true)
    const inMemoir = filterItems(
      [novel, thesis],
      { ...DEFAULT_QUERY, tab: 'templates' },
      {
        aiOff: false,
        projectType: 'memoir',
      },
    )
    expect(inMemoir.map((x) => x.id)).toEqual(['book:thesis'])
  })

  it('filters by tab, maker, installed and language, and searches across tabs from Discover', () => {
    const items = [heron, train, novel, thesis, skill]
    const q = { ...DEFAULT_QUERY }
    expect(filterItems(items, { ...q, tab: 'retreats' }, ctx)).toHaveLength(2)
    expect(filterItems(items, { ...q, tab: 'retreats', maker: 'shiro' }, ctx)).toEqual([heron])
    expect(filterItems(items, { ...q, tab: 'retreats', maker: 'community' }, ctx)).toEqual([train])
    expect(filterItems(items, { ...q, tab: 'yours' }, ctx)).toEqual([train])
    expect(filterItems(items, { ...q, tab: 'ai', installed: true }, ctx)).toEqual([])
    expect(filterItems(items, { ...q, text: 'novel' }, ctx)).toEqual([novel])
    expect(filterItems(items, { ...q, tab: 'retreats', text: 'novel' }, ctx)).toEqual([])
    expect(filterItems(items, { ...q, tab: 'ai', price: 'paid' }, ctx)).toEqual([])
  })

  it('sorts by installs, newest or last updated', () => {
    const a = { ...train, key: 'a', installs: 3, createdAt: '2026-01-01', updatedAt: '2026-09-01' }
    const b = { ...train, key: 'b', installs: 9, createdAt: '2026-05-01', updatedAt: '2026-02-01' }
    const q = { ...DEFAULT_QUERY, tab: 'retreats' as const }
    expect(filterItems([a, b], q, ctx).map((x) => x.key)).toEqual(['b', 'a'])
    expect(filterItems([a, b], { ...q, sort: 'new' }, ctx).map((x) => x.key)).toEqual(['b', 'a'])
    expect(filterItems([a, b], { ...q, sort: 'updated' }, ctx).map((x) => x.key)).toEqual([
      'a',
      'b',
    ])
  })

  it('takes AI items and the Shiro AI tab away when AI is off', () => {
    const items = [heron, skill, { ...train, ai: true }]
    expect(tabsWith(items, ctx)).toContain('ai')
    const off = { aiOff: true, projectType: null }
    expect(tabsWith(items, off)).not.toContain('ai')
    expect(filterItems(items, { ...DEFAULT_QUERY, tab: 'ai' }, off)).toEqual([])
    expect(filterItems(items, { ...DEFAULT_QUERY, tab: 'retreats' }, off)).toEqual([heron])
    expect(filterItems(items, { ...DEFAULT_QUERY, text: 'blurb' }, off)).toEqual([])
  })

  it('shows only tabs with something in them, and Yours always', () => {
    expect(tabsWith([heron], ctx)).toEqual(['discover', 'retreats', 'yours'])
    expect(tabsWith([heron, train], ctx)).toEqual(['discover', 'retreats', 'yours'])
    expect(tabsWith([], ctx)).toEqual([])
  })

  it('opens Discover on a row per shelf, Shiro’s own first, then the most used', () => {
    expect(discover([heron, novel, thesis], ctx)).toEqual([
      { id: 'retreats', items: [heron], total: 1 },
      { id: 'templates', items: [novel, thesis], total: 2 },
    ])
    const used = fromListing(
      listing({ id: 'L5', type: 'collection', tier: 'official', installs: 40 }),
      'en',
    )
    const theirs = fromListing(listing({ id: 'L6', type: 'collection', installs: 900 }), 'en')
    const s = discover(mergeItems([heron], [theirs, used]), ctx)
    expect(s[0]!.items).toEqual([used, heron, theirs])
    expect(discover([heron, train, novel], ctx, 1)[0]).toEqual({
      id: 'retreats',
      items: [heron],
      total: 2,
    })
  })

  it('changes the window on Monday, the same for everyone that week, nooks with a picture first', () => {
    expect(weekStart(new Date(2026, 10, 5, 19))).toEqual(new Date(2026, 10, 2))
    expect(weekStart(new Date(2026, 10, 2, 0, 1))).toEqual(new Date(2026, 10, 2))
    expect(weekStart(new Date(2026, 10, 8, 23))).toEqual(new Date(2026, 10, 2))
    expect(nextWindow(new Date(2026, 10, 5))).toEqual(new Date(2026, 10, 9))
    const shelf = [heron, train, novel, skill]
    const thursday = windowOf(shelf, ctx, new Date(2026, 10, 5))
    expect(thursday).toHaveLength(4)
    expect(thursday.slice(0, 2).every((x) => x.kind === 'retreat')).toBe(true)
    expect(windowOf(shelf, ctx, new Date(2026, 10, 8, 22))).toEqual(thursday)
    // Next week the nooks take turns.
    expect(windowOf(shelf, ctx, new Date(2026, 10, 9))[0]).toEqual(thursday[1])
    expect(windowOf(shelf, ctx, new Date(2026, 10, 5), 3)).toHaveLength(3)
    expect(
      windowOf(shelf, { aiOff: true, projectType: null }, new Date(2026, 10, 5)),
    ).not.toContain(skill)
  })

  it('shows Home one nook: one to buy when Shiro sells one, else the window lead', () => {
    const shelf = [heron, train, novel, skill]
    const thursday = new Date(2026, 10, 5)
    // Nothing for sale: the week's window nook.
    expect(homeNook(shelf, ctx, thursday)).toEqual(windowOf(shelf, ctx, thursday)[0])
    // No nook with a picture: nothing at all.
    expect(homeNook([novel, skill], ctx, thursday)).toBeNull()
    // My space has no picture of its own: it never leads, whatever the week.
    const mine = { ...heron, key: 'retreat:my-space', id: 'my-space', title: 'My space' }
    for (let d = 0; d < 21; d += 7) {
      const day = new Date(2026, 10, 5 + d)
      expect(homeNook([mine, heron, novel], ctx, day)).toEqual(heron)
      expect(windowOf([mine, heron, novel], ctx, day)[0]).toEqual(heron)
    }
    expect(homeNook([mine, novel], ctx, thursday)).toBeNull()
    const paid = {
      ...train,
      key: 'retreat:paid',
      id: 'paid',
      offer: { sku: 's', prices: ITEM_PRICES.item, included: false, freePaths: [], freePart: true },
    }
    expect(homeNook([paid, heron, novel], ctx, thursday)).toEqual(paid)
    // Held already, or a phone store build: back to the window.
    expect(homeNook([{ ...paid, owned: true }, heron], ctx, thursday)?.key).not.toBe(paid.key)
    expect(homeNook([paid, heron], ctx, thursday, true)).toEqual(heron)
    // A nook plans include shows there too, to a writer without it.
    const inPlan = { ...paid, offer: { ...paid.offer, included: true } }
    expect(homeNook([inPlan, heron], ctx, thursday)).toEqual(inPlan)
    expect(homeNook([{ ...inPlan, owned: true }, heron], ctx, thursday)?.key).not.toBe(inPlan.key)
  })

  it('reads deep links', () => {
    expect(parseLink('retreats')).toEqual({ tab: 'retreats', id: null })
    expect(parseLink('styles/L1')).toEqual({ tab: 'styles', id: 'L1' })
    expect(parseLink('templates/scene:letter')).toEqual({ tab: 'templates', id: 'scene:letter' })
    expect(parseLink('nowhere')).toEqual({ tab: 'discover', id: null })
    expect(parseLink(undefined)).toBeNull()
  })

  it('lays Shiro’s products over the shelf, never a community listing, and marks what is held', () => {
    const product = (sku: string, l: SkillListing, status: 'live' | 'draft' = 'live') =>
      ({
        product: {
          sku,
          listingId: l.id,
          kind: 'retreat',
          tier: 'item',
          access: 'sale',
          freePaths: ['cover.jpg', 'music/a.mp3'],
          status,
          createdAt: '2026-11-01',
        },
        listing: l,
        prices: ITEM_PRICES.item,
      }) as CatalogueItem
    const lantern = listing({ id: 'L8', type: 'collection', tier: 'official', title: 'Lantern' })
    const theirs = listing({ id: 'L9', type: 'collection', title: 'Theirs' })
    const draft = listing({ id: 'L10', type: 'collection', tier: 'official' })
    const shelf = withOffers(
      mergeItems([heron], [fromListing(theirs, 'en')]),
      [product('lantern', lantern), product('theirs', theirs), product('draft', draft, 'draft')],
      new Set(),
      'en',
    )
    expect(shelf.map((x) => x.title)).toEqual(['The Heron', 'Theirs', 'Lantern'])
    expect(shelf.filter(isPaid).map((x) => x.offer!.sku)).toEqual(['lantern'])
    expect(shelf[2]!.offer!.prices.usd).toBe(900)
    expect(shelf[2]!.owned).toBe(false)
    // Free first, paid never on Discover, and the price filter finds it.
    expect(filterItems(shelf, { ...DEFAULT_QUERY, tab: 'retreats' }, ctx).at(-1)!.title).toBe(
      'Lantern',
    )
    expect(
      discover(shelf, ctx)
        .flatMap((s) => s.items)
        .some(isPaid),
    ).toBe(false)
    expect(windowOf(shelf, ctx, new Date(2026, 10, 5)).some(isPaid)).toBe(false)
    expect(
      filterItems(shelf, { ...DEFAULT_QUERY, tab: 'retreats', price: 'paid' }, ctx),
    ).toHaveLength(1)
    // Held: it is the writer's, in Yours even before it is downloaded.
    const held = withOffers([heron], [product('lantern', lantern)], new Set(['lantern']), 'en')
    expect(held[1]!.owned).toBe(true)
    expect(filterItems(held, { ...DEFAULT_QUERY, tab: 'yours' }, ctx).map((x) => x.title)).toEqual([
      'Lantern',
    ])
  })

  it('hides from a store build what it can neither sell nor give', () => {
    const l = listing({ id: 'L8', type: 'collection', tier: 'official', title: 'Midnight' })
    const offer = {
      product: {
        sku: 'midnight',
        listingId: 'L8',
        kind: 'retreat',
        tier: 'item',
        access: 'sale',
        freePaths: ['cover.webp'],
        status: 'live',
        createdAt: '2026-11-01',
      },
      listing: l,
      prices: ITEM_PRICES.item,
      freePart: false,
    } as CatalogueItem
    const online = [fromListing(l, 'en')]
    // On the web and the desktop it is for sale, and says nothing is free.
    const sold = withOffers(online, [offer], new Set(), 'en')
    expect(sold[0]!.offer).toMatchObject({ sku: 'midnight', freePart: false })
    // A store build shows no price and has no free part to offer: it is not there at all.
    expect(withOffers(online, [offer], new Set(), 'en', true)).toEqual([])
    // Unless the writer already holds it.
    const held = withOffers(online, [offer], new Set(['midnight']), 'en', true)
    expect(held[0]!.owned).toBe(true)
    // Older answers from Cloud had no flag: a free part, as before.
    const old = { ...offer, freePart: undefined }
    expect(withOffers(online, [old], new Set(), 'en')[0]!.offer!.freePart).toBe(true)
  })

  it('shows one label per card, and on a phone store build no price and no Buy', () => {
    const offer = {
      sku: 'lantern',
      prices: { usd: 900 } as never,
      included: false,
      freePaths: [],
      freePart: true,
    }
    const paid = { ...train, localVersion: null, installed: false, offer }
    expect(labelOf(paid, false)).toBe('price')
    expect(labelOf(paid, true)).toBe('freePart')
    expect(canBuy(paid, false)).toBe(true)
    expect(canBuy(paid, true)).toBe(false)
    expect(labelOf({ ...paid, owned: true }, true)).toBe('yours')
    expect(canBuy({ ...paid, owned: true }, false)).toBe(false)
    expect(labelOf(heron, false)).toBe('builtIn')
    expect(labelOf(skill, false)).toBe('free')
    // In Shiro Cloud plans: never bought, See plans instead, and nothing of it on a store build.
    const inPlan = { ...paid, offer: { ...offer, included: true } }
    expect(labelOf(inPlan, false)).toBe('inCloud')
    expect(labelOf(inPlan, true)).toBe('freePart')
    expect(canBuy(inPlan, false)).toBe(false)
    expect(canJoin(inPlan, false)).toBe(true)
    expect(canJoin(inPlan, true)).toBe(false)
    expect(canJoin(paid, false)).toBe(false)
    expect(labelOf({ ...inPlan, owned: true }, false)).toBe('yours')
    expect(canJoin({ ...inPlan, owned: true }, false)).toBe(false)
  })

  it('tells a nook plans include from one sold once, and filters by it', () => {
    const product = (sku: string, l: SkillListing, access: 'plan' | 'sale') =>
      ({
        product: {
          sku,
          listingId: l.id,
          kind: 'retreat',
          tier: 'item',
          access,
          freePaths: ['cover.jpg'],
          status: 'live',
          createdAt: '2026-11-01',
        },
        listing: l,
        prices: ITEM_PRICES.item,
      }) as CatalogueItem
    const blue = listing({ id: 'L1', type: 'collection', tier: 'official', title: 'Blue hour' })
    const night = listing({ id: 'L2', type: 'collection', tier: 'official', title: 'Midnight' })
    const shelf = withOffers(
      [heron],
      [product('blue-hour', blue, 'plan'), product('midnight-train', night, 'sale')],
      new Set(),
      'en',
    )
    expect(shelf.map((x) => x.offer?.included ?? null)).toEqual([null, true, false])
    const q = (price: ExtrasQuery['price']) =>
      filterItems(shelf, { ...DEFAULT_QUERY, tab: 'retreats', price }, ctx).map((x) => x.title)
    expect(q('free')).toEqual(['The Heron'])
    expect(q('cloud')).toEqual(['Blue hour'])
    expect(q('paid')).toEqual(['Midnight'])
    // Older answers from Cloud had no access: sold once, as before.
    const old = {
      ...product('x', blue, 'sale'),
      product: { ...product('x', blue, 'sale').product },
    }
    delete (old.product as { access?: string }).access
    expect(withOffers([], [old], new Set(), 'en')[0]!.offer!.included).toBe(false)
  })
})

describe('the Nooks bento', () => {
  // Lays tiles out as CSS grid does with `grid-auto-flow: dense`, and returns the rows filled.
  const SPAN: Record<number, Record<BentoSize, [number, number]>> = {
    4: { big: [2, 2], wide: [2, 1], one: [1, 1], band: [4, 1] },
    2: { big: [2, 2], wide: [2, 1], one: [1, 1], band: [2, 1] },
  }
  const pack = (sizes: BentoSize[], cols: 4 | 2) => {
    const grid: boolean[][] = []
    const free = (r: number, c: number) => !grid[r]?.[c]
    for (const s of sizes) {
      const [w, h] = SPAN[cols]![s]
      let placed = false
      for (let r = 0; !placed; r++)
        for (let c = 0; c + w <= cols && !placed; c++) {
          let ok = true
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ok &&= free(r + y, c + x)
          if (!ok) continue
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) (grid[r + y] ??= [])[c + x] = true
          placed = true
        }
    }
    return grid
  }

  it('gives every nook a tile and closes into a full rectangle, on four columns and on two', () => {
    for (let n = 1; n <= 17; n++) {
      const sizes = bentoOf(n)
      expect(sizes).toHaveLength(n)
      for (const cols of [4, 2] as const) {
        const grid = pack(sizes, cols)
        for (const row of grid) expect(row.filter(Boolean)).toHaveLength(cols)
      }
    }
  })

  it('leads with a big tile and moves it to the other side in the next block', () => {
    expect(bentoOf(7)).toEqual(['big', 'wide', 'one', 'one', 'wide', 'one', 'one'])
    expect(bentoOf(8).slice(4)).toEqual(['one', 'one', 'big', 'wide'])
  })
})
