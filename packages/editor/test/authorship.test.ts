// @vitest-environment happy-dom
import { tallyWords } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { replaceInDoc, ShiroAi } from '../src/ai'
import {
  authorshipInfo,
  loadRuns,
  markdownPlainText,
  pasteSource,
  plainSegments,
  readRuns,
  showAuthorship,
} from '../src/authorship'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { acceptGhost, setGhost, ShiroGhost } from '../src/ghost'
import { sceneRange } from '../src/scenes'

const make = (markdown: string, onChange?: () => void) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
    extensions: [ShiroAi, ShiroGhost],
    ...(onChange ? { onChange } : {}),
  })

const endOf = (e: ReturnType<typeof make>) => e.state.doc.content.size - 1
const type = (e: ReturnType<typeof make>, text: string, at = endOf(e)) =>
  e.view.dispatch(e.state.tr.insertText(text, at))
const clipboard = (data: Record<string, string>) =>
  ({ clipboardData: { getData: (t: string) => data[t] ?? '' } }) as unknown as ClipboardEvent

describe('plain text', () => {
  it('is the same from the editor and from the Markdown', () => {
    const md =
      '# Part one\n\nMara *ran* to the [quay](x).\\\nThe ferry was gone.[^1]\n\n***\n\n> A letter.\n\n- one\n- two\n\n[^1]: A note.\n'
    const e = make(md)
    expect(plainSegments(e.state.doc).text).toBe(markdownPlainText(md))
    expect(markdownPlainText(md)).toBe(
      'Part one\nMara ran to the quay.\nThe ferry was gone.\n\nA letter.\none\ntwo',
    )
    e.destroy()
  })
})

