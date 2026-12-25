// @vitest-environment happy-dom
import { closeHistory } from '@tiptap/pm/history'
import { NodeSelection } from '@tiptap/pm/state'
import { describe, expect, it, vi } from 'vitest'
import { textBeforeCursor } from '../src/ai'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { imageAt, removeImage, sceneImages } from '../src/images'
import { docToMarkdown, markdownToDoc } from '../src/markdown'
import { scenesToDoc } from '../src/scenes'

const round = (s: string) => docToMarkdown(markdownToDoc(s))

describe('images in Markdown', () => {
  it('reads an image on its own line as an image block, and writes it back', () => {
    const src =
      'Before.\n\n![The harbour at dawn](assets/images/harbour.jpg "Port Laurent, *1952*"){width=50% .full-page}\n\nAfter.\n'
    const doc = markdownToDoc(src)
    expect(doc.content!.map((n) => n.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(doc.content![1]!.attrs).toEqual({
      src: 'assets/images/harbour.jpg',
      alt: 'The harbour at dawn',
      caption: 'Port Laurent, *1952*',
      width: 50,
      placement: 'page',
    })
    expect(docToMarkdown(doc)).toBe(src)
  })

  it('round-trips the shapes an image takes', () => {
    for (const line of [
      '![](assets/images/a.png)',
      '![Crest](assets/images/crest.png){width=25% .chapter-heading}',
      '![A \\[b\\]](<assets/images/phare été.jpg> "She said \\"no\\"")',
    ])
      expect(round(`${line}\n`)).toBe(`${line}\n`)
  })

  it('cuts a paragraph around an image in its text', () => {
    expect(round('Before the map. ![Map](m.png){width=75%} After it.\n')).toBe(
      'Before the map.\n\n![Map](m.png){width=75%}\n\nAfter it.\n',
    )
  })

  it('keeps images in quotes and list items as blocks', () => {
    const q = markdownToDoc('> ![Map](m.png)\n')
    expect(q.content![0]!.content![0]!.type).toBe('image')
    expect(round('> ![Map](m.png)\n')).toBe('> ![Map](m.png)\n')
    const list = '- ![Map](m.png)\n- two\n'
    const item = markdownToDoc(list).content![0]!.content![0]!
    expect(item.content!.map((n) => n.type)).toEqual(['image'])
    expect(round(list)).toBe(list)
    // Loose items and text beside the image too.
    expect(round('1. A map:\n\n   ![Map](m.png){width=50%}\n\n2. two\n')).toBe(
      '1. A map:\n\n   ![Map](m.png){width=50%}\n2. two\n',
    )
    expect(round('- See ![Map](m.png)\n')).toBe('- See\n\n  ![Map](m.png)\n')
  })

  it('opens a list item with an image in the editor', () => {
    const e = createSceneEditor({ markdown: '- ![Map](m.png)\n- two\n', lang: 'en' })
    expect(e.state.doc.firstChild!.firstChild!.firstChild!.type.name).toBe('image')
    expect(editorMarkdown(e)).toBe('- ![Map](m.png)\n- two\n')
    e.destroy()
  })

  it('keeps the notes a caption calls, numbered with the others', () => {
    const src =
      'One.[^1]\n\n![Map](m.png "The coast.[^2]")\n\nTwo.[^3]\n\n[^1]: First.\n[^2]: In the caption.\n[^3]: Third.\n'
    const doc = markdownToDoc(src)
    expect(doc.content![1]!.attrs?.notes).toEqual({ '2': 'In the caption.' })
    expect(docToMarkdown(doc)).toBe(src)
    const e = createSceneEditor({ markdown: src, lang: 'en' })
    expect(editorMarkdown(e)).toBe(src)
    e.destroy()
    // The first note gone, the caption's note is number 1.
    doc.content![0]!.content = [{ type: 'text', text: 'One.' }]
    expect(docToMarkdown(doc)).toBe(
      'One.\n\n![Map](m.png "The coast.[^1]")\n\nTwo.[^2]\n\n[^1]: In the caption.\n[^2]: Third.\n',
    )
  })

  it('keeps an image in a continuous view’s scene', () => {
    const doc = scenesToDoc([{ id: 'a', title: 'A', markdown: 'One.\n\n![Map](m.png)\n' }])
    expect(doc.content![0]!.content!.map((n) => n.type)).toEqual(['paragraph', 'image'])
  })
})

describe('images in the editor', () => {
  it('shows the file through the URL the host gives, and the caption under it', async () => {
    const resolve = vi.fn(async (src: string) => (src === 'a.png' ? 'blob:a' : null))
    const element = document.createElement('div')
    const e = createSceneEditor({
      element,
      markdown: '![Alt](a.png "A caption"){width=50%}\n\n![Gone](b.png)\n',
      lang: 'en',
      image: { resolve, missing: (src) => `Missing: ${src}` },
    })
    await Promise.resolve()
    await Promise.resolve()
    const figures = element.querySelectorAll('figure.manuscript-image')
    expect(figures).toHaveLength(2)
    const img = figures[0]!.querySelector('img')!
    expect(img.getAttribute('src')).toBe('blob:a')
    expect(img.getAttribute('alt')).toBe('Alt')
    expect((figures[0]!.querySelector('.image-frame') as HTMLElement).style.width).toBe('50%')
    expect(figures[0]!.querySelector('figcaption')!.textContent).toBe('A caption')
    expect(figures[1]!.querySelector('.image-missing')!.textContent).toBe('Missing: b.png')
    e.destroy()
  })

  it('inserts images at the caret, opens the first, and edits and removes them', () => {
    const onOpen = vi.fn()
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Before. After.\n',
      lang: 'en',
      image: { onOpen },
    })
    e.commands.setTextSelection(8)
    e.commands.insertImages([{ src: 'assets/images/a.png' }, { src: 'assets/images/b.png' }])
    expect(editorMarkdown(e)).toBe(
      'Before.\n\n![](assets/images/a.png)\n\n![](assets/images/b.png)\n\n After.\n',
    )
    const [a] = sceneImages(e.state.doc)
    expect(onOpen).toHaveBeenCalledWith(a!.pos)
    expect(e.state.selection).toBeInstanceOf(NodeSelection)
    e.commands.updateImage(a!.pos, { alt: 'Map', caption: 'The coast', width: 50 })
    expect(imageAt(e.state, a!.pos)).toMatchObject({ alt: 'Map', caption: 'The coast', width: 50 })
    expect(editorMarkdown(e)).toContain('![Map](assets/images/a.png "The coast"){width=50%}')
    e.view.dispatch(closeHistory(e.state.tr))
    removeImage(e.view, a!.pos)
    expect(sceneImages(e.state.doc)).toHaveLength(1)
    e.commands.undo()
    expect(sceneImages(e.state.doc)).toHaveLength(2)
    e.destroy()
  })

  it('opens an image inserted at the end, where a paragraph is added after it', () => {
    const onOpen = vi.fn()
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Text.\n',
      lang: 'en',
      image: { onOpen },
    })
    e.commands.selectAll()
    e.commands.insertImages([{ src: 'a.png' }])
    // The trailing paragraph comes in a transaction of its own: the image is still opened.
    expect(e.state.doc.lastChild?.type.name).toBe('paragraph')
    expect(onOpen).toHaveBeenCalledWith(sceneImages(e.state.doc)[0]!.pos)
    // With the image selected at the top of the text, Shiro reads no paragraph.
    expect(textBeforeCursor(e.state)).toBe('')
    e.destroy()
  })

  it('opens an image inserted at the start of the text', () => {
    const onOpen = vi.fn()
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '![](old.png)\n\nText.\n',
      lang: 'en',
      image: { onOpen },
    })
    e.commands.setTextSelection(2)
    e.commands.insertImages([{ src: 'new.png' }])
    const added = sceneImages(e.state.doc).find((i) => i.src === 'new.png')!
    expect(onOpen).toHaveBeenCalledWith(added.pos)
    expect(editorMarkdown(e)).toBe('![](old.png)\n\n![](new.png)\n\nText.\n')
    e.destroy()
  })

  it('saves pasted image files and puts them in the text', async () => {
    const upload = vi.fn(async (files: File[]) =>
      files.map((f) => ({ src: `assets/images/${f.name}` })),
    )
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Text.\n',
      lang: 'en',
      image: { upload },
    })
    e.commands.focus('end')
    const file = new File([new Uint8Array([1])], 'map.png', { type: 'image/png' })
    const event = {
      clipboardData: { files: [file], getData: () => '' },
      preventDefault: vi.fn(),
    } as never
    const handled = e.view.someProp('handlePaste', (f) => f(e.view, event, null as never))
    expect(handled).toBe(true)
    await vi.waitFor(() => expect(sceneImages(e.state.doc)).toHaveLength(1))
    expect(upload).toHaveBeenCalledWith([file])
    expect(editorMarkdown(e)).toBe('Text.\n\n![](assets/images/map.png)\n')
    e.destroy()
  })

  it('saves images pasted from a web page to the project', async () => {
    const download = vi.fn(async (src: string) => ({
      src: `assets/images/${src.split('/').pop()}`,
    }))
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Text.\n',
      lang: 'en',
      image: { download },
    })
    e.commands.focus('end')
    e.view.pasteHTML('<p>A bay.</p><img src="https://example.com/bay.jpg" alt="The bay">')
    expect(download).toHaveBeenCalledWith('https://example.com/bay.jpg')
    await vi.waitFor(() => expect(sceneImages(e.state.doc)[0]?.src).toBe('assets/images/bay.jpg'))
    expect(sceneImages(e.state.doc)[0]?.alt).toBe('The bay')
    e.destroy()
  })

  it('keeps a web image as a link when the host saves none', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Text.\n',
      lang: 'en',
    })
    e.commands.focus('end')
    e.view.pasteHTML('<img src="https://example.com/bay.jpg">')
    expect(editorMarkdown(e)).toContain('![](https://example.com/bay.jpg)')
    e.destroy()
  })

  it('leaves pasted files alone when the host takes none', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Text.\n',
      lang: 'en',
    })
    const file = new File([new Uint8Array([1])], 'map.png', { type: 'image/png' })
    const event = {
      clipboardData: { files: [file], getData: () => '' },
      preventDefault: vi.fn(),
    } as never
    expect(e.view.someProp('handlePaste', (f) => f(e.view, event, null as never))).toBeFalsy()
    e.destroy()
  })
})
