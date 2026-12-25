// @vitest-environment happy-dom
// An editor made again over the same text (a new spelling, live editing turned on or off) keeps
// what Mod-Z can take back. Before, the new editor started with no history: the writer's place was
// kept, and undo did nothing.
import { Y } from '@shiro/core'
import { Extension, type Editor } from '@tiptap/core'
import { closeHistory, redoDepth, undoDepth } from '@tiptap/pm/history'
import { Plugin } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { carryHistory, leaveHistory, sameText, takeHistory } from '../src/history-keep'
import { LiveBinding } from '../src/live'

const made: Editor[] = []
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

const TEXT = 'The ferry was late.\n\nNobody waited.\n'

function editor(markdown = TEXT, extensions: Extension[] = []) {
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions,
  })
  made.push(e)
  return e
}
/** Types at the end of the text, as one thing to undo. */
function type(e: Editor, text: string) {
  const end = e.state.doc.content.size - 1
  e.view.dispatch(closeHistory(e.state.tr.insertText(text, end)))
}
/** The editor made again from the text the old one holds, as the app does. */
function again(old: Editor) {
  return editor(editorMarkdown(old))
}
const text = (e: Editor) => e.state.doc.textBetween(0, e.state.doc.content.size, '\n')

describe('an editor made again over the same text', () => {
  it('starts with nothing to undo when nothing is carried (control)', () => {
    const a = editor()
    type(a, ' She left.')
    const b = again(a)
    b.commands.undo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited. She left.')
  })

  it('takes back the last words, then the ones before', () => {
    const a = editor()
    type(a, ' She left.')
    type(a, ' It rained.')
    const b = again(a)
    expect(a.schema).not.toBe(b.schema)
    expect(carryHistory(a.state, b)).toBe(true)
    expect(text(b)).toBe('The ferry was late.\nNobody waited. She left. It rained.')
    expect(undoDepth(b.state)).toBe(2)
    b.commands.undo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited. She left.')
    b.commands.undo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited.')
    expect(b.commands.undo()).toBe(false)
    b.commands.redo()
    b.commands.redo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited. She left. It rained.')
  })

  it('still redoes what was undone before it was made again', () => {
    const a = editor()
    type(a, ' She left.')
    type(a, ' It rained.')
    a.commands.undo()
    const b = again(a)
    expect(carryHistory(a.state, b)).toBe(true)
    expect(text(b)).toBe('The ferry was late.\nNobody waited. She left.')
    expect([undoDepth(b.state), redoDepth(b.state)]).toEqual([1, 1])
    b.commands.redo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited. She left. It rained.')
    b.commands.undo()
    b.commands.undo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited.')
  })

  it('puts the caret back where the words were typed', () => {
    const a = editor()
    a.commands.setTextSelection(5)
    a.view.dispatch(closeHistory(a.state.tr.insertText('old ', 5)))
    const b = again(a)
    b.commands.setTextSelection(b.state.doc.content.size - 1)
    expect(carryHistory(a.state, b)).toBe(true)
    b.commands.undo()
    expect(b.state.selection.from).toBe(5)
  })

  it('undoes around a change that came from elsewhere since', () => {
    const a = editor()
    type(a, ' She left.')
    const b = again(a)
    expect(carryHistory(a.state, b)).toBe(true)
    // A co-author's words at the start, which undo leaves alone.
    b.view.dispatch(b.state.tr.insertText('Late. ', 1).setMeta('addToHistory', false))
    b.commands.undo()
    expect(text(b)).toBe('Late. The ferry was late.\nNobody waited.')
  })

  it('undoes formatting and a paragraph taken out', () => {
    const a = editor()
    a.commands.setTextSelection({ from: 5, to: 10 })
    a.commands.toggleBold()
    a.view.dispatch(closeHistory(a.state.tr.delete(21, a.state.doc.content.size)))
    expect(text(a)).toBe('The ferry was late.')
    const b = again(a)
    expect(carryHistory(a.state, b)).toBe(true)
    b.commands.undo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited.')
    b.commands.undo()
    expect(editorMarkdown(b)).toBe(TEXT)
  })

  it('carries nothing to an editor that holds another text', () => {
    const a = editor()
    type(a, ' She left.')
    // The file changed outside in between, or it is another scene.
    const b = editor('The ferry was late.\n\nNobody waited. She came.\n')
    expect(carryHistory(a.state, b)).toBe(false)
    expect(undoDepth(b.state)).toBe(0)
    b.commands.undo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited. She came.')
  })

  it('carries nothing over words already typed in the new editor', () => {
    const a = editor()
    type(a, ' She left.')
    const b = again(a)
    type(b, ' More.')
    expect(carryHistory(a.state, b)).toBe(false)
    expect(undoDepth(b.state)).toBe(1)
  })

  it('has nothing to carry from an editor nothing was typed in', () => {
    const a = editor()
    const b = again(a)
    expect(carryHistory(a.state, b)).toBe(false)
  })

  it('leaves the rest of the new editor as it was, and makes no plugin view again', () => {
    const a = editor()
    type(a, ' She left.')
    let views = 0
    const counted = Extension.create({
      name: 'counted',
      addProseMirrorPlugins: () => [new Plugin({ view: () => (views++, {}) })],
    })
    const b = editor(editorMarkdown(a), [counted])
    b.commands.setTextSelection(7)
    const before = b.state
    expect(views).toBe(1)
    expect(carryHistory(a.state, b)).toBe(true)
    expect(views).toBe(1)
    expect(b.state.plugins).toBe(before.plugins)
    expect(b.state.doc).toBe(before.doc)
    expect(b.state.selection.from).toBe(7)
    for (const p of b.state.plugins)
      if ((p as unknown as { key: string }).key !== 'history$')
        expect(p.getState(b.state)).toBe(p.getState(before))
  })

  it('undoes around what a co-author wrote between two things typed, before it was made again', () => {
    const a = editor()
    type(a, ' She left.')
    a.view.dispatch(a.state.tr.insertText('Late. ', 1).setMeta('addToHistory', false))
    type(a, ' It rained.')
    const b = again(a)
    expect(carryHistory(a.state, b)).toBe(true)
    b.commands.undo()
    expect(text(b)).toBe('Late. The ferry was late.\nNobody waited. She left.')
    b.commands.undo()
    expect(text(b)).toBe('Late. The ferry was late.\nNobody waited.')
    b.commands.redo()
    expect(text(b)).toBe('Late. The ferry was late.\nNobody waited. She left.')
  })

  it('carries a footnote, a picture and a last empty line, which Markdown gives back the same', () => {
    for (const md of [
      'The ferry[^1] was late.\n\n[^1]: By an hour.\n',
      'The ferry was late.\n\n![The quay](quay.png)\n\nNobody waited.\n',
    ]) {
      const a = editor(md)
      type(a, ' More.')
      const b = again(a)
      expect(carryHistory(a.state, b), md).toBe(true)
      b.commands.undo()
      expect(editorMarkdown(b)).toBe(md)
    }
  })

  it('carries nothing when Markdown does not give the text back the same: an empty last paragraph', () => {
    const a = editor()
    type(a, ' She left.')
    a.commands.setTextSelection(a.state.doc.content.size - 1)
    a.commands.splitBlock()
    const b = again(a)
    // The file does not keep the empty paragraph: the new editor holds one block less.
    expect(sameText(a.state.doc, b.state.doc)).toBe(false)
    expect(carryHistory(a.state, b)).toBe(false)
    expect(undoDepth(b.state)).toBe(0)
  })
})

