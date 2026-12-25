import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { useRelativeTime } from '../src/composables/useRelativeTime'
import { createShiroI18n, type Locale } from '../src/i18n'

function ago(locale: Locale) {
  let fn!: ReturnType<typeof useRelativeTime>
  const C = defineComponent({
    setup() {
      fn = useRelativeTime()
      return () => h('div')
    },
  })
  mount(C, { global: { plugins: [createShiroI18n(locale)] } })
  return fn
}

// Thursday 29 October 2026, 21:40 local time.
const now = new Date(2026, 9, 29, 21, 40)
const at = (...a: [number, number, number, number, number?]) => new Date(...a).toISOString()

describe('relative time', () => {
  it('says it the way a writer would', () => {
    const en = ago('en')
    expect(en(at(2026, 9, 29, 21, 40), now)).toBe('just now')
    expect(en(at(2026, 9, 29, 21, 20), now)).toBe('20 minutes ago')
    expect(en(at(2026, 9, 29, 18, 31), now)).toBe('this evening')
    expect(en(at(2026, 9, 29, 9, 5), now)).toBe('this morning')
    expect(en(at(2026, 9, 29, 1, 30), now)).toBe('last night')
    expect(en(at(2026, 9, 28, 15, 0), now)).toBe('yesterday afternoon')
    expect(en(at(2026, 9, 27, 10, 0), now)).toBe('on Tuesday')
    expect(en(at(2026, 2, 12, 10, 0), now)).toBe('on March 12')
    expect(en(at(2025, 2, 12, 10, 0), now)).toBe('in March 2025')
    expect(en('not a date', now)).toBe('')
  })

  it('reads naturally in French', () => {
    const fr = ago('fr')
    expect(fr(at(2026, 9, 29, 21, 39), now)).toBe('il y a 1 minute')
    expect(fr(at(2026, 9, 29, 18, 31), now)).toBe('ce soir')
    expect(fr(at(2026, 9, 28, 20, 0), now)).toBe('hier soir')
    expect(fr(at(2026, 9, 27, 10, 0), now)).toBe('mardi')
    expect(fr(at(2026, 2, 12, 10, 0), now)).toBe('le 12 mars')
    expect(fr(at(2025, 2, 12, 10, 0), now)).toBe('en mars 2025')
  })
})
