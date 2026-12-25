// @vitest-environment happy-dom
import { Y, type LiveCan } from '@shiro/core'
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSceneEditor as create, editorMarkdown } from '../src/editor'
import { LiveBinding } from '../src/live'
import { blockMap, docToMarkdown, markdownToDoc } from '../src/markdown'

// Every editor made here is destroyed after its test: a view left open keeps ProseMirror's
// DOM observer timer, which fires once the test environment is gone.
const made: Editor[] = []
const createSceneEditor: typeof create = (...args) => {
  const e = create(...args)
  made.push(e)
  return e
}
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

const PATH = 'Manuscript/01 Arrival.md'

/**
 * Two devices: each its own Y.Doc, synced through a relay that can hold updates back (a slow
 * network), each with an editor bound to the scene's text.
 */
function pair(file: string, opts: { can?: [LiveCan, LiveCan] } = {}) {
  const docs = [new Y.Doc(), new Y.Doc()] as const
  const held: [number, Uint8Array][] = []
  let hold = false
  docs.forEach((d, i) =>
    d.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === 'relay') return
      if (hold) held.push([1 - i, u])
      else Y.applyUpdate(docs[1 - i]!, u, 'relay')
    }),
  )
  docs[0].getMap<Y.Text>('files').set(PATH, new Y.Text(file))
  const texts = docs.map((d) => d.getMap<Y.Text>('files').get(PATH)!)
  const editors: Editor[] = []
  const bindings = docs.map((doc, i) => {
    const body = file.slice(file.length - texts[i]!.toString().length)
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: stripFm(body),
      lang: 'en',
      typography: false,
    })
    editors.push(e)
    return new LiveBinding(e, {
      text: texts[i]!,
      doc,
      can: () => opts.can?.[i] ?? 'edit',
    })
  })
  return {
    docs,
    texts,
    editors,
    bindings,
    file: (i: number) => texts[i]!.toString(),
    hold: () => (hold = true),
    release: () => {
      hold = false
      for (const [to, u] of held.splice(0)) Y.applyUpdate(docs[to]!, u, 'relay')
    },
  }
}

const stripFm = (file: string) => file.replace(/^---\n[\s\S]*?\n---\n\n?/, '')

/** The position just after the first occurrence of `text` in an editor. */
function after(e: Editor, text: string): number {
  let at = -1
  e.state.doc.descendants((n, pos) => {
    if (at >= 0 || !n.isText) return at < 0
    const i = n.text!.indexOf(text)
    if (i >= 0) at = pos + i + text.length
    return false
  })
  if (at < 0) throw new Error(`No ${text}`)
  return at
}

function type(e: Editor, at: number, text: string) {
  for (const [k, ch] of [...text].entries()) e.view.dispatch(e.state.tr.insertText(ch, at + k))
}