describe('the editor made in the place of another', () => {
  const page = {}
  function typed() {
    const a = editor()
    type(a, ' She left.')
    return a
  }

  it('takes its history: the same owner, the same scene, the same turn', () => {
    const a = typed()
    leaveHistory(page, 'S1', a.state)
    const b = again(a)
    expect(takeHistory(page, 'S1', b)).toBe(true)
    b.commands.undo()
    expect(text(b)).toBe('The ferry was late.\nNobody waited.')
  })

  it('takes none for another scene that holds the same words', () => {
    const a = typed()
    leaveHistory(page, 'S1', a.state)
    const b = again(a)
    expect(takeHistory(page, 'S2', b)).toBe(false)
    expect(undoDepth(b.state)).toBe(0)
  })

  it('takes none in another pane that shows the same words (a new alternative of the scene)', () => {
    const a = typed()
    leaveHistory(page, 'S1', a.state)
    const b = again(a)
    expect(takeHistory({}, 'S1', b)).toBe(false)
    expect(undoDepth(b.state)).toBe(0)
  })

  it('takes none once another editor was made in between', () => {
    const a = typed()
    leaveHistory(page, 'S1', a.state)
    expect(takeHistory(page, 'S2', editor('Another scene.\n'))).toBe(false)
    const b = again(a)
    expect(takeHistory(page, 'S1', b)).toBe(false)
  })

  it('takes none later: a scene opened again starts anew', async () => {
    const a = typed()
    leaveHistory(page, 'S1', a.state)
    await Promise.resolve()
    const b = again(a)
    expect(takeHistory(page, 'S1', b)).toBe(false)
    expect(undoDepth(b.state)).toBe(0)
  })
})

