// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { undo } from '@tiptap/pm/history'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import {
  clearRevisionPass,
  loadRevisionRuns,
  readRevisionRuns,
  restoreDeleted,
  revisionAt,
  revisionKey,
  setRevisionPass,
  showRevisions,
} from '../src/revision'
import { sceneRange } from '../src/scenes'

// Editors are destroyed after each test: a live view's DOM observer runs on a timer, and one
// that fires after the test environment is torn down fails the run with "document is not defined".
const live: { destroy(): void }[] = []
afterEach(() => {
  for (const e of live.splice(0)) e.destroy()
})
const keep = <T extends { destroy(): void }>(e: T) => (live.push(e), e)
const make = (markdown: string, onChange?: () => void) =>
  keep(
    createSceneEditor({
      element: document.createElement('div'),
      markdown,
      lang: 'en',
      typography: false,
      ...(onChange ? { onChange } : {}),
    }),
  )
type Ed = ReturnType<typeof make>

/** The position just after the first occurrence of `text`. */
const after = (e: Ed, text: string) => {
  let found = -1
  e.state.doc.descendants((n, pos) => {
    if (found >= 0 || !n.isText) return found < 0
    const i = n.text!.indexOf(text)
    if (i >= 0) found = pos + i + text.length
    return false
  })
  if (found < 0) throw new Error(`no "${text}"`)
  return found
}
const type = (e: Ed, text: string, at: number) => e.view.dispatch(e.state.tr.insertText(text, at))
const del = (e: Ed, from: number, to: number) => e.view.dispatch(e.state.tr.delete(from, to))
const runs = (e: Ed) => readRevisionRuns(e.state)

describe('revision colours', () => {
  it('colours nothing outside a pass', () => {
    const e = make('The ferry left at dusk.')
    type(e, ' Slowly.', after(e, 'dusk.'))
    expect(runs(e).runs).toEqual([])
  })

  it('colours what is typed in the active pass, and keeps the Markdown clean', () => {
    const e = make('The ferry left at dusk.')
    setRevisionPass(e.view, 'line', { line: 'ochre' })
    type(e, ' Slowly.', after(e, 'dusk.'))
    const r = runs(e)
    expect(r.text).toBe('The ferry left at dusk. Slowly.')
    expect(r.runs).toEqual([{ from: 23, to: 31, pass: 'line' }])
    expect(editorMarkdown(e)).toBe('The ferry left at dusk. Slowly.\n')
    expect(revisionAt(e.state, after(e, 'Slow'))).toBe('line')
    // Shown as a decoration with the pass's colour.
    expect(e.view.dom.querySelector('.rv')?.getAttribute('data-rv')).toBe('ochre')
    expect(e.view.dom.getAttribute('data-revise')).toBe('line')
  })

  it('keeps deleted text, joins a word deleted letter by letter, and drops its own new words', () => {
    const e = make('She felt tired. The ferry left.')
    setRevisionPass(e.view, 'line', { line: 'ochre' })
    // Backspace "tired" one letter at a time.
    const end = after(e, 'tired')
    for (let i = 0; i < 5; i++) del(e, end - i - 1, end - i)
    expect(runs(e).deleted).toMatchObject([{ text: 'tired', pass: 'line', at: 9 }])
    // Writing then deleting new words leaves nothing behind.
    type(e, 'weary', after(e, 'felt '))
    const w = after(e, 'weary')
    del(e, w - 5, w)
    expect(runs(e).deleted.map((d) => d.text)).toEqual(['tired'])
    expect(runs(e).runs).toEqual([])
    expect(e.view.dom.querySelector('del.rv-del')?.textContent).toBe('tired')
  })

  it('puts deleted text back, uncoloured, with one click', () => {
    const e = make('The ferry left at dusk.')
    setRevisionPass(e.view, 'line', { line: 'ochre' })
    const a = after(e, 'The ')
    del(e, a, a + 'ferry '.length)
    expect(editorMarkdown(e)).toBe('The left at dusk.\n')
    const [d] = runs(e).deleted
    expect(restoreDeleted(e.view, d!.id)).toBe(true)
    expect(editorMarkdown(e)).toBe('The ferry left at dusk.\n')
    expect(runs(e)).toMatchObject({ runs: [], deleted: [] })
  })

  it('takes the struck copy away when undo puts the text back', () => {
    const e = make('The ferry left at dusk.')
    setRevisionPass(e.view, 'line', {})
    const a = after(e, 'The ')
    del(e, a, a + 6)
    expect(runs(e).deleted).toHaveLength(1)
    undo(e.state, e.view.dispatch)
    expect(editorMarkdown(e)).toBe('The ferry left at dusk.\n')
    expect(runs(e).deleted).toEqual([])
  })

  it('hides and clears colours per pass without touching the text', () => {
    const e = make('One. Two.')
    setRevisionPass(e.view, 'scene', { scene: 'moss', line: 'ochre' })
    type(e, ' Three.', after(e, 'Two.'))
    setRevisionPass(e.view, 'line')
    type(e, ' Four.', after(e, 'Three.'))
    expect(runs(e).runs.map((r) => r.pass)).toEqual(['scene', 'line'])
    // Earlier passes are dimmed; current-only hides them.
    expect(e.view.dom.querySelectorAll('.rv-old')).toHaveLength(1)
    showRevisions(e.view, 'current')
    expect(e.view.dom.querySelectorAll('.rv')).toHaveLength(1)
    showRevisions(e.view, 'hidden')
    expect(e.view.dom.querySelectorAll('.rv')).toHaveLength(0)
    expect(runs(e).runs).toHaveLength(2)
    clearRevisionPass(e.view, 'scene')
    expect(runs(e).runs.map((r) => r.pass)).toEqual(['line'])
    clearRevisionPass(e.view, null)
    expect(runs(e).runs).toEqual([])
    expect(editorMarkdown(e)).toBe('One. Two. Three. Four.\n')
  })

  it('saves and loads over plain text, without counting as an edit', () => {
    let changes = 0
    const e = make('First line.\n\nSecond line.', () => changes++)
    loadRevisionRuns(e.view, [
      {
        runs: [{ from: 12, to: 18, pass: 'line' }],
        deleted: [{ id: 'x', at: 11, text: ' Gone.', pass: 'line' }],
      },
    ])
    expect(changes).toBe(0)
    expect(runs(e)).toEqual({
      text: 'First line.\nSecond line.',
      runs: [{ from: 12, to: 18, pass: 'line' }],
      deleted: [{ id: 'x', at: 11, text: ' Gone.', pass: 'line' }],
    })
    expect(revisionKey.getState(e.state)!.runs[0]).toBeTruthy()
  })

  it('works per scene in the continuous view', () => {
    const e = keep(
      createSceneEditor({
        element: document.createElement('div'),
        markdown: '',
        lang: 'en',
        typography: false,
        scenes: [
          { id: 'a', title: 'A', markdown: 'Alpha.' },
          { id: 'b', title: 'B', markdown: 'Beta.' },
        ],
      }),
    )
    setRevisionPass(e.view, 'line', {})
    type(e, ' More.', after(e, 'Beta.'))
    const ra = sceneRange(e.state, 'a')!
    const rb = sceneRange(e.state, 'b')!
    expect(readRevisionRuns(e.state, ra).runs).toEqual([])
    expect(readRevisionRuns(e.state, rb)).toMatchObject({
      text: 'Beta. More.',
      runs: [{ from: 5, to: 11, pass: 'line' }],
    })
  })
})
