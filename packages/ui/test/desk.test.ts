import { DEFAULT_RHYTHM, type ProjectSummary } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { captureDestinations, defaultDestination, sameDestination } from '../src/desk/destination'
import { deskKeysOf, showDeskKeys } from '../src/desk/keys'
import { trayText, type TrayFacts } from '../src/desk/status'
import { SPRINT_DEFAULTS } from '../src/stores/sprint'
import { messages } from '../src/i18n'

// The writing desk's rules (docs/desk): where a capture goes, how a system shortcut is written
// and read, and what the tray says.

const book = (id: string, title: string, storage: 'local' | 'cloud' = 'local'): ProjectSummary => ({
  id,
  title,
  type: 'novel',
  storage,
  language: 'en',
  words: 0,
  updatedAt: '2026-11-15T10:00:00Z',
})

describe('where a capture goes', () => {
  const books = [book('salt', 'Salt and Silence'), book('bell', 'The Drowned Bell')]

  it('is the book open in the app, then the one worked on last, then the personal inbox', () => {
    // The open book first, whatever its place in the list.
    expect(defaultDestination(captureDestinations(books, 'bell', true))).toEqual({
      kind: 'project',
      id: 'bell',
      title: 'The Drowned Bell',
    })
    // No book open: the first of the list, which is the most recent.
    expect(defaultDestination(captureDestinations(books, null, true))).toMatchObject({ id: 'salt' })
    // A book the shell names that this device does not have (closed since) changes nothing.
    expect(defaultDestination(captureDestinations(books, 'gone', false))).toMatchObject({
      id: 'salt',
    })
    // No book at all, signed in: the personal inbox. Signed out: nowhere, and the text waits.
    expect(defaultDestination(captureDestinations([], null, true))).toEqual({ kind: 'personal' })
    expect(defaultDestination(captureDestinations([], null, false))).toBeNull()
  })

  it('lists the books of this computer, nine at most, and the personal inbox last', () => {
    const many = Array.from({ length: 12 }, (_, i) => book(`b${i}`, `Book ${i}`))
    const list = captureDestinations(many, 'b11', true)
    expect(list).toHaveLength(10)
    expect(list[0]).toMatchObject({ id: 'b11' })
    expect(list[1]).toMatchObject({ id: 'b0' })
    expect(list.at(-1)).toEqual({ kind: 'personal' })
    expect(list.filter((d) => d.kind === 'project' && d.id === 'b11')).toHaveLength(1)
  })

  it('offers a cloud book only while it is the open one', () => {
    const mixed = [book('cloud', 'In the cloud', 'cloud'), ...books]
    expect(
      captureDestinations(mixed, null, false).map((d) => d.kind === 'project' && d.id),
    ).toEqual(['salt', 'bell'])
    expect(captureDestinations(mixed, 'cloud', false)[0]).toMatchObject({ id: 'cloud' })
  })

  it('tells two destinations apart', () => {
    const [a, b] = captureDestinations(books, null, true)
    expect(sameDestination(a!, { ...a! })).toBe(true)
    expect(sameDestination(a!, b!)).toBe(false)
    expect(sameDestination({ kind: 'personal' }, { kind: 'personal' })).toBe(true)
    expect(sameDestination(a!, { kind: 'personal' })).toBe(false)
    expect(sameDestination(null, a!)).toBe(false)
  })
})

describe('keys for a system shortcut', () => {
  const press = (code: string, mods: Partial<Record<'ctrl' | 'alt' | 'shift' | 'meta', boolean>>) =>
    deskKeysOf({
      code,
      ctrlKey: !!mods.ctrl,
      altKey: !!mods.alt,
      shiftKey: !!mods.shift,
      metaKey: !!mods.meta,
    })

  it('are written by physical key, modifiers in one order, as the shell reads them', () => {
    expect(press('KeyI', { shift: true, meta: true })).toBe('Shift+Super+KeyI')
    expect(press('KeyI', { meta: true, alt: true, ctrl: true })).toBe('Control+Alt+Super+KeyI')
    expect(press('Digit1', { ctrl: true })).toBe('Control+Digit1')
    expect(press('F12', { alt: true })).toBe('Alt+F12')
    expect(press('Space', { ctrl: true, shift: true })).toBe('Control+Shift+Space')
    // A layout that types another letter on that key does not move the shortcut.
    expect(press('KeyQ', { ctrl: true })).toBe('Control+KeyQ')
  })

  it('wait while only modifiers are down, and leave out keys that cannot be a shortcut', () => {
    for (const code of ['ShiftLeft', 'ControlRight', 'MetaLeft', 'AltRight', 'Escape', 'Tab'])
      expect(press(code, { ctrl: true })).toBeNull()
    expect(press('F25', { ctrl: true })).toBeNull()
    expect(press('IntlBackslash', { ctrl: true })).toBeNull()
  })

  it('are shown as each system writes them', () => {
    expect(showDeskKeys('Control+Alt+Super+KeyI', 'macos')).toBe('⌃ ⌥ ⌘ I')
    expect(showDeskKeys('Shift+Super+KeyI', 'windows')).toBe('Win Shift I')
    expect(showDeskKeys('Shift+Super+KeyI', 'linux')).toBe('Super Shift I')
    expect(showDeskKeys('Control+Alt+F9', 'windows')).toBe('Ctrl Alt F9')
    expect(showDeskKeys('Control+Shift+ArrowUp', 'macos')).toBe('⌃ ⇧ ↑')
    expect(showDeskKeys('Control+Digit1', 'linux')).toBe('Ctrl 1')
    expect(showDeskKeys('Control+Space', 'linux')).toBe('Ctrl Space')
  })
})

