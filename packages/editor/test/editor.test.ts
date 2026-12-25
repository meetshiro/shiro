// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { CurrentBlock } from '../src/extensions'
import { NBSP, NNBSP } from '../src/typography'

function type(editor: ReturnType<typeof createSceneEditor>, text: string) {
  for (const ch of text) {
    const { from, to } = editor.state.selection
    const handled = editor.view.someProp('handleTextInput', (f) =>
      f(editor.view, from, to, ch, () => editor.state.tr.insertText(ch, from, to)),
    )
    if (!handled) editor.view.dispatch(editor.state.tr.insertText(ch, from, to))
  }
}

describe('scene editor', () => {
  it('loads Markdown and writes it back', () => {
    const e = createSceneEditor({ markdown: 'Mara *ran*.\n\n***\n\nThen rain.\n', lang: 'en' })
    expect(editorMarkdown(e)).toBe('Mara *ran*.\n\n***\n\nThen rain.\n')
    e.destroy()
  })

  it('applies French typography while typing', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'fr',
    })
    e.commands.focus('end')
    type(e, '- Vraiment? Il dit "oui"')
    expect(e.state.doc.textContent).toBe(`—${NBSP}Vraiment${NNBSP}? Il dit «${NBSP}oui${NBSP}»`)
    expect(e.state.doc.firstChild?.type.name).toBe('paragraph')
    e.destroy()
  })

  it('applies English quotes while typing', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
    })
    e.commands.focus('end')
    type(e, `"It's late..."`)
    expect(e.state.doc.textContent).toBe('“It’s late…”')
    e.destroy()
  })

  it('types plain characters when typography is off', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
      typography: false,
    })
    e.commands.focus('end')
    type(e, `"It's late..." -- yes`)
    expect(e.state.doc.textContent).toBe(`"It's late..." -- yes`)
    e.destroy()
  })

  it('marks only the paragraph holding the cursor as current', () => {
    const el = document.createElement('div')
    const e = createSceneEditor({
      element: el,
      markdown: 'First.\n\nSecond.\n',
      lang: 'en',
      extensions: [CurrentBlock],
    })
    e.commands.focus('end')
    const current = el.querySelectorAll('.is-current')
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent).toBe('Second.')
    e.commands.setTextSelection(2)
    expect(el.querySelector('.is-current')?.textContent).toBe('First.')
    e.destroy()
  })
})
