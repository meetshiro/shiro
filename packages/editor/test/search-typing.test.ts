// @vitest-environment happy-dom
// Typing while Find holds a query. A key searches only the paragraphs it touched and moves the
// other matches with the text; after every change here, the matches and their highlights must be
// exactly what a search of the whole text gives.
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import {
  findMatches,
  getSearch,
  replaceAll,
  replaceCurrent,
  searchKey,
  searchStep,
  setSearch,
  type SearchQuery,
} from '../src/search'

const make = (markdown: string) =>
  createSceneEditor({ element: document.createElement('div'), markdown, lang: 'en' })
type Ed = ReturnType<typeof make>

/** The matches held and drawn are those of a search of the whole text, in reading order. */
function exact(e: Ed) {
  const s = searchKey.getState(e.state)!
  const whole = findMatches(e.state.doc, s.q!) ?? []
  expect(s.matches).toEqual(whole)
  const drawn = s.decos
    .find()
    .map((d) => [
      d.from,
      d.to,
      (d as unknown as { type: { attrs: { class: string } } }).type.attrs.class,
    ])
    .sort((a, b) => (a[0] as number) - (b[0] as number))
  expect(drawn).toEqual(
    whole.map((m, i) => [m.from, m.to, i === s.current ? 'search-match current' : 'search-match']),
  )
  if (whole.length) expect(s.current).toBeGreaterThanOrEqual(0)
  expect(s.current).toBeLessThan(Math.max(whole.length, 1))
}

/** The position of `needle` in the text, plus `shift`. */
function at(e: Ed, needle: string, shift = 0) {
  let found = -1
  e.state.doc.descendants((n, p) => {
    if (found < 0 && n.isText && n.text!.includes(needle)) found = p + n.text!.indexOf(needle)
  })
  expect(found).toBeGreaterThan(0)
  return found + shift
}
const insert = (e: Ed, text: string, pos: number) =>
  e.view.dispatch(e.state.tr.insertText(text, pos))
const texts = (e: Ed) =>
  getSearch(e.state).matches.map((m) => e.state.doc.textBetween(m.from, m.to))

const TEXT = 'Mara took the ferry.\n\nThe ferry was late, and Mara waited.\n\nNo boat came.\n'

