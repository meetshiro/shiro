// @vitest-environment happy-dom
import { getSchema } from '@tiptap/core'
import { Node } from '@tiptap/pm/model'
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown, sceneExtensions } from '../src/editor'
import { docToMarkdown, markdownToDoc } from '../src/markdown'

const schema = getSchema(sceneExtensions({ lang: 'en' }))
const round = (s: string) => docToMarkdown(markdownToDoc(s))
const valid = (s: string) => Node.fromJSON(schema, markdownToDoc(s)).check()

const SCENE = [
  'The tide came in.',
  '',
  '> [!tip] Before you *sail*',
  '> Check the tide tables.[^1]',
  '',
  '> [!verse]',
  '> The sea is the same everywhere,',
  '> grey at dawn and black at night.',
  '>',
  '> Nobody answers it.',
  '',
  '> [!letter]',
  '> Dear Mara,',
  '>',
  '> Love,',
  '> Joss',
  '',
  '> [!texts] Mara',
  '> **Joss:** Where are you?',
  '>',
  '> **Mara:** At the harbour.',
  '>',
  '> The ferry is gone.',
  '',
  '> [!quote]',
  '> The sea is the same everywhere.',
  '>',
  '> — Joss Tamberlane, *Logbook*',
  '',
  '| Port | Ferries | Fare |',
  '| :--- | :---: | ---: |',
  '| Port Laurent | 2 | £4 |',
  '| Saint-Mer \\| east | 1<br>or 2 |  |',
  '',
  '[^1]: Twice a day.',
  '',
].join('\n')

describe('special blocks in Markdown', () => {
  it('reads each block as a callout node with its kind and title', () => {
    const doc = markdownToDoc(SCENE)
    const callouts = doc.content!.filter((n) => n.type === 'callout')
    expect(callouts.map((n) => n.attrs)).toEqual([
      { kind: 'tip', title: 'Before you *sail*' },
      { kind: 'verse', title: '' },
      { kind: 'letter', title: '' },
      { kind: 'texts', title: 'Mara' },
      { kind: 'quote', title: 'Joss Tamberlane, *Logbook*' },
    ])
    // Verse keeps its lines; the quote's attribution left its text.
    expect(callouts[1]!.content![0]!.content!.map((n) => n.type)).toEqual([
      'text',
      'hardBreak',
      'text',
    ])
    expect(callouts[4]!.content).toHaveLength(1)
    valid(SCENE)
  })

  it('writes the scene back as it came', () => {
    expect(round(SCENE)).toBe(SCENE)
  })

  it('reads a table with its header, alignment and cells', () => {
    const table = markdownToDoc(SCENE).content!.find((n) => n.type === 'table')!
    const rows = table.content!
    expect(rows[0]!.content!.map((c) => [c.type, c.attrs?.align])).toEqual([
      ['tableHeader', 'left'],
      ['tableHeader', 'center'],
      ['tableHeader', 'right'],
    ])
    expect(rows[2]!.content![0]!.content![0]!.content![0]!.text).toBe('Saint-Mer | east')
    expect(rows[2]!.content![1]!.content![0]!.content!.map((n) => n.type)).toEqual([
      'text',
      'hardBreak',
      'text',
    ])
  })

  it('splits messages written on one line each, and attributions right under a quote', () => {
    const doc = markdownToDoc(
      '> [!texts]\n> **Maya:** hi\n> **Sam:** hey\n> you there?\n\n> [!quote]\n> Beware.\n> — Mary Shelley\n',
    )
    const [texts, quote] = doc.content!
    expect(texts!.content).toHaveLength(2)
    expect(texts!.content![1]!.content!.map((n) => n.type)).toEqual([
      'text',
      'text',
      'hardBreak',
      'text',
    ])
    expect(quote!.attrs).toEqual({ kind: 'quote', title: 'Mary Shelley' })
    expect(docToMarkdown(doc)).toBe(
      '> [!texts]\n> **Maya:** hi\n>\n> **Sam:** hey\n> you there?\n\n> [!quote]\n> Beware.\n>\n> — Mary Shelley\n',
    )
  })

  it('keeps unknown kinds, plain quotes, and text that only looks like a kind', () => {
    for (const s of [
      '> [!info] Read this\n> Body.\n',
      '> A plain quote.\n>\n> — Not an attribution.\n',
      '> \\[!note] is how a callout starts.\n',
      '> [!note]\n',
    ])
      expect(round(s)).toBe(s)
    expect(markdownToDoc('> [!note]\n').content![0]!.content).toEqual([{ type: 'paragraph' }])
  })
})

