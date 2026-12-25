// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseWikiLinks } from '@shiro/core'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { docToMarkdown, markdownToDoc } from '../src/markdown'
import { References, linkAt } from '../src/references'
import { closeLinkMenu, insertLink, LinkMenu, linkQuery, type LinkQuery } from '../src/wikilinks'

const targets: Record<string, { id: string; title: string }> = {
  'mara vey': { id: 'E1', title: 'Mara Vey. Character.' },
  'the harbour': { id: 'S1', title: 'The Harbour. Scene.' },
}

function make(markdown: string) {
  const seen: (LinkQuery | null)[] = []
  const opened: string[] = []
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    typography: false,
    extensions: [
      LinkMenu.configure({ onChange: (q) => seen.push(q) }),
      References.configure({
        link: (t) => targets[t.toLowerCase()] ?? null,
        mentions: (text) =>
          [...text.matchAll(/Mara Vey/g)].map((m) => ({
            id: 'E1',
            from: m.index,
            to: m.index + 8,
          })),
        onOpen: (id) => opened.push(id),
      }),
    ],
  })
  return { e, seen, opened }
}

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

describe('wikilinks', () => {
  it('keeps links as Markdown wikilinks', () => {
    const md = 'She met [[Mara Vey|her]] at [[The Harbour#Quay]].\n'
    const { e } = make(md)
    expect(editorMarkdown(e)).toBe(md)
    e.destroy()
  })

  it('draws links, fades their brackets and leaves the names inside them to the link', () => {
    const { e } = make('See [[Mara Vey]] and [[Nobody]]. Mara Vey waits.\n')
    const html = e.view.dom.innerHTML
    expect(e.view.dom.querySelectorAll('.wikilink[data-link="E1"]').length).toBeGreaterThan(0)
    const missing = [...e.view.dom.querySelectorAll('.wikilink.missing')].map((x) => x.textContent)
    expect(missing.join('')).toBe('[[Nobody]]')
    expect(e.view.dom.querySelectorAll('.wikilink-syntax').length).toBeGreaterThan(0)
    // One mention, outside the link.
    expect(html.match(/class="mention"/g)?.length).toBe(1)
    expect(linkAt(e.state, 7)).toBe('E1')
    e.destroy()
  })

  it('opens on [[ and follows the words typed, then puts the link chosen in their place', () => {
    const { e, seen } = make('Night falls.\n')
    e.commands.setTextSelection(end(e))
    type(e, ' [[har')
    expect(linkQuery(e.state)?.query).toBe('har')
    expect(seen.at(-1)?.query).toBe('har')
    expect(insertLink(e.view, '[[The Harbour]]')).toBe(true)
    expect(linkQuery(e.state)).toBeNull()
    expect(seen.at(-1)).toBeNull()
    type(e, ' at dawn.')
    expect(editorMarkdown(e)).toBe('Night falls. [[The Harbour]] at dawn.\n')
    e.destroy()
  })

  it('replaces closing brackets typed before choosing', () => {
    const { e } = make('A ]] b.\n')
    e.commands.setTextSelection(3)
    type(e, '[[ma')
    expect(linkQuery(e.state)?.query).toBe('ma')
    insertLink(e.view, '[[Mara Vey]]')
    expect(editorMarkdown(e)).toBe('A [[Mara Vey]] b.\n')
    e.destroy()
  })

  it('closes on Escape, on a closing bracket and on a line break, leaving the text', () => {
    const { e } = make('Night.\n')
    e.commands.setTextSelection(end(e))
    type(e, ' [[x')
    closeLinkMenu(e.view)
    expect(linkQuery(e.state)).toBeNull()
    type(e, ' [[y]')
    expect(linkQuery(e.state)).toBeNull()
    expect(editorMarkdown(e)).toBe('Night. [[x [[y]\n')
    e.destroy()
  })
})

describe('a link to a name with an underscore or an asterisk', () => {
  const rt = (md: string) => docToMarkdown(markdownToDoc(md))
  const text = (md: string) =>
    (markdownToDoc(md).content ?? [])
      .map((b) => (b.content ?? []).map((n) => n.text ?? '').join(''))
      .join('\n')

  it('is written as it is, so the link index and other programs read its target', () => {
    const src = 'See [[my_note]] and [[2*3|the sum]], then [[other_note#Part_one]].\n'
    expect(rt(src)).toBe(src)
    expect(parseWikiLinks(rt(src)).map((l) => l.target)).toEqual(['my_note', '2*3', 'other_note'])
    // The names are text: nothing between two links becomes emphasis.
    expect(text('[[a*b]] and [[c*d]] and [[e_f]] or [[g_h]]\n')).toBe(
      '[[a*b]] and [[c*d]] and [[e_f]] or [[g_h]]',
    )
  })

  it('reads a link that an earlier version wrote with a backslash, and writes it right', () => {
    expect(text('See [[my\\_note]].\n')).toBe('See [[my_note]].')
    expect(rt('See [[my\\_note]] and snake\\_case.\n')).toBe('See [[my_note]] and snake\\_case.\n')
  })

  it('still escapes what is not a link, and reads a Markdown link in brackets as before', () => {
    expect(rt('a_b_c and *not* [[x]]\n')).toBe('a\\_b\\_c and *not* [[x]]\n')
    const linked = markdownToDoc('[[x]](http://example.com)\n').content![0]!.content![0]!
    expect(linked.marks?.[0]?.type).toBe('link')
  })
})
