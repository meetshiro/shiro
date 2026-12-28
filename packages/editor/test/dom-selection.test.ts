// @vitest-environment happy-dom
import { Y } from '@shiro/core'
import { afterEach, describe, expect, it } from 'vitest'
import { PeerCursors, setPeerCursors } from '../src/cursors'
import { createSceneEditor } from '../src/editor'
import { LiveBinding } from '../src/live'
import { PeerMarks, setPeerMarks } from '../src/presence'

const MD = 'The train was late.\n\nRain on the platform.\n'
let done: (() => void)[] = []
afterEach(() => {
  for (const f of done) f()
  done = []
})

function make() {
  const element = document.createElement('div')
  document.body.append(element)
  const e = createSceneEditor({
    element,
    markdown: MD,
    lang: 'en',
    extensions: [PeerCursors, PeerMarks],
  })
  done.push(() => (e.destroy(), element.remove()))
  e.view.dom.focus()
  e.commands.setTextSelection(e.state.doc.content.size - 1)
  return e
}
/** Selects "train" on the page, as a double-click does, before the editor is told of it. */
function doubleClick(e: ReturnType<typeof make>) {
  const words = e.view.dom.querySelector('p')!.firstChild!
  // The editor is not told: the browser says so later.
  const stop = (ev: Event) => ev.stopImmediatePropagation()
  window.addEventListener('selectionchange', stop, true)
  document.getSelection()!.setBaseAndExtent(words, 4, words, 9)
  window.removeEventListener('selectionchange', stop, true)
}
const selected = (e: ReturnType<typeof make>) =>
  e.state.doc.textBetween(e.state.selection.from, e.state.selection.to)

describe('a co-author’s change drawn just after a click', () => {
  it('keeps the word selected when their caret is drawn', () => {
    const e = make()
    doubleClick(e)
    expect(selected(e)).toBe('')
    setPeerCursors(e.view, [
      { user: 'u2', name: 'Ada', color: 'var(--peer-2)', anchor: 25, head: 25, at: 1 },
    ])
    expect(selected(e)).toBe('train')
    expect(document.getSelection()!.toString()).toBe('train')
  })

  it('keeps it when the bar beside their paragraph is drawn', () => {
    const e = make()
    doubleClick(e)
    setPeerMarks(e.view, [
      { scene: 's', block: 1, color: 'var(--peer-2)', name: 'Ada', typing: false },
    ])
    expect(selected(e)).toBe('train')
  })

  it('keeps it, moved with the text, when their words come in before it', () => {
    const e = make()
    const doc = new Y.Doc()
    const text = doc.getText('scene')
    text.insert(0, MD)
    const b = new LiveBinding(e, { text, doc, can: () => 'edit' as const })
    done.unshift(() => b.destroy())
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    doubleClick(e)
    doc.transact(() => text.insert(4, 'night '), 'remote')
    expect(e.state.doc.firstChild!.textContent).toBe('The night train was late.')
    expect(selected(e)).toBe('train')
  })

  it('leaves the caret alone when the page and the editor agree', () => {
    const e = make()
    const before = e.state.selection.from
    setPeerCursors(e.view, [
      { user: 'u2', name: 'Ada', color: 'var(--peer-2)', anchor: 3, head: 3, at: 1 },
    ])
    expect(e.state.selection.from).toBe(before)
    expect(e.state.selection.empty).toBe(true)
  })
})
