// @vitest-environment happy-dom
// What the app tells the editor again after every save (the marks of the story, the revision
// pass, the prose report's settings), each list worked out anew: told as it already is, nothing
// is dispatched into the editor. Each dispatch drew the marks again, and one in the middle of a
// composition can end it.
import { PROSE_DEFAULTS } from '@shiro/core'
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { createSceneEditor } from '../src/editor'
import { ProseHighlights, proseKey, setProse } from '../src/prose'
import { setRevisionPass, showRevisions } from '../src/revision'
import { same } from '../src/same'
import { setStoryMarks, ShiroStoryMarks, type StoryMarkAnchor } from '../src/storymarks'

const made: Editor[] = []
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

function editor() {
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown: 'The ferry was late. Nobody waited.\n',
    lang: 'en',
    extensions: [
      ShiroStoryMarks,
      ProseHighlights.configure({
        analyze: null,
        onReport: () => {},
        onMark: () => {},
        describe: () => '',
      }),
    ],
  })
  made.push(e)
  let dispatched = 0
  e.on('transaction', () => dispatched++)
  return { e, count: () => dispatched }
}

describe('telling the editor what it already holds', () => {
  it('dispatches nothing for the same story marks, and draws a change', () => {
    const { e, count } = editor()
    const marks = (): StoryMarkAnchor[] => [
      { id: 'm1', quote: 'Nobody waited', label: 'Clue', color: 'var(--chart-2)', line: 'wavy' },
    ]
    setStoryMarks(e.view, marks())
    expect(count()).toBe(1)
    expect(e.view.dom.querySelector('.story-mark')?.textContent).toBe('Nobody waited')
    // The same list, as a new array of new objects.
    setStoryMarks(e.view, marks())
    setStoryMarks(e.view, marks())
    expect(count()).toBe(1)
    setStoryMarks(e.view, [{ ...marks()[0]!, quote: 'The ferry' }])
    expect(count()).toBe(2)
    expect(e.view.dom.querySelector('.story-mark')?.textContent).toBe('The ferry')
    setStoryMarks(e.view, [])
    expect(count()).toBe(3)
    setStoryMarks(e.view, [])
    expect(count()).toBe(3)
  })

  it('dispatches nothing for the same revision pass and display', () => {
    const { e, count } = editor()
    setRevisionPass(e.view, 'p1', { p1: 'moss' })
    showRevisions(e.view, 'all', true)
    const told = count()
    setRevisionPass(e.view, 'p1', { p1: 'moss' })
    showRevisions(e.view, 'all', true)
    showRevisions(e.view, 'all')
    expect(count()).toBe(told)
    setRevisionPass(e.view, 'p2', { p1: 'moss', p2: 'rust' })
    showRevisions(e.view, 'hidden')
    expect(count()).toBe(told + 2)
  })

  it('tells the prose report only the settings that changed', () => {
    const { e, count } = editor()
    const config = () => ({
      on: true,
      lang: 'en' as const,
      settings: { ...PROSE_DEFAULTS },
      known: ['Mara', 'Joss'],
      dismissed: [],
      before: ['An earlier scene.'],
      revision: 1,
      show: [],
      focus: null,
    })
    setProse(e.view, config())
    const told = count()
    const kept = proseKey.getState(e.state)!.config
    setProse(e.view, config())
    expect(count()).toBe(told)
    // What did not change is the very same value: the report is not counted again for it.
    setProse(e.view, { ...config(), focus: 'dialogue' })
    expect(count()).toBe(told + 1)
    const now = proseKey.getState(e.state)!.config
    expect(now.focus).toBe('dialogue')
    expect(now.known).toBe(kept.known)
    expect(now.settings).toBe(kept.settings)
    setProse(e.view, { ...config(), focus: 'dialogue', known: ['Mara'] })
    expect(proseKey.getState(e.state)!.config.known).toEqual(['Mara'])
  })

  it('compares plain values part by part', () => {
    expect(same({ a: [1, { b: 'x' }], c: null }, { a: [1, { b: 'x' }], c: null })).toBe(true)
    expect(same([1, 2], [1, 2, 3])).toBe(false)
    expect(same({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(same([], {})).toBe(false)
    expect(same(null, {})).toBe(false)
    expect(same('a', 'a')).toBe(true)
  })
})