describe('live binding', () => {
  it('sends each keystroke as the characters it changed, keeping the rest byte for byte', () => {
    // Underscores and a setext heading: the editor writes them otherwise, but they are untouched.
    const file = '---\nid: s1\n---\n\nHeading\n=======\n\nThe _train_ was late.\n\nRain fell.\n'
    const p = pair(file)
    type(p.editors[0]!, after(p.editors[0]!, 'Rain'), 'y')
    expect(p.file(0)).toBe(file.replace('Rain fell', 'Rainy fell'))
    expect(p.file(1)).toBe(p.file(0))
    // B's editor shows it, without reloading.
    expect(p.editors[1]!.getText()).toContain('Rainy fell')
  })

  it('keeps untouched blocks byte for byte while typing goes on, a space at a line end included', () => {
    const file = 'Heading\n=======\n\nA _word_ here.\n\n* star item\n\nTyping here\n'
    const p = pair(file)
    const a = p.editors[0]!
    type(a, after(a, 'Typing here'), ' and more ')
    expect(p.bindings[0]!.blockwise).toBe(true)
    expect(p.file(1)).toBe(
      'Heading\n=======\n\nA _word_ here.\n\n* star item\n\nTyping here and more \n',
    )
  })

  it('writes a text it cannot cut into blocks whole, and still converges', () => {
    const p = pair('A [link][r] here.\n\nMore.\n\n[r]: https://example.com\n')
    const [a, b] = p.editors as [Editor, Editor]
    expect(p.bindings[0]!.blockwise).toBe(false)
    type(a, after(a, 'More'), ' text')
    type(b, after(b, 'here'), ' now')
    expect(p.file(0)).toBe(p.file(1))
    expect(b.getText()).toContain('More text')
    expect(a.getText()).toContain('here now')
  })

  it('converges when both type in the same paragraph and in different ones', () => {
    const p = pair('One two three.\n\nFour five.\n')
    const [a, b] = p.editors as [Editor, Editor]
    p.hold()
    type(a, after(a, 'One'), ' and')
    type(b, after(b, 'three'), ' and more')
    type(b, after(b, 'five'), ' six')
    p.release()
    expect(p.file(0)).toBe(p.file(1))
    expect(p.file(0)).toBe('One and two three and more.\n\nFour five six.\n')
    expect(editorMarkdown(a)).toBe(editorMarkdown(b))
  })

  it('keeps the caret where it was when text before it changes', () => {
    const p = pair('Alpha beta.\n\nGamma delta.\n')
    const [a, b] = p.editors as [Editor, Editor]
    const caret = after(b, 'Gamma')
    b.commands.setTextSelection(caret)
    type(a, after(a, 'Alpha'), ' omega')
    expect(b.state.selection.head).toBe(caret + ' omega'.length)
    expect(b.state.doc.textBetween(b.state.selection.head - 5, b.state.selection.head)).toBe(
      'Gamma',
    )
  })

  it('undoes only this writer’s own changes', () => {
    const p = pair('First line.\n\nSecond line.\n')
    const [a, b] = p.editors as [Editor, Editor]
    type(a, after(a, 'First'), ' A')
    type(b, after(b, 'Second'), ' B')
    a.commands.undo()
    expect(p.file(0)).toBe('First line.\n\nSecond B line.\n')
    expect(p.file(1)).toBe(p.file(0))
    b.commands.undo()
    expect(p.file(1)).toBe('First line.\n\nSecond line.\n')
  })

  it('keeps formatting, lists, footnotes, tables and special blocks around a remote edit', () => {
    const file = [
      'Some **bold** and *italic* text.',
      '',
      '- one',
      '- two',
      '',
      'A note here.[^1]',
      '',
      '| a | b |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '> [!note] Aside',
      '> Inside the note.',
      '',
      'Last paragraph.',
      '',
      '[^1]: The footnote text.',
      '',
    ].join('\n')
    const p = pair(file)
    const [a, b] = p.editors as [Editor, Editor]
    const before = JSON.stringify(b.getJSON())
    type(a, after(a, 'Last'), ' kind of')
    expect(p.file(1)).toBe(file.replace('Last paragraph', 'Last kind of paragraph'))
    expect(JSON.stringify(b.getJSON())).toBe(
      before.replace('Last paragraph', 'Last kind of paragraph'),
    )
    // And the other way, inside the note's paragraph.
    type(b, after(b, 'Inside'), ' still')
    expect(p.file(0)).toContain('> Inside still the note.')
    expect(editorMarkdown(a)).toBe(editorMarkdown(b))
  })

  it('writes a new footnote and its definition, and renumbers', () => {
    const p = pair('First.[^1]\n\nSecond.\n\n[^1]: Note one.\n')
    const [a, b] = p.editors as [Editor, Editor]
    a.chain().setTextSelection(after(a, 'Second')).insertFootnote().run()
    expect(p.file(0)).toMatch(/Second\[\^2\]\.\n\n\[\^1\]: Note one\.\n\[\^2\]:/)
    expect(p.file(1)).toBe(p.file(0))
    expect(b.state.doc.textContent).toContain('Second')
    let notes = 0
    b.state.doc.descendants((n) => {
      if (n.type.name === 'footnote') notes++
    })
    expect(notes).toBe(2)
  })

  it('holds a change from elsewhere while an input method composes, and puts it in after', async () => {
    const p = pair('Kana here.\n\nOther.\n')
    const [a, b] = p.editors as [Editor, Editor]
    b.view.dom.dispatchEvent(new Event('compositionstart'))
    type(a, after(a, 'Other'), ' text')
    expect(b.getText()).not.toContain('Other text')
    type(b, after(b, 'Kana'), 'x')
    expect(p.file(1)).not.toContain('Kanax')
    b.view.dom.dispatchEvent(new Event('compositionend'))
    await new Promise((r) => setTimeout(r, 5))
    expect(b.getText()).toContain('Other text')
    expect(p.file(0)).toBe('Kanax here.\n\nOther text.\n')
    expect(p.file(1)).toBe(p.file(0))
  })

  it('tells when text held back by a composition went out, so the scene is saved with it', async () => {
    const doc = new Y.Doc()
    doc.getMap<Y.Text>('files').set(PATH, new Y.Text('Kana here.\n'))
    const text = doc.getMap<Y.Text>('files').get(PATH)!
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Kana here.\n',
      lang: 'en',
      typography: false,
    })
    const settled: string[] = []
    const local: string[] = []
    new LiveBinding(
      e,
      { text, doc, can: () => 'edit' },
      { onSettled: (b) => settled.push(b), onLocal: (b) => local.push(b) },
    )
    // Typed outside a composition: the editor's own update tells it, nothing more is said.
    type(e, after(e, 'Kana'), 'x')
    await new Promise((r) => setTimeout(r, 5))
    expect(settled).toEqual([])
    e.view.dom.dispatchEvent(new Event('compositionstart'))
    type(e, after(e, 'x'), 'y')
    e.view.dom.dispatchEvent(new Event('compositionend'))
    await new Promise((r) => setTimeout(r, 5))
    expect(settled).toEqual(['Kanaxy here.\n'])
    expect(local).toEqual(['Kanax here.\n', 'Kanaxy here.\n'])
  })

  it('sends a composition’s last change when the view reads it after the composition ended', async () => {
    const p = pair('Etre ici.\n\nOther.\n')
    const [a] = p.editors as [Editor, Editor]
    // No composition under way any more; the change still carries its mark (ProseMirror reads the
    // DOM a little after `compositionend`, and marks what it finds as the composition's).
    a.view.dispatch(a.state.tr.insertText('ê', 1, 2).setMeta('composition', 1))
    expect(p.file(0)).toBe('Etre ici.\n\nOther.\n')
    await new Promise((r) => setTimeout(r, 5))
    expect(p.file(0)).toBe('être ici.\n\nOther.\n')
    expect(p.file(1)).toBe(p.file(0))
  })

  it('takes a composition as over when its end is never told', async () => {
    vi.useFakeTimers()
    try {
      const p = pair('Kana here.\n\nOther.\n')
      const [a, b] = p.editors as [Editor, Editor]
      // The browser says a composition started, and never says it ended.
      b.view.dom.dispatchEvent(new Event('compositionstart'))
      ;(b.view as unknown as { input: { composing: boolean } }).input.composing = false
      type(b, after(b, 'Kana'), 'x')
      type(a, after(a, 'Other'), ' text')
      expect(p.file(1)).not.toContain('Kanax')
      expect(b.getText()).not.toContain('Other text')
      vi.advanceTimersByTime(1100)
      // What was typed went out, and what waited came in.
      expect(p.file(0)).toBe('Kanax here.\n\nOther text.\n')
      expect(b.getText()).toContain('Other text')
      // Typing goes out at once again.
      type(b, after(b, 'x'), 'y')
      expect(p.file(0)).toContain('Kanaxy')
    } finally {
      vi.useRealTimers()
    }
  })

  it('lets a change from elsewhere in once the text loses focus mid-composition', async () => {
    const p = pair('Kana here.\n\nOther.\n')
    const [a, b] = p.editors as [Editor, Editor]
    b.view.dom.dispatchEvent(new Event('compositionstart'))
    ;(b.view as unknown as { input: { composing: boolean } }).input.composing = false
    type(a, after(a, 'Other'), ' text')
    expect(b.getText()).not.toContain('Other text')
    b.view.dom.dispatchEvent(new Event('blur'))
    await new Promise((r) => setTimeout(r, 5))
    expect(b.getText()).toContain('Other text')
  })

  it('leaves the front matter to Scene details, and reads its edits without touching the text', () => {
    const p = pair('---\nid: s1\nstatus: draft\n---\n\nText.\n')
    const [a, b] = p.editors as [Editor, Editor]
    const t = p.texts[0]!
    p.docs[0].transact(() => {
      t.delete(4, 'id: s1\nstatus: draft'.length)
      t.insert(4, 'id: s1\nstatus: revised\npov: Maya')
    })
    type(b, after(b, 'Text'), 's')
    expect(p.file(0)).toBe('---\nid: s1\nstatus: revised\npov: Maya\n---\n\nTexts.\n')
    expect(a.getText()).toContain('Texts.')
  })

  it('lets an editor in only with suggestions, and puts anything else back', () => {
    let refused = 0
    const p = pair('The text.\n', { can: ['edit', 'suggest'] })
    const b = p.editors[1]!
    ;(p.bindings[1] as unknown as { opts: { onRefused: () => void } }).opts.onRefused = () =>
      refused++
    type(b, after(b, 'The'), ' plain')
    expect(refused).toBe(' plain'.length)
    expect(p.file(0)).toBe('The text.\n')
    expect(b.getText()).toBe('The text.')
    // A suggestion goes in.
    b.commands.setTextSelection(after(b, 'The'))
    b.view.dispatch(
      b.state.tr
        .insertText(' new')
        .addMark(after(b, 'The'), after(b, 'The') + 4, b.schema.marks.criticAdd!.create()),
    )
    expect(p.file(0)).toBe('The{++ new++} text.\n')
  })

  it('writes nothing for a viewer', () => {
    const p = pair('Read me.\n', { can: ['edit', 'read'] })
    const b = p.editors[1]!
    type(b, after(b, 'Read'), 'ing')
    expect(p.file(0)).toBe('Read me.\n')
    expect(b.getText()).toBe('Read me.')
  })

  it('binds each scene of a continuous view to its own text', () => {
    const doc = new Y.Doc()
    const files = doc.getMap<Y.Text>('files')
    files.set('a.md', new Y.Text('Arrival text.\n'))
    files.set('b.md', new Y.Text('---\nid: b\n---\n\nInn text.\n'))
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
      typography: false,
      scenes: [
        { id: 'a', title: 'A', markdown: 'Arrival text.\n' },
        { id: 'b', title: 'B', markdown: 'Inn text.\n' },
      ],
    })
    const live = (p: string) => ({ text: files.get(p)!, doc, can: () => 'edit' as const })
    new LiveBinding(e, live('a.md'), { section: 'a' })
    new LiveBinding(e, live('b.md'), { section: 'b' })
    type(e, after(e, 'Inn'), 's')
    expect(files.get('b.md')!.toString()).toBe('---\nid: b\n---\n\nInns text.\n')
    expect(files.get('a.md')!.toString()).toBe('Arrival text.\n')
    const a = files.get('a.md')!
    a.insert(a.toString().indexOf(' text'), ' day')
    expect(e.getText()).toContain('Arrival day text.')
    // A cursor in the second scene is on that scene's text, and comes back to the same place.
    const inn = new LiveBinding(e, live('b.md'), { section: 'b' })
    const at = after(e, 'Inn') + 1
    const c = inn.encodeCursor(at, at)!
    expect(inn.decodeCursor(c)).toEqual({ anchor: at, head: at })
    expect(
      Y.createAbsolutePositionFromRelativePosition(
        Y.decodeRelativePosition(Uint8Array.from(atob(c.a), (x) => x.charCodeAt(0))),
        doc,
      )?.type,
    ).toBe(files.get('b.md'))
    inn.destroy()
  })
})

