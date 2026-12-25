import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import en from '../src/i18n/en'
import fr from '../src/i18n/fr'
import { BOOK_TIPS, CONTEXT_TIPS, LAUNCH_TIPS, nextTip, tipPieces } from '../src/onboarding/tips'
import { dayOf, guideFromAccount, answersToAccount, latestTipAt } from '../src/stores/onboarding'
import { useNoticesStore, type NoticeTip } from '../src/stores/notices'

const ALL = [...LAUNCH_TIPS.map((t) => t.id), ...BOOK_TIPS.map((t) => t.id), ...CONTEXT_TIPS]

describe('tip lines', () => {
  it('split into paragraphs of words and keys', () => {
    expect(
      tipPieces('⟦keys⟧ finds it.\nThen ⟦replaceKeys⟧ replaces.', {
        keys: '⌘ F',
        replaceKeys: '⌘ ⇧ H',
      }),
    ).toEqual([
      [{ keys: '⌘ F' }, { text: ' finds it.' }],
      [{ text: 'Then ' }, { keys: '⌘ ⇧ H' }, { text: ' replaces.' }],
    ])
  })

  it('leave out keys that have none', () => {
    expect(tipPieces('Press ⟦keys⟧ now.', { keys: '' })).toEqual([
      [{ text: 'Press ' }, { text: ' now.' }],
    ])
  })

  it('have a title and a body in every language, naming keys only where the tip has them', () => {
    const keyed = new Set([...LAUNCH_TIPS, ...BOOK_TIPS].filter((t) => t.keys).map((t) => t.id))
    for (const messages of [en, fr]) {
      const list = messages.tips.list as Record<string, { title: string; body: string }>
      expect(Object.keys(list).sort()).toEqual([...ALL].sort())
      for (const id of ALL) {
        expect(list[id]!.title, id).toBeTruthy()
        expect(list[id]!.body.split('\n').length, id).toBeGreaterThanOrEqual(2)
        if (!keyed.has(id)) expect(list[id]!.body, id).not.toContain('{keys}')
      }
    }
  })
})

describe('a tip folded into its ribbon', () => {
  beforeEach(() => setActivePinia(createPinia()))
  const tip: NoticeTip = {
    scene: 'night',
    place: 'Write',
    body: [[{ text: 'Lines.' }]],
    off: { label: 'No more tips', run: () => undefined },
  }

  it('leaves the stack, waits with no timer, and comes back when unfolded', () => {
    vi.useFakeTimers()
    try {
      const notices = useNoticesStore()
      const id = notices.say({ text: 'A tip', key: 'tip', look: 'tip', sticky: true, tip })
      notices.fold(id)
      expect(notices.list).toHaveLength(0)
      expect(notices.folded?.text).toBe('A tip')
      vi.advanceTimersByTime(60_000)
      notices.unfold()
      expect(notices.folded).toBeNull()
      expect(notices.list.map((n) => n.text)).toEqual(['A tip'])
      vi.advanceTimersByTime(60_000)
      expect(notices.list).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('is replaced by a later tip', () => {
    const notices = useNoticesStore()
    notices.fold(notices.say({ text: 'First', key: 'tip', look: 'tip', sticky: true, tip }))
    notices.say({ text: 'Second', key: 'tip', look: 'tip', sticky: true, tip })
    expect(notices.folded).toBeNull()
    expect(notices.list.map((n) => n.text)).toEqual(['Second'])
  })
})

describe('which tip comes', () => {
  it('is the first not seen, and none once every tip of the kind has shown', () => {
    expect(nextTip(LAUNCH_TIPS, [], false)?.id).toBe(LAUNCH_TIPS[0]!.id)
    expect(nextTip(LAUNCH_TIPS, [LAUNCH_TIPS[0]!.id], false)?.id).toBe(LAUNCH_TIPS[1]!.id)
    expect(
      nextTip(
        LAUNCH_TIPS,
        LAUNCH_TIPS.map((t) => t.id),
        false,
      ),
    ).toBeNull()
  })

  it('skips AI tips with AI off, and offers them once AI is on', () => {
    const seen = BOOK_TIPS.filter((t) => !t.ai).map((t) => t.id)
    expect(nextTip(BOOK_TIPS, seen, true)).toBeNull()
    expect(nextTip(BOOK_TIPS, seen, false)?.ai).toBe(true)
  })
})

describe('when tips last came', () => {
  it("counts days in the writer's time zone", () => {
    const d = new Date(2026, 11, 3, 23, 30)
    expect(dayOf(d)).toBe('2026-12-03')
    expect(dayOf(new Date(2026, 0, 5, 0, 10))).toBe('2026-01-05')
  })

  it('keeps the latest of two devices, kind by kind', () => {
    expect(
      latestTipAt(
        { launch: 5, book: '2026-12-03' },
        { launch: 9, book: '2026-12-02', context: '2026-12-01' },
      ),
    ).toEqual({ launch: 9, book: '2026-12-03', context: '2026-12-01' })
    expect(latestTipAt({}, {})).toEqual({})
  })

  it('goes up to the account and comes back the same', () => {
    const tipAt = { launch: 1_764_700_000_000, book: '2026-12-03', context: '2026-12-02' }
    const flat = answersToAccount(
      { locale: 'en', ai: true, level: 'some', at: '2026-12-03T00:00:00Z' },
      undefined,
      { toured: [], tipsSeen: [], tipsOff: false, tipAt },
    )
    expect(guideFromAccount(flat).tipAt).toEqual(tipAt)
    expect(guideFromAccount({ tipBook: 'nope', tipLaunch: 'x' }).tipAt).toBeUndefined()
  })
})
