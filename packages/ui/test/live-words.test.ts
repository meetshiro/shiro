import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { agreedLength } from '../src/stores/liveText'
import { useShiroStore } from '../src/stores/shiro'

// Shiro's words on their way into the page (the chat's edits, With AI's first draft): when the
// model's text is revised as it comes (tidied, a beat's guards, the final text as it lands), the
// words go on from where they still agree, never again from the first word (2026-12-04:
// the draft looked as if it started over).

function store() {
  const app = createApp({})
  app.provide(BackendKey, new MemoryBackend({}) as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(() => useShiroStore())
}

const FIRST = 'Meditation is a plain thing. It means paying attention, on purpose, to what is here.'
// The same words with the straight quote a guard turned curly near the start, and more after.
const REVISED = `Meditation is a plain thing. It means paying attention, on purpose, to what is here. You don’t need to believe in anything.`

describe('the words on their way in', () => {
  it('go on from where they agree when the text is revised, not from the first word', () => {
    vi.useFakeTimers()
    try {
      const shiro = store()
      shiro.setLive({ scene: 's1', kind: 'insert', full: true, text: FIRST })
      vi.advanceTimersByTime(5_000)
      expect(shiro.writing?.text).toBe(FIRST)
      // A guard changes a word near the start: shown up to there, then on.
      shiro.setLive({
        scene: 's1',
        kind: 'insert',
        full: true,
        text: REVISED.replace('plain', 'simple'),
      })
      vi.advanceTimersByTime(40)
      expect(shiro.writing?.text.length).toBeGreaterThan('Meditation is a '.length)
      expect(shiro.writing?.text.startsWith('Meditation is a ')).toBe(true)
      vi.advanceTimersByTime(5_000)
      expect(shiro.writing?.text).toBe(REVISED.replace('plain', 'simple'))
    } finally {
      vi.useRealTimers()
    }
  })

  it('never shows fewer words than before when only more come', () => {
    vi.useFakeTimers()
    try {
      const shiro = store()
      shiro.setLive({ scene: 's1', kind: 'insert', full: true, text: FIRST })
      vi.advanceTimersByTime(5_000)
      shiro.setLive({ scene: 's1', kind: 'insert', full: true, text: REVISED })
      vi.advanceTimersByTime(40)
      expect(shiro.writing?.text.startsWith(FIRST)).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('goes on from the last word when only the typography changed', () => {
    vi.useFakeTimers()
    try {
      const shiro = store()
      // As the model streams it: straight quotes, three dots, a French question mark.
      const raw = `"You don't mean it," she said... Vraiment ? "Non."`
      const fixed = `“You don’t mean it,” she said… Vraiment\u202f? « Non. » And then the rest of the beat.`
      shiro.setLive({ scene: 's1', kind: 'insert', full: true, text: raw })
      vi.advanceTimersByTime(5_000)
      expect(shiro.writing?.text).toBe(raw)
      shiro.setLive({ scene: 's1', kind: 'insert', full: true, text: fixed })
      // At once the page holds the tidied words, to the last one it had shown: nothing typed again.
      expect(shiro.writing?.text).toBe(fixed.slice(0, fixed.indexOf(' And then')))
      vi.advanceTimersByTime(5_000)
      expect(shiro.writing?.text).toBe(fixed)
    } finally {
      vi.useRealTimers()
    }
  })

  it('lands at once in a hidden window, whose timers would take minutes to play the words out', async () => {
    vi.useFakeTimers()
    const was = Object.getOwnPropertyDescriptor(document, 'hidden')
    try {
      const shiro = store()
      shiro.lend({
        scene: () => 's1',
        holds: () => true,
        flush: async () => {},
        reload: async () => {},
      })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      let landed = false
      void shiro.playLive({ scene: 's1', kind: 'insert', full: true, text: REVISED }).then(() => {
        landed = true
      })
      // No timer runs: the edit goes on to land within the same moment.
      for (let i = 0; i < 10; i++) await Promise.resolve()
      expect(landed).toBe(true)
      expect(shiro.writing?.text).toBe(REVISED)
      // Hidden while the words play: what has come shows at once.
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      shiro.setLive(null)
      shiro.setLive({ scene: 's2', kind: 'insert', full: true, text: FIRST })
      vi.advanceTimersByTime(120)
      expect(shiro.writing!.text.length).toBeLessThan(FIRST.length)
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
      expect(shiro.writing?.text).toBe(FIRST)
    } finally {
      if (was) Object.defineProperty(document, 'hidden', was)
      else delete (document as { hidden?: boolean }).hidden
      vi.useRealTimers()
    }
  })

  it('compares what is shown with a revised text by its words, not its marks', () => {
    expect(agreedLength("don't", 'don’t go')).toBe(5)
    expect(agreedLength('one.. ', 'one… two')).toBe(5)
    expect(agreedLength('a -- b', 'a—b and c')).toBe(3)
    expect(agreedLength('"Oui', '«\u00a0Oui\u00a0», dit-elle')).toBe(5)
    // Other words from the third on.
    expect(agreedLength('It was a plain thing', 'It was a simple thing')).toBe(9)
    // A shorter text.
    expect(agreedLength('It was a plain thing', 'It was')).toBe(6)
  })

  it('starts from the first word for another scene', () => {
    vi.useFakeTimers()
    try {
      const shiro = store()
      shiro.setLive({ scene: 's1', kind: 'insert', full: true, text: FIRST })
      vi.advanceTimersByTime(5_000)
      shiro.setLive({ scene: 's2', kind: 'insert', full: true, text: REVISED })
      vi.advanceTimersByTime(40)
      expect(shiro.writing?.scene).toBe('s2')
      expect(shiro.writing!.text.length).toBeLessThan(FIRST.length)
    } finally {
      vi.useRealTimers()
    }
  })
})
