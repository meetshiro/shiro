import {
  AGENT_MARK_MS,
  createSceneEditor,
  sceneRange,
  shiroChanges,
  ShiroWrites as ShiroWritesExtension,
} from '@shiro/editor'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { markRaw, nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import ShiroWrites from '../src/components/write/ShiroWrites.vue'
import { createShiroI18n } from '../src/i18n'
import { useShiroStore } from '../src/stores/shiro'

// An outside agent's words keep their wash a few seconds after they land in the open text, then
// it fades, whether they were on screen or not (docs: thread "Show Claude's live edits in Shiro").
// The wash must go on its own: it waited to be seen before, and stayed until the writer typed
// whenever the check of what was on screen missed.

const box = (top: number, bottom: number) =>
  ({ left: 0, right: 800, top, bottom, width: 800, height: bottom - top, x: 0, y: top }) as DOMRect

/** A scene open in a page 600 px tall, where an agent's edit lands. */
function page(at: { top: number }) {
  const sc = document.createElement('div')
  sc.style.overflowY = 'auto'
  sc.getBoundingClientRect = () => box(0, 600)
  const el = document.createElement('div')
  sc.append(el)
  document.body.append(sc)
  const editor = createSceneEditor({
    element: el,
    markdown: '',
    scenes: [{ id: 's1', title: 'Dawn', markdown: 'The tide went out.\n' }],
    lang: 'en',
    extensions: [ShiroWritesExtension.configure({ onStop: () => {} })],
  })
  // Where the words are drawn: the test's layout has no boxes of its own.
  editor.view.coordsAtPos = () => ({ left: 40, right: 400, top: at.top, bottom: at.top + 24 })
  const pinia = createPinia()
  const w = mount(ShiroWrites, {
    props: { editor: markRaw(editor), scene: null, continuous: true, off: false },
    global: {
      plugins: [pinia, createShiroI18n('en')],
      provide: { [BackendKey as symbol]: new MemoryBackend({}) },
    },
  })
  const shiro = useShiroStore(pinia)
  /** The agent's edit is recorded as landed: its mark is asked for. */
  const land = async (text: string) => {
    shiro.landed = [
      ...shiro.landed,
      { scene: 's1', old: '', new: text, at: Date.now(), by: 'Claude' },
    ]
    await nextTick()
  }
  /** Its words reach the open text (the file read again, or the change from Shiro Cloud). */
  const arrive = (text: string) => {
    const r = sceneRange(editor.state, 's1')!
    editor.view.dispatch(editor.state.tr.insertText(` ${text}`, r.to - 2))
  }
  const marks = () => shiroChanges(editor.state).filter((c) => c.by === 'Claude')
  const done = () => {
    w.unmount()
    editor.destroy()
    sc.remove()
  }
  return { land, arrive, marks, done }
}

afterEach(() => {
  vi.useRealTimers()
})

const TIMERS = { toFake: ['setTimeout', 'clearTimeout', 'performance'] as const }

describe('an agent’s words, washed a few seconds', () => {
  it('fade on their own when they were in the text before their mark', async () => {
    vi.useFakeTimers({ toFake: [...TIMERS.toFake] })
    const { land, arrive, marks, done } = page({ top: 200 })
    arrive('Rain came.')
    await land('Rain came.')
    expect(marks()).toHaveLength(1)
    expect(marks()[0]!.seenAt).toBeUndefined()
    vi.advanceTimersByTime(AGENT_MARK_MS - 500)
    expect(marks()[0]!.seenAt).toBeUndefined()
    vi.advanceTimersByTime(1000)
    expect(marks()[0]!.seenAt).toBeDefined()
    done()
  })

  it('fade on their own when they reach the text after their mark was asked for', async () => {
    vi.useFakeTimers({ toFake: [...TIMERS.toFake] })
    const { land, arrive, marks, done } = page({ top: 200 })
    await land('Rain came.')
    vi.advanceTimersByTime(900)
    expect(marks()).toHaveLength(0)
    arrive('Rain came.')
    expect(marks()).toHaveLength(1)
    expect(marks()[0]!.seenAt).toBeUndefined()
    // Counted from when the words are in the text, not from when the mark was asked for.
    vi.advanceTimersByTime(AGENT_MARK_MS - 500)
    expect(marks()[0]!.seenAt).toBeUndefined()
    vi.advanceTimersByTime(1000)
    expect(marks()[0]!.seenAt).toBeDefined()
    done()
  })

  it('fade as soon when they are far off screen, or the window is hidden', async () => {
    vi.useFakeTimers({ toFake: [...TIMERS.toFake] })
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    const { land, arrive, marks, done } = page({ top: 4000 })
    arrive('Rain came.')
    await land('Rain came.')
    vi.advanceTimersByTime(AGENT_MARK_MS + 500)
    expect(marks()[0]!.seenAt).toBeDefined()
    // Still there to hover (what they replaced, Undo) until the writer types.
    expect(marks()).toHaveLength(1)
    hidden.mockRestore()
    done()
  })
})

describe('an agent’s words, kept hoverable (findings B2-2)', () => {
  it('are marked again when their scene opens again, and stay while the writer types elsewhere', async () => {
    const sc = document.createElement('div')
    const el = document.createElement('div')
    sc.append(el)
    document.body.append(sc)
    const editor = createSceneEditor({
      element: el,
      markdown: 'The tide went out.\n\nRain came.\n\nThe gulls left.\n',
      lang: 'en',
      extensions: [ShiroWritesExtension.configure({ onStop: () => {} })],
    })
    editor.view.coordsAtPos = () => ({ left: 40, right: 400, top: 200, bottom: 224 })
    const pinia = createPinia()
    const w = mount(ShiroWrites, {
      props: { editor: markRaw(editor), scene: 's1', continuous: false, off: false },
      global: {
        plugins: [pinia, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: new MemoryBackend({}) },
      },
    })
    await nextTick()
    const shiro = useShiroStore(pinia)
    const at = Date.now()
    shiro.landed = [
      { scene: 's1', old: '', new: 'Rain came.', at, by: 'Claude', group: 'g' },
      { scene: 's1', old: '', new: 'The gulls left.', at, by: 'Claude', group: 'g' },
    ]
    await nextTick()
    const marks = () => shiroChanges(editor.state).filter((c) => c.by === 'Claude')
    expect(marks()).toHaveLength(2)
    expect(marks()[0]!.seenAt).toBeUndefined()
    // The writer types in the first paragraph: the agent's marks stay.
    const keyAt = el.parentElement ?? el
    keyAt.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    editor.view.dispatch(editor.state.tr.insertText('Low ', 1))
    expect(marks()).toHaveLength(2)
    // Another scene, then this one again: marked again where they are, with no wash this time.
    await w.setProps({ scene: 's2' })
    await nextTick()
    expect(marks()).toHaveLength(0)
    await w.setProps({ scene: 's1' })
    await nextTick()
    await nextTick()
    expect(marks()).toHaveLength(2)
    expect(marks().every((c) => c.seenAt !== undefined)).toBe(true)
    w.unmount()
    editor.destroy()
    sc.remove()
  })
})
