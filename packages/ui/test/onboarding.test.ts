import { MemoryFs, Vault } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp, nextTick, reactive } from 'vue'
import { BackendKey, type Backend } from '../src/backend/types'
import en from '../src/i18n/en'
import fr from '../src/i18n/fr'
import { HELP_PAGES, helpUrl, matchHelp, type HelpPage } from '../src/onboarding/help'
import { fillSample } from '../src/onboarding/samples'
import { guideVault } from '../src/onboarding/samples/guide'
import { novelVault } from '../src/onboarding/samples/novel'
import {
  answersFromAccount,
  answersToAccount,
  dayOf,
  guideFromAccount,
  useOnboardingStore,
} from '../src/stores/onboarding'

describe('first-run answers on the account', () => {
  it('go up as plain values and come back the same', () => {
    const a = {
      name: 'Ines Calder',
      locale: 'fr' as const,
      ai: false,
      level: 'first' as const,
      at: '2026-11-10T08:00:00.000Z',
    }
    expect(answersFromAccount(answersToAccount(a))).toEqual(a)
  })

  it('keep whether the AI question was answered, absent when the defaults were taken', () => {
    const a = {
      locale: 'en' as const,
      ai: false,
      aiChosen: true,
      level: 'some' as const,
      at: '2026-11-13T08:00:00.000Z',
    }
    expect(answersToAccount(a)).toMatchObject({ ai: false, aiChosen: true })
    expect(answersFromAccount(answersToAccount(a))).toEqual(a)
    const defaults = { ...a, ai: true, aiChosen: undefined }
    expect(answersToAccount(defaults)).not.toHaveProperty('aiChosen')
    expect(answersFromAccount(answersToAccount(defaults))).not.toHaveProperty('aiChosen')
    expect(answersFromAccount({ at: 'x', aiChosen: 'yes' })).not.toHaveProperty('aiChosen')
  })

  it('keep AI in the chat only, and drop it when AI is off', () => {
    const a = {
      locale: 'en' as const,
      ai: true,
      aiChat: true,
      aiChosen: true,
      level: 'some' as const,
      at: '2026-12-04T08:00:00.000Z',
    }
    expect(answersToAccount(a)).toMatchObject({ ai: true, aiChat: true })
    expect(answersFromAccount(answersToAccount(a))).toEqual(a)
    expect(answersToAccount({ ...a, ai: false })).not.toHaveProperty('aiChat')
    expect(answersFromAccount({ at: 'x', ai: false, aiChat: true })).not.toHaveProperty('aiChat')
  })

  it('keep what the writer writes as one value, known kinds only', () => {
    const a = {
      locale: 'en' as const,
      ai: true,
      level: 'some' as const,
      writes: ['fiction' as const, 'script' as const],
      at: '2026-11-12T08:00:00.000Z',
    }
    expect(answersToAccount(a)).toMatchObject({ writes: 'fiction,script' })
    expect(answersFromAccount(answersToAccount(a))).toEqual(a)
    expect(answersFromAccount({ at: 'x', writes: 'poems,fiction' })?.writes).toEqual(['fiction'])
    // This device keeps the answers as they are, a list.
    expect(
      answersFromAccount({ at: 'x', writes: ['other'] } as unknown as Record<string, string>)
        ?.writes,
    ).toEqual(['other'])
  })

  it('keep how they heard as earlier first runs asked it, and only the answers it knows', () => {
    // Newsletter and app store are no longer offered, but answers kept on accounts stay.
    expect(answersFromAccount({ at: 'x', heard: 'newsletter', heardFrom: 'blog' })).toMatchObject({
      heard: 'newsletter',
      heardFrom: 'blog',
    })
    expect(answersFromAccount({ at: 'x', heard: 'video', heardFrom: 'youtube' })).toMatchObject({
      heard: 'video',
      heardFrom: 'youtube',
    })
    expect(answersFromAccount({ at: 'x', heard: 'video', heardFrom: 'channel' })).toMatchObject({
      heard: 'video',
      heardFrom: 'channel',
    })
    const odd = answersFromAccount({ at: 'x', heard: 'ai', heardFrom: 'blog' })
    expect(odd?.heard).toBe('ai')
    expect(odd).not.toHaveProperty('heardFrom')
    expect(answersFromAccount({ at: 'x', heard: 'radio' })).not.toHaveProperty('heard')
  })

  it('come back from an older build without the simple mode answer it kept', () => {
    const old = {
      locale: 'en',
      ai: true,
      level: 'pro',
      advanced: false,
      at: '2026-11-10T08:00:00Z',
    }
    const a = answersFromAccount(old)
    expect(a).toEqual({ locale: 'en', ai: true, level: 'pro', at: '2026-11-10T08:00:00Z' })
    expect(answersToAccount(a!)).not.toHaveProperty('advanced')
  })

  it('saved on this device by an older build open without its simple mode answer', async () => {
    const old = {
      locale: 'en',
      ai: true,
      level: 'some',
      advanced: false,
      at: '2026-11-10T08:00:00Z',
    }
    localStorage.setItem('shiro.onboarding', JSON.stringify({ answers: old, samples: ['s'] }))
    const app = createApp({})
    app.provide(BackendKey, { kind: 'web' } as unknown as Backend)
    app.use(createPinia())
    const onboarding = app.runWithContext(() => useOnboardingStore())
    expect(onboarding.needed).toBe(false)
    expect(onboarding.answers).not.toHaveProperty('advanced')
    expect(onboarding.samples).toEqual(['s'])
    onboarding.answer({ level: 'pro' })
    await nextTick()
    const saved = JSON.parse(localStorage.getItem('shiro.onboarding')!) as { answers: object }
    expect(saved.answers).toMatchObject({ level: 'pro', locale: 'en' })
    expect(saved.answers).not.toHaveProperty('advanced')
    localStorage.clear()
  })

  it('read nothing from an account that never answered, and fill gaps safely', () => {
    expect(answersFromAccount(undefined)).toBeNull()
    expect(answersFromAccount({ level: 'pro' })).toBeNull()
    expect(answersFromAccount({ at: 'x', level: 'nonsense', locale: 'it' })).toEqual({
      locale: 'en',
      ai: true,
      level: 'some',
      at: 'x',
    })
  })
})

