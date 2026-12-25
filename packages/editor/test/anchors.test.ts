// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  findAllInDoc,
  findInDoc,
  proposalRange,
  replaceInDoc,
  selectedText,
  setAiProposals,
  ShiroAi,
} from '../src/ai'
import { commentRange, setComments, ShiroComments } from '../src/comments'
import { createSceneEditor, editorMarkdown } from '../src/editor'

const make = (markdown: string, detached?: (ids: string[]) => void) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions: [ShiroAi, ShiroComments.configure({ onDetached: detached })],
  })

const TWO = 'First paragraph ends here.\n\nSecond paragraph starts here.\n'

describe('anchors across paragraphs', () => {
  it('finds a quote that runs over a paragraph break', () => {
    const e = make(TWO)
    const r = findInDoc(e.state, 'ends here.\n\nSecond paragraph')
    expect(r).not.toBeNull()
    expect(e.state.doc.textBetween(r!.from, r!.to, '|')).toBe('ends here.|Second paragraph')
    e.destroy()
  })

  it('finds every occurrence, and the one nearest a position', () => {
    const e = make('The door. The door. The door.\n')
    const all = findAllInDoc(e.state, 'The door')
    expect(all).toHaveLength(3)
    expect(findInDoc(e.state, 'The door', all[2]!.from - 1)).toEqual(all[2])
    e.destroy()
  })

  it('draws and applies a rewrite of two paragraphs where they are', () => {
    const e = make(`Intro.\n\n${TWO}\nOutro.\n`)
    e.commands.setTextSelection({ from: 9, to: 66 })
    const old = selectedText(e.state)
    const { from, to } = e.state.selection
    setAiProposals(e.view, [{ id: 'p', old, new: 'One merged paragraph.', from, to }])
    expect(e.view.dom.querySelectorAll('.ai-old').length).toBeGreaterThan(0)
    expect(proposalRange(e.state, 'p')).toEqual({ from, to })
    // Typing before it moves it along.
    e.view.dispatch(e.state.tr.insertText('New. ', 1))
    const r = proposalRange(e.state, 'p')!
    expect(r.from).toBe(from + 5)
    expect(replaceInDoc(e.view, old, 'One merged paragraph.', undefined, r)).toBe(true)
    expect(editorMarkdown(e)).toBe('New. Intro.\n\nOne merged paragraph.\n\nOutro.\n')
    e.destroy()
  })

  it('anchors a repeated phrase to the one selected', () => {
    const e = make('The door. The door. The door.\n')
    const third = findAllInDoc(e.state, 'The door')[2]!
    setAiProposals(e.view, [{ id: 'p', old: 'The door', new: 'A gate', ...third }])
    expect(replaceInDoc(e.view, 'The door', 'A gate', undefined, proposalRange(e.state, 'p'))).toBe(
      true,
    )
    expect(editorMarkdown(e)).toBe('The door. The door. A gate.\n')
    e.destroy()
  })

  it('gives fixes with the same text distinct occurrences', () => {
    const e = make('teh cat and teh dog\n')
    setAiProposals(e.view, [
      { id: 'a', old: 'teh', new: 'the' },
      { id: 'b', old: 'teh', new: 'the' },
    ])
    expect(proposalRange(e.state, 'a')!.from).not.toBe(proposalRange(e.state, 'b')!.from)
    e.destroy()
  })
})

