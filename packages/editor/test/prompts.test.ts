// @vitest-environment happy-dom
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { docToMarkdown, markdownToDoc } from '../src/markdown'
import { promptParts, promptsLeft } from '../src/prompts'

const LETTER =
  'Ma petite Nolwenn,\n\n%%? Who is writing, and to whom?%%\n\n%%? How does she sign it?%%\n'

describe('prompts (docs/templates)', () => {
  it('reads `%%? question%%` paragraphs as prompts and writes them back', () => {
    const doc = markdownToDoc(LETTER)
    expect(doc.content!.map((n) => n.type)).toEqual(['paragraph', 'prompt', 'prompt'])
    expect(doc.content![1]!.attrs).toEqual({ text: 'Who is writing, and to whom?' })
    expect(docToMarkdown(doc)).toBe(LETTER)
    // A private note inside a sentence stays text.
    expect(markdownToDoc('She left %%? not this%% early.\n').content![0]!.type).toBe('paragraph')
  })

  it('becomes a paragraph as soon as the writer types in it', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: LETTER,
      lang: 'en',
    })
    expect(promptsLeft(e.state.doc)).toHaveLength(2)
    // The caret inside the first prompt.
    const pos = e.state.doc.child(0).nodeSize + 1
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
    e.view.dispatch(e.state.tr.insertText('Anne'))
    expect(promptsLeft(e.state.doc)).toEqual(['How does she sign it?'])
    expect(editorMarkdown(e)).toBe('Ma petite Nolwenn,\n\nAnne\n\n%%? How does she sign it?%%\n')
    e.destroy()
  })

  it('goes with Backspace, and new ones come in after the caret', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: LETTER,
      lang: 'en',
    })
    const last = e.state.doc.content.size - 1
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, last)))
    e.view.someProp('handleKeyDown', (f) =>
      f(e.view, new KeyboardEvent('keydown', { key: 'Backspace' })),
    )
    expect(promptsLeft(e.state.doc)).toEqual(['Who is writing, and to whom?'])
    e.commands.setTextSelection(2)
    e.commands.insertPrompts(['Where is she?', ' '])
    expect(promptsLeft(e.state.doc)).toEqual(['Where is she?', 'Who is writing, and to whom?'])
    expect(editorMarkdown(e)).toContain('Ma petite Nolwenn,\n\n%%? Where is she?%%\n\n')
    e.destroy()
  })
})

describe('promptParts', () => {
  it('splits a prompt that opens on a short name and a colon', () => {
    expect(promptParts('Must do: They agree to pretend.')).toEqual({
      'data-label': 'Must do',
      'data-rest': 'They agree to pretend.',
    })
    expect(promptParts('À faire : Ils font semblant.')).toEqual({
      'data-label': 'À faire',
      'data-rest': 'Ils font semblant.',
    })
  })
  it('leaves a plain question whole', () => {
    expect(promptParts('Who is writing, and to whom?')).toEqual({})
    expect(promptParts('What happens? Say it: in one line.')).toEqual({})
  })
})
