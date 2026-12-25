import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import SetupMargin from '../src/components/start/SetupMargin.vue'
import { createShiroI18n } from '../src/i18n'
import { useSetupCommentsStore } from '../src/stores/setupComments'

// With AI's comments margin lays its cards out when something moves them (a resize, a scroll, the
// sheet's content changing, a comment added), not on every frame for the life of the sheet.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function open() {
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  const app = createApp({}).use(pinia).provide(BackendKey, backend)
  const comments = app.runWithContext(() => useSetupCommentsStore(pinia))
  comments.answer = async () => null
  const root = document.createElement('div')
  root.innerHTML = '<p data-comment-at="q:a">An answer</p>'
  document.body.append(root)
  const frames = vi.spyOn(window, 'requestAnimationFrame')
  const w = mount(SetupMargin, {
    props: { root, about: () => '' },
    attachTo: root,
    global: { plugins: [pinia, createShiroI18n('en')], provide: { [BackendKey]: backend } },
  })
  return { w, root, comments, frames }
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('SetupMargin', () => {
  it('asks for no frame while there is no comment', async () => {
    const { frames } = open()
    await wait(120)
    // The one layout on opening, then none.
    expect(frames.mock.calls.length).toBeLessThanOrEqual(1)
  })

  it('with a comment, lays out on a scroll or a change and is still between them', async () => {
    const { root, comments, frames } = open()
    await wait(40)
    comments.start({ kind: 'question', q: 'a' })
    await flushPromises()
    await wait(60)
    expect(root.querySelector('[data-comment-at="q:a"]')!.hasAttribute('data-commented')).toBe(true)
    frames.mockClear()
    await wait(120)
    expect(frames.mock.calls.length).toBeLessThanOrEqual(1)
    frames.mockClear()
    root.dispatchEvent(new Event('scroll'))
    root.dispatchEvent(new Event('scroll'))
    expect(frames).toHaveBeenCalledTimes(1)
    await wait(40)
    frames.mockClear()
    root.querySelector('p')!.append(' and more')
    await flushPromises()
    await wait(10)
    expect(frames).toHaveBeenCalled()
  })

  it('clears the marks once the last comment goes, and stops', async () => {
    const { root, comments, frames } = open()
    comments.start({ kind: 'question', q: 'a' })
    await flushPromises()
    await wait(60)
    comments.draft = null
    await flushPromises()
    await wait(60)
    expect(root.querySelector('[data-comment-at="q:a"]')!.hasAttribute('data-commented')).toBe(
      false,
    )
    frames.mockClear()
    root.dispatchEvent(new Event('scroll'))
    await wait(60)
    expect(frames).not.toHaveBeenCalled()
  })
})