describe('a space typed at the end of a paragraph', () => {
  /** Types at the caret, as the keyboard does. */
  const typeHere = (e: Editor, text: string) => {
    for (const ch of text) e.view.dispatch(e.state.tr.insertText(ch))
  }

  it('is kept when a co-author types in the same paragraph', () => {
    const p = pair('One two three\n\nOther.\n')
    const [a, b] = p.editors as [Editor, Editor]
    a.commands.setTextSelection(after(a, 'three'))
    typeHere(a, ' and ')
    // The co-author's keystroke arrives between two of the writer's words.
    type(b, after(b, 'One'), 'X')
    expect(a.getText()).toBe('OneX two three and \n\nOther.')
    typeHere(a, 'more')
    expect(a.getText()).toBe('OneX two three and more\n\nOther.')
    expect(b.getText()).toBe('OneX two three and more\n\nOther.')
    expect(p.file(0)).toBe('OneX two three and more\n\nOther.\n')
    expect(p.file(1)).toBe(p.file(0))
  })

  it('is kept in a list item too, and nothing is added where the caret is not', () => {
    const p = pair('- First item\n- Second item\n\nOther.\n')
    const [a, b] = p.editors as [Editor, Editor]
    a.commands.setTextSelection(after(a, 'Second item'))
    typeHere(a, ' and ')
    type(b, after(b, 'First'), 'X')
    typeHere(a, 'more')
    expect(p.file(0)).toBe('- FirstX item\n- Second item and more\n\nOther.\n')
    expect(p.file(1)).toBe(p.file(0))
    // The caret in another paragraph: the co-author's change is shown as it is.
    a.commands.setTextSelection(after(a, 'Other.'))
    type(b, after(b, 'X'), 'Y')
    expect(a.getText()).toBe(b.getText())
  })
})

