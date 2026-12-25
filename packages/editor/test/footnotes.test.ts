// @vitest-environment happy-dom
import { parseBody, type ParseContext } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { createNoteEditor, createSceneEditor, editorMarkdown, noteMarkdown } from '../src/editor'
import { footnotes, removeFootnote, setFootnoteText } from '../src/footnotes'
import { docToMarkdown, markdownToDoc, splitFootnotes } from '../src/markdown'

const SOURCE =
  'He slept twice.[^1] Then *woke*[^n].\n\n[^1]: Ekirch, *At Day’s Close*, p. 301.\n[^n]: A named note.\n'

describe('footnotes in Markdown', () => {
  it('reads definitions and turns references into notes', () => {
    const doc = markdownToDoc(SOURCE)
    expect(doc.content).toHaveLength(1)
    const p = doc.content![0]!.content!
    expect(p.map((n) => n.type)).toEqual(['text', 'footnote', 'text', 'text', 'footnote', 'text'])
    expect(p[1]!.attrs).toEqual({ id: '1', text: 'Ekirch, *At Day’s Close*, p. 301.' })
    expect(p[4]!.attrs).toEqual({ id: 'n', text: 'A named note.' })
  })

  it('writes them back as they came', () => {
    expect(docToMarkdown(markdownToDoc(SOURCE))).toBe(SOURCE)
  })

  it('keeps definitions no reference uses, and references with no definition', () => {
    const src = 'A line.[^2]\n\n[^9]: Orphan.\n'
    expect(splitFootnotes(src).notes.size).toBe(0)
    expect(docToMarkdown(markdownToDoc(src))).toBe(src)
  })

  it('reads indented lines as part of the note, as compile does', () => {
    const doc = markdownToDoc('Text.[^1]\n\n[^1]: First line\n    and the next.\n')
    expect(doc.content![0]!.content![1]!.attrs?.text).toBe('First line and the next.')
  })

  it('renumbers numbered notes in reading order and writes each text once', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'One' },
            { type: 'footnote', attrs: { id: '7', text: 'Seven.' } },
            { type: 'text', text: ' two' },
            { type: 'footnote', attrs: { id: '2', text: 'Two.' } },
            { type: 'text', text: ' again' },
            { type: 'footnote', attrs: { id: '7', text: 'Seven.' } },
          ],
        },
      ],
    }
    expect(docToMarkdown(doc)).toBe('One[^1] two[^2] again[^1]\n\n[^1]: Seven.\n[^2]: Two.\n')
  })
})

describe('footnotes in the editor', () => {
  it('inserts a note at the caret and opens it', () => {
    const opened: number[] = []
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'He slept.\n',
      lang: 'en',
      footnote: { onOpen: (pos) => opened.push(pos) },
    })
    e.commands.focus('end')
    expect(e.commands.insertFootnote()).toBe(true)
    expect(opened).toHaveLength(1)
    setFootnoteText(e.view, opened[0]!, 'Ekirch, p. 301.')
    expect(editorMarkdown(e)).toBe('He slept.[^1]\n\n[^1]: Ekirch, p. 301.\n')
    e.commands.undo()
    expect(editorMarkdown(e)).toBe('He slept.\n')
    e.destroy()
  })

  it('numbers notes in reading order and removes them', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'A.[^b] B.[^a]\n\n[^a]: Second.\n[^b]: First.\n',
      lang: 'en',
    })
    const list = footnotes(e.state.doc)
    expect(list.map((f) => [f.n, f.text])).toEqual([
      [1, 'First.'],
      [2, 'Second.'],
    ])
    const sup = e.view.dom.querySelector('sup.footnote-ref')
    expect(sup?.getAttribute('data-n')).toBe('1')
    removeFootnote(e.view, list[0]!.pos)
    expect(editorMarkdown(e)).toBe('A. B.[^a]\n\n[^a]: Second.\n')
    e.destroy()
  })

  it('edits a note as paragraphs of inline Markdown', () => {
    const e = createNoteEditor({ markdown: 'See *Ekirch*.', lang: 'en' })
    expect(noteMarkdown(e)).toBe('See *Ekirch*.')
    e.commands.setContent('<p>Two</p><p>paragraphs</p>')
    expect(noteMarkdown(e)).toBe('Two\n\nparagraphs')
    e.destroy()
  })
})

describe('footnotes and compile', () => {
  it('compiles a note written in the editor as a numbered note', () => {
    const e = createSceneEditor({ markdown: 'He slept twice.\n', lang: 'en' })
    e.commands.setTextSelection(16)
    e.commands.insertFootnote()
    setFootnoteText(e.view, footnotes(e.state.doc)[0]!.pos, 'Ekirch, *At Day’s Close*.')
    const ctx: ParseContext = { noteCount: 0, notes: [] }
    const blocks = parseBody(editorMarkdown(e), ctx)
    expect(ctx.notes).toHaveLength(1)
    expect(JSON.stringify(ctx.notes[0]!.runs)).toContain('At Day’s Close')
    expect(JSON.stringify(blocks)).toContain('"note":1')
    expect(JSON.stringify(blocks)).not.toContain('[^')
    e.destroy()
  })
})

describe('a note called from where the editor keeps text as written', () => {
  const cases: [string, string][] = [
    [
      'a quote’s attribution',
      '> [!quote]\n> All happy families are alike.\n>\n> — Tolstoy, *Anna Karenina*[^1]\n\n[^1]: Translated by Constance Garnett, 1901.\n',
    ],
    ['a special block’s title', '> [!note] The Somme[^1]\n> Body.\n\n[^1]: Imperial War Museum.\n'],
    ['an HTML block', '<div align="center">\nA centred line.[^1]\n</div>\n\n[^1]: The note.\n'],
    [
      'a reviewer’s comment',
      'Text.{>>check against the source[^1]<<}\n\n[^1]: The source.\n\n    Its second paragraph.\n',
    ],
  ]
  for (const [where, src] of cases)
    it(`keeps its text, as written, through a save: ${where}`, () => {
      const saved = docToMarkdown(markdownToDoc(src))
      expect(saved).toBe(src)
      // And again: nothing grows or moves on the next save.
      expect(docToMarkdown(markdownToDoc(saved))).toBe(src)
    })

  it('leaves a note the text calls as a footnote, and never gives it the kept one’s number', () => {
    // The title's note is 1 and cannot be held; the text's note would be numbered 1 on a save.
    const src =
      '> [!note] The Somme[^1]\n> Body.\n\nA claim.[^2]\n\n[^1]: Imperial War Museum.\n\n[^2]: Its source.\n'
    const doc = markdownToDoc(src)
    expect((doc.content ?? []).map((n) => n.type)).toEqual(['callout', 'paragraph', 'htmlBlock'])
    const saved = docToMarkdown(doc)
    expect(saved).toBe(src)
    expect(docToMarkdown(markdownToDoc(saved))).toBe(src)
    const again = splitFootnotes(saved)
    expect([...again.notes]).toEqual([
      ['1', 'Imperial War Museum.'],
      ['2', 'Its source.'],
    ])
  })
})
