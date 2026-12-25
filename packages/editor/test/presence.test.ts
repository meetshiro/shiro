// @vitest-environment happy-dom
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { createSceneEditor } from '../src/editor'
import { blockSpot, PeerMarks, setPeerMarks } from '../src/presence'
import { sceneRange } from '../src/scenes'

const ONE = 'The train was late.\n\nRain on the platform.\n\nShe waited.\n'
const SCENES = [
  { id: 'a', title: 'Arrival', markdown: 'The train was late.\n\nRain.\n' },
  { id: 'b', title: 'The inn', markdown: 'A fire.\n\nA bed.\n\nA key.\n' },
]

const one = () =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown: ONE,
    lang: 'en',
    extensions: [PeerMarks],
  })
const many = () =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown: '',
    scenes: SCENES,
    lang: 'en',
    extensions: [PeerMarks],
  })
const bars = (dom: HTMLElement) =>
  [...dom.querySelectorAll<HTMLElement>('.peer-here')].map((el) => [
    el.textContent,
    el.dataset.peer,
    el.classList.contains('peer-typing'),
  ])

describe('presence', () => {
  it('knows which paragraph the caret is in, and in which scene', () => {
    const e = one()
    let pos = 0
    e.state.doc.forEach((n, p, i) => i === 1 && (pos = p + 2))
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
    expect(blockSpot(e.state)).toEqual({ scene: null, block: 1 })
    e.destroy()

    const c = many()
    const b = sceneRange(c.state, 'b')!
    let at = b.from
    c.state.doc.child(1).forEach((n, p, i) => i === 2 && (at = b.from + p + 1))
    c.view.dispatch(c.state.tr.setSelection(TextSelection.create(c.state.doc, at)))
    expect(blockSpot(c.state)).toEqual({ scene: 'b', block: 2 })
    c.destroy()
  })

  it('draws a bar beside the paragraph each writer is in, without an undo step', () => {
    const e = one()
    setPeerMarks(e.view, [
      { block: 1, color: 'var(--peer-1)', name: 'Ines Marlowe' },
      { block: 1, color: 'var(--peer-2)', name: 'Marc Duval', typing: true },
      // A device a paragraph ahead lands on the last one.
      { block: 7, color: 'var(--peer-3)', name: 'Léa' },
    ])
    expect(bars(e.view.dom)).toEqual([
      ['Rain on the platform.', 'Ines Marlowe, Marc Duval', true],
      ['She waited.', 'Léa', false],
    ])
    expect(
      e.view.dom.querySelector<HTMLElement>('.peer-here')!.style.getPropertyValue('--peer'),
    ).toBe('var(--peer-1)')
    expect(e.can().undo()).toBe(false)

    // Typing keeps each bar on its paragraph; new marks replace the old ones.
    e.commands.insertContentAt(1, 'Late. ')
    expect(bars(e.view.dom).map((b) => b[0])).toEqual(['Rain on the platform.', 'She waited.'])
    setPeerMarks(e.view, [])
    expect(bars(e.view.dom)).toEqual([])
    e.destroy()
  })

  it('finds a paragraph within its scene in the continuous view', () => {
    const c = many()
    setPeerMarks(c.view, [
      { scene: 'b', block: 1, color: 'var(--peer-1)', name: 'Ines' },
      { scene: 'gone', block: 0, color: 'var(--peer-2)', name: 'Marc' },
    ])
    expect(bars(c.view.dom)).toEqual([['A bed.', 'Ines', false]])
    c.destroy()
  })
})
