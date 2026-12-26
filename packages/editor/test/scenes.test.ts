// @vitest-environment happy-dom
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { createSceneEditor } from '../src/editor'
import { caretIntoText, crossesScenes, sceneAt, sceneRange, sectionMarkdown } from '../src/scenes'

const SCENES = [
  { id: 'a', title: 'Arrival', markdown: 'The train was late.\n' },
  { id: 'b', title: 'The inn', markdown: 'Rain.[^1]\n\n[^1]: It always rained.\n' },
]

function open(blocked: () => void = () => {}) {
  return createSceneEditor({
    element: document.createElement('div'),
    markdown: '',
    scenes: SCENES,
    lang: 'en',
    sections: { onBlocked: blocked },
  })
}

describe('continuous view', () => {
  it('holds each scene in its own section and writes each one back', () => {
    const e = open()
    const md: Record<string, string> = {}
    e.state.doc.forEach((n) => (md[n.attrs.id] = sectionMarkdown(n)))
    expect(md).toEqual({ a: SCENES[0]!.markdown, b: SCENES[1]!.markdown })
    expect(e.view.dom.querySelectorAll('.scene-head button')).toHaveLength(0)
    const titles = [...e.view.dom.querySelectorAll<HTMLInputElement>('.scene-heading')]
    expect(titles.map((x) => x.value)).toEqual(['Arrival', 'The inn'])
    e.destroy()
  })

  it('renames a scene from its header', () => {
    const renamed: [string, string][] = []
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      scenes: SCENES,
      lang: 'en',
      sections: {
        onRename: (id, title) => renamed.push([id, title]),
      },
    })
    const title = e.view.dom.querySelectorAll<HTMLInputElement>('.scene-heading')[1]!
    title.value = 'The old inn '
    title.dispatchEvent(new Event('blur'))
    expect(renamed).toEqual([['b', 'The old inn']])
    // Emptied, the title comes back as it was.
    title.value = ''
    title.dispatchEvent(new Event('blur'))
    expect(title.value).toBe('The old inn')
    expect(renamed).toHaveLength(1)
    e.destroy()
  })

  it('takes the keys into the text at once from a scene’s title', () => {
    const element = document.createElement('div')
    document.body.append(element)
    const e = createSceneEditor({ element, markdown: '', scenes: SCENES, lang: 'en', sections: {} })
    const title = e.view.dom.querySelectorAll<HTMLInputElement>('.scene-heading')[1]!
    title.focus()
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
    // No frame later: the next letter would still go into the title.
    expect(document.activeElement).toBe(e.view.dom)
    expect(e.state.selection.$from.parent.textContent).toContain('Rain.')
    e.destroy()
    element.remove()
  })

  it('brings a caret left beside a scene’s text back into it', () => {
    const element = document.createElement('div')
    document.body.append(element)
    const e = createSceneEditor({ element, markdown: '', scenes: SCENES, lang: 'en', sections: {} })
    e.view.dom.focus()
    const [a, b] = [...e.view.dom.querySelectorAll<HTMLElement>('.scene-section')]
    const at = () => document.getSelection()!.anchorNode
    const inB = sceneRange(e.state, 'b')!
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, inB.from + 3)))
    // In the scene the editor is in: its caret stays where it was.
    const kept = e.state.selection.head
    document.getSelection()!.collapse(b!, 0)
    caretIntoText(e.view)
    expect(b!.querySelector('.scene-text')!.contains(at())).toBe(true)
    expect(e.state.selection.head).toBe(kept)
    // In another scene: the start of that one's text.
    document.getSelection()!.collapse(a!, 0)
    caretIntoText(e.view)
    expect(a!.querySelector('.scene-text')!.contains(at())).toBe(true)
    expect(sceneAt(e.state)).toBe('a')
    e.destroy()
    element.remove()
  })

  it('knows which scene the caret is in', () => {
    const e = open()
    const b = sceneRange(e.state, 'b')!
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, b.from + 2)))
    expect(sceneAt(e.state)).toBe('b')
    e.destroy()
  })

  it('refuses edits that would merge two scenes', () => {
    let refused = 0
    const e = open(() => refused++)
    const a = sceneRange(e.state, 'a')!
    const b = sceneRange(e.state, 'b')!
    e.view.dispatch(
      e.state.tr.setSelection(TextSelection.create(e.state.doc, a.from + 4, b.from + 2)),
    )
    expect(crossesScenes(e.state)).toBe(true)
    const before = e.state.doc
    e.view.dispatch(e.state.tr.deleteSelection())
    expect(e.state.doc.eq(before)).toBe(true)
    expect(refused).toBe(1)
    // Within one scene, edits go through.
    e.view.dispatch(e.state.tr.insertText('Late. ', b.from + 1))
    expect(sectionMarkdown(e.state.doc.child(1))).toMatch(/^Late\. Rain/)
    e.destroy()
  })

  it('does not join a scene to the one before on Backspace', () => {
    const e = open()
    const b = sceneRange(e.state, 'b')!
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, b.from + 1)))
    e.commands.joinBackward()
    expect(e.state.doc.childCount).toBe(2)
    e.destroy()
  })
})

describe('read-only scenes in a continuous view', () => {
  it('refuses edits in a locked scene and takes them in the others', async () => {
    const { createSceneEditor, editorMarkdown: _md } = await import('../src/editor')
    void _md
    const refused: string[] = []
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
      scenes: [
        { id: 'a', title: 'A', markdown: 'Open text.' },
        { id: 'b', title: 'B', markdown: 'Locked text.' },
      ],
      sections: { readOnly: (id) => id === 'b', onReadOnly: (id) => refused.push(id) },
    })
    const firstText = 2
    e.view.dispatch(e.state.tr.insertText('X', firstText))
    expect(e.state.doc.child(0).textContent).toBe('XOpen text.')
    const second = e.state.doc.child(0).nodeSize + 2
    e.view.dispatch(e.state.tr.insertText('Y', second))
    expect(e.state.doc.child(1).textContent).toBe('Locked text.')
    expect(refused).toEqual(['b'])
    expect(e.view.dom.querySelector('.read-only')).not.toBeNull()
    e.destroy()
  })
})