describe('what the tray says', () => {
  // The app's own strings, filled in the plain way: enough to read what a writer would.
  const strings = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => {
    const find = (key: string) =>
      key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], messages[lang])
    return (key: string, named: Record<string, unknown> = {}, plural?: number) => {
      const forms = String(find(key)).split(' | ')
      const form = forms.length > 1 && plural !== undefined && plural !== 1 ? forms[1]! : forms[0]!
      return form.replace(/\{(\w+)\}/g, (_, k: string) => String(named[k]))
    }
  }
  const n = (v: number) => v.toLocaleString('en-US')
  const run = (days: number, weeks = 0, sessions = 0): TrayFacts['run'] => ({
    mode: weeks ? 'weekly' : 'daily',
    days: { days, forgiven: [] } as unknown as TrayFacts['run']['days'],
    weeks,
    week: { sessions, held: false } as unknown as TrayFacts['run']['week'],
    n: weeks || days,
    weekWords: 0,
    lastDay: null,
    started: true,
  })
  const facts = (over: Partial<TrayFacts>): TrayFacts => ({
    today: 412,
    goal: 1000,
    run: run(9),
    rhythm: DEFAULT_RHYTHM,
    away: false,
    plan: null,
    ...over,
  })

  it('is today against the goal and the run, as Home writes them', () => {
    const text = trayText(facts({}), strings('en'), n)
    expect(text.status).toBe('412 / 1,000 words · 9 days in a row')
    expect(text.title).toBe('412/1,000')
    expect(text.capture).toBe('Capture')
    expect(text.quit).toBe('Quit Shiro')
  })

  it('makes up no goal and no run', () => {
    const none = trayText(facts({ goal: 0, today: 1, run: run(0) }), strings('en'), n)
    expect(none.status).toBe('1 word today')
    expect(none.title).toBe('1')
    const first = trayText(facts({ goal: 0, today: 0, run: run(1) }), strings('en'), n)
    expect(first.status).toBe('0 words today · 1 day in a row')
  })

  it('counts sessions and weeks in a weekly rhythm, and says a break is a break', () => {
    const weekly = trayText(
      facts({ rhythm: { ...DEFAULT_RHYTHM, mode: 'weekly', perWeek: 3 }, run: run(0, 4, 2) }),
      strings('en'),
      n,
    )
    expect(weekly.status).toBe('2 of 3 sessions this week · 4 weeks in a row')
    expect(weekly.title).toBe('2/3')
    const away = trayText(facts({ away: true }), strings('en'), n)
    expect(away.status).toBe('On a break · 9 days in a row')
    expect(away.title).toBe('')
  })

  it('counts no run for a writer who writes freely: the words, and nothing to keep up', () => {
    const free = trayText(
      facts({
        rhythm: { ...DEFAULT_RHYTHM, mode: 'free' },
        goal: 0,
        run: { ...run(0), mode: 'free' },
      }),
      strings('en'),
      n,
    )
    expect(free.status).toBe('412 words today')
    expect(free.title).toBe('412')
  })

  it('offers the last sprint first, then the usual lengths', () => {
    const fresh = trayText(facts({}), strings('en'), n)
    expect(fresh.sprints.map((s) => s.id)).toEqual(['10', '15', '25', '45', '60'])
    const known = trayText(
      facts({ plan: { ...SPRINT_DEFAULTS, minutes: 20, target: 500 } }),
      strings('en'),
      n,
    )
    expect(known.sprints[0]).toEqual({ id: 'last', text: 'Like last time (20 min, 500 words)' })
    expect(known.sprints[1]).toEqual({ id: '10', text: '10 min' })
  })

  it('speaks French', () => {
    const text = trayText(facts({}), strings('fr'), (v) => v.toLocaleString('fr-FR'))
    expect(text.status).toBe('412 / 1 000 mots · 9 jours d’affilée')
    expect(text.capture).toBe('Capturer')
    expect(text.sprints[0]!.text).toBe('10 min')
  })
})
