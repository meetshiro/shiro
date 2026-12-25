// @vitest-environment happy-dom
// A passage is looked for in the text "as it reads" (ai.ts `flatten`). The reading is kept block
// by block and put together without building the text a character at a time, which cost a tenth
// of a second per key in a long scene whenever a comment was off its words. These tests hold the
// new reading to what the old one found, and to a cost that does not grow with the square of
// the text.
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { afterEach, describe, expect, it } from 'vitest'
import { findAllInDoc } from '../src/ai'
import { ShiroComments, setComments } from '../src/comments'
import { createSceneEditor } from '../src/editor'

const made: Editor[] = []
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})
const editor = (markdown: string, extensions = [] as never[]) => {
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
    extensions,
  })
  made.push(e)
  return e
}

/** The reading as it was built before: one character at a time, over the whole document. */
function oldFlatten(doc: PMNode): { flat: string; map: number[] } {
  const flatChar = (c: string) =>
    /[‘’]/.test(c) ? "'" : /[“”«»]/.test(c) ? '"' : /[\u00a0\u202f\s]/.test(c) ? ' ' : c
  const map: number[] = []
  let flat = ''
  const put = (c: string, pos: number) => {
    if (c === ' ' && (flat.endsWith(' ') || !flat)) return
    flat += c
    map.push(pos)
  }
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    if (flat && !flat.endsWith(' ')) put(' ', pos)
    node.descendants((child, offset) => {
      if (child.type.name === 'hardBreak') put(' ', pos + 1 + offset)
      if (!child.isText) return true
      const raw = child.text ?? ''
      for (let i = 0; i < raw.length; i++) {
        const c = raw[i]!
        if (c === '*' || c === '_') continue
        if ((c === '[' || c === ']') && raw[i + 1] === c) {
          i++
          continue
        }
        put(flatChar(c), pos + 1 + offset + i)
      }
      return false
    })
    return false
  })
  return { flat, map }
}
const norm = (s: string) =>
  s
    .replace(/[*_]|\[\[|\]\]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
/** Where the old reading found a passage, before a link's brackets are taken in. */
function oldPlaces(doc: PMNode, text: string): number[] {
  const q = norm(text)
  const { flat, map } = oldFlatten(doc)
  const out: number[] = []
  for (let at = flat.indexOf(q); at >= 0; at = flat.indexOf(q, at + 1)) out.push(map[at]!)
  return out
}

const TEXT = [
  '# A  heading   with spaces',
  '  Leading spaces, “curly quotes”, ‘single ones’ and « guillemets ».',
  'A name_with_underscores, 2 * 3, and a [[Port Laurent]] link; then [[Mara Vey|Mara]].',
  '',
  'A line\\\nbroken in two, with *emphasis* and **bold words** in it.',
  '- a list item with the harbour',
  '- another, with the  harbour  again',
  '> A quote about the harbour ; and more.',
  '| a | the harbour |\n| --- | --- |\n| one | two |',
  'Ends with spaces.   ',
  '　Wide thin\tspaces here.',
].join('\n\n')

describe('the text as a passage is looked for in it', () => {
  it('finds every passage where the old reading found it', () => {
    const e = editor(TEXT)
    for (const q of [
      'the harbour',
      'harbour again',
      'A heading with spaces',
      'Leading spaces, "curly quotes", \'single ones\' and " guillemets ".',
      'name_with_underscores',
      'namewithunderscores, 2  3',
      'Port Laurent link',
      'a [[Port Laurent]] link',
      'Mara Vey|Mara',
      'broken in two',
      'A line broken',
      // Across a paragraph break, and across list items.
      'in it. a list item',
      'the harbour another',
      'spaces. Wide thin spaces here.',
      'two Ends with',
      'nowhere in the text',
    ]) {
      const found = findAllInDoc(e.state, q)
      const want = oldPlaces(e.state.doc, q)
      // A place that starts at a link is widened to its brackets: two positions earlier.
      expect(
        found.map((r) => r.from),
        q,
      ).toEqual(want.map((p, i) => (found[i] && found[i]!.from === p - 2 ? p - 2 : p)))
    }
    expect(findAllInDoc(e.state, 'the harbour')).toHaveLength(4)
    expect(findAllInDoc(e.state, ' ')).toEqual([])
  })

  it('reads the same after edits, block by block', () => {
    const e = editor(TEXT)
    let seed = 5
    const r = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let i = 0; i < 60; i++) {
      const size = e.state.doc.content.size
      const at = 1 + Math.floor(r() * (size - 2))
      const $at = e.state.doc.resolve(at)
      if (!$at.parent.isTextblock) continue
      const k = r()
      if (k < 0.5)
        e.view.dispatch(e.state.tr.insertText([' the', '  ', ' harbour', 'x'][i % 4]!, at))
      else if (k < 0.8) e.view.dispatch(e.state.tr.delete(at, Math.min($at.end(), at + 3)))
      else e.chain().setTextSelection(at).splitBlock().run()
      for (const q of ['the harbour', 'the', 'spaces here', 'x the']) {
        const found = findAllInDoc(e.state, q).map((x) => x.from)
        expect(found, `${q} after edit ${i}`).toEqual(oldPlaces(e.state.doc, q))
      }
    }
  })

  it('costs about the same per key whether a comment is on its words or off them', () => {
    const para = (i: number) =>
      `Mara walked to the ferry ${i} and the rain came down on the harbour, as it always did in spring. She waited.`
    const md = Array.from({ length: 1000 }, (_x, i) => para(i)).join('\n\n')
    const time = (quote: string) => {
      const e = editor(md, [ShiroComments] as never[])
      setComments(e.view, [{ id: 'c', quote }], null)
      e.commands.setTextSelection(Math.floor(e.state.doc.content.size / 2))
      for (let i = 0; i < 5; i++) e.view.dispatch(e.state.tr.insertText('x'))
      const t0 = performance.now()
      for (let i = 0; i < 20; i++) e.view.dispatch(e.state.tr.insertText('x'))
      const ms = (performance.now() - t0) / 20
      e.destroy()
      return ms
    }
    const on = time('ferry 3 and the rain')
    // The passage quoted is nowhere in the text any more: looked for again at every key.
    const off = time('a passage the writer rewrote long ago')
    process.stderr.write(
      `comment on its words ${on.toFixed(2)} ms, off them ${off.toFixed(2)} ms\n`,
    )
    // It was 100 ms a key at this length (20,000 words), against a millisecond or two.
    expect(off).toBeLessThan(on + 15)
  }, 60_000)
})