describe('a note called from where the editor keeps text as written', () => {
  // The note of a special block's title has no footnote in the editor: its definition stays as
  // it is written. A call in the text must never be numbered onto its id.
  const cases = {
    'before a note in the text':
      '> [!note] The Somme[^1]\n> Body.\n\nText with a note.[^2]\n\n[^1]: Imperial War Museum.\n[^2]: Second.\n',
    'after a note in the text':
      'Text with a note.[^1]\n\n> [!note] The Somme[^2]\n> Body.\n\n[^1]: First.\n[^2]: Imperial War Museum.\n',
    'beside a named note':
      'Text with a note.[^a]\n\n> [!note] The Somme[^1]\n> Body.\n\n[^a]: First.\n[^1]: Imperial War Museum.\n',
  }
  /** Each call in the text with the note it leads to. */
  const calls = (file: string) => {
    const defs = new Map(
      [...file.matchAll(/^\[\^([^\]]+)\]:[ \t]*(.*)$/gm)].map((m) => [m[1]!, m[2]!]),
    )
    const body = file.replace(/^\[\^[^\]]+\]:.*$/gm, '')
    return [...body.matchAll(/(\w+)\.?\[\^([^\]]+)\]/g)].map((m) => `${m[1]} -> ${defs.get(m[2]!)}`)
  }

  for (const [name, file] of Object.entries(cases))
    it(`keeps each call on its own note when the writer types: ${name}`, () => {
      const p = pair(file)
      const [a, b] = p.editors as [Editor, Editor]
      const before = calls(file)
      expect(before).toHaveLength(2)
      type(a, after(a, 'Text'), 'X')
      expect(calls(p.file(0))).toEqual(before)
      expect(p.file(0)).toContain('TextX with a note.')
      // The co-author's editor shows the same, and typing there keeps it so.
      expect(p.file(1)).toBe(p.file(0))
      type(b, after(b, 'Body'), 'Y')
      expect(calls(p.file(1))).toEqual(before)
      expect(p.file(0)).toBe(p.file(1))
      // Nothing more changes on the next keystroke than the keystroke.
      const was = p.file(0)
      type(a, after(a, 'X'), 'Z')
      expect(p.file(0)).toBe(was.replace('TextX', 'TextXZ'))
    })
})

