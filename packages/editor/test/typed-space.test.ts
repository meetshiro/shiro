// @vitest-environment happy-dom
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createSceneEditor as create,
  editorMarkdown,
  replaceMarkdown,
  replaceSectionMarkdown,
} from '../src/editor'

const made: Editor[] = []
const createSceneEditor: typeof create = (...args) => {
  const e = create(...args)
  made.push(e)
  return e
}
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

/** Types at the caret, as the keyboard does. */
const typeHere = (e: Editor, text: string) => {
  for (const ch of text) e.view.dispatch(e.state.tr.insertText(ch))
}

/** The position just after the first occurrence of `text`. */
function after(e: Editor, text: string): number {
  let at = -1
  e.state.doc.descendants((n, pos) => {
    if (at >= 0 || !n.isText) return at < 0
    const i = n.text!.indexOf(text)
    if (i >= 0) at = pos + i + text.length
    return false
  })
  if (at < 0) throw new Error(`No ${text}`)
  return at
}

const editor = (markdown: string) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
  })

describe('text put in place from the file, the caret after a space just typed', () => {
  it('keeps the space when another paragraph changed in the file', () => {
    const e = editor('One two three\n\nOther.\n')
    e.commands.setTextSelection(after(e, 'three'))
    typeHere(e, ' and ')
    // The file as it was saved (no space at the end of the line), with a change made elsewhere.
    replaceMarkdown(e, 'One two three and\n\nOther, changed.\n')
    expect(e.getText()).toBe('One two three and \n\nOther, changed.')
    typeHere(e, 'more')
    expect(editorMarkdown(e)).toBe('One two three and more\n\nOther, changed.\n')
  })

  it('keeps it when the same paragraph changed before the caret', () => {
    const e = editor('One two three\n\nOther.\n')
    e.commands.setTextSelection(after(e, 'three'))
    typeHere(e, ' and ')
    replaceMarkdown(e, 'One, two three and\n\nOther.\n')
    typeHere(e, 'more')
    expect(editorMarkdown(e)).toBe('One, two three and more\n\nOther.\n')
  })

  it('keeps it when paragraphs were added before and after', () => {
    const e = editor('First.\n\nOne two three\n\nOther.\n')
    e.commands.setTextSelection(after(e, 'three'))
    typeHere(e, ' and ')
    replaceMarkdown(e, 'A new start.\n\nFirst.\n\nOne two three and\n\nOther.\n')
    typeHere(e, 'more')
    expect(editorMarkdown(e)).toBe('A new start.\n\nFirst.\n\nOne two three and more\n\nOther.\n')
    e.commands.setTextSelection(after(e, 'more'))
    typeHere(e, ' then ')
    replaceMarkdown(
      e,
      'A new start.\n\nFirst.\n\nOne two three and more then\n\nOther.\n\nAn end.\n',
    )
    typeHere(e, 'on')
    expect(editorMarkdown(e)).toBe(
      'A new start.\n\nFirst.\n\nOne two three and more then on\n\nOther.\n\nAn end.\n',
    )
  })

  it('adds nothing where the caret is not, or when the paragraph is gone', () => {
    const e = editor('One two three \n\nOther.\n')
    e.commands.setTextSelection(after(e, 'Other.'))
    replaceMarkdown(e, 'One two three\n\nOther, changed.\n')
    expect(e.getText()).toBe('One two three\n\nOther, changed.')
    e.commands.setTextSelection(after(e, 'three'))
    typeHere(e, ' ')
    replaceMarkdown(e, 'Other, changed.\n\nSomething else.\n\nAnd more.\n')
    expect(e.getText()).toBe('Other, changed.\n\nSomething else.\n\nAnd more.')
  })

  it('keeps it in one scene of a continuous view', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
      typography: false,
      scenes: [
        { id: 'a', title: 'A', markdown: 'In A.\n' },
        { id: 'b', title: 'B', markdown: 'One two three\n\nOther.\n' },
      ],
    })
    e.commands.setTextSelection(after(e, 'three'))
    typeHere(e, ' and ')
    expect(replaceSectionMarkdown(e, 'b', 'One two three and\n\nOther, changed.\n')).toBe(true)
    typeHere(e, 'more')
    expect(e.getText()).toContain('One two three and more')
    expect(e.getText()).toContain('Other, changed.')
  })
})
