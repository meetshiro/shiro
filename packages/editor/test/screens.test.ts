// @vitest-environment happy-dom
import { getSchema } from '@tiptap/core'
import { Node } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown, sceneExtensions } from '../src/editor'
import { docToMarkdown, markdownToDoc, type PMNode } from '../src/markdown'

// Each editor is ended with its test: one left alive has a timer that reads the document after
// the test's page is gone, which failed a run now and then ("document is not defined").
const made: ReturnType<typeof createSceneEditor>[] = []
const create: typeof createSceneEditor = (options) => {
  const editor = createSceneEditor(options)
  made.push(editor)
  return editor
}
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

const schema = getSchema(sceneExtensions({ lang: 'en' }))
const round = (s: string) => docToMarkdown(markdownToDoc(s))

const POST = [
  'She looked.',
  '',
  '> [!post] Pinwheel',
  '> name: Maya Sorel',
  '> handle: @maya.sorel',
  '> time: 2h',
  '> photo: the pier at dusk',
  '> picture: Pictures/pier.jpg',
  '>',
  '> first swim of the year. *nobody* tell my mother',
  '>',
  '> likes: 212 likes',
  '>',
  '> from: samwrites',
  '> comment: you said you hated the sea',
  '>',
  '> from: maya.sorel',
  '> comment: people change',
  '',
  'The shoes were hers.',
  '',
].join('\n')

const fieldsOf = (doc: PMNode) =>
  doc
    .content!.find((n) => n.type === 'screen')!
    .content!.map((f) => [f.attrs!.key, (f.content ?? []).map((n) => n.text).join('')])

/** Finds a field by key (its n-th) and puts the caret at its end. */
function caretAt(
  ed: ReturnType<typeof createSceneEditor>,
  key: string,
  n = 0,
  at: 'end' | 'start' = 'end',
) {
  let pos = -1
  let seen = 0
  ed.state.doc.descendants((node, p) => {
    if (pos < 0 && node.type.name === 'screenField' && node.attrs.key === key && seen++ === n)
      pos = at === 'end' ? p + 1 + node.content.size : p + 1
  })
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, pos)))
}
const press = (ed: ReturnType<typeof createSceneEditor>, key: string, shift = false) =>
  ed.view.someProp('handleKeyDown', (f) =>
    f(ed.view, new KeyboardEvent('keydown', { key, shiftKey: shift })),
  )