describe('a new empty paragraph, with the caret in it', () => {
  it('stays when the scene is renamed, and the next words go into it', () => {
    const p = pair('---\nid: s1\ntitle: Arrival\n---\n\nOne two.\n\nThree four.\n')
    const [a] = p.editors as [Editor, Editor]
    a.chain().setTextSelection(after(a, 'two.')).splitBlock().run()
    // On another device, the scene's details change: the front matter gets longer.
    const t = p.texts[1]!
    p.docs[1].transact(() => t.insert(t.toString().indexOf('Arrival'), 'The '), 'details')
    for (const ch of 'New') a.view.dispatch(a.state.tr.insertText(ch))
    expect(p.file(0)).toBe(
      '---\nid: s1\ntitle: The Arrival\n---\n\nOne two.\n\nNew\n\nThree four.\n',
    )
    expect(p.file(1)).toBe(p.file(0))
  })
})

describe('block map', () => {
  const kinds = [
    'A paragraph with **bold**, *italic*, `code` and [a link](https://example.com).',
    '# A heading',
    'Setext\n======',
    '- one\n- two\n  - nested',
    '1. first\n2. second',
    '- [ ] task\n- [x] done',
    '> A quote\n> on two lines',
    '> [!verse] Title\n> Line one\n> Line two',
    '```js\nconst x = 1\n```',
    '    indented code',
    '<div class="raw">kept</div>',
    '| a | b |\n| :--- | ---: |\n| 1 | 2 |',
    '---',
    '![A picture](media/a.png "A caption")',
    '%%? What does she want?%%',
    'Text with a note.[^n]',
  ]
  it.each(kinds)('reads %j alone as it reads in a text', (block) => {
    const text = `Before.\n\n${block}\n\nAfter.\n${block.includes('[^n]') ? '\n[^n]: The note.\n' : ''}`
    const map = blockMap(text)
    expect(map).not.toBeNull()
    expect(map!.blocks.map((b) => text.slice(b.from, b.to))).toEqual(['Before.', block, 'After.'])
    expect({ type: 'doc', content: map!.blocks.flatMap((b) => b.nodes) }).toEqual(
      markdownToDoc(text),
    )
    // And back: the editor's Markdown of the parts reads as the same document.
    expect(markdownToDoc(docToMarkdown(markdownToDoc(text)))).toEqual(markdownToDoc(text))
  })

  it('says when a text cannot be read block by block', () => {
    expect(blockMap('A [link][r].\n\n[r]: https://example.com\n')).toBeNull()
    expect(blockMap('A[^1].\n\n[^1]: Note.\n\nAfter the note.\n')).toBeNull()
  })
})

