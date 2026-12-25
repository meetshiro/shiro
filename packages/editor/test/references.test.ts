// @vitest-environment happy-dom
// Mentions and citations follow the text: a key looks again at its own paragraph, and the
// citations render again only when one of them changes.
import { describe, expect, it } from 'vitest'
import { parseCitations } from '@shiro/core'
import { createSceneEditor } from '../src/editor'
import { References, referencesKey, type CitationView } from '../src/references'

function make(markdown: string, cites = true) {
  const calls = { describe: 0, wholeBook: 0 }
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
    extensions: [
      References.configure({
        mentions: (text) =>
          [...text.matchAll(/Mara/g)].map((m) => ({ id: 'E1', from: m.index, to: m.index + 4 })),
        describe: (id) => {
          calls.describe++
          return `${id}. Character.`
        },
        // Numbered notes, as a note style renders them: each depends on those before it.
        citations: (blocks) => {
          if (!cites) return []
          if (blocks.length > 1) calls.wholeBook++
          const out: CitationView[] = []
          let n = 0
          for (const b of blocks)
            for (const c of parseCitations(b.text))
              out.push({
                from: b.pos + c.from,
                to: b.pos + c.to,
                label: String(++n),
                title: `${n}. ${c.items[0]!.key}`,
                note: true,
                missing: false,
              })
          return out
        },
        onOpen: () => {},
      }),
    ],
  })
  return { e, calls }
}

type Made = ReturnType<typeof make>['e']
const decos = (e: Made) => referencesKey.getState(e.state)!.find()
const spec = (d: { spec: unknown }) =>
  d.spec as { cite?: string; citeLabel?: boolean; key?: string }
/** Each citation as drawn: its words, and the label that follows them. */
function drawn(e: Made) {
  const all = decos(e)
  return all
    .filter((d) => spec(d).cite !== undefined)
    .map((d) => {
      const label = all.find((w) => spec(w).citeLabel && w.from === d.to)
      return `${e.state.doc.textBetween(d.from, d.to)}=${label ? spec(label).key!.split('-').pop() : '?'}`
    })
}
const mentions = (e: Made) =>
  decos(e)
    .filter((d) => (d.spec as { entry?: string }).entry)
    .map((d) => e.state.doc.textBetween(d.from, d.to))
const at = (e: Made, words: string) => {
  let found = -1
  e.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text!.includes(words))
      found = pos + node.text!.indexOf(words)
  })
  return found
}

const BOOK =
  'Mara read the first one [@ekirch2005, p. 301] by the window.\n\n' +
  'Nothing is cited here, and Mara knows it.\n\n' +
  'The second came later [@roger2001] and the third [@wehr1992] after it.\n'

describe('references while typing', () => {
  it('draws every mention and citation when the text opens', () => {
    const { e, calls } = make(BOOK)
    expect(mentions(e)).toEqual(['Mara', 'Mara'])
    expect(drawn(e)).toEqual(['[@ekirch2005, p. 301]=1', '[@roger2001]=2', '[@wehr1992]=3'])
    // One tooltip for a name, however often it comes up.
    expect(calls.describe).toBe(1)
    e.destroy()
  })

  it('leaves the citations alone when words are typed around them', () => {
    const { e, calls } = make(BOOK)
    calls.wholeBook = 0
    e.view.dispatch(e.state.tr.insertText(' quietly', at(e, 'Nothing') + 7))
    e.view.dispatch(e.state.tr.insertText('slowly ', at(e, 'by the window')))
    e.view.dispatch(e.state.tr.insertText('Then ', at(e, 'The second')))
    expect(calls.wholeBook).toBe(0)
    expect(drawn(e)).toEqual(['[@ekirch2005, p. 301]=1', '[@roger2001]=2', '[@wehr1992]=3'])
    expect(mentions(e)).toEqual(['Mara', 'Mara'])
    e.destroy()
  })

  it('finds a name typed into a paragraph, and loses one typed over', () => {
    const { e } = make(BOOK)
    e.view.dispatch(e.state.tr.insertText('Mara and ', at(e, 'The second')))
    expect(mentions(e)).toEqual(['Mara', 'Mara', 'Mara'])
    const m = at(e, 'Mara knows')
    e.view.dispatch(e.state.tr.insertText('x', m + 2))
    expect(mentions(e)).toEqual(['Mara', 'Mara'])
    e.destroy()
  })

  it('renders the citations again when one is reworded', () => {
    const { e, calls } = make(BOOK)
    calls.wholeBook = 0
    e.view.dispatch(e.state.tr.insertText('2', at(e, '301]') + 3))
    expect(calls.wholeBook).toBe(1)
    expect(drawn(e)[0]).toBe('[@ekirch2005, p. 3012]=1')
    e.destroy()
  })

  it('numbers the citations again when one is added or removed', () => {
    const { e } = make(BOOK)
    e.view.dispatch(e.state.tr.insertText(' [@new2020]', at(e, 'Nothing is cited here') + 21))
    expect(drawn(e)).toEqual([
      '[@ekirch2005, p. 301]=1',
      '[@new2020]=2',
      '[@roger2001]=3',
      '[@wehr1992]=4',
    ])
    const from = at(e, '[@ekirch2005')
    e.view.dispatch(e.state.tr.delete(from, from + '[@ekirch2005, p. 301]'.length))
    expect(drawn(e)).toEqual(['[@new2020]=1', '[@roger2001]=2', '[@wehr1992]=3'])
    // A paragraph deleted whole takes its citations with it.
    const para = e.state.doc.resolve(at(e, 'The second'))
    e.view.dispatch(e.state.tr.delete(para.before(), para.after()))
    expect(drawn(e)).toEqual(['[@new2020]=1'])
    e.destroy()
  })

  it('keeps a label against its citation when words are typed right after it', () => {
    const { e } = make(BOOK)
    e.view.dispatch(e.state.tr.insertText(',', at(e, '[@roger2001]') + '[@roger2001]'.length))
    expect(drawn(e)).toEqual(['[@ekirch2005, p. 301]=1', '[@roger2001]=2', '[@wehr1992]=3'])
    e.destroy()
  })

  it('never reads the whole book for citations in a book that cites nothing', () => {
    const { e, calls } = make(BOOK, false)
    expect(drawn(e)).toEqual([])
    calls.wholeBook = 0
    e.view.dispatch(e.state.tr.insertText('x', at(e, 'by the window')))
    expect(calls.wholeBook).toBe(0)
    expect(mentions(e)).toEqual(['Mara', 'Mara'])
    e.destroy()
  })
})