describe('recording', () => {
  it('marks typing, keeps the Markdown as it was', () => {
    const e = make('Mara *ran*.\n')
    type(e, ' Fast', 9)
    const { text, runs } = readRuns(e.state)
    expect(text).toBe('Mara ran Fast.')
    expect(runs).toEqual([{ from: 8, to: 13, o: 'typed' }])
    expect(editorMarkdown(e)).toBe('Mara *ran Fast*.\n')
    e.destroy()
  })

  it('leaves a dead key composing, and marks the letter once it is composed', () => {
    const e = make('Peut\n')
    type(e, ' p')
    const view = e.view as unknown as { input: { composing: boolean } }
    // compositionstart, then the "^" the browser shows while the dead key waits for its letter.
    view.input.composing = true
    const at = endOf(e)
    e.view.dispatch(e.state.tr.insertText('^', at).setMeta('composition', 1))
    // Setting the stored marks now would end the composition, and the writer would get "^e".
    expect(e.state.storedMarks).toBeNull()
    expect(e.view.composing).toBe(true)
    e.view.dispatch(e.state.tr.insertText('ê', at, at + 1).setMeta('composition', 1))
    expect(e.view.composing).toBe(true)
    view.input.composing = false
    e.view.dispatch(e.state.tr.setMeta('compositionEnd', true))
    const { text, runs } = readRuns(e.state)
    expect(text).toBe('Peut pê')
    expect(runs).toEqual([{ from: 4, to: 7, o: 'typed' }])
    expect(e.state.storedMarks?.map((m) => m.type.name)).toContain('authorship')
    e.destroy()
  })

  it('marks ghost text and rewrites as Shiro’s, with the model', () => {
    const e = make('Mara ran.\n')
    setGhost(e.view, { pos: endOf(e), text: ' The ferry was gone.' })
    acceptGhost(e.view, 'all', { o: 'generated', src: 'model-x', via: 'ghost' })
    let r = readRuns(e.state)
    expect(r.runs).toHaveLength(1)
    const id = r.runs[0]!.id!
    expect(r.runs[0]).toMatchObject({ o: 'generated', from: 9 })
    expect(r.events[id]).toMatchObject({ o: 'generated', src: 'model-x', via: 'ghost', chars: 20 })
    expect(tallyWords(r.text, r.runs, r.events).generated).toBe(4)

    replaceInDoc(e.view, 'Mara ran.', 'Mara walked.', { o: 'assisted', src: 'model-y' })
    r = readRuns(e.state)
    expect(r.runs.map((x) => x.o)).toEqual(['assisted', 'generated'])

    // Typing inside Shiro's passage: edited, and the writer's letters are typed.
    type(e, ' old', r.text.indexOf('ferry') + 1 - 1)
    r = readRuns(e.state)
    expect(tallyWords(r.text, r.runs, r.events)).toMatchObject({ edited: 4, typed: 1 })
    showAuthorship(e.view, true)
    expect(authorshipInfo(e.state, id).edited).toBe(true)
    expect(e.view.dom.querySelector('.au-edited')).not.toBeNull()
    expect(e.view.dom.getAttribute('data-provenance')).toBe('on')
    e.destroy()
  })

  it('keeps smart typography working while it marks what is typed', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Mara ran.\n',
      lang: 'en',
    })
    loadRuns(e.view, [{ runs: [{ from: 0, to: 9, o: 'generated', id: 'g' }], events: {} }])
    e.commands.setTextSelection(6)
    for (const ch of '"so" ') {
      const { from, to } = e.state.selection
      const handled = e.view.someProp('handleTextInput', (f) =>
        f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)),
      )
      if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to))
    }
    const r = readRuns(e.state)
    expect(r.text).toBe('Mara “so” ran.')
    expect(r.runs).toEqual([
      // The quote rule rewrites the space before it too.
      { from: 0, to: 4, o: 'generated', id: 'g' },
      { from: 4, to: 10, o: 'typed' },
      { from: 10, to: 14, o: 'generated', id: 'g' },
    ])
    e.destroy()
  })

  it('marks pasted text with the app it came from', () => {
    const e = make('Mara ran.\n')
    e.commands.setTextSelection(endOf(e))
    const html = '<meta charset="utf-8"><b id="docs-internal-guid-1">The ferry.</b>'
    e.view.pasteHTML(html, clipboard({ 'text/plain': 'The ferry.', 'text/html': html }))
    const r = readRuns(e.state)
    const p = r.runs.find((x) => x.o === 'pasted')!
    expect(r.events[p.id!]).toMatchObject({ o: 'pasted', src: 'gdocs', via: 'paste' })
    e.destroy()
  })

  it('does not trust origins claimed by a clipboard from elsewhere', () => {
    const e = make('Mara ran.\n')
    e.commands.setTextSelection(endOf(e))
    e.view.pasteHTML(
      '<p><span data-o="typed">Not mine.</span></p>',
      clipboard({ 'text/plain': 'Not mine.' }),
    )
    expect(readRuns(e.state).runs.every((r) => r.o === 'pasted')).toBe(true)
    e.destroy()
  })

  it('names apps from the clipboard', () => {
    expect(pasteSource('')).toBe('plain')
    expect(pasteSource('<html xmlns:w="urn:schemas-microsoft-com:office:word">')).toBe('word')
    expect(pasteSource('<meta name="Generator" content="Cocoa HTML Writer">')).toBe('cocoa')
    expect(pasteSource('<meta name="generator" content="Ulysses">')).toBe('Ulysses')
    expect(pasteSource('<p>hi</p>')).toBe('web')
  })

  it('puts saved origins back without an edit, and undo keeps them', () => {
    let changes = 0
    const e = make('Mara ran. The ferry was gone.\n', () => changes++)
    loadRuns(e.view, [
      {
        runs: [
          { from: 0, to: 9, o: 'typed' },
          { from: 9, to: 29, o: 'generated', id: 'g1' },
        ],
        events: { g1: { at: '', o: 'generated', chars: 20 } },
      },
    ])
    expect(changes).toBe(0)
    expect(readRuns(e.state).runs).toHaveLength(2)
    e.commands.setTextSelection({ from: 11, to: 15 })
    e.commands.deleteSelection()
    e.commands.undo()
    expect(readRuns(e.state).runs).toEqual([
      { from: 0, to: 9, o: 'typed' },
      { from: 9, to: 29, o: 'generated', id: 'g1' },
    ])
    e.destroy()
  })

  it('reads and loads one scene of the continuous view', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
      typography: false,
      scenes: [
        { id: 'a', title: 'A', markdown: 'First scene.\n' },
        { id: 'b', title: 'B', markdown: 'Second scene.\n' },
      ],
    })
    const range = sceneRange(e.state, 'b')!
    loadRuns(e.view, [{ range, runs: [{ from: 0, to: 6, o: 'pasted', id: 'p' }], events: {} }])
    const r = readRuns(e.state, sceneRange(e.state, 'b')!)
    expect(r.text).toBe('Second scene.')
    expect(r.runs).toEqual([{ from: 0, to: 6, o: 'pasted', id: 'p' }])
    expect(readRuns(e.state, sceneRange(e.state, 'a')!).runs).toEqual([])
    e.destroy()
  })
})
