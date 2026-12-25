// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { compareKey, plainOf, setCompareWith } from '../src/compare'
import { createSceneEditor } from '../src/editor'

const live: { destroy(): void }[] = []
afterEach(() => {
  for (const e of live.splice(0)) e.destroy()
})
const make = (markdown: string) => {
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
  })
  live.push(e)
  return e
}
const marked = (e: ReturnType<typeof make>) =>
  (compareKey.getState(e.state)?.decos.find() ?? [])
    .filter((d) => d.from !== d.to)
    .map((d) => e.state.doc.textBetween(d.from, d.to))

describe('compare marks', () => {
  it('reads Markdown as the editor counts it', () => {
    expect(plainOf('One *two*.\n\nThree.')).toBe('One two.\nThree.')
  })
  it('marks what this text has that the other does not, and clears', () => {
    const e = make('The ferry left at dawn.\n\nNobody spoke.')
    setCompareWith(e.view, { markdown: 'The ferry left.\n\nNobody spoke.' })
    expect(marked(e).join('|')).toContain('at dawn')
    expect(marked(e).join('|')).not.toContain('Nobody')
    setCompareWith(e.view, null)
    expect(marked(e)).toEqual([])
  })
  it('ticks where only the other has words', () => {
    const e = make('The ferry left.')
    setCompareWith(e.view, { markdown: 'The ferry left at dawn.' })
    const widgets = (compareKey.getState(e.state)?.decos.find() ?? []).filter(
      (d) => d.from === d.to,
    )
    expect(widgets.length).toBe(1)
  })
})