describe('first run per account', () => {
  const answered = (at: string, name = 'Ines') => ({
    name,
    locale: 'en' as const,
    ai: true,
    level: 'some' as const,
    at,
  })
  type Acc = { id: string; name: string; onboarding?: Record<string, string | number | boolean> }
  /** A store over a backend whose cloud account can sign in and out, as the web or desktop. */
  function setup(opts: { cloudOnly?: boolean; saved?: object } = {}) {
    localStorage.clear()
    if (opts.saved) localStorage.setItem('shiro.onboarding', JSON.stringify(opts.saved))
    const pushed: Record<string, unknown>[] = []
    const cloud = reactive({
      state: { account: null as Acc | null },
      get signedIn() {
        return !!this.state.account
      },
      async updateAccount(patch: Record<string, unknown>) {
        pushed.push(patch)
        const a = cloud.state.account!
        cloud.state.account = {
          ...a,
          ...(patch.name ? { name: patch.name as string } : {}),
          ...(patch.onboarding ? { onboarding: patch.onboarding as Acc['onboarding'] } : {}),
        }
        return cloud.state.account
      },
    })
    const app = createApp({})
    app.provide(BackendKey, {
      kind: 'web',
      cloud,
      cloudOnly: opts.cloudOnly,
    } as unknown as Backend)
    app.use(createPinia())
    const onboarding = app.runWithContext(() => useOnboardingStore())
    const signIn = async (a: Acc | null) => {
      cloud.state.account = a
      await nextTick()
      await Promise.resolve()
    }
    return { onboarding, signIn, pushed }
  }

  it('asks a new account, whatever this browser answered for another one', async () => {
    const { onboarding, signIn, pushed } = setup({
      saved: { answers: answered('2026-11-12T08:00:00Z'), account: 'old' },
    })
    expect(onboarding.needed).toBe(false)
    await signIn({ id: 'new', name: '' })
    expect(onboarding.needed).toBe(true)
    // Nothing of the other account's goes up to the new one, not even the name.
    expect(pushed).toEqual([])
    onboarding.answer({ level: 'pro' })
    await nextTick()
    expect(pushed.at(-1)).toMatchObject({ onboarding: { level: 'pro' } })
    expect(JSON.parse(localStorage.getItem('shiro.onboarding')!)).toMatchObject({ account: 'new' })
  })

  it('asks a new account even after answers given signed out', async () => {
    const { onboarding, signIn, pushed } = setup({
      saved: { answers: answered('2026-11-12T08:00:00Z') },
    })
    await signIn({ id: 'new', name: '' })
    expect(onboarding.needed).toBe(true)
    expect(pushed).toEqual([])
  })

  it('never asks the desktop app without an account, and asks once they register', async () => {
    const { onboarding, signIn } = setup()
    expect(onboarding.needed).toBe(false)
    // Tours and tips still come, with the defaults' answers.
    expect(onboarding.guided).toBe(true)
    await signIn({ id: 'new', name: '' })
    expect(onboarding.needed).toBe(true)
    expect(onboarding.guided).toBe(false)
    onboarding.answer({ level: 'first' })
    await nextTick()
    expect(onboarding.needed).toBe(false)
    expect(onboarding.guided).toBe(true)
  })

  it('asks nothing on the web before sign-in, and guides nothing either', async () => {
    const { onboarding, signIn } = setup({ cloudOnly: true })
    expect(onboarding.needed).toBe(false)
    expect(onboarding.guided).toBe(false)
    await signIn({ id: 'new', name: '' })
    expect(onboarding.needed).toBe(true)
  })

  it('skips the first run for an account that answered, on any device', async () => {
    const { onboarding, signIn } = setup({
      saved: { answers: answered('2026-11-13T08:00:00Z', 'Other'), account: 'old' },
    })
    await signIn({
      id: 'me',
      name: 'Ines',
      onboarding: answersToAccount(answered('2026-11-01T08:00:00Z')),
    })
    expect(onboarding.needed).toBe(false)
    // Theirs, though older than what this device kept for someone else.
    expect(onboarding.answers?.name).toBe('Ines')
  })

  it('sends up what this account changed here while away', async () => {
    const { onboarding, signIn, pushed } = setup({
      saved: { answers: { ...answered('2026-11-13T08:00:00Z'), level: 'pro' }, account: 'me' },
    })
    await signIn({
      id: 'me',
      name: 'Ines',
      onboarding: answersToAccount(answered('2026-11-01T08:00:00Z')),
    })
    expect(onboarding.answers?.level).toBe('pro')
    expect(pushed.at(-1)).toMatchObject({ onboarding: { level: 'pro' } })
  })

  it('keeps the answers on this device after signing out', async () => {
    const { onboarding, signIn } = setup({
      saved: { answers: answered('2026-11-13T08:00:00Z'), account: 'me' },
    })
    await signIn({
      id: 'me',
      name: 'Ines',
      onboarding: answersToAccount(answered('2026-11-13T08:00:00Z')),
    })
    await signIn(null)
    expect(onboarding.needed).toBe(false)
  })

  it('gives a new account its own tours and tips, whatever this browser saw for another', async () => {
    const { onboarding, signIn } = setup({
      saved: {
        answers: answered('2026-11-12T08:00:00Z'),
        account: 'old',
        toured: ['home', 'board'],
        tipsSeen: ['palette'],
        tipsOff: true,
      },
    })
    await signIn({ id: 'new', name: '' })
    expect(onboarding.toured).toEqual([])
    expect(onboarding.tipsSeen).toEqual([])
    expect(onboarding.tipsOff).toBe(false)
  })

  it('keeps the tours on the account, so another device does not show them again', async () => {
    const { onboarding, signIn, pushed } = setup()
    await signIn({ id: 'me', name: '' })
    onboarding.answer({ level: 'some' })
    await nextTick()
    onboarding.markToured('home')
    onboarding.markToured('board')
    onboarding.setTipsOff(true)
    await Promise.resolve()
    await nextTick()
    // Three changes in a row go up once.
    const last = pushed.at(-1) as { onboarding: Record<string, string | number | boolean> }
    expect(pushed.length).toBe(2)
    expect(guideFromAccount(last.onboarding)).toEqual({
      toured: ['home', 'board'],
      tipsSeen: [],
      tipsOff: true,
    })

    // Another device, never toured, signs in to the same account.
    const other = setup()
    await other.signIn({ id: 'me', name: '', onboarding: last.onboarding })
    expect(other.onboarding.toured).toEqual(['home', 'board'])
    expect(other.onboarding.tipsOff).toBe(true)
  })

  it('keeps when tips last came on the account, so the next device waits for tomorrow', async () => {
    const { onboarding, signIn, pushed } = setup()
    await signIn({ id: 'me', name: '' })
    onboarding.answer({ level: 'some' })
    await nextTick()
    onboarding.stampTip('book')
    await Promise.resolve()
    await nextTick()
    const last = pushed.at(-1) as { onboarding: Record<string, string | boolean | number> }
    expect(guideFromAccount(last.onboarding).tipAt?.book).toBe(dayOf())

    // Another device, with an older launch tip of its own, keeps both: the latest of each.
    const other = setup({
      saved: {
        answers: answered('2026-11-01T08:00:00Z'),
        account: 'me',
        tipAt: { launch: 42 },
      },
    })
    await other.signIn({ id: 'me', name: '', onboarding: last.onboarding })
    expect(other.onboarding.tipAt).toEqual({ launch: 42, book: dayOf() })
  })

  it('shows the tours again everywhere once asked to in Settings', async () => {
    const { onboarding, signIn, pushed } = setup({
      saved: { answers: answered('2026-11-12T08:00:00Z'), account: 'me', toured: ['home'] },
    })
    await signIn({
      id: 'me',
      name: '',
      onboarding: answersToAccount(answered('2026-11-12T08:00:00Z'), undefined, {
        toured: ['home'],
        tipsSeen: [],
        tipsOff: false,
      }),
    })
    onboarding.resetTours()
    await Promise.resolve()
    await nextTick()
    const last = pushed.at(-1) as { onboarding: Record<string, string | number | boolean> }
    expect(guideFromAccount(last.onboarding).toured).toEqual([])
    // Newer than what the account had, so it wins on the next device.
    expect(String(last.onboarding.at) > '2026-11-12T08:00:00Z').toBe(true)
  })

  it('shelves the samples once per account where books live in the account', async () => {
    const { onboarding, signIn } = setup({ cloudOnly: true })
    await signIn({ id: 'a', name: '' })
    expect(onboarding.shelved()).toBe(false)
    onboarding.addSample('s1')
    expect(onboarding.shelved()).toBe(true)
    await signIn({ id: 'b', name: '' })
    expect(onboarding.shelved()).toBe(false)
    onboarding.addSample('s2')
    expect(onboarding.samples).toEqual(['s2'])
  })

  it('shelves the samples once per device where books live on the computer', async () => {
    const { onboarding, signIn } = setup()
    onboarding.addSample('s1')
    await signIn({ id: 'b', name: '' })
    expect(onboarding.shelved()).toBe(true)
  })
})

