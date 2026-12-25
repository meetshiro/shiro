// @vitest-environment happy-dom
import { Y } from '@shiro/core'
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addArrivals,
  ARRIVAL_FADE_MS,
  ARRIVAL_HOLD_MS,
  Arrivals,
  arrivalsOf,
  peerRuns,
  settlePeerRuns,
  undoPeerRun,
} from '../src/arrivals'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { LiveBinding } from '../src/live'

const made: Editor[] = []
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
  vi.useRealTimers()
})
const PATH = 'Manuscript/01 Arrival.md'

function editor(markdown: string) {
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
    extensions: [Arrivals],
  })
  made.push(e)
  return e
}

describe('arrivals', () => {
  it('tells where text from another device landed, and which client wrote it', () => {
    const file = 'The lamp was lit.\n\nRain fell.\n'
    const docs = [new Y.Doc(), new Y.Doc()] as const
    docs[0].on('update', (u: Uint8Array) => Y.applyUpdate(docs[1], u, 'relay'))
    docs[0].getMap<Y.Text>('files').set(PATH, new Y.Text(file))
    const mine = docs[1].getMap<Y.Text>('files').get(PATH)!
    const e = editor(file)
    const got: { ranges: { from: number; to: number }[]; client: number }[] = []
    new LiveBinding(
      e,
      { text: mine, doc: docs[1], can: () => 'edit' },
      { onArrived: (ranges, client) => got.push({ ranges, client }) },
    )
    const theirs = docs[0].getMap<Y.Text>('files').get(PATH)!
    theirs.insert(file.indexOf('fell'), 'softly ')
    expect(got).toHaveLength(1)
    expect(got[0]!.client).toBe(docs[0].clientID)
    const r = got[0]!.ranges[0]!
    expect(e.state.doc.textBetween(r.from, r.to)).toBe('softly ')
    // A deletion alone brings nothing to tint.
    theirs.delete(0, 4)
    expect(got).toHaveLength(1)
  })

  it('tints the words for a few seconds, fades them, then lets go; never saved', () => {
    vi.useFakeTimers()
    const e = editor('The lamp was lit.\n')
    addArrivals(e.view, [{ from: 5, to: 9, color: 'var(--peer-2)' }])
    const el = () => e.view.dom.querySelector<HTMLElement>('.peer-arrived')
    expect(el()?.textContent).toBe('lamp')
    expect(el()?.getAttribute('style')).toContain('--peer: var(--peer-2)')
    expect(el()?.classList.contains('fading')).toBe(false)
    // Text typed before it carries it along.
    e.view.dispatch(e.state.tr.insertText('So. ', 1))
    expect(el()?.textContent).toBe('lamp')
    vi.advanceTimersByTime(ARRIVAL_HOLD_MS + 250)
    expect(el()?.classList.contains('fading')).toBe(true)
    vi.advanceTimersByTime(ARRIVAL_FADE_MS)
    expect(el()).toBeNull()
    expect(arrivalsOf(e.state)).toEqual([])
    expect(editorMarkdown(e)).toBe('So. The lamp was lit.\n')
  })

  it('keeps a co-author’s touching words as one change, undoable until the writer types', () => {
    vi.useFakeTimers()
    const e = editor('The lamp was lit.\n')
    const end = e.state.doc.content.size - 1
    e.view.dispatch(e.state.tr.insertText(' Gulls', end))
    addArrivals(e.view, [{ from: end, to: end + 6, color: 'var(--peer-2)', who: 'u2' }])
    e.view.dispatch(e.state.tr.insertText(' turned.', end + 6))
    addArrivals(e.view, [{ from: end + 6, to: end + 14, color: 'var(--peer-2)', who: 'u2' }])
    const runs = peerRuns(e.state)
    expect(runs).toHaveLength(1)
    expect(e.state.doc.textBetween(runs[0]!.from, runs[0]!.to)).toBe(' Gulls turned.')
    // Long after the tint has gone, it is still there to point at.
    vi.advanceTimersByTime(ARRIVAL_HOLD_MS + ARRIVAL_FADE_MS + 500)
    expect(e.view.dom.querySelector('.peer-run')?.textContent).toBe(' Gulls turned.')
    expect(undoPeerRun(e.view, runs[0]!.id)).toBe(true)
    expect(editorMarkdown(e)).toBe('The lamp was lit.\n')
    expect(peerRuns(e.state)).toEqual([])
    // The writer typing ends them.
    e.view.dispatch(e.state.tr.insertText(' Again', end))
    addArrivals(e.view, [{ from: end, to: end + 6, color: 'var(--peer-2)', who: 'u2' }])
    expect(peerRuns(e.state)).toHaveLength(1)
    settlePeerRuns(e.view)
    expect(peerRuns(e.state)).toEqual([])
  })
})
