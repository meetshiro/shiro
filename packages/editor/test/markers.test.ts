// @vitest-environment happy-dom
import { findMarkers } from '@shiro/core'
import { TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { findMarker, markersIn } from '../src/markers'
import { insertMarkdown, selectionMarkdown } from '../src/paste'

// Each editor is destroyed after its test: a live one's DOM observer can still fire once the
// test file's window is gone, which fails the run.
const made: ReturnType<typeof createSceneEditor>[] = []
const make = (markdown: string) => {
  const e = createSceneEditor({ element: document.createElement('div'), markdown, lang: 'en' })
  made.push(e)
  return e
}
afterEach(() => {
  for (const e of made.splice(0)) e.destroy()
})

const select = (e: ReturnType<typeof make>, text: string) => {
  let from = -1
  e.state.doc.descendants((n, pos) => {
    if (from < 0 && n.isText && n.text!.includes(text)) from = pos + n.text!.indexOf(text)
  })
  e.view.dispatch(
    e.state.tr.setSelection(TextSelection.create(e.state.doc, from, from + text.length)),
  )
}

describe('highlight colours', () => {
  it('reads and writes each colour as written', () => {
    const md =
      'Plain ==yellow== then <mark class="green">green **bold** run</mark> and <mark class="purple">plum</mark>.\n'
    const e = make(md)
    expect(editorMarkdown(e)).toBe(md)
    const green = [...e.view.dom.querySelectorAll('mark[data-color="green"]')]
    expect(green.map((m) => m.textContent).join('')).toBe('green bold run')
  })

  it('keeps a mark with a class it does not know as written', () => {
    const md = 'A <mark class="teal">teal</mark> one.\n'
    expect(editorMarkdown(make(md))).toBe(md)
  })

  it('changes a colour, and takes it away when chosen again', () => {
    const e = make('The lamp swung.\n')
    select(e, 'lamp')
    e.commands.setHighlightColor('blue')
    expect(editorMarkdown(e)).toBe('The <mark class="blue">lamp</mark> swung.\n')
    e.commands.setHighlightColor('yellow')
    expect(editorMarkdown(e)).toBe('The ==lamp== swung.\n')
    e.commands.setHighlightColor('yellow')
    expect(editorMarkdown(e)).toBe('The lamp swung.\n')
  })
})

describe('markers in the text', () => {
  it('lists placeholders and runs of highlight in the order the file lists them', () => {
    const md =
      'A TK, then ==one **bold** run== and <mark class="red">red</mark>==yellow==.\n\n==TK== [[TK: date]]\n'
    const e = make(md)
    const list = markersIn(e.state)
    expect(list.map((m) => [m.kind, m.color ?? null, m.text])).toEqual([
      ['tk', null, 'TK'],
      ['highlight', 'yellow', 'one bold run'],
      ['highlight', 'red', 'red'],
      ['highlight', 'yellow', 'yellow'],
      ['highlight', 'yellow', 'TK'],
      ['tk', null, 'TK'],
      ['tk', null, '[[TK: date]]'],
    ])
    // The same list as the file gives, without suggestions: what the book's list opens.
    expect(
      findMarkers(md)
        .filter((m) => m.kind !== 'suggestion')
        .map((m) => m.text),
    ).toEqual(list.map((m) => m.text))
  })

  it('finds the repeat a list of the book points at', () => {
    const e = make('The ==lamp== swung. The ==lamp== again.\n')
    const second = findMarker(e.state, 'lamp', 1)!
    expect(second.from).toBeGreaterThan(findMarker(e.state, 'lamp', 0)!.from)
    expect(findMarker(e.state, 'lamp', 2)).toBeNull()
    expect(findMarker(e.state, 'lamp', 0, { from: second.from, to: second.to })).toEqual(second)
  })
})

describe('the stash', () => {
  it('cuts a passage as Markdown and puts it back where asked', () => {
    const e = make('First *part*. Second.\n\nThird.\n')
    // The first sentence, its italic included.
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 1, 13)))
    const md = selectionMarkdown(e.state)
    expect(md).toBe('First *part*.\n')
    e.view.dispatch(e.state.tr.deleteSelection())
    // Between the two paragraphs: a paragraph of its own.
    const between = e.state.doc.child(0).nodeSize
    expect(insertMarkdown(e.view, between, md)).toBe(true)
    expect(editorMarkdown(e)).toBe('Second.\n\nFirst *part*.\n\nThird.\n')
    // Inside a paragraph: in the line.
    expect(insertMarkdown(e.view, 1, 'And ==this== ')).toBe(true)
    expect(editorMarkdown(e).split('\n')[0]).toBe('And ==this== Second.')
    expect(insertMarkdown(e.view, e.state.doc.child(0).nodeSize - 1, 'Then.')).toBe(true)
    expect(editorMarkdown(e).split('\n')[0]).toBe('And ==this== Second. Then.')
  })
})
