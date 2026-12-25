// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSceneEditor } from '../src/editor'
import { ReadAloud, readingChunks, setReading, speakable, wordRange } from '../src/readaloud'

function editor(markdown: string) {
  return createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions: [ReadAloud],
  })
}

describe('speakable text', () => {
  it('leaves out notes, deletions, comments, footnotes and citations', () => {
    const raw =
      'She ran%%check this%%{-- slowly--} home{>>too fast?<<}.[^1] The tide [@ekirch2005, p. 3] rose.'
    expect(speakable(raw).text).toBe('She ran home. The tide  rose.')
  })

  it('reads additions, substitutions, highlights and wikilink labels, mapped to the source', () => {
    const raw = 'A {++new++} {~~old~>bright~~} {==day==} for [[Mara Vey|Mara]] and [[Ilse]].'
    const s = speakable(raw)
    expect(s.text).toBe('A new bright day for Mara and Ilse.')
    const at = (word: string) => raw.slice(s.index[s.text.indexOf(word)]!).slice(0, word.length)
    expect(['new', 'bright', 'day', 'Mara', 'Ilse'].map(at)).toEqual([
      'new',
      'bright',
      'day',
      'Mara',
      'Ilse',
    ])
  })
})

describe('reading chunks', () => {
  const md = 'Salt on the rail. The ferry was late.\n\n***\n\nShe waited.\n'

  it('splits the text into sentences with their document ranges, and pauses at scene breaks', () => {
    const e = editor(md)
    const chunks = readingChunks(e.state.doc, 'en')
    expect(chunks.map((c) => (c.pause ? '—' : c.text))).toEqual([
      'Salt on the rail.',
      'The ferry was late.',
      '—',
      'She waited.',
    ])
    for (const c of chunks.filter((c) => !c.pause))
      expect(e.state.doc.textBetween(c.from, c.to)).toBe(c.text)
    e.destroy()
  })

  it('starts at the sentence holding the caret, or cuts a selection exactly', () => {
    const e = editor(md)
    const ferry = readingChunks(e.state.doc, 'en')[1]!
    const caret = ferry.from + 6
    expect(
      readingChunks(e.state.doc, 'en', { from: caret, to: e.state.doc.content.size })[0]!.text,
    ).toBe('The ferry was late.')
    const f = ferry.from + ferry.text.indexOf('ferry')
    const cut = readingChunks(e.state.doc, 'en', {
      from: f,
      to: f + 'ferry was'.length,
      clipStart: true,
      clipEnd: true,
    })
    expect(cut.map((c) => c.text)).toEqual(['ferry was'])
    e.destroy()
  })

  it('segments French sentences', () => {
    const e = editor('« Pas encore », dit Mara. Elle attendit la marée…\n')
    expect(readingChunks(e.state.doc, 'fr').map((c) => c.text)).toEqual([
      '« Pas encore », dit Mara.',
      'Elle attendit la marée…',
    ])
    e.destroy()
  })
})

describe('the word being read', () => {
  it('maps an engine’s word to the document, with or without a length', () => {
    const e = editor('The ferry was late.\n')
    const [chunk] = readingChunks(e.state.doc, 'en')
    const w = wordRange(chunk!, 4)!
    expect(e.state.doc.textBetween(w.from, w.to)).toBe('ferry')
    const v = wordRange(chunk!, 4, 3)!
    expect(e.state.doc.textBetween(v.from, v.to)).toBe('fer')
    expect(wordRange(chunk!, 99)).toBeNull()
    e.destroy()
  })

  it('highlights the sentence and the word, and keeps them through an edit', () => {
    const e = editor('Salt on the rail. The ferry was late.\n')
    const [, chunk] = readingChunks(e.state.doc, 'en')
    setReading(e.view, { sentence: chunk!, word: wordRange(chunk!, 4) })
    const text = (cls: string) => e.view.dom.querySelector(`.${cls}`)?.textContent
    expect(text('read-sentence')).toBe('The ')
    expect(text('read-word')).toBe('ferry')
    e.view.dispatch(e.state.tr.insertText('Dusk. ', 1))
    expect(text('read-word')).toBe('ferry')
    setReading(e.view, { sentence: null, word: null })
    expect(e.view.dom.querySelector('.read-sentence, .read-word')).toBeNull()
    e.destroy()
  })
})
