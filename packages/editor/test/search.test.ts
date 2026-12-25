// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import {
  findFolded,
  getSearch,
  getSpot,
  replaceAll,
  replaceCurrent,
  searchStep,
  setSearch,
  spotlight,
} from '../src/search'

const make = (markdown: string) =>
  createSceneEditor({ element: document.createElement('div'), markdown, lang: 'en' })

describe('find in the scene', () => {
  it('highlights every match and counts them, across emphasis', () => {
    const e = make('Mara ran. *Ma*ra **ran** again. MARA.\n\n[Mara](x) left.\n')
    setSearch(e.view, { query: 'mara ran' })
    expect(getSearch(e.state).count).toBe(2)
    expect(e.view.dom.querySelectorAll('.search-match').length).toBeGreaterThan(1)
    setSearch(e.view, { query: 'Mara', caseSensitive: true })
    expect(getSearch(e.state).count).toBe(3)
    e.destroy()
  })

  it('matches curly quotes with straight ones, and whole words', () => {
    const e = make('It’s here. Its there. Bits.\n')
    setSearch(e.view, { query: "it's" })
    expect(getSearch(e.state).count).toBe(1)
    setSearch(e.view, { query: 'its', wholeWord: true })
    expect(getSearch(e.state).count).toBe(1)
    e.destroy()
  })

  it('steps through matches and wraps', () => {
    const e = make('a b a b a\n')
    setSearch(e.view, { query: 'a' })
    searchStep(e.view, 1)
    searchStep(e.view, 1)
    expect(getSearch(e.state).current).toBe(2)
    searchStep(e.view, 1)
    expect(getSearch(e.state).current).toBe(0)
    searchStep(e.view, -1)
    expect(getSearch(e.state).current).toBe(2)
    e.destroy()
  })

  it('replaces one keeping its marks, and all in one undo step', () => {
    const e = make('Old *Mara* and Mara and Mara.\n')
    setSearch(e.view, { query: 'Mara' })
    replaceCurrent(e.view, 'Maya')
    expect(editorMarkdown(e)).toBe('Old *Maya* and Mara and Mara.\n')
    expect(replaceAll(e.view, 'Maya')).toBe(2)
    expect(editorMarkdown(e)).toBe('Old *Maya* and Maya and Maya.\n')
    e.commands.undo()
    expect(editorMarkdown(e)).toBe('Old *Maya* and Mara and Mara.\n')
    e.destroy()
  })

  it('fills in groups from a regular expression and says when it cannot be read', () => {
    const e = make('Mr Smith and Mr Jones.\n')
    setSearch(e.view, { query: 'Mr (\\w+)', regex: true })
    expect(getSearch(e.state).count).toBe(2)
    replaceAll(e.view, '$1')
    expect(editorMarkdown(e)).toBe('Smith and Jones.\n')
    setSearch(e.view, { query: '(', regex: true })
    expect(getSearch(e.state).invalid).toBe(true)
    e.destroy()
  })
})

describe('replacing with a regular expression', () => {
  const plain = (markdown: string) =>
    createSceneEditor({
      element: document.createElement('div'),
      markdown,
      lang: 'en',
      typography: false,
    })

  it('keeps a footnote, a comment and a line break that the pattern runs over', () => {
    // Two spaces made one, a common clean-up: `\s` also matches what stands for a footnote.
    const e = plain('A claim.[^1]  Next sentence.\n\n[^1]: The source of the claim.\n')
    setSearch(e.view, { query: '\\s{2,}', regex: true })
    expect(replaceAll(e.view, ' ')).toBe(1)
    expect(editorMarkdown(e)).toBe(
      'A claim.[^1] Next sentence.\n\n[^1]: The source of the claim.\n',
    )
    e.destroy()

    const c = plain('One{>>check this<<}  two.  Three.\n')
    setSearch(c.view, { query: '\\W+', regex: true })
    replaceAll(c.view, ' ')
    expect(editorMarkdown(c)).toContain('{>>check this<<}')
    c.destroy()
  })

  it('fills in groups when the text has curly quotes', () => {
    const e = plain('He said don’t stop and don’t go.\n')
    setSearch(e.view, { query: "don't (\\w+)", regex: true })
    expect(replaceAll(e.view, 'do not $1')).toBe(2)
    expect(editorMarkdown(e)).toBe('He said do not stop and do not go.\n')
    e.destroy()
    // A group is put back as the text has it, curly quotes and all.
    const q = plain('She said “no” twice.\n')
    setSearch(q.view, { query: '"(\\w+)"', regex: true })
    replaceAll(q.view, '[$1] ($&)')
    expect(editorMarkdown(q)).toBe('She said [no] (“no”) twice.\n')
    q.destroy()
  })

  it('replaces what a lookbehind or a lookahead found', () => {
    const e = plain('Mr. Smith met Smith. Smith Jr. left.\n')
    setSearch(e.view, { query: '(?<=Mr\\. )Smith', regex: true })
    expect(replaceAll(e.view, 'Jones')).toBe(1)
    expect(editorMarkdown(e)).toBe('Mr. Jones met Smith. Smith Jr. left.\n')
    setSearch(e.view, { query: 'Smith(?= Jr)', regex: true })
    replaceCurrent(e.view, 'Brown')
    expect(editorMarkdown(e)).toBe('Mr. Jones met Smith. Brown Jr. left.\n')
    e.destroy()
  })

  it('reads `$$`, `$&` and a named group, and leaves an unknown group as typed', () => {
    const e = plain('Mara Vey.\n')
    setSearch(e.view, { query: '(?<first>\\w+) (\\w+)', regex: true })
    replaceAll(e.view, '$2, $<first> ($&) $$1 $9')
    expect(editorMarkdown(e)).toBe('Vey, Mara (Mara Vey) $1 $9.\n')
    e.destroy()
  })
})

describe('opened from search across the project', () => {
  it('finds the words ignoring case and accents, across emphasis', () => {
    const e = make('Élise waits *until* dawn.\n\nUntil Dawn, again.\n')
    const all = findFolded(e.state.doc, 'until dawn')
    expect(all).toHaveLength(2)
    expect(e.state.doc.textBetween(all[1]!.from, all[1]!.to)).toBe('Until Dawn')
    expect(findFolded(e.state.doc, 'elise')).toHaveLength(1)
    e.destroy()
  })

  it('lights the words with the caret after them, until the caret moves', () => {
    const e = make('One two three. Two again.\n')
    const m = findFolded(e.state.doc, 'two')[1]!
    spotlight(e.view, m)
    expect(getSpot(e.state)).toEqual(m)
    expect(e.state.selection.empty && e.state.selection.from === m.to).toBe(true)
    expect(e.view.dom.querySelector('.search-spot')?.textContent).toBe('Two')
    e.commands.setTextSelection(1)
    expect(getSpot(e.state)).toBeNull()
    expect(e.view.dom.querySelector('.search-spot')).toBeNull()
    e.destroy()
  })

  it('goes once the writer types after the words', () => {
    const e = make('Salt flats.\n')
    spotlight(e.view, findFolded(e.state.doc, 'salt')[0]!)
    e.commands.insertContent('y')
    expect(getSpot(e.state)).toBeNull()
    e.destroy()
  })
})
