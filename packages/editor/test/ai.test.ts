// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { aiKey, findInDoc, setAiMarks, setAiProposals, ShiroAi, textBeforeCursor } from '../src/ai'
import { createSceneEditor } from '../src/editor'

const make = (markdown: string) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions: [ShiroAi],
  })

describe('Shiro marks in the text', () => {
  it('finds a quote whatever its quotes, emphasis and spaces', () => {
    const e = make('He said “wait” and *left* the  room.\n')
    const r = findInDoc(e.state, 'said "wait" and left the room')
    expect(r).not.toBeNull()
    expect(e.state.doc.textBetween(r!.from, r!.to)).toBe('said “wait” and left the  room')
    expect(findInDoc(e.state, 'not there')).toBeNull()
    e.destroy()
  })

  it('underlines what Shiro wrote until the next keystroke', () => {
    const e = make('Mara ran. The ferry was gone.\n')
    setAiMarks(e.view, ['The ferry was gone.'])
    expect(e.view.dom.querySelector('.ai-mark')?.textContent).toBe('The ferry was gone.')
    e.view.dispatch(e.state.tr.insertText('!', 1))
    expect(e.view.dom.querySelector('.ai-mark')).toBeNull()
    e.destroy()
  })

  it('shows a proposal as old text struck through and new text after it', () => {
    const e = make('She looked everywhere for the ferry.\n')
    setAiProposals(e.view, [{ id: 't:0', old: 'looked everywhere for', new: 'searched for' }])
    expect(e.view.dom.querySelector('.ai-old')?.textContent).toBe('looked everywhere for')
    expect(e.view.dom.querySelector('.ai-new')?.textContent).toBe('searched for')
    expect(aiKey.getState(e.state)?.proposals).toHaveLength(1)
    e.destroy()
  })

  it('reads the text before the cursor', () => {
    const e = make('First paragraph.\n\nSecond one.\n')
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    expect(textBeforeCursor(e.state)).toBe('Second one.')
    e.destroy()
  })
})

describe('finding a quoted passage', () => {
  const text = (e: ReturnType<typeof make>, r: { from: number; to: number } | null) =>
    r ? e.state.doc.textBetween(r.from, r.to, ' ') : null

  it('finds one that holds a link, a name with underscores or an asterisk', () => {
    const e = make(
      'He saw [[Maya]] run to the door.\n\nThe file was my_notes_final, 2 * 3 pages.\n',
    )
    // As a reply quotes it, with or without the brackets.
    expect(text(e, findInDoc(e.state, 'He saw [[Maya]] run'))).toBe('He saw [[Maya]] run')
    expect(text(e, findInDoc(e.state, 'He saw Maya run'))).toBe('He saw [[Maya]] run')
    expect(text(e, findInDoc(e.state, 'my_notes_final'))).toBe('my_notes_final')
    expect(text(e, findInDoc(e.state, '2 * 3 pages'))).toBe('2 * 3 pages')
    expect(findInDoc(e.state, 'He saw Joss run')).toBeNull()
    e.destroy()
  })

  it('takes a link whole when the passage starts or ends at it', () => {
    const e = make('He saw [[Maya]] run to the door.\n')
    expect(text(e, findInDoc(e.state, 'He saw Maya'))).toBe('He saw [[Maya]]')
    expect(text(e, findInDoc(e.state, 'Maya run'))).toBe('[[Maya]] run')
    // The name alone is the name: what replaces it stays inside the link's brackets.
    expect(text(e, findInDoc(e.state, 'Maya'))).toBe('Maya')
    e.destroy()
  })
})