describe('special blocks in the editor', () => {
  it('wraps paragraphs in a block, changes its kind and takes it off again', () => {
    const ed = createSceneEditor({ markdown: 'One.\n', lang: 'en' })
    ed.commands.setTextSelection(2)
    ed.commands.setSpecialBlock('note')
    expect(editorMarkdown(ed)).toBe('> [!note]\n> One.\n')
    ed.commands.setSpecialBlock('verse')
    expect(editorMarkdown(ed)).toBe('> [!verse]\n> One.\n')
    ed.commands.unsetSpecialBlock()
    expect(editorMarkdown(ed)).toBe('One.\n')
    ed.destroy()
  })

  it('shows its kind menu and title field, and edits the title', () => {
    const el = document.createElement('div')
    const ed = createSceneEditor({ element: el, markdown: '> [!quote]\n> Beware.\n', lang: 'en' })
    const box = el.querySelector<HTMLElement>('.callout')!
    expect(box.dataset.family).toBe('quote')
    expect(box.querySelector('select')!.value).toBe('quote')
    const input = box.querySelector<HTMLInputElement>('.callout-foot input')!
    expect(input.getAttribute('aria-label')).toBe('Attribution')
    input.value = 'Mary Shelley'
    input.dispatchEvent(new Event('input'))
    expect(editorMarkdown(ed)).toBe('> [!quote]\n> Beware.\n>\n> — Mary Shelley\n')
    ed.destroy()
  })

  it('places each message by its sender', () => {
    const el = document.createElement('div')
    const ed = createSceneEditor({
      element: el,
      markdown: '> [!texts] Sam\n> **Maya:** hi\n>\n> **Sam:** hey\n>\n> on my way\n',
      lang: 'en',
    })
    const msgs = [...el.querySelectorAll('.callout-body > p')].map((p) => p.className)
    expect(msgs).toEqual(['msg head', 'msg me', 'msg me'])
    ed.destroy()
  })

  it('bolds a sender typed at the start of a message', () => {
    const ed = createSceneEditor({
      element: document.createElement('div'),
      markdown: '> [!texts]\n> x\n',
      lang: 'en',
    })
    ed.commands.setTextSelection({ from: 2, to: 3 })
    ed.commands.deleteSelection()
    for (const ch of 'Maya: hi') {
      const { from, to } = ed.state.selection
      const handled = ed.view.someProp('handleTextInput', (f) =>
        f(ed.view, from, to, ch, () => ed.state.tr.insertText(ch, from, to)),
      )
      if (!handled) ed.view.dispatch(ed.state.tr.insertText(ch, from, to))
    }
    expect(editorMarkdown(ed)).toBe('> [!texts]\n> **Maya:** hi\n')
    ed.destroy()
  })

  it('inserts a table with a header row, written as a pipe table', () => {
    const ed = createSceneEditor({ markdown: 'One.\n', lang: 'en' })
    ed.commands.setTextSelection(5)
    ed.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true })
    expect(editorMarkdown(ed)).toBe('One.\n\n|  |  |\n| --- | --- |\n|  |  |\n')
    ed.destroy()
  })

  it('aligns the column the caret is in', () => {
    const ed = createSceneEditor({
      markdown: '| Port | Fare |\n| --- | --- |\n| Laurent | £4 |\n',
      lang: 'en',
    })
    // The caret in the first body row's second cell.
    let at = 0
    ed.state.doc.descendants((n, pos) => {
      if (n.isText && n.text === '£4') at = pos + 1
    })
    ed.commands.setTextSelection(at)
    ed.commands.setColumnAlign('right')
    expect(editorMarkdown(ed)).toBe('| Port | Fare |\n| --- | ---: |\n| Laurent | £4 |\n')
    ed.commands.setColumnAlign(null)
    expect(editorMarkdown(ed)).toBe('| Port | Fare |\n| --- | --- |\n| Laurent | £4 |\n')
    ed.destroy()
  })

  it('starts a new line in a cell with Enter', () => {
    const el = document.createElement('div')
    const ed = createSceneEditor({
      element: el,
      markdown: '| Port | Fare |\n| --- | --- |\n| Laurent | £4 |\n',
      lang: 'en',
    })
    let at = 0
    ed.state.doc.descendants((n, pos) => {
      if (n.isText && n.text === 'Laurent') at = pos + n.nodeSize
    })
    ed.commands.setTextSelection(at)
    ed.view.someProp('handleKeyDown', (f) =>
      f(ed.view, new KeyboardEvent('keydown', { key: 'Enter' })),
    )
    ed.commands.insertContent('east')
    expect(editorMarkdown(ed)).toBe('| Port | Fare |\n| --- | --- |\n| Laurent<br>east | £4 |\n')
    ed.destroy()
  })
})

describe('indented verse', () => {
  const NB = '\u00a0'

  it('keeps each line’s indent, written as no-break spaces', () => {
    const src = `> [!verse]\n> The sea\n> ${NB.repeat(4)}is the same\n>\n> ${NB.repeat(2)}everywhere.\n`
    expect(round(src)).toBe(src)
    const p = markdownToDoc(src).content![0]!.content![0]!
    expect(p.content![2]!.text).toBe(`${NB.repeat(4)}is the same`)
  })

  it('reads indents typed with spaces and tabs, even four or more at a stanza’s start', () => {
    expect(round('> [!verse]\n> One\n>   two\n>\ttab\n')).toBe(
      `> [!verse]\n> One\n> ${NB.repeat(2)}two\n> ${NB.repeat(4)}tab\n`,
    )
    expect(round('> [!verse]\n> One\n>\n>     Two\n>       three\n')).toBe(
      `> [!verse]\n> One\n>\n> ${NB.repeat(4)}Two\n> ${NB.repeat(6)}three\n`,
    )
    // In a plain quote, Markdown's rules stand.
    expect(round('> One\n>   two\n')).toBe('> One two\n')
  })

  it('indents and outdents lines with Tab and Shift+Tab', () => {
    const ed = createSceneEditor({ markdown: '> [!verse]\n> One\n> two\n', lang: 'en' })
    let at = 0
    ed.state.doc.descendants((n, pos) => {
      if (n.isText && n.text === 'two') at = pos + 1
    })
    ed.commands.setTextSelection(at)
    expect(ed.commands.indentLine(1)).toBe(true)
    expect(editorMarkdown(ed)).toBe(`> [!verse]\n> One\n> ${NB.repeat(4)}two\n`)
    ed.commands.indentLine(-1)
    expect(editorMarkdown(ed)).toBe('> [!verse]\n> One\n> two\n')
    // Outside verse and letters, Tab keeps its usual meaning.
    const plain = createSceneEditor({ markdown: 'One.\n', lang: 'en' })
    expect(plain.commands.indentLine(1)).toBe(false)
    ed.destroy()
    plain.destroy()
  })
})
