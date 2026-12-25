// @vitest-environment happy-dom
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { replaceInDoc, setAiProposals, ShiroAi } from '../src/ai'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { acceptGhost, getGhost, ghostPart, setGhost, ShiroGhost } from '../src/ghost'

const make = (markdown: string) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
    extensions: [ShiroAi, ShiroGhost],
  })

const endOf = (e: ReturnType<typeof make>) => e.state.doc.content.size - 1

describe('ghost text', () => {
  it('shows at the caret without changing the document', () => {
    const e = make('Mara ran.\n')
    setGhost(e.view, { pos: endOf(e), text: ' The ferry was gone.' })
    expect(e.view.dom.querySelector('.ai-ghost')?.textContent).toBe(' The ferry was gone.')
    expect(editorMarkdown(e)).toBe('Mara ran.\n')
    e.destroy()
  })

  it('draws beats with dividers and accepts up to a beat', () => {
    const e = make('Mara ran.\n')
    const text = '\n\nThe quay was empty.\n\nThe ferry was gone.\n\nJoss came late.'
    const breaks = [text.indexOf('The ferry') - 2, text.indexOf('Joss') - 2]
    setGhost(e.view, { pos: endOf(e), text, breaks })
    expect(e.view.dom.querySelectorAll('.ai-ghost-beat')).toHaveLength(3)
    expect(e.view.dom.querySelectorAll('.ai-ghost-divider')).toHaveLength(2)
    acceptGhost(e.view, { beats: 1 })
    expect(editorMarkdown(e)).toBe('Mara ran.\n\nThe quay was empty.\n')
    const rest = getGhost(e.state)!
    expect(rest.text.trim().startsWith('The ferry')).toBe(true)
    expect(rest.breaks).toHaveLength(1)
    e.destroy()
  })

  it('goes away when the writer types at its start, and stays when they type elsewhere', () => {
    const e = make('Mara ran.\n')
    const end = endOf(e)
    setGhost(e.view, { pos: end, text: ' Gone.' })
    const early = e.state.tr.insertText('Oh. ', 1)
    early.setSelection(TextSelection.create(early.doc, 5))
    e.view.dispatch(early)
    expect(getGhost(e.state)).not.toBeNull()
    const at = getGhost(e.state)!.pos
    const tr = e.state.tr.insertText('!', at)
    tr.setSelection(TextSelection.create(tr.doc, at + 1))
    e.view.dispatch(tr)
    expect(getGhost(e.state)).toBeNull()
    e.destroy()
  })

  it('follows edits before it', () => {
    const e = make('Mara ran.\n')
    setGhost(e.view, { pos: endOf(e), text: ' Gone.' })
    const before = getGhost(e.state)!.pos
    e.view.dispatch(e.state.tr.insertText('Oh. ', 1))
    expect(getGhost(e.state)!.pos).toBe(before + 4)
    e.destroy()
  })

  it('accepts all of it in one step, as a new paragraph when it starts with one', () => {
    const e = make('Mara ran.\n')
    setGhost(e.view, { pos: endOf(e), text: '\n\nThe ferry was *gone*.\n\nJoss waited.' })
    acceptGhost(e.view)
    expect(editorMarkdown(e)).toBe('Mara ran.\n\nThe ferry was *gone*.\n\nJoss waited.\n')
    expect(getGhost(e.state)).toBeNull()
    e.destroy()
  })

  it('accepts word by word and sentence by sentence', () => {
    const e = make('Mara ran.\n')
    setGhost(e.view, { pos: endOf(e), text: ' The ferry was gone. Joss waited.' })
    acceptGhost(e.view, 'word')
    expect(editorMarkdown(e)).toBe('Mara ran. The\n')
    acceptGhost(e.view, 'sentence')
    expect(editorMarkdown(e)).toBe('Mara ran. The ferry was gone.\n')
    expect(getGhost(e.state)?.text).toBe(' Joss waited.')
    e.destroy()
  })

  it('takes the place of the empty headings a template left, which hide while it shows', () => {
    const e = make('## Steps\n\n## When it goes wrong\n')
    const all = { from: 0, to: e.state.doc.content.size }
    const text = '## Steps\n\nSit down.\n\n## When it goes wrong\n\nStand up.'
    setGhost(e.view, { pos: endOf(e), text, replace: all })
    expect(e.view.dom.querySelectorAll('.ai-ghost-replaced')).toHaveLength(2)
    expect(editorMarkdown(e)).toBe('## Steps\n\n## When it goes wrong\n')
    acceptGhost(e.view, 'paragraph')
    expect(editorMarkdown(e)).toBe('## Steps\n')
    acceptGhost(e.view)
    expect(editorMarkdown(e)).toBe(`${text}\n`)
    expect(getGhost(e.state)).toBeNull()
    e.destroy()
  })

  it('never replaces headings the writer has written under', () => {
    const e = make('## Steps\n\n## When it goes wrong\n')
    setGhost(e.view, {
      pos: endOf(e),
      text: '\n\nStand up.',
      replace: { from: 0, to: e.state.doc.content.size },
    })
    e.view.dispatch(e.state.tr.insertText(' first', 1 + 'Steps'.length))
    expect(getGhost(e.state)?.replace).toBeUndefined()
    acceptGhost(e.view)
    expect(editorMarkdown(e)).toBe('## Steps first\n\n## When it goes wrong\n\nStand up.\n')
    e.destroy()
  })

  it('cuts a sentence at its end', () => {
    expect(ghostPart(' One “two.” Three.', 'sentence')).toBe(' One “two.”')
    expect(ghostPart('No end', 'sentence')).toBe('No end')
  })
})

