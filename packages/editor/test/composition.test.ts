// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { afterComposition } from '../src/composition'
import { PeerCursors, peerCursorsKey, setPeerCursors } from '../src/cursors'
import { createSceneEditor } from '../src/editor'

const make = () =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown: 'The train was late.\n\nRain on the platform.\n',
    lang: 'en',
    extensions: [PeerCursors],
  })
// What the editor says of the input method, set here as its composition handlers would.
const composing = (e: ReturnType<typeof make>, on: boolean) => {
  Object.defineProperty(e.view, 'composing', { get: () => on, configurable: true })
}
const ada = (pos: number, at = 1) => ({
  user: 'u2',
  name: 'Ada',
  color: 'var(--peer-2)',
  anchor: pos,
  head: pos,
  at,
})
const shown = (e: ReturnType<typeof make>) =>
  (peerCursorsKey.getState(e.state)?.cursors ?? []).map((c) => c.head)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('changes held while an input method composes', () => {
  it('runs at once when nothing is being composed', () => {
    const e = make()
    const run = vi.fn()
    afterComposition(e.view, 'k', run)
    expect(run).toHaveBeenCalledTimes(1)
    e.destroy()
  })

  it('runs the last one asked for, once the composition is over', () => {
    const e = make()
    const seen: number[] = []
    composing(e, true)
    afterComposition(e.view, 'k', () => seen.push(1))
    afterComposition(e.view, 'k', () => seen.push(2))
    afterComposition(e.view, 'other', () => seen.push(9))
    expect(seen).toEqual([])
    composing(e, false)
    e.view.dom.dispatchEvent(new Event('compositionend'))
    vi.advanceTimersByTime(1)
    expect(seen).toEqual([2, 9])
    // Nothing is left to run a second time.
    vi.advanceTimersByTime(1000)
    expect(seen).toEqual([2, 9])
    e.destroy()
  })

  it('goes on waiting when the next composition has already begun', () => {
    const e = make()
    const run = vi.fn()
    composing(e, true)
    afterComposition(e.view, 'k', run)
    // Japanese and Pinyin input: one word settled, the next one begun in the same moment.
    e.view.dom.dispatchEvent(new Event('compositionend'))
    composing(e, true)
    vi.advanceTimersByTime(600)
    expect(run).not.toHaveBeenCalled()
    composing(e, false)
    e.view.dom.dispatchEvent(new Event('compositionend'))
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledTimes(1)
    e.destroy()
  })

  it('runs when a composition ends without a word of it', () => {
    const e = make()
    const run = vi.fn()
    composing(e, true)
    afterComposition(e.view, 'k', run)
    composing(e, false)
    vi.advanceTimersByTime(300)
    expect(run).toHaveBeenCalledTimes(1)
    e.destroy()
  })

  it('a change asked for after the composition replaces the one that waited', () => {
    const e = make()
    const seen: number[] = []
    composing(e, true)
    afterComposition(e.view, 'k', () => seen.push(1))
    composing(e, false)
    afterComposition(e.view, 'k', () => seen.push(2))
    vi.advanceTimersByTime(600)
    expect(seen).toEqual([2])
    e.destroy()
  })

  it('runs nothing in an editor that is gone', () => {
    const e = make()
    const run = vi.fn()
    composing(e, true)
    afterComposition(e.view, 'k', run)
    e.destroy()
    vi.advanceTimersByTime(600)
    expect(run).not.toHaveBeenCalled()
  })
})

describe("a co-author's cursor while the writer composes", () => {
  it('is drawn once the composition is over, where it then is', () => {
    const e = make()
    setPeerCursors(e.view, [ada(3)])
    expect(shown(e)).toEqual([3])
    composing(e, true)
    setPeerCursors(e.view, [ada(5, 2)])
    setPeerCursors(e.view, [ada(8, 3)])
    // Nothing is drawn under the composition.
    expect(shown(e)).toEqual([3])
    composing(e, false)
    e.view.dom.dispatchEvent(new Event('compositionend'))
    vi.advanceTimersByTime(1)
    expect(shown(e)).toEqual([8])
    e.destroy()
  })
})