describe('comment anchors', () => {
  it('highlights a comment on two paragraphs and follows edits', () => {
    const e = make(TWO)
    setComments(e.view, [{ id: 'c', quote: 'ends here.\n\nSecond' }], null)
    expect(e.view.dom.querySelectorAll('.comment-mark').length).toBe(2)
    const before = commentRange(e.state, 'c')!
    e.view.dispatch(e.state.tr.insertText('X', 1))
    expect(commentRange(e.state, 'c')!.from).toBe(before.from + 1)
    e.destroy()
  })

  it('stays on the occurrence it was made on', () => {
    const e = make('Rain. Rain. Rain.\n')
    const second = findAllInDoc(e.state, 'Rain')[1]!
    setComments(e.view, [{ id: 'c', quote: 'Rain', ...second }], null)
    expect(commentRange(e.state, 'c')).toEqual(second)
    e.destroy()
  })

  it('keeps two comments on the same passage both on it', async () => {
    let detached: string[] = []
    const e = make('The pier was empty. She looked everywhere for the ferry.\n', (ids) => {
      detached = ids
    })
    const quote = 'She looked everywhere for the ferry'
    setComments(
      e.view,
      [
        { id: 'ana', quote },
        { id: 'ben', quote },
      ],
      null,
    )
    await Promise.resolve()
    const at = findInDoc(e.state, quote)
    expect(commentRange(e.state, 'ana')).toEqual(at)
    expect(commentRange(e.state, 'ben')).toEqual(at)
    expect(detached).toEqual([])
    // Both follow an edit before them.
    e.view.dispatch(e.state.tr.insertText('Dawn. ', 1))
    expect(commentRange(e.state, 'ana')).toEqual({ from: at!.from + 6, to: at!.to + 6 })
    expect(commentRange(e.state, 'ben')).toEqual(commentRange(e.state, 'ana'))
    e.destroy()
  })

  it('anchors a passage inside, or across the end of, one already commented', () => {
    const e = make('The pier was empty. She looked everywhere for the ferry, twice.\n')
    setComments(
      e.view,
      [
        { id: 'whole', quote: 'She looked everywhere for the ferry' },
        { id: 'start', quote: 'She looked everywhere' },
        { id: 'inside', quote: 'looked everywhere' },
        { id: 'across', quote: 'for the ferry, twice' },
      ],
      null,
    )
    const reads = (id: string) => {
      const r = commentRange(e.state, id)
      return r && e.state.doc.textBetween(r.from, r.to)
    }
    expect(reads('whole')).toBe('She looked everywhere for the ferry')
    expect(reads('start')).toBe('She looked everywhere')
    expect(reads('inside')).toBe('looked everywhere')
    expect(reads('across')).toBe('for the ferry, twice')
    e.destroy()
  })

  it('gives same words said twice to two comments, then shares them', () => {
    const e = make('Rain. Rain.\n')
    const [first, second] = findAllInDoc(e.state, 'Rain')
    setComments(
      e.view,
      [
        { id: 'a', quote: 'Rain' },
        { id: 'b', quote: 'Rain' },
        { id: 'c', quote: 'Rain' },
      ],
      null,
    )
    expect(commentRange(e.state, 'a')).toEqual(first)
    expect(commentRange(e.state, 'b')).toEqual(second)
    expect(commentRange(e.state, 'c')).toEqual(first)
    e.destroy()
  })

  it('keeps two comments made on the same occurrence of repeated words on it', () => {
    const e = make('Rain. Rain. Rain.\n')
    const second = findAllInDoc(e.state, 'Rain')[1]!
    setComments(
      e.view,
      [
        { id: 'a', quote: 'Rain', from: second.from },
        { id: 'b', quote: 'Rain', from: second.from },
      ],
      null,
    )
    expect(commentRange(e.state, 'a')).toEqual(second)
    expect(commentRange(e.state, 'b')).toEqual(second)
    e.destroy()
  })

  it('is detached when its passage is gone, never moved elsewhere', async () => {
    let detached: string[] = []
    const e = make('Keep this. Cut this.\n', (ids) => (detached = ids))
    setComments(e.view, [{ id: 'c', quote: 'Cut this.' }], null)
    const r = commentRange(e.state, 'c')!
    e.view.dispatch(e.state.tr.delete(r.from, r.to))
    await Promise.resolve()
    expect(commentRange(e.state, 'c')).toBeNull()
    expect(detached).toEqual(['c'])
    e.destroy()
  })
})
