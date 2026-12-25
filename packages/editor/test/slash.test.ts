// @vitest-environment happy-dom
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import {
  clearSlashQuery,
  closeSlashMenu,
  openSlashMenu,
  SlashMenu,
  slashQuery,
  type SlashQuery,
} from '../src/slash'

function make(markdown: string) {
  const seen: (SlashQuery | null)[] = []
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
    extensions: [SlashMenu.configure({ onChange: (q) => seen.push(q) })],
  })
  return { e, seen }
}

/** Types as the keyboard does: through the view's text input handlers. */
function type(e: ReturnType<typeof make>['e'], text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection
    const handled = e.view.someProp('handleTextInput', (f) =>
      f(e.view, from, to, ch, () => e.state.tr),
    )
    if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to))
  }
}

const end = (e: ReturnType<typeof make>['e']) => e.state.doc.content.size - 1

describe('slash menu', () => {
  it('opens from a key: a slash at the caret, after a space when it follows a word', () => {
    const { e } = make('Mara ran.\n')
    e.commands.setTextSelection(end(e))
    expect(openSlashMenu(e.view)).toBe(true)
    expect(e.state.doc.textContent).toBe('Mara ran. /')
    type(e, 'sec')
    expect(slashQuery(e.state)?.query).toBe('sec')
    e.commands.splitBlock()
    expect(openSlashMenu(e.view)).toBe(true)
    expect(slashQuery(e.state)?.query).toBe('')
    expect(e.state.selection.$from.parent.textContent).toBe('/')
    e.destroy()
  })

  it('opens on an empty line and follows the word typed after the slash', () => {
    const { e, seen } = make('Mara ran.\n')
    e.commands.setTextSelection(end(e))
    e.commands.splitBlock()
    type(e, '/hea')
    expect(slashQuery(e.state)?.query).toBe('hea')
    expect(seen.at(-1)?.query).toBe('hea')
    e.destroy()
  })

  it('opens where the text goes, even when the selection lags behind the caret', () => {
    const { e } = make('Night falls.\n')
    // The state still has the caret at the end; the browser types at the start (after Home).
    e.commands.setTextSelection(end(e))
    const handled = e.view.someProp('handleTextInput', (f) =>
      f(e.view, 1, 1, '/', () => e.state.tr),
    )
    expect(handled).toBe(true)
    expect(e.state.selection.head).toBe(2)
    expect(slashQuery(e.state)?.query).toBe('')
    e.destroy()
  })

  it('opens after a space, not inside a word', () => {
    const { e } = make('Mara ran\n')
    e.commands.setTextSelection(end(e))
    type(e, ' and/or')
    expect(slashQuery(e.state)).toBeNull()
    type(e, ' /')
    expect(slashQuery(e.state)?.query).toBe('')
    e.destroy()
  })

  it('closes when the slash is deleted, a space follows it, or the caret leaves', () => {
    const { e, seen } = make('\n')
    e.commands.setTextSelection(1)
    type(e, '/')
    expect(slashQuery(e.state)).not.toBeNull()
    e.view.dispatch(e.state.tr.delete(1, 2))
    expect(slashQuery(e.state)).toBeNull()
    expect(seen.at(-1)).toBeNull()

    type(e, '/ ')
    expect(slashQuery(e.state)).toBeNull()

    e.commands.setContent('<p></p>')
    e.commands.setTextSelection(1)
    type(e, '/con')
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 1)))
    expect(slashQuery(e.state)).toBeNull()
    // Coming back to the word does not reopen it: only typing a slash does.
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 5)))
    expect(slashQuery(e.state)).toBeNull()
    e.destroy()
  })

  it('keeps the text on Escape and removes it when a command is picked', () => {
    const { e } = make('\n')
    e.commands.setTextSelection(1)
    type(e, '/h1')
    closeSlashMenu(e.view)
    expect(slashQuery(e.state)).toBeNull()
    expect(editorMarkdown(e).trim()).toBe('/h1')

    e.commands.setContent('<p>Night</p>')
    e.commands.setTextSelection(end(e))
    type(e, ' /h1')
    expect(clearSlashQuery(e.view)).toBe(true)
    expect(editorMarkdown(e).trim()).toBe('Night')
    e.destroy()
  })

  it('hands the keys to the menu only while it is open', () => {
    const keys: string[] = []
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '\n',
      lang: 'en',
      typography: false,
      extensions: [SlashMenu.configure({ onKey: (k) => (keys.push(k.key), true) })],
    })
    const press = (key: string) =>
      e.view.someProp('handleKeyDown', (f) => f(e.view, new KeyboardEvent('keydown', { key })))
    e.commands.setTextSelection(1)
    expect(press('ArrowDown')).toBeFalsy()
    type(e, '/')
    expect(press('ArrowDown')).toBe(true)
    expect(keys).toEqual(['ArrowDown'])
    e.destroy()
  })
})