describe('live binding under random edits', () => {
  /** A small deterministic random generator, so a failure can be replayed. */
  const rand = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const words = ['rain', 'the', 'night', 'Maya', 'door', 'light', 'cold']
  /** One random edit, as a writer would make it: type, delete, split or join paragraphs. */
  function edit(e: Editor, r: () => number) {
    const size = e.state.doc.content.size
    const pick = () => 1 + Math.floor(r() * Math.max(1, size - 2))
    const at = pick()
    const $at = e.state.doc.resolve(at)
    if (!$at.parent.isTextblock) return
    const k = r()
    if (k < 0.45)
      e.view.dispatch(e.state.tr.insertText(` ${words[Math.floor(r() * words.length)]}`, at))
    else if (k < 0.7) {
      const to = Math.min($at.end(), at + 1 + Math.floor(r() * 6))
      if (to > at) e.view.dispatch(e.state.tr.delete(at, to))
    } else if (k < 0.85) e.chain().setTextSelection(at).splitBlock().run()
    else if (k < 0.92) e.chain().setTextSelection($at.start()).joinBackward().run()
    else if (k < 0.96)
      e.chain()
        .setTextSelection({ from: at, to: Math.min($at.end(), at + 3) })
        .toggleBold()
        .run()
    else if (k < 0.98) e.commands.undo()
    else if ($at.parent.type.name === 'paragraph')
      e.chain().setTextSelection(at).insertFootnote().run()
  }

  const texts = [
    '---\nid: s1\n---\n\nThe first paragraph of the scene.\n\nA second one, with *some* words.\n\n## A heading\n\nThe end.\n',
    'A list:\n\n- one thing\n- two things\n\n> A quote here\n> and more.\n\nA note.[^1]\n\n| a | b |\n| --- | --- |\n| one | two |\n\nLast.\n\n[^1]: The note text.\n',
  ]
  it.each(Array.from({ length: 40 }, (_x, i) => i + 1))(
    'converges, and each editor reads its text (seed %i)',
    (seed) => {
      const r = rand(seed)
      const p = pair(texts[seed % 2]!)
      const [a, b] = p.editors as [Editor, Editor]
      for (let round = 0; round < 12; round++) {
        if (r() < 0.6) p.hold()
        for (let n = 0; n < 4; n++) edit(r() < 0.5 ? a : b, r)
        p.release()
        expect(p.file(1)).toBe(p.file(0))
        const want = docToMarkdown(markdownToDoc(stripFm(p.file(0))))
        // Each editor shows what the text says: read again, as a reload would (Markdown drops a
        // paragraph's trailing spaces, and empty paragraphs only the editor holds).
        const read = (e: Editor) => docToMarkdown(markdownToDoc(editorMarkdown(e)))
        expect(read(a)).toBe(want)
        expect(read(b)).toBe(want)
      }
    },
  )
})

