// What's new (src/whatsNew): the list's shape, which the app's pile and meetshiro.com's posts both
// read, and which entries are new to a writer.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { BackendKey, type Backend } from '../src/backend/types'
import WhatsNewPile from '../src/components/shell/WhatsNewPile.vue'
import { createShiroI18n } from '../src/i18n'
import { QUIET_BEFORE_CARD_MS } from '../src/stores/updates'
import { useAttentionStore } from '../src/stores/attention'
import { useUiStore } from '../src/stores/ui'
import { useWhatsNewStore } from '../src/stores/whatsNew'
import { arrivedSince, freshSince, laterSeen, PILE, postUrl } from '../src/whatsNew/fresh'
import { PRODUCT_UPDATES, type ProductUpdate } from '../src/whatsNew/updates'

const pictures = resolve(__dirname, '../src/assets/whats-new') + '/'
const chars = (s: string) => [...s].length

describe('the What’s new list', () => {
  it('is newest first, with permanent kebab-case ids', () => {
    const ids = PRODUCT_UPDATES.map((u) => u.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const u of PRODUCT_UPDATES) expect(u.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    const dates = PRODUCT_UPDATES.map((u) => u.date)
    for (const d of dates) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect([...dates].sort().reverse()).toEqual(dates)
  })

  it('has a picture for every entry, in the app’s assets', () => {
    for (const u of PRODUCT_UPDATES) {
      expect(u.picture, u.id).toMatch(/^[a-z0-9-]+\.(webp|png|jpg)$/)
      expect(existsSync(pictures + u.picture), `${u.picture} is missing`).toBe(true)
    }
  })

  it('has every word in every language, at a length a card holds', () => {
    for (const u of PRODUCT_UPDATES)
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const w = u.words[lang]
        const at = `${u.id} (${lang})`
        expect(chars(w.title), `${at} title`).toBeGreaterThan(0)
        expect(chars(w.title), `${at} title`).toBeLessThanOrEqual(60)
        expect(chars(w.line), `${at} line`).toBeGreaterThanOrEqual(50)
        expect(chars(w.line), `${at} line`).toBeLessThanOrEqual(160)
        expect(chars(w.alt), `${at} alt`).toBeGreaterThan(20)
        // The site's house style (VOICE.md, with the website's source).
        for (const s of [w.title, w.line, w.alt]) {
          expect(s, at).not.toMatch(/[!—]/)
          expect(s, at).not.toMatch(/'/)
        }
      }
  })

  it('gives every other language’s posts addresses of their own', () => {
    for (const lang of ['fr', 'de', 'es', 'hi', 'ja'] as const) {
      const slugs = PRODUCT_UPDATES.map((u) => u.words[lang].slug)
      expect(new Set(slugs).size).toBe(slugs.length)
      for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    }
  })
})

const LIST: ProductUpdate[] = ['c', 'b', 'a'].map((id, i) => ({
  id,
  date: `2026-11-1${3 - i}`,
  picture: `${id}.webp`,
  words: {
    en: { title: id, line: id, alt: id },
    fr: { title: id, line: id, alt: id, slug: `${id}-fr` },
    de: { title: id, line: id, alt: id, slug: `${id}-de` },
    es: { title: id, line: id, alt: id, slug: `${id}-es` },
    hi: { title: id, line: id, alt: id, slug: `${id}-hi` },
    ja: { title: id, line: id, alt: id, slug: `${id}-ja` },
  },
}))

describe('what is new to a writer', () => {
  it('is everything above the last entry shown', () => {
    expect(freshSince('a', LIST).map((u) => u.id)).toEqual(['c', 'b'])
    expect(freshSince('c', LIST)).toEqual([])
  })
  it('is one entry for a writer who never looked, not the whole history', () => {
    expect(freshSince(null, LIST).map((u) => u.id)).toEqual(['c'])
  })
  it('is nothing when a newer build wrote an id this one does not know', () => {
    expect(freshSince('d', LIST)).toEqual([])
  })
  it('keeps the later of the device’s and the account’s', () => {
    expect(laterSeen('a', 'b', LIST)).toBe('b')
    expect(laterSeen('c', 'a', LIST)).toBe('c')
    expect(laterSeen(null, 'a', LIST)).toBe('a')
    expect(laterSeen('a', undefined, LIST)).toBe('a')
    expect(laterSeen('a', 'from-a-newer-build', LIST)).toBe('from-a-newer-build')
  })
  it('is nothing for someone who arrived on the newest entry’s day or after', () => {
    expect(arrivedSince('2026-11-13T08:00:00.000Z', LIST)).toBe(true)
    expect(arrivedSince('2026-11-12T23:00:00.000Z', LIST)).toBe(false)
    expect(arrivedSince(undefined, LIST)).toBe(false)
  })
  it('links each language to its own post', () => {
    expect(postUrl(LIST[0]!, 'en')).toBe('https://meetshiro.com/whats-new/c/')
    expect(postUrl(LIST[0]!, 'fr')).toBe('https://meetshiro.com/fr/nouveautes/c-fr/')
    expect(postUrl(LIST[0]!, 'de')).toBe('https://meetshiro.com/de/neuigkeiten/c-de/')
    expect(postUrl(LIST[0]!, 'es')).toBe('https://meetshiro.com/es/novedades/c-es/')
    expect(postUrl(LIST[0]!, 'hi')).toBe('https://meetshiro.com/hi/whats-new/c-hi/')
    expect(postUrl(LIST[0]!, 'ja')).toBe('https://meetshiro.com/ja/whats-new/c-ja/')
  })
})

describe('the pile in the corner', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    // A writer past the first run, on an older build's last entry.
    localStorage.setItem(
      'shiro.onboarding',
      JSON.stringify({
        answers: {
          locale: 'en',
          ai: true,
          level: 'some',
          at: '2026-10-01T00:00:00Z',
        },
      }),
    )
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  function app(signedIn: Record<string, unknown> | null = null) {
    // An account past the first run too: the first run belongs to the account.
    const account: Record<string, unknown> | null = signedIn && {
      onboarding: { locale: 'en', ai: true, level: 'some', at: '2026-10-01T00:00:00Z' },
      ...signedIn,
    }
    const cloud = {
      state: reactive({ online: true, account }),
      signedIn: !!account,
      waiting: 0,
      // The personal Inbox opens with the account (stores/inbox.ts): none here.
      inbox: vi.fn(async () => null),
      updateAccount: vi.fn(async (patch: Record<string, unknown>) => {
        cloud.state.account = { ...cloud.state.account, ...patch }
        return cloud.state.account
      }),
    }
    const backend = { kind: 'web', cloud } as unknown as Backend
    const pinia = createPinia()
    setActivePinia(pinia)
    const global = {
      plugins: [pinia, createShiroI18n('en')],
      provide: { [BackendKey]: backend },
      stubs: { Transition: false },
    }
    return { cloud, global }
  }
  const third = PRODUCT_UPDATES[2]!.id

  it('is dealt after a pause in typing, wears New on what was not shown, and is seen at once', async () => {
    localStorage.setItem('shiro.whatsNew', JSON.stringify({ seen: third }))
    const { global } = app()
    const w = mount(WhatsNewPile, { global, attachTo: document.body })
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS + 10)
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
    expect(w.findAll('.new')).toHaveLength(2)
    // Seen as soon as it is on screen, whether or not anything is clicked.
    expect(JSON.parse(localStorage.getItem('shiro.whatsNew')!).seen).toBe(PRODUCT_UPDATES[0]!.id)
    // Next throws the top card off; Done on the last puts the pile away.
    for (let i = 0; i < Math.min(PILE, PRODUCT_UPDATES.length); i++)
      await w
        .find(`[data-testid="whats-new-${PRODUCT_UPDATES[i]!.id}"] [data-testid="whats-new-next"]`)
        .trigger('click')
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
  })

  it('waits for focus mode to end', async () => {
    const { global } = app()
    const w = mount(WhatsNewPile, { global, attachTo: document.body })
    useUiStore().focus = true
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS + 10)
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    useUiStore().focus = false
    await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
  })

  it('waits while another card is up, and in an opening that already had one', async () => {
    const { global } = app()
    const w = mount(WhatsNewPile, { global, attachTo: document.body })
    const attention = useAttentionStore()
    attention.claim('confirm-email', 'needed')
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS + 10)
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    attention.release('confirm-email')
    await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
  })

  it('deals nothing by itself once a moment showed, but opens from the menu', async () => {
    const { global } = app()
    const w = mount(WhatsNewPile, { global, attachTo: document.body })
    const attention = useAttentionStore()
    attention.claim('credit', 'moment')
    attention.release('credit')
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS + 10)
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    useWhatsNewStore().open()
    await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
  })

  it('follows the account: a later seen there wins, a later one here goes up', async () => {
    localStorage.setItem('shiro.whatsNew', JSON.stringify({ seen: third }))
    const one = app({ id: 'u', whatsNewSeen: PRODUCT_UPDATES[0]!.id, createdAt: '2026-01-01' })
    mount(WhatsNewPile, { global: one.global })
    const news = useWhatsNewStore()
    expect(news.seen).toBe(PRODUCT_UPDATES[0]!.id)
    expect(news.fresh).toEqual([])
    // (The first run's answers go up too, on their own.)
    expect(one.cloud.updateAccount).not.toHaveBeenCalledWith(
      expect.objectContaining({ whatsNewSeen: expect.anything() }),
    )

    localStorage.setItem('shiro.whatsNew', JSON.stringify({ seen: PRODUCT_UPDATES[0]!.id }))
    const other = app({ id: 'u', whatsNewSeen: third, createdAt: '2026-01-01' })
    mount(WhatsNewPile, { global: other.global })
    await flushPromises()
    expect(other.cloud.updateAccount).toHaveBeenCalledWith({ whatsNewSeen: PRODUCT_UPDATES[0]!.id })
  })

  it('shows nothing to an account made on the newest entry’s day', async () => {
    const { global } = app({ id: 'u', createdAt: `${PRODUCT_UPDATES[0]!.date}T09:00:00Z` })
    const w = mount(WhatsNewPile, { global, attachTo: document.body })
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS + 10)
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    expect(useWhatsNewStore().fresh).toEqual([])
  })
})
