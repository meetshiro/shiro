// @vitest-environment happy-dom
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { findInDoc } from '../src/ai'
import { createSceneEditor as create, editorMarkdown } from '../src/editor'
import { References } from '../src/references'

const made: Editor[] = []
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

const TWO = 'Mara reached the harbour as the storm broke.\n\nBehind her, a door banged open.\n'

function editor(markdown = TWO, blocked?: () => void) {
  const element = document.createElement('div')
  document.body.append(element)
  const e = create({
    element,
    lang: 'en',
    typography: false,
    ...(blocked
      ? {
          markdown: '',
          scenes: [
            { id: 'a', title: 'One', markdown: 'First scene.\n' },
            { id: 'b', title: 'Two', markdown: 'Second scene.\n' },
          ],
          sections: { onBlocked: blocked },
        }
      : { markdown }),
  })
  made.push(e)
  return e
}

/** Text as it comes without a key: dictation, a phone's keyboard, `insertText` in a test. */
function input(e: Editor, data: string, init: InputEventInit = {}) {
  const event = new InputEvent('beforeinput', {
    inputType: 'insertText',
    data,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  e.view.dom.dispatchEvent(event)
  return event
}

describe('text put over a selection that runs over several blocks', () => {
  it('goes in by the editor, not as the browser would write it', () => {
    const e = editor()
    e.commands.selectAll()
    expect(input(e, 'New words.').defaultPrevented).toBe(true)
    expect(editorMarkdown(e)).toBe('New words.\n')
    // The caret is after it: the next words follow.
    expect(input(e, ' More.').defaultPrevented).toBe(false)
    expect(e.state.selection.empty).toBe(true)
    expect(e.state.selection.from).toBe(1 + 'New words.'.length)
    e.destroy()
  })

  it('goes in over a selection from one paragraph into the next', () => {
    const e = editor()
    e.commands.setTextSelection({ from: 1, to: findInDoc(e.state, 'Behind')!.to })
    expect(input(e, 'Rain.').defaultPrevented).toBe(true)
    expect(editorMarkdown(e)).toBe('Rain. her, a door banged open.\n')
    e.destroy()
  })

  it('keeps a World name’s line out of the text, and out of what replaces it', () => {
    const element = document.createElement('div')
    document.body.append(element)
    const e = create({
      element,
      markdown: TWO,
      lang: 'en',
      typography: false,
      extensions: [
        References.configure({
          mentions: (text) =>
            [...text.matchAll(/Mara/g)].map((m) => ({ id: 'E1', from: m.index, to: m.index + 4 })),
        }),
      ],
    })
    made.push(e)
    // Drawn on the page only: the document and the Markdown it is saved as hold the words alone.
    expect(e.view.dom.querySelector('.mention')?.textContent).toBe('Mara')
    expect(editorMarkdown(e)).toBe(TWO)
    const marks = () => {
      const names = new Set<string>()
      e.state.doc.descendants((n) => n.marks.forEach((m) => names.add(m.type.name)))
      return [...names].filter((n) => n !== 'authorship')
    }
    expect(marks()).toEqual([])
    e.commands.selectAll()
    input(e, 'Mara came back.')
    expect(editorMarkdown(e)).toBe('Mara came back.\n')
    expect(marks()).toEqual([])
    e.destroy()
  })

  it('takes no mark from where the selection starts', () => {
    const e = editor('<u>Mara</u> ran.\n\nShe **stopped**.\n')
    e.commands.selectAll()
    input(e, 'New words.')
    expect(editorMarkdown(e)).toBe('New words.\n')
    e.destroy()
  })

  it('leaves text inside one paragraph, a caret and a composition to the browser', () => {
    const e = editor()
    e.commands.setTextSelection({ from: 1, to: 5 })
    expect(input(e, 'She').defaultPrevented).toBe(false)
    e.commands.setTextSelection(3)
    expect(input(e, 'x').defaultPrevented).toBe(false)
    e.commands.selectAll()
    expect(input(e, 'ê', { isComposing: true }).defaultPrevented).toBe(false)
    expect(input(e, 'x', { inputType: 'insertReplacementText' }).defaultPrevented).toBe(false)
    expect(editorMarkdown(e)).toBe(TWO)
    e.destroy()
  })

  it('empties the whole text, selected, before a composition starts', () => {
    const e = editor()
    e.commands.selectAll()
    e.view.dom.dispatchEvent(new Event('compositionstart'))
    expect(e.state.doc.textContent).toBe('')
    expect(e.state.selection.empty).toBe(true)
    e.destroy()

    const within = editor()
    within.commands.setTextSelection({ from: 1, to: 5 })
    within.view.dom.dispatchEvent(new Event('compositionstart'))
    expect(editorMarkdown(within)).toBe(TWO)
    within.destroy()
  })

  it('is refused over two scenes, as a key is', () => {
    let blocked = 0
    const e = editor('', () => blocked++)
    const before = e.state.doc.textContent
    e.commands.setTextSelection({ from: 4, to: e.state.doc.content.size - 4 })
    expect(input(e, 'x').defaultPrevented).toBe(true)
    expect(e.state.doc.textContent).toBe(before)
    expect(blocked).toBe(1)
    e.destroy()
  })
})