describe('cursors on the shared text', () => {
  const textPositions = (e: Editor) => {
    const out: number[] = []
    e.state.doc.descendants((n, pos) => {
      if (n.isText) for (let i = 0; i <= n.text!.length; i++) out.push(pos + i)
      return true
    })
    return out
  }

  it.each([
    'Plain words in a paragraph.',
    'Some **bold**, *italic*, `code`, ~~strike~~ and ==marked== words.',
    'A [link](https://example.com/a) in the middle.',
    '# A heading',
    '- one\n- two\n  - nested',
    '1. first\n2. second',
    '> A quote\n> on two lines',
    '> [!note] The title\n> Inside the note.',
    '| a | b |\n| --- | --- |\n| one | two |',
    '```js\nconst x = 1\n```',
    'Escaped \\*stars\\* and a note.[^1]\n\n[^1]: The note.',
  ])('maps every position of %j to the Markdown and back', (block) => {
    const p = pair(`---\nid: s\n---\n\nBefore.\n\n${block}\n\nAfter.\n`)
    const [a] = p.editors as [Editor]
    const b = p.bindings[0]!
    for (const pos of textPositions(a)) {
      const off = b.toFile(pos)
      expect(off).not.toBeNull()
      expect(b.fromFile(off!)).toBe(pos)
    }
  })

  it('puts the same character under a cursor on both devices, and keeps it there through edits', () => {
    const p = pair('The keeper climbed.\n\nThe lamp was lit.\n')
    const [a, b] = p.editors as [Editor, Editor]
    const at = after(a, 'lamp')
    const c = p.bindings[0]!.encodeCursor(at - 4, at)!
    expect(c.a.length).toBeLessThan(40)
    expect(p.bindings[1]!.decodeCursor(c)).toEqual({
      anchor: after(b, 'The l') - 1,
      head: after(b, 'lamp'),
    })
    // Marc types before it, and in the word itself after the caret: the cursor holds.
    type(b, after(b, 'keeper'), ' old')
    type(b, after(b, 'The'), ' night')
    expect(p.bindings[1]!.decodeCursor(c)!.head).toBe(after(b, 'lamp'))
    expect(p.bindings[0]!.decodeCursor(c)!.head).toBe(after(a, 'lamp'))
  })

  it('draws a caret with the name, and the selection as a tint', async () => {
    const { PeerCursors, setPeerCursors } = await import('../src/cursors')
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'The lamp was lit.\n',
      lang: 'en',
      extensions: [PeerCursors],
    })
    const at = after(e, 'lamp')
    setPeerCursors(e.view, [
      { user: 'u2', name: 'Marc', color: 'var(--peer-2)', anchor: at - 4, head: at, at: 1 },
    ])
    const caret = e.view.dom.querySelector<HTMLElement>('.peer-caret')!
    expect(caret.dataset.peer).toBe('Marc')
    expect(caret.getAttribute('style')).toContain('--peer: var(--peer-2)')
    // The name is drawn from the attribute, never as text in the document's DOM.
    expect(caret.textContent).toBe('')
    expect(e.view.dom.querySelector('.peer-selection')?.textContent).toBe('lamp')
    // The text the label sits in is still the text: nothing of it is saved.
    expect(editorMarkdown(e)).toBe('The lamp was lit.\n')
    // A change before it carries it along.
    e.view.dispatch(e.state.tr.insertText('So. ', 1))
    expect(e.view.dom.querySelector('.peer-selection')?.textContent).toBe('lamp')
  })
})

