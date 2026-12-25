// @vitest-environment happy-dom
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { docToMarkdown, markdownToDoc } from '../src/markdown'
import { markAt, moveMoment, sceneMarks, showMark } from '../src/moments'
import { readingChunks } from '../src/readaloud'
import { sectionMarkdown } from '../src/scenes'

const LETTER = [
  'The envelope came before dawn.',
  '%%moment: Mara finds it%%',
  'Under the door.',
  '## A heading',
  '%%moment: Reading aloud%%',
  'Twice.',
  '%%moment:%%',
  'Ash.',
].join('\n\n')

const open = (markdown = LETTER) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    moment: { hint: 'Only you see moments', placeholder: 'Name this moment' },
  })

/** The caret `offset` characters into the first block whose text is `text`. */
function caretIn(e: ReturnType<typeof open>, text: string, offset: number) {
  let at = -1
  e.state.doc.descendants((n, pos) => {
    if (at < 0 && n.isTextblock && n.textContent === text) at = pos + 1 + offset
  })
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, at)))
}

describe('moments', () => {
  it('reads `%%moment: Name%%` lines as moments and writes them back', () => {
    const doc = markdownToDoc(LETTER)
    expect(doc.content!.map((n) => n.type)).toEqual([
      'paragraph',
      'moment',
      'paragraph',
      'heading',
      'moment',
      'paragraph',
      'moment',
      'paragraph',
    ])
    expect(doc.content![1]!.content).toEqual([{ type: 'text', text: 'Mara finds it' }])
    expect(doc.content![6]!.content).toBeUndefined()
    expect(docToMarkdown(doc)).toBe(`${LETTER}\n`)
    // A private note inside a sentence stays text.
    expect(markdownToDoc('She left %%moment: x%% early.\n').content![0]!.type).toBe('paragraph')
  })

  it('shows as a named line that says only the writer sees it', () => {
    const e = open()
    const lines = e.view.dom.querySelectorAll('.shiro-moment')
    expect(lines).toHaveLength(3)
    expect(lines[0]!.getAttribute('title')).toBe('Only you see moments')
    expect(lines[0]!.textContent).toBe('Mara finds it')
    expect(lines[2]!.classList.contains('moment-empty')).toBe(true)
    expect(lines[2]!.querySelector('.moment-name')!.getAttribute('data-moment-placeholder')).toBe(
      'Name this moment',
    )
    e.destroy()
  })

  it('lists moments and headings for the outline', () => {
    const e = open()
    expect(sceneMarks(e.state).map((m) => [m.kind, m.title, m.level])).toEqual([
      ['moment', 'Mara finds it', 0],
      ['heading', 'A heading', 2],
      ['moment', 'Reading aloud', 0],
      ['moment', '', 0],
    ])
    expect(showMark(e.view, null, 2)).toBe(true)
    expect(e.state.selection.$from.parent.textContent).toBe('Reading aloud')
    e.destroy()
  })

  it('finds the moment or heading the writer is at, by the caret or a line on screen', () => {
    const e = open()
    const at = (text: string) => {
      caretIn(e, text, 0)
      return markAt(e.view, null, { pos: e.state.selection.head })
    }
    expect(at('The envelope came before dawn.')).toBe(-1)
    expect(at('Under the door.')).toBe(0)
    expect(at('A heading')).toBe(1)
    expect(at('Twice.')).toBe(2)
    expect(at('Ash.')).toBe(3)
    // On screen: each mark's top, one under the other.
    const marks = sceneMarks(e.state)
    marks.forEach((m, i) => {
      const dom = e.view.nodeDOM(m.pos) as HTMLElement
      dom.getBoundingClientRect = () => ({ top: 100 * (i + 1) }) as DOMRect
    })
    expect(markAt(e.view, null, { y: 50 })).toBe(-1)
    expect(markAt(e.view, null, { y: 100 })).toBe(0)
    expect(markAt(e.view, null, { y: 250 })).toBe(1)
    expect(markAt(e.view, null, { y: 1000 })).toBe(3)
    e.destroy()
  })

  it('splits a paragraph at the caret, or takes an empty one', () => {
    const e = open('One two.\n\n\n')
    caretIn(e, 'One two.', 3)
    e.commands.insertMoment('Turn')
    expect(editorMarkdown(e)).toBe('One\n\n%%moment: Turn%%\n\ntwo.\n')
    expect(e.state.selection.$from.parent.type.name).toBe('moment')
    // Enter leaves the name for the text below it.
    e.view.someProp('handleKeyDown', (f) =>
      f(e.view, new KeyboardEvent('keydown', { key: 'Enter' })),
    )
    expect(e.state.selection.$from.parent.textContent).toBe('two.')
    e.destroy()
  })

  it('moves a moment with its text, up to the next moment', () => {
    const e = open()
    expect(moveMoment(e.view, null, 2, 0)).toBe(true)
    expect(editorMarkdown(e)).toBe(
      [
        'The envelope came before dawn.',
        '%%moment:%%',
        'Ash.',
        '%%moment: Mara finds it%%',
        'Under the door.',
        '## A heading',
        '%%moment: Reading aloud%%',
        'Twice.',
      ].join('\n\n') + '\n',
    )
    expect(e.state.selection.$from.parent.type.name).toBe('moment')
    // And to the end; a move to where it already is does nothing.
    expect(moveMoment(e.view, null, 0, 3)).toBe(true)
    expect(
      sceneMarks(e.state)
        .filter((m) => m.kind === 'moment')
        .map((m) => m.title),
    ).toEqual(['Mara finds it', 'Reading aloud', ''])
    expect(moveMoment(e.view, null, 1, 2)).toBe(false)
    e.destroy()
  })

  it('moves within one scene of a continuous view', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      scenes: [
        { id: 'a', title: 'Arrival', markdown: 'Train.\n' },
        { id: 'b', title: 'The letter', markdown: `${LETTER}\n` },
      ],
      lang: 'en',
    })
    expect(sceneMarks(e.state, 'a')).toEqual([])
    expect(sceneMarks(e.state, 'b')).toHaveLength(4)
    expect(moveMoment(e.view, 'b', 0, 3)).toBe(true)
    const md: Record<string, string> = {}
    e.state.doc.forEach((n) => (md[n.attrs.id] = sectionMarkdown(n)))
    expect(md.a).toBe('Train.\n')
    expect(md.b).toContain('Ash.\n\n%%moment: Mara finds it%%\n\nUnder the door.\n\n## A heading\n')
    e.destroy()
  })

  it('is never read aloud', () => {
    const e = open()
    const text = readingChunks(e.state.doc, 'en').map((c) => c.text)
    expect(text.join(' ')).not.toContain('Mara finds it')
    expect(text).toContain('Under the door.')
    e.destroy()
  })
})