describe('a live scene, its editor made again', () => {
  const FILE = 'The ferry was late.\n'
  function bound(text: Y.Text, doc: Y.Doc) {
    const e = editor(text.toString())
    new LiveBinding(e, { text, doc, can: () => 'edit' })
    return e
  }

  it('undoes the writer’s words in the shared text, and leaves a co-author’s', () => {
    const doc = new Y.Doc()
    doc.getMap<Y.Text>('files').set('a.md', new Y.Text(FILE))
    const shared = doc.getMap<Y.Text>('files').get('a.md')!
    const a = bound(shared, doc)
    type(a, ' Nobody waited.')
    expect(shared.toString()).toBe('The ferry was late. Nobody waited.\n')
    // A co-author, while the first editor is still there.
    shared.insert(0, 'Late. ')
    expect(text(a)).toBe('Late. The ferry was late. Nobody waited.')
    const b = bound(shared, doc)
    expect(carryHistory(a.state, b)).toBe(true)
    a.destroy()
    b.commands.undo()
    expect(text(b)).toBe('Late. The ferry was late.')
    expect(shared.toString()).toBe('Late. The ferry was late.\n')
  })

  it('carries nothing when the shared text changed between the two editors', () => {
    const doc = new Y.Doc()
    doc.getMap<Y.Text>('files').set('a.md', new Y.Text(FILE))
    const shared = doc.getMap<Y.Text>('files').get('a.md')!
    const a = bound(shared, doc)
    type(a, ' Nobody waited.')
    const old = a.state
    a.destroy()
    shared.insert(0, 'Late. ')
    const b = bound(shared, doc)
    expect(text(b)).toBe('Late. The ferry was late. Nobody waited.')
    expect(carryHistory(old, b)).toBe(false)
    b.commands.undo()
    expect(shared.toString()).toBe('Late. The ferry was late. Nobody waited.\n')
  })
})

describe('the same text', () => {
  it('is told whatever the marks, and by blocks as well as words', () => {
    const plain = editor('One two.\n').state.doc
    expect(sameText(plain, editor('One two.\n').state.doc)).toBe(true)
    expect(sameText(plain, editor('One **two**.\n').state.doc)).toBe(true)
    expect(sameText(plain, editor('One two!\n').state.doc)).toBe(false)
    expect(sameText(plain, editor('One\n\ntwo.\n').state.doc)).toBe(false)
    expect(sameText(plain, editor('# One two.\n').state.doc)).toBe(false)
  })
})