describe('inline changes', () => {
  it('draws an insertion without striking the text it follows', () => {
    const e = make('hello there,\n')
    setAiProposals(e.view, [
      { id: 'p', old: 'hello there,', new: ' The air was thick.', insert: true },
    ])
    expect(e.view.dom.querySelector('.ai-old')).toBeNull()
    expect(e.view.dom.querySelector('.ai-new')?.textContent).toBe(' The air was thick.')
    e.destroy()
  })

  it('replaces a passage with prose', () => {
    const e = make('She looked everywhere for the ferry. Joss said nothing.\n')
    expect(replaceInDoc(e.view, 'She looked everywhere for the ferry.', 'She searched.')).toBe(true)
    expect(editorMarkdown(e)).toBe('She searched. Joss said nothing.\n')
    expect(replaceInDoc(e.view, 'not there', 'x')).toBe(false)
    e.destroy()
  })
})

describe('typing through the ghost', () => {
  it('takes letters the ghost would have written next from its front', async () => {
    const { typeThrough } = await import('../src/ghost')
    expect(typeThrough(' She ran.', ' S')).toBe('he ran.')
    expect(typeThrough(' *She* ran.', ' Sh')).toBe('e* ran.')
    expect(typeThrough(' It’s late', " It'")).toBe('s late')
    expect(typeThrough(' She ran.', ' T')).toBeNull()
  })
})

describe('the ghost while Shiro writes, and its keys', () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init)

  it('keeps with Enter, keeps as an alternative with Mod-Enter, writes again with Tab', async () => {
    const { defaultGhostKey } = await import('../src/ghost')
    expect(defaultGhostKey(key({ key: 'Enter' }))).toBe('accept')
    expect(defaultGhostKey(key({ key: 'Enter', metaKey: true }))).toBe('keep')
    expect(defaultGhostKey(key({ key: 'Enter', ctrlKey: true }))).toBe('keep')
    expect(defaultGhostKey(key({ key: 'Enter', shiftKey: true }))).toBeNull()
    expect(defaultGhostKey(key({ key: 'Tab' }))).toBe('again')
    expect(defaultGhostKey(key({ key: 'Escape' }))).toBe('dismiss')
  })

  it('takes Enter only with the caret where the ghost stands', () => {
    const seen: string[] = []
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Mara ran. Joss waited.\n',
      lang: 'en',
      typography: false,
      extensions: [ShiroGhost.configure({ onKey: (k) => (seen.push(k), true) })],
    })
    setGhost(e.view, { pos: endOf(e), text: ' Gone.' })
    const press = (k: KeyboardEventInit) =>
      e.view.someProp('handleKeyDown', (f) => f(e.view, key(k)))
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 3)))
    // Away from the ghost, Enter is the text's own (a new paragraph), not the ghost's.
    press({ key: 'Enter' })
    expect(seen).toEqual([])
    expect(press({ key: 'Escape' })).toBe(true)
    const at = getGhost(e.state)!.pos
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, at)))
    expect(press({ key: 'Enter' })).toBe(true)
    expect(seen).toEqual(['dismiss', 'accept'])
    e.destroy()
  })

  it('draws a dot that stops it, and new words soaking in', () => {
    let stops = 0
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Mara ran.\n',
      lang: 'en',
      typography: false,
      extensions: [ShiroGhost.configure({ onStop: () => stops++, stopLabel: () => 'Stop (Esc)' })],
    })
    const pos = endOf(e)
    setGhost(e.view, { pos, text: '', busy: true })
    const stop = e.view.dom.querySelector<HTMLButtonElement>('.ai-ghost-stop')
    expect(stop?.getAttribute('aria-label')).toBe('Stop (Esc)')
    setGhost(e.view, { pos, text: ' The ferry', busy: true })
    setGhost(e.view, { pos, text: ' The ferry was gone.', busy: true })
    const fresh = [...e.view.dom.querySelectorAll('.ai-ghost-new')].map((n) => n.textContent)
    expect(fresh).toEqual([' The ferry', ' was gone.'])
    expect(e.view.dom.querySelector('.ai-ghost')?.textContent).toBe(' The ferry was gone.')
    e.view.dom
      .querySelector('.ai-ghost-stop')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    expect(stops).toBe(1)
    setGhost(e.view, { pos, text: ' The ferry was gone.' })
    expect(e.view.dom.querySelector('.ai-ghost-stop')).toBeNull()
    expect(e.view.dom.querySelector('.ai-ghost-new')).toBeNull()
    e.destroy()
  })
})
