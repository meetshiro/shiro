import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import NoticeStack from '../src/components/shell/NoticeStack.vue'
import { createShiroI18n } from '../src/i18n'
import { useNoticesStore } from '../src/stores/notices'

// The cards keep a fixed place in the window's corners (--corner-*, base.css), whatever holds the
// bottom right (the chat's composer, the Ask Shiro seal). A folded tip's ribbon stands in the
// window's very bottom right corner, its foot on the bottom edge (the stylesheet's place). Nothing
// is read from the page for either: a tip folded all day once meant a layout read sixty times a
// second, all day.

let frames = 0
let wrapper: VueWrapper | null = null

beforeEach(() => {
  frames = 0
  vi.stubGlobal('requestAnimationFrame', () => ++frames)
  setActivePinia(createPinia())
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.unstubAllGlobals()
})

function stack() {
  wrapper = mount(NoticeStack, {
    global: {
      plugins: [createShiroI18n('en')],
      provide: { [BackendKey as symbol]: new MemoryBackend({}) as unknown as Backend },
    },
    attachTo: document.body,
  })
  return wrapper
}
const tips = () => document.querySelector<HTMLElement>('[data-testid="tips"]')!
const ribbon = () => document.querySelector<HTMLElement>('[data-testid="tip-ribbon"]')
/** A tip, folded into its ribbon. */
async function fold() {
  const notices = useNoticesStore()
  const id = notices.say({
    text: 'The drawer follows your section',
    look: 'tip',
    sticky: true,
    tip: {
      scene: 'night',
      place: 'Write',
      body: [],
      off: { label: 'No more tips', run: () => {} },
    },
  } as never)
  // Folded before it is drawn: the card itself is TipCard's to test.
  notices.fold(id)
  await nextTick()
  return notices
}

describe('the corner cards', () => {
  it('keep a fixed place, whatever holds the corner', async () => {
    stack()
    useNoticesStore().say({ text: 'Saved.', key: 'a', sticky: true })
    await nextTick()
    // No place read from the page: the stylesheet's corner holds both stacks.
    expect(tips().getAttribute('style')).toBeNull()
    expect(document.querySelector('[data-testid="notices"]')!.getAttribute('style')).toBeNull()
    expect(frames).toBe(0)
  })

  it('says a mode change in the bottom right corner, a tip held back until it goes', async () => {
    stack()
    const notices = await fold()
    expect(ribbon()).not.toBeNull()
    const id = notices.say({ text: 'Suggesting.', key: 'write-way', corner: 'bottom' })
    await nextTick()
    const low = document.querySelector('[data-testid="notices-low"]')!
    expect(low.textContent).toContain('Suggesting.')
    expect(low.classList.contains('low')).toBe(true)
    expect(document.querySelector('[data-testid="notices"]')!.textContent).not.toContain(
      'Suggesting.',
    )
    expect(ribbon()).toBeNull()
    notices.dismiss(id)
    await nextTick()
    expect(ribbon()).not.toBeNull()
  })
})

describe('the folded tip’s ribbon', () => {
  it('stands in the window’s corner, out of the stack, without reading the page', async () => {
    stack()
    await fold()
    window.dispatchEvent(new Event('resize'))
    document.dispatchEvent(new Event('transitionend'))
    await nextTick()
    expect(ribbon()).not.toBeNull()
    expect(ribbon()!.getAttribute('style')).toBeNull()
    expect(tips().contains(ribbon())).toBe(false)
    expect(frames).toBe(0)
  })
})