describe('story screens in the editor', () => {
  it('reads a screen as fields, every field of its kind there, and writes it back', () => {
    const doc = markdownToDoc(POST)
    const screen = doc.content!.find((n) => n.type === 'screen')!
    expect(screen.attrs).toEqual({ kind: 'post', app: 'Pinwheel' })
    expect(fieldsOf(doc)).toEqual([
      ['name', 'Maya Sorel'],
      ['handle', '@maya.sorel'],
      ['place', ''],
      ['time', '2h'],
      ['photo', 'the pier at dusk'],
      ['text', 'first swim of the year. nobody tell my mother'],
      ['likes', '212 likes'],
      ['comments', ''],
      ['from', 'samwrites'],
      ['comment', 'you said you hated the sea'],
      ['from', 'maya.sorel'],
      ['comment', 'people change'],
    ])
    expect(screen.content![4]!.attrs!.src).toBe('Pictures/pier.jpg')
    expect(Node.fromJSON(schema, doc).check()).toBeUndefined()
    expect(round(POST)).toBe(POST)
  })

  it('reads aliases and keeps a missing kind’s fields empty', () => {
    const md = '> [!dating] Moonmatch\n> name: Theo\n> age: 31'
    const doc = markdownToDoc(md)
    expect(doc.content![0]!.attrs).toEqual({ kind: 'profile', app: 'Moonmatch' })
    expect(round(md)).toBe('> [!profile] Moonmatch\n> name: Theo\n> age: 31\n')
  })

  it('inserts a fresh screen, moves through fields with Enter and Tab, adds comments', () => {
    const ed = create({
      element: document.createElement('div'),
      markdown: 'She looked.\n\n',
      lang: 'en',
    })
    ed.commands.setTextSelection(ed.state.doc.content.size - 1)
    ed.commands.insertScreen('post')
    expect(ed.state.selection.$from.parent.attrs.key).toBe('name')
    ed.commands.insertContent('Maya')
    press(ed, 'Enter')
    expect(ed.state.selection.$from.parent.attrs.key).toBe('handle')
    press(ed, 'Tab')
    expect(ed.state.selection.$from.parent.attrs.key).toBe('place')
    press(ed, 'Tab', true)
    expect(ed.state.selection.$from.parent.attrs.key).toBe('handle')
    caretAt(ed, 'comment')
    ed.commands.insertContent('nice')
    press(ed, 'Enter')
    expect(ed.state.selection.$from.parent.attrs.key).toBe('from')
    ed.commands.insertContent('sam')
    expect(editorMarkdown(ed)).toContain(
      '> [!post]\n> name: Maya\n>\n> comment: nice\n>\n> from: sam',
    )
    // An empty comment goes with Backspace.
    press(ed, 'Enter')
    press(ed, 'Enter')
    press(ed, 'Backspace')
    expect(fieldsOf(ed.getJSON() as PMNode).filter(([k]) => k === 'from')).toHaveLength(2)
  })

  it('splits and joins body paragraphs, and keeps fields deleted across the screen', () => {
    const ed = create({
      element: document.createElement('div'),
      markdown: POST,
      lang: 'en',
    })
    caretAt(ed, 'text')
    press(ed, 'Enter')
    ed.commands.insertContent('again')
    expect(editorMarkdown(ed)).toContain('tell my mother\n>\n> again\n>\n> likes')
    caretAt(ed, 'text', 1, 'start')
    press(ed, 'Backspace')
    expect(editorMarkdown(ed)).toContain('tell my motheragain')
    // A selection across fields, deleted: the fields it took come back empty.
    let from = 0
    let to = 0
    ed.state.doc.descendants((n, p) => {
      if (n.type.name === 'screenField' && n.attrs.key === 'handle') from = p + 3
      if (n.type.name === 'screenField' && n.attrs.key === 'time') to = p + 2
    })
    ed.view.dispatch(ed.state.tr.delete(from, to))
    const keys = fieldsOf(ed.getJSON() as PMNode).map(([k]) => k)
    expect(keys.slice(0, 5)).toEqual(['name', 'handle', 'place', 'time', 'photo'])
  })

  it('makes a thread post a reply with Tab at its start', () => {
    const md = '> [!thread] Harbour Talk\n> user: a\n> post: hi\n>\n> user: b\n> post: no'
    const ed = create({
      element: document.createElement('div'),
      markdown: md,
      lang: 'en',
    })
    caretAt(ed, 'user', 1, 'start')
    press(ed, 'Tab')
    expect(editorMarkdown(ed)).toContain('> reply: b\n> post: no')
    press(ed, 'Tab')
    expect(editorMarkdown(ed)).toContain('> reply2: b')
    press(ed, 'Tab', true)
    expect(editorMarkdown(ed)).toContain('> reply: b')
  })
})

describe('senders in text messages', () => {
  const md =
    '> [!texts] Mara\n> **Joss:** Where are you?\n>\n> At sea.\n>\n> **Mara:** At the harbour.'
  const box = (ed: ReturnType<typeof createSceneEditor>) => {
    let pos = -1
    ed.state.doc.descendants((n, p) => {
      if (pos < 0 && n.type.name === 'callout') pos = p
    })
    return pos
  }
  it('lists the senders, the owner first, and adds a message from one', async () => {
    const { conversationSenders, addMessage, setSender, senderEnd } = await import('../src/blocks')
    const ed = create({
      element: document.createElement('div'),
      markdown: md,
      lang: 'en',
    })
    const node = ed.state.doc.nodeAt(box(ed))!
    expect(conversationSenders(node, 'Mara')).toEqual(['Mara', 'Joss'])
    expect(senderEnd(node.child(0))).toBe('Joss: '.length)
    expect(senderEnd(node.child(1))).toBe(0)
    addMessage(ed.view, box(ed), 'Joss')
    ed.commands.insertContent('Stay there.')
    expect(editorMarkdown(ed)).toContain('> **Mara:** At the harbour.\n>\n> **Joss:** Stay there.')
    // The message that continued Joss's becomes Mara's, then Joss's again.
    let second = -1
    ed.state.doc.nodeAt(box(ed))!.forEach((_c, o, i) => {
      if (i === 1) second = box(ed) + 1 + o
    })
    setSender(ed.view, second, 'Mara')
    expect(editorMarkdown(ed)).toContain('> **Mara:** At sea.')
    setSender(ed.view, second, '')
    expect(editorMarkdown(ed)).toContain('>\n> At sea.\n')
  })
})

describe('a conversation’s look', () => {
  it('reads and writes the look as callout metadata, the default left out', () => {
    const md = '> [!texts|green] Mara\n> **Joss:** Where are you?\n'
    const doc = markdownToDoc(md)
    expect(doc.content![0]!.attrs).toMatchObject({ kind: 'texts', title: 'Mara', style: 'green' })
    expect(round(md)).toBe(md)
    expect(round('> [!texts] Mara\n> **Joss:** Hi\n')).toBe('> [!texts] Mara\n> **Joss:** Hi\n')
  })
})