describe('sample books', () => {
  for (const [name, files] of [
    ['field guide', guideVault()],
    ['novel', novelVault()],
  ] as const) {
    it(`the ${name} opens as a book with its scenes, under a fresh id`, async () => {
      const fs = new MemoryFs()
      const made = await fillSample(files, fs)
      // The count Home shows until Shiro Cloud has counted the book itself.
      expect(made).toBeGreaterThan(2500)
      const project = JSON.parse(await fs.read('.shiro/project.json')) as { id: string }
      expect(project.id).not.toBe(JSON.parse(files['.shiro/project.json']!).id)
      const vault = await Vault.open(fs, 'x')
      const scenes = vault.outline().chapters.flatMap((c) => c.children)
      expect(scenes.length).toBeGreaterThan(8)
      expect(scenes.every((s) => s.title.length > 0 && s.words > 100)).toBe(true)
      const words = JSON.parse(await fs.read('.shiro/cache/summary.json')) as { words: number }
      expect(words.words).toBeGreaterThan(2500)
    })
  }
})

describe('help pages', () => {
  const text = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => (p: HelpPage) => {
    const pages = (lang === 'en' ? en : fr).help.pages as Record<
      string,
      { title: string; words: string }
    >
    return pages[p.key]!
  }
  const keys = (q: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
    matchHelp(q, text(lang)).map((p) => p.key)

  it('are found by a word or by a question', () => {
    expect(keys('export')).toEqual(['export'])
    expect(keys('how do I turn AI off')[0]).toBe('aiOff')
    expect(keys('where did my deleted words go')).toEqual(['files'])
    expect(keys('comment désactiver l’IA', 'fr')[0]).toBe('aiOff')
    expect(keys('x')).toEqual([])
    expect(keys('how do I')).toEqual([])
  })

  it('link to the site in the interface language', () => {
    const page = HELP_PAGES.find((p) => p.key === 'export')!
    expect(helpUrl('en', page)).toBe('https://meetshiro.com/help/export-your-book/')
    expect(helpUrl('fr', page)).toBe('https://meetshiro.com/fr/mode-d-emploi/exporter-votre-livre/')
    expect(helpUrl('de')).toBe('https://meetshiro.com/de/hilfe/')
    expect(helpUrl('it')).toBe('https://meetshiro.com/help/')
  })

  // That every address has its page is checked with the site's own tests (meetshiro.com).
})