describe('who wrote what in the editor', () => {
  it('finds each member’s words, as editor positions, and underlines them', async () => {
    const { AuthorMarks, setAuthorMarks } = await import('../src/authors')
    const p = pair('The keeper climbed.\n\nThe lamp was lit.\n')
    const [a, b] = p.editors as [Editor, Editor]
    type(a, after(a, 'climbed'), ' slowly')
    type(b, after(b, 'lit'), ' again')
    // What the server writes for each session (sync/authors.ts).
    p.docs[0].getMap('authors').set(String(p.docs[0].clientID), { m: 'ines', t: 10 })
    p.docs[0].getMap('authors').set(String(p.docs[1].clientID), { m: 'marc', t: 10 })
    const ranges = p.bindings[0]!.memberRanges()
    const words = (e: Editor, by: string) =>
      ranges
        .filter((r) => r.by === by)
        .map((r) => e.state.doc.textBetween(r.from, r.to, '\n'))
        .join('|')
    // Ines' device made the scene: its first text is hers too.
    expect(words(a, 'ines')).toBe('The keeper climbed slowly.\nThe lamp was lit|.')
    expect(words(a, 'marc')).toBe(' again')
    // Only the others', as Write shows them by default.
    expect(p.bindings[0]!.memberRanges((r) => r.by !== 'ines').map((r) => r.by)).toEqual(['marc'])

    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'The lamp was lit again.\n',
      lang: 'en',
      extensions: [AuthorMarks],
    })
    const at = after(e, 'lit')
    setAuthorMarks(e.view, [
      { from: at, to: at + 6, color: 'var(--peer-2)', name: 'Written by Marc Duval' },
    ])
    const mark = e.view.dom.querySelector<HTMLElement>('.by-peer')!
    expect(mark.textContent).toBe(' again')
    expect(mark.title).toBe('Written by Marc Duval')
    expect(mark.getAttribute('style')).toContain('--peer: var(--peer-2)')
    expect(editorMarkdown(e)).toBe('The lamp was lit again.\n')
  })
})

describe('live editing: front matter', () => {
  it('a change to the front matter and the text in one go reaches the editor, and stays', () => {
    const p = pair('---\nid: s1\nstatus: draft\n---\n\nOne two.\n\nThree four.\n')
    const b = p.editors[1]!
    const t = p.texts[0]!
    // A device with no bound editor saves the file: a detail of the same length, and the text.
    p.docs[0].transact(() => {
      const at = t.toString().indexOf('draft')
      t.delete(at, 5)
      t.insert(at, 'final')
      t.insert(t.toString().indexOf('One two') + 3, ' and a half')
    }, 'other-device')
    expect(b.getText()).toBe('One and a half two.\n\nThree four.')
    // The next keystroke here does not take it out again.
    b.view.dispatch(b.state.tr.insertText('!', after(b, 'Three')))
    expect(p.file(1)).toBe(
      '---\nid: s1\nstatus: final\n---\n\nOne and a half two.\n\nThree! four.\n',
    )
  })

  it('a file that starts with a byte order mark keeps its front matter out of the text', () => {
    const file = '\ufeff---\nid: s1\ntitle: Arrival\n---\n\nOne two.\n'
    const doc = new Y.Doc()
    doc.getMap<Y.Text>('files').set(PATH, new Y.Text(file))
    const text = doc.getMap<Y.Text>('files').get(PATH)!
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'One two.\n',
      lang: 'en',
      typography: false,
    })
    new LiveBinding(e, { text, doc, can: () => 'edit' })
    expect(e.getText()).toBe('One two.')
    e.view.dispatch(e.state.tr.insertText('!', after(e, 'One')))
    expect(text.toString()).toBe('\ufeff---\nid: s1\ntitle: Arrival\n---\n\nOne! two.\n')
  })
})
