// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { setComments, ShiroComments } from '../src/comments'
import { createSceneEditor } from '../src/editor'

describe('comments in the text', () => {
  it('highlights each comment’s passage and follows it through edits', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Salt on the rail. The ferry was late.\n',
      lang: 'en',
      extensions: [ShiroComments],
    })
    setComments(
      e.view,
      [
        { id: 'a', quote: 'The ferry was late.' },
        { id: 'b', quote: 'Not in the scene' },
      ],
      'a',
    )
    const mark = () => e.view.dom.querySelector<HTMLElement>('.comment-mark')
    expect(mark()?.textContent).toBe('The ferry was late.')
    expect(mark()?.classList.contains('active')).toBe(true)
    e.view.dispatch(e.state.tr.insertText('Dusk. ', 1))
    expect(mark()?.textContent).toBe('The ferry was late.')
    expect(e.view.dom.querySelectorAll('.comment-mark')).toHaveLength(1)
    e.destroy()
  })
})