describe('typing while Find holds a query', () => {
  it('drops a match typed into, and finds one that typing completes', () => {
    const e = make(TEXT)
    setSearch(e.view, { query: 'ferry' })
    expect(getSearch(e.state).count).toBe(2)
    insert(e, 'x', at(e, 'ferry.', 2))
    exact(e)
    expect(getSearch(e.state).count).toBe(1)
    insert(e, ' by ferry', at(e, 'boat', 4))
    exact(e)
    expect(getSearch(e.state).count).toBe(2)
    e.commands.undo()
    e.commands.undo()
    exact(e)
    expect(getSearch(e.state).count).toBe(2)
    e.destroy()
  })

  it('moves the matches after the caret with the text, and keeps which one is current', () => {
    const e = make(TEXT)
    setSearch(e.view, { query: 'Mara' })
    searchStep(e.view, 1)
    expect(getSearch(e.state).current).toBe(1)
    const before = getSearch(e.state).matches[1]!
    insert(e, 'Then ', at(e, 'The ferry'))
    exact(e)
    const s = getSearch(e.state)
    expect(s.current).toBe(1)
    expect(s.matches[1]).toEqual({ from: before.from + 5, to: before.to + 5 })
    // Typing in another paragraph, before every match of the second one.
    insert(e, 'Well. ', at(e, 'Mara took'))
    exact(e)
    expect(getSearch(e.state).current).toBe(1)
    expect(texts(e)).toEqual(['Mara', 'Mara'])
    e.destroy()
  })

  it('keeps the current match within the count when matches go', () => {
    const e = make('a b a b a\n')
    setSearch(e.view, { query: 'a' })
    searchStep(e.view, -1)
    expect(getSearch(e.state).current).toBe(2)
    e.view.dispatch(e.state.tr.delete(e.state.doc.content.size - 2, e.state.doc.content.size - 1))
    exact(e)
    expect(getSearch(e.state).current).toBe(1)
    e.view.dispatch(e.state.tr.delete(1, e.state.doc.content.size - 1))
    exact(e)
    expect(getSearch(e.state)).toMatchObject({ count: 0, current: -1 })
    insert(e, 'a', 1)
    exact(e)
    expect(getSearch(e.state)).toMatchObject({ count: 1, current: 0 })
    e.destroy()
  })

  it('finds a match made by joining two paragraphs, and loses one cut by a split', () => {
    const e = make('Mara took the fer\n\nry home. The ferry was late.\n')
    setSearch(e.view, { query: 'ferry' })
    expect(getSearch(e.state).count).toBe(1)
    e.commands.setTextSelection(at(e, 'ry home'))
    e.commands.joinBackward()
    exact(e)
    expect(getSearch(e.state).count).toBe(2)
    e.commands.setTextSelection(at(e, 'ferry was', 3))
    e.commands.splitBlock()
    exact(e)
    expect(getSearch(e.state).count).toBe(1)
    e.commands.undo()
    exact(e)
    expect(getSearch(e.state).count).toBe(2)
    e.destroy()
  })

  it('follows a paragraph deleted, a text put in from outside, and lists', () => {
    const e = make(`${TEXT}\n- Mara one\n- two\n\n> Mara said.\n`)
    setSearch(e.view, { query: 'Mara' })
    expect(getSearch(e.state).count).toBe(4)
    let second = { from: 0, to: 0 }
    e.state.doc.descendants((n, p) => {
      if (n.isTextblock && n.textContent.startsWith('The ferry'))
        second = { from: p, to: p + n.nodeSize }
    })
    e.view.dispatch(e.state.tr.delete(second.from, second.to))
    exact(e)
    expect(getSearch(e.state).count).toBe(3)
    e.commands.undo()
    exact(e)
    e.commands.setContent('<p>Only Mara.</p><p>And Mara.</p>')
    exact(e)
    expect(getSearch(e.state).count).toBe(2)
    e.destroy()
  })

  it('keeps matches that run across bold and italics', () => {
    const e = make('Mara ran. *Ma*ra **ran** again.\n\n[Mara](x) left.\n')
    setSearch(e.view, { query: 'mara ran' })
    expect(getSearch(e.state).count).toBe(2)
    // Bold put on half a match changes no text: the match stays.
    e.view.dispatch(e.state.tr.addMark(3, 8, e.state.schema.marks.bold!.create()))
    exact(e)
    expect(getSearch(e.state).count).toBe(2)
    insert(e, 'Mara ran. ', at(e, ' left', 5))
    exact(e)
    expect(getSearch(e.state).count).toBe(3)
    insert(e, '-', at(e, 'ra', 0))
    exact(e)
    e.destroy()
  })

  it('holds the case, whole word and regular expression options', () => {
    const e = make('Its tale. It’s late. Bits of it.\n\nSecond: “Its own” way.\n')
    const tries: SearchQuery[] = [
      { query: 'its', wholeWord: true },
      { query: 'Its', caseSensitive: true },
      { query: "it's" },
      { query: '(\\w+)s\\b', regex: true },
      { query: '"(.+?)"', regex: true },
      { query: '^\\w+', regex: true },
      { query: '(?<=: )\\S', regex: true },
    ]
    for (const q of tries) {
      setSearch(e.view, q)
      exact(e)
      insert(e, ' Its bits', at(e, 'late', 4))
      exact(e)
      insert(e, 'x', at(e, 'Second', 0))
      exact(e)
      insert(e, 's', at(e, 'own', 3))
      exact(e)
      e.commands.undo()
      e.commands.undo()
      e.commands.undo()
      exact(e)
    }
    e.destroy()
  })

  it('replaces with the groups found before the writer typed elsewhere', () => {
    const e = make('First “one two” here.\n\nThen “three four” there.\n')
    setSearch(e.view, { query: '"(\\w+) (\\w+)"', regex: true })
    insert(e, 'Well. ', at(e, 'First'))
    exact(e)
    insert(e, ' Yes', at(e, 'there', 5))
    exact(e)
    expect(replaceAll(e.view, '$2-$1')).toBe(2)
    expect(editorMarkdown(e)).toBe('Well. First two-one here.\n\nThen four-three there Yes.\n')
    exact(e)
    e.destroy()
  })

  it('replaces one and all as before, after typing', () => {
    const e = make('Old *Mara* and Mara and Mara.\n\nMara again.\n')
    setSearch(e.view, { query: 'Mara' })
    insert(e, 'So. ', at(e, 'Old'))
    replaceCurrent(e.view, 'Maya')
    exact(e)
    expect(getSearch(e.state)).toMatchObject({ count: 3, current: 0 })
    expect(editorMarkdown(e)).toBe('So. Old *Maya* and Mara and Mara.\n\nMara again.\n')
    insert(e, 'Mara ', at(e, 'again'))
    exact(e)
    expect(replaceAll(e.view, 'Maya')).toBe(4)
    exact(e)
    expect(getSearch(e.state)).toMatchObject({ count: 0, current: -1 })
    expect(editorMarkdown(e)).toBe('So. Old *Maya* and Maya and Maya.\n\nMaya Maya again.\n')
    e.commands.undo()
    exact(e)
    expect(getSearch(e.state).count).toBeGreaterThan(0)
    e.destroy()
  })

  it('stops counting at the same match as a search of the whole text', () => {
    const e = make(Array.from({ length: 130 }, () => 'a '.repeat(40).trim()).join('\n\n'))
    setSearch(e.view, { query: 'a' })
    expect(getSearch(e.state)).toMatchObject({ count: 5000, capped: true })
    insert(e, 'a a ', 1)
    exact(e)
    expect(getSearch(e.state).capped).toBe(true)
    // Under the cut, then over it again.
    e.view.dispatch(e.state.tr.delete(1, 41 * 20))
    exact(e)
    expect(getSearch(e.state).capped).toBe(false)
    insert(e, 'b', 1)
    exact(e)
    insert(e, ' a'.repeat(400), 2)
    exact(e)
    expect(getSearch(e.state).capped).toBe(true)
    e.destroy()
  }, 60_000)

  it('says a pattern cannot be read through typing, and nothing without a query', () => {
    const e = make(TEXT)
    setSearch(e.view, { query: '(', regex: true })
    insert(e, 'x', 1)
    expect(getSearch(e.state)).toMatchObject({ count: 0, current: -1, invalid: true })
    setSearch(e.view, null)
    insert(e, 'x', 1)
    expect(getSearch(e.state)).toMatchObject({ count: 0, current: -1, invalid: false })
    expect(searchKey.getState(e.state)!.decos.find()).toEqual([])
    e.destroy()
  })

  it('stays exact through a long run of edits of every kind', () => {
    const e = make(
      Array.from(
        { length: 24 },
        (_, i) => `Mara ${i} took the *fer*ry to the far shore, and the rain fell on Mara.`,
      ).join('\n\n') + '\n\n- one ferry\n- two\n\n> The ferry left.\n',
    )
    // A small generator with a seed: the same run every time.
    let seed = 7
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % n
    }
    const inText = () => {
      const spots: number[] = []
      e.state.doc.descendants((n, p) => {
        if (n.isTextblock) spots.push(p + 1 + rnd(n.content.size + 1))
      })
      return spots[rnd(spots.length)]!
    }
    const queries: SearchQuery[] = [
      { query: 'ferry' },
      { query: 'mara', wholeWord: true },
      { query: 'the (\\w+)', regex: true },
      { query: 'r' },
    ]
    for (const q of queries) {
      setSearch(e.view, q)
      for (let i = 0; i < 120; i++) {
        const pos = inText()
        e.commands.setTextSelection(pos)
        switch (rnd(9)) {
          case 0:
            e.commands.splitBlock()
            break
          case 1:
            e.commands.joinBackward()
            break
          case 2:
            e.commands.joinForward()
            break
          case 3: {
            const to = Math.min(pos + rnd(60), e.state.doc.content.size - 1)
            e.view.dispatch(e.state.tr.delete(pos, to))
            break
          }
          case 4:
            e.commands.undo()
            break
          case 5:
            searchStep(e.view, rnd(2) ? 1 : -1)
            break
          case 6:
            insert(e, ['ferry', 'Mara ', 'the ', 'r', ' '][rnd(5)]!, pos)
            break
          case 7:
            replaceCurrent(e.view, ['Mara', 'x', ''][rnd(3)]!)
            break
          default:
            insert(e, 'fery'[rnd(4)]!, pos)
        }
        exact(e)
      }
    }
    e.destroy()
  }, 60_000)

  it('stays exact at the limit of matches, through a long run of edits', () => {
    // 5,160 letters to find, and line breaks a pattern runs over (it is cut there, in pieces).
    const e = make(
      Array.from({ length: 129 }, (_, i) =>
        i % 9 ? 'a '.repeat(40).trim() : `${'a '.repeat(20)}a\\\n${'a '.repeat(19).trim()}`,
      ).join('\n\n'),
    )
    let seed = 11
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % n
    }
    const blocksOf = () => {
      const out: { from: number; to: number }[] = []
      e.state.doc.descendants((n, p) => {
        if (n.isTextblock) out.push({ from: p, to: p + n.nodeSize })
      })
      return out
    }
    const queries: SearchQuery[] = [{ query: 'a' }, { query: '[a\\s]{1,3}', regex: true }]
    for (const q of queries) {
      setSearch(e.view, q)
      exact(e)
      for (let i = 0; i < 80; i++) {
        const all = blocksOf()
        // Mostly near the place where the search stops, and at both ends of the text.
        const b = all[[0, all.length - 1, all.length - 2 - rnd(8), rnd(all.length)][rnd(4)]!]!
        const pos = b.from + 1 + rnd(b.to - b.from - 1)
        e.commands.setTextSelection(pos)
        switch (rnd(8)) {
          case 0:
            e.commands.splitBlock()
            break
          case 1:
            e.commands.joinBackward()
            break
          case 2:
            e.view.dispatch(e.state.tr.delete(b.from, b.to))
            break
          case 3:
            e.view.dispatch(e.state.tr.delete(pos, Math.min(pos + rnd(30), b.to - 1)))
            break
          case 4:
            e.commands.undo()
            break
          case 5:
            insert(e, ' a'.repeat(rnd(200)), pos)
            break
          case 6:
            searchStep(e.view, -1)
            break
          default:
            insert(e, 'ab '[rnd(3)]!, pos)
        }
        exact(e)
      }
    }
    e.destroy()
  }, 60_000)
})
