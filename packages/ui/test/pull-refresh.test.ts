// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { usePullRefresh } from '../src/composables/usePullRefresh'

function touch(el: Element, type: string, x: number, y: number) {
  const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: unknown }
  Object.defineProperty(e, 'touches', {
    value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }],
  })
  el.dispatchEvent(e)
}

function page(run: () => Promise<unknown>) {
  let api: ReturnType<typeof usePullRefresh> | null = null
  const w = mount(
    defineComponent(() => {
      const el = ref<HTMLElement | null>(null)
      api = usePullRefresh(el, run)
      return () => h('div', { ref: el }, 'Home')
    }),
    { attachTo: document.body },
  )
  return { el: w.element, api: api! }
}

describe('pull to refresh', () => {
  it('refreshes once the pull goes far enough, and not for a short one', async () => {
    const run = vi.fn(async () => {})
    const { el, api } = page(run)
    touch(el, 'touchstart', 100, 100)
    touch(el, 'touchmove', 100, 140)
    expect(api.pulled.value).toBeGreaterThan(0)
    touch(el, 'touchend', 0, 0)
    expect(run).not.toHaveBeenCalled()
    expect(api.pulled.value).toBe(0)

    touch(el, 'touchstart', 100, 100)
    touch(el, 'touchmove', 100, 260)
    touch(el, 'touchend', 0, 0)
    expect(run).toHaveBeenCalledTimes(1)
    expect(api.busy.value).toBe(true)
    await new Promise((r) => setTimeout(r, 600))
    expect(api.busy.value).toBe(false)
    expect(api.pulled.value).toBe(0)
  })

  it('leaves a sideways swipe or an upward scroll alone', () => {
    const run = vi.fn(async () => {})
    const { el, api } = page(run)
    touch(el, 'touchstart', 100, 100)
    touch(el, 'touchmove', 260, 130)
    touch(el, 'touchend', 0, 0)
    touch(el, 'touchstart', 100, 300)
    touch(el, 'touchmove', 100, 100)
    touch(el, 'touchend', 0, 0)
    expect(api.pulled.value).toBe(0)
    expect(run).not.toHaveBeenCalled()
  })
})
