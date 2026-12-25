// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { readRuns } from '../src/authorship'
import { createSceneEditor, replaceSectionMarkdown } from '../src/editor'
import { sceneRange, sectionMarkdown } from '../src/scenes'

const SCENES = [
  { id: 'a', title: 'Arrival', markdown: 'The train was late.\n' },
  { id: 'b', title: 'The inn', markdown: 'Rain.\n\nI do. I want more.\n\nHer other hand.\n' },
]
const NEXT =
  'Rain.\n\nI do. I want more. “Tongue out,” she says.\n\nIt takes me a second.\n\nHer other hand.\n'

function open(readOnly: (id: string) => boolean = () => false) {
  const blocked: string[] = []
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown: '',
    scenes: SCENES,
    lang: 'en',
    sections: { readOnly, onReadOnly: (id: string) => blocked.push(id) },
  })
  return { e, blocked }
}
const md = (e: ReturnType<typeof open>['e'], id: string) => {
  let out = ''
  e.state.doc.forEach((n) => {
    if (n.attrs.id === id) out = sectionMarkdown(n)
  })
  return out
}

describe('a scene put in place in the continuous view', () => {
  it('takes its new text', () => {
    const { e } = open()
    expect(replaceSectionMarkdown(e, 'b', NEXT, { history: true })).toBe(true)
    expect(md(e, 'b')).toBe(NEXT)
    e.destroy()
  })

  it('takes its new text when the writer typed in a scene before it', () => {
    const { e } = open()
    const a = sceneRange(e.state, 'a')!
    e.view.dispatch(e.state.tr.insertText(' Very', a.from + 10))
    expect(readRuns(e.state).runs.length).toBeGreaterThan(0)
    expect(replaceSectionMarkdown(e, 'b', NEXT, { history: true })).toBe(true)
    expect(md(e, 'b')).toBe(NEXT)
    expect(md(e, 'a')).toContain('Very')
    expect(readRuns(e.state).runs.length).toBeGreaterThan(0)
    e.destroy()
  })

  it('takes its new text when a scene the writer typed in before it is read-only now', () => {
    let lock = false
    const { e, blocked } = open((id) => lock && id === 'a')
    const a = sceneRange(e.state, 'a')!
    e.view.dispatch(e.state.tr.insertText(' Very', a.from + 10))
    lock = true
    replaceSectionMarkdown(e, 'b', NEXT, { history: true })
    expect(blocked).toEqual([])
    expect(md(e, 'b')).toBe(NEXT)
    e.destroy()
  })
})
