import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAttentionStore } from '../src/stores/attention'
import { useNoticesStore, type NoticeTip } from '../src/stores/notices'

// Cards take turns (stores/attention): a tip never shows beside another card, moments come one at
// a time, and what is needed always shows.

const tip: NoticeTip = {
  scene: 'night',
  place: 'Write',
  body: [[{ text: 'Lines.' }]],
  off: { label: 'No more tips', run: () => undefined },
}

describe('which cards wait', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('lets a tip show only when nothing else is up', () => {
    const a = useAttentionStore()
    expect(a.quiet('tip')).toBe(false)
    a.claim('update', 'needed')
    expect(a.quiet('tip')).toBe(true)
    a.release('update')
    expect(a.quiet('tip')).toBe(false)
    a.claim('whats-new', 'tip')
    expect(a.quiet('tip')).toBe(true)
    // Its own claim never holds a card back.
    expect(a.quiet('tip', 'whats-new')).toBe(false)
  })

  it('holds a moment back only for another moment, and never what is needed', () => {
    const a = useAttentionStore()
    a.claim('update', 'needed')
    a.claim('whats-new', 'tip')
    expect(a.quiet('moment')).toBe(false)
    a.claim('gift', 'moment')
    expect(a.quiet('moment')).toBe(true)
    expect(a.quiet('moment', 'gift')).toBe(false)
    expect(a.quiet('needed')).toBe(false)
  })

  it('counts one unasked card an opening: a moment or a tip, not what is needed', () => {
    const a = useAttentionStore()
    a.claim('update', 'needed')
    expect(a.spoke).toBe(false)
    a.claim('credit', 'moment')
    a.release('credit')
    expect(a.spoke).toBe(true)
  })
})

describe('notices and the other cards', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('claim their level while they show, and let go when they go', () => {
    vi.useFakeTimers()
    try {
      const notices = useNoticesStore()
      const a = useAttentionStore()
      notices.say({ text: 'A record', level: 'moment', ms: 1000 })
      expect(a.quiet('tip')).toBe(true)
      vi.advanceTimersByTime(1500)
      expect(a.quiet('tip')).toBe(false)
      // Feedback claims nothing.
      notices.say('Cut to the stash')
      expect(a.quiet('tip')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('fold an open tip into its ribbon when something more pressing comes', async () => {
    const notices = useNoticesStore()
    const a = useAttentionStore()
    notices.say({ text: 'A tip', key: 'tip', look: 'tip', level: 'tip', sticky: true, tip })
    a.claim('credit', 'moment')
    await Promise.resolve()
    expect(notices.list).toHaveLength(0)
    expect(notices.folded?.text).toBe('A tip')
    // Folded, it holds nothing back.
    a.release('credit')
    expect(a.quiet('tip')).toBe(false)
  })
})
