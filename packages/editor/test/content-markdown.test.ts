// @vitest-environment happy-dom
// A scene is written back to Markdown on every key. `contentMarkdown` writes again only the
// blocks that changed; it must say exactly what `docToMarkdown` says for the whole text.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { contentMarkdown, docToMarkdown, type PMNode } from '../src/markdown'
import { sectionMarkdown } from '../src/scenes'

const dir = join(__dirname, 'fixtures')
const make = (markdown: string) =>
  createSceneEditor({ element: document.createElement('div'), markdown, lang: 'en' })
type Made = ReturnType<typeof make>
const whole = (e: Made) => docToMarkdown(e.getJSON() as PMNode)
const same = (e: Made) => {
  expect(contentMarkdown(e.state.doc)).toBe(whole(e))
  // A second time, from what was kept.
  expect(contentMarkdown(e.state.doc)).toBe(whole(e))
  expect(editorMarkdown(e)).toBe(whole(e))
}

const TEXTS = [
  'One paragraph.\n',
  'First.\n\nSecond, with *emphasis* and a [[link]].\n\n> A quote\n> on two lines.\n\n- a\n- b\n  - c\n',
  '# Heading\n\nText.\n\n```\ncode\n\n\n\nwith blank lines\n```\n\nAfter.\n',
  'A note here[^1] and another[^name].\n\n[^1]: The first.\n[^name]: The named one.\n',
  'Before.\n\n![A picture](pictures/a.png "The caption")\n\nAfter.\n',
  '| a | b |\n| --- | --- |\n| 1 | 2 |\n\nText.\n',
  'Trailing.\n\n',
  '',
]

describe('contentMarkdown', () => {
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md'))
    it(`says what docToMarkdown says: ${name}`, () => {
      const e = make(readFileSync(join(dir, name), 'utf8'))
      same(e)
      e.destroy()
    })

  it('says what docToMarkdown says for each kind of block', () => {
    for (const text of TEXTS) {
      const e = make(text)
      same(e)
      e.destroy()
    }
  })

  it('follows the text as it is typed, cut, split and joined', () => {
    const e = make('First paragraph.\n\nSecond paragraph.\n\nThird paragraph.\n')
    same(e)
    e.view.dispatch(e.state.tr.insertText(' More.', 17))
    same(e)
    expect(whole(e)).toContain('First paragraph. More.')
    // Split the second paragraph, then delete the third.
    e.commands.setTextSelection(30)
    e.commands.splitBlock()
    same(e)
    const last = e.state.doc.lastChild!
    const from = e.state.doc.content.size - last.nodeSize
    e.view.dispatch(e.state.tr.delete(from, e.state.doc.content.size))
    same(e)
    e.commands.undo()
    e.commands.undo()
    same(e)
    e.destroy()
  })

  it('numbers a footnote in reading order when one is added above it', () => {
    const e = make('First.\n\nSecond.\n')
    same(e)
    e.commands.setContent(make('First[^1].\n\nSecond[^2].\n\n[^1]: One.\n[^2]: Two.\n').getJSON())
    same(e)
    expect(whole(e)).toContain('[^1]: One.')
    e.destroy()
  })

  it('writes one scene of a whole book the same way', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
      scenes: [
        { id: 'a', title: 'A', markdown: 'Scene A, one.\n\nScene A, two.\n' },
        { id: 'b', title: 'B', markdown: 'Scene B[^1].\n\n[^1]: A note.\n' },
      ],
    })
    const section = (i: number) => e.state.doc.child(i)
    const full = (i: number) =>
      docToMarkdown({ type: 'doc', content: (section(i).toJSON() as PMNode).content ?? [] })
    expect(sectionMarkdown(section(0))).toBe('Scene A, one.\n\nScene A, two.\n')
    expect(sectionMarkdown(section(0))).toBe(full(0))
    expect(sectionMarkdown(section(1))).toBe(full(1))
    e.view.dispatch(e.state.tr.insertText('x', 3))
    expect(sectionMarkdown(section(0))).toBe(full(0))
    e.destroy()
  })

  it('writes again only the block a key changed', () => {
    const paras = Array.from({ length: 400 }, (_, i) => `Paragraph ${i} of a long scene.`)
    const e = make(paras.join('\n\n') + '\n')
    contentMarkdown(e.state.doc)
    // A block the key did not touch is the same object after it, and is not read again.
    const untouched = e.state.doc.child(200)
    let read = 0
    const toJSON = untouched.toJSON.bind(untouched)
    untouched.toJSON = () => (read++, toJSON())
    e.view.dispatch(e.state.tr.insertText('x', 5))
    expect(e.state.doc.child(200)).toBe(untouched)
    const md = contentMarkdown(e.state.doc)
    expect(read).toBe(0)
    expect(md).toBe(whole(e))
    expect(md.startsWith('Parax')).toBe(true)
    e.destroy()
  })

  it('with footnotes and a picture, writes again only the blocks whose notes moved', () => {
    const paras = Array.from({ length: 300 }, (_, i) => `Paragraph ${i} of a long scene.`)
    paras[100] = 'A note here[^1], in the middle.'
    paras[250] = 'And one[^2] near the end.'
    paras[280] = '![A picture](pictures/a.png "The caption")'
    const e = make(`${paras.join('\n\n')}\n\n[^1]: The first.\n[^2]: The second.\n`)
    same(e)
    const reads = new Map<number, number>()
    const watch = (i: number) => {
      const node = e.state.doc.child(i)
      const toJSON = node.toJSON.bind(node)
      reads.set(i, 0)
      node.toJSON = () => (reads.set(i, reads.get(i)! + 1), toJSON())
    }
    // A key in a paragraph with no note: nothing else is read again, the notes' blocks neither.
    for (const i of [50, 100, 250, 280]) watch(i)
    e.view.dispatch(e.state.tr.insertText('x', 5))
    const typed = contentMarkdown(e.state.doc)
    expect([...reads.values()]).toEqual([0, 0, 0, 0])
    expect(typed).toBe(whole(e))
    for (const i of reads.keys()) reads.set(i, 0)
    // A note added above the others: their numbers move, and only their blocks are written again.
    e.chain().setTextSelection(3).insertFootnote().run()
    const md = contentMarkdown(e.state.doc)
    expect(reads.get(50)).toBe(0)
    expect(reads.get(280)).toBe(0)
    expect(reads.get(100)).toBe(1)
    expect(reads.get(250)).toBe(1)
    expect(md).toBe(whole(e))
    expect(md).toContain('A note here[^2], in the middle.')
    expect(md).toContain('And one[^3] near the end.')
    // And taken away again.
    e.commands.undo()
    expect(contentMarkdown(e.state.doc)).toBe(whole(e))
    e.destroy()
  })
})
