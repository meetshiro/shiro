import { createSceneEditor, ShiroWrites as ShiroWritesExtension } from '@shiro/editor'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { markRaw, nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import ShiroWrites from '../src/components/write/ShiroWrites.vue'
import { createShiroI18n } from '../src/i18n'
import { useShiroStore } from '../src/stores/shiro'

// The page under Shiro's words as they come (docs/start-with-ai, "The writing step"): it follows
// them, unless the writer moved it themselves.

/** An editor in a page that scrolls, and the words on their way followed in it. */
function page() {
  const sc = document.createElement('div')
  sc.style.overflowY = 'auto'
  const el = document.createElement('div')
  sc.append(el)
  document.body.append(sc)
  const editor = createSceneEditor({
    element: el,
    markdown: '',
    scenes: [{ id: 's1', title: 'Dawn', markdown: '\n' }],
    lang: 'en',
    extensions: [ShiroWritesExtension.configure({ onStop: () => {} })],
  })
  const pinia = createPinia()
  const w = mount(ShiroWrites, {
    props: { editor: markRaw(editor), scene: null, continuous: true, off: false },
    global: {
      plugins: [pinia, createShiroI18n('en')],
      provide: { [BackendKey as symbol]: new MemoryBackend({}) },
    },
  })
  const shiro = useShiroStore(pinia)
  const went = vi.fn()
  Element.prototype.scrollIntoView = went
  /** More words on their way. */
  const write = async (text: string, quiet = false) => {
    shiro.writing = { scene: 's1', kind: 'insert', full: true, text, ...(quiet ? { quiet } : {}) }
    await nextTick()
    await nextTick()
  }
  const done = () => {
    w.unmount()
    editor.destroy()
    sc.remove()
  }
  return { sc, shiro, write, went, done }
}

describe('the page under Shiro’s words', () => {
  it('stops following once the writer drags the page with a pointer held', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { sc, write, went, done } = page()
      await write('Rain.')
      expect(went).toHaveBeenCalledTimes(1)
      // The scrollbar dragged: a pointer down, the page scrolls, the pointer up.
      sc.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      sc.dispatchEvent(new Event('scroll'))
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
      vi.setSystemTime(Date.now() + 1000)
      await write('Rain. More rain.')
      expect(went).toHaveBeenCalledTimes(1)
      done()
    } finally {
      vi.useRealTimers()
    }
  })

  it('takes a click in the text for no move of the page', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { sc, write, went, done } = page()
      await write('Rain.')
      sc.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
      vi.setSystemTime(Date.now() + 1000)
      await write('Rain. More rain.')
      expect(went).toHaveBeenCalledTimes(2)
      done()
    } finally {
      vi.useRealTimers()
    }
  })

  it('follows a new edit from the chat again, after the writer moved away from the last', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { sc, shiro, write, went, done } = page()
      await write('Rain.')
      sc.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
      shiro.writing = null
      await nextTick()
      vi.setSystemTime(Date.now() + 1000)
      await write('Sun.')
      expect(went).toHaveBeenCalledTimes(2)
      done()
    } finally {
      vi.useRealTimers()
    }
  })

  it('jumps to the words, without gliding, when the writer asked for less motion', async () => {
    const was = globalThis.matchMedia
    globalThis.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as never
    try {
      const { write, went, done } = page()
      await write('Rain.')
      expect(went).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' })
      done()
    } finally {
      globalThis.matchMedia = was
    }
  })
})
