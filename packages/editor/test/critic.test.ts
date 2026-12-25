// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { resolveAll, resolveSuggestion, suggestions } from '../src/critic'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { docToMarkdown, markdownToDoc } from '../src/markdown'

const make = (markdown: string, suggesting = false) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    critic: { suggesting: () => suggesting },
  })

const SRC = 'She {++quietly ++}left. {--Then--} rain {~~fell~>poured~~}. {==Here==}{>>why?<<}\n'

describe('CriticMarkup as suggestions', () => {
  it('reads each kind as a suggestion and writes it back as written', () => {
    const e = make(SRC)
    expect(suggestions(e.state.doc).map((s) => s.kind)).toEqual([
      'add',
      'del',
      'sub',
      'highlight',
      'comment',
    ])
    expect(e.view.dom.querySelector('ins.critic-add')?.textContent).toBe('quietly ')
    expect(editorMarkdown(e)).toBe(SRC)
    e.destroy()
  })

  it('accepts or rejects one at a time', () => {
    const e = make(SRC)
    const [add, del, sub] = suggestions(e.state.doc)
    resolveSuggestion(e.view, sub!.from + 1, true)
    resolveSuggestion(e.view, del!.from + 1, false)
    resolveSuggestion(e.view, add!.from + 1, true)
    expect(editorMarkdown(e)).toBe('She quietly left. Then rain poured. {==Here==}{>>why?<<}\n')
    e.destroy()
  })

  it('accepts all or rejects all in one step', () => {
    const e = make(SRC)
    expect(resolveAll(e.view, true)).toBe(5)
    expect(editorMarkdown(e)).toBe('She quietly left.  rain poured. Here\n')
    e.commands.undo()
    expect(resolveAll(e.view, false)).toBe(5)
    expect(editorMarkdown(e)).toBe('She left. Then rain fell. Here\n')
    e.destroy()
  })

  // The text as its paragraphs: an empty one shows as '' (markdown would drop it).
  const paras = (e: ReturnType<typeof make>) => {
    const out: string[] = []
    e.state.doc.forEach((n) => out.push(n.textContent))
    return out
  }

  it('takes out the paragraph a discarded addition filled, not only its words', () => {
    const e = make('One.\n\n{++Two.++}\n\nThree.\n')
    const [add] = suggestions(e.state.doc)
    resolveSuggestion(e.view, add!.from + 1, false)
    expect(paras(e)).toEqual(['One.', 'Three.'])
    e.commands.undo()
    expect(resolveAll(e.view, false)).toBe(1)
    expect(paras(e)).toEqual(['One.', 'Three.'])
    e.destroy()
  })

  it('takes out the paragraph an accepted removal struck whole', () => {
    const e = make('One.\n\n{--Two.--}\n\nThree.\n')
    expect(resolveAll(e.view, true)).toBe(1)
    expect(paras(e)).toEqual(['One.', 'Three.'])
    e.destroy()
  })

  it('keeps the paragraph when the discarded words were only part of it', () => {
    const e = make('One {++two ++}three.\n\nFour.\n')
    expect(resolveAll(e.view, false)).toBe(1)
    expect(paras(e)).toEqual(['One three.', 'Four.'])
    e.destroy()
  })

  it('keeps the only paragraph, empty, when all of it is discarded', () => {
    const e = make('{++Two.++}\n')
    expect(resolveAll(e.view, false)).toBe(1)
    expect(paras(e)).toEqual([''])
    e.destroy()
  })

  it('discards a paragraph opened with Enter while suggesting, the break with it', () => {
    const e = make('One.\n\nThree.\n', true)
    e.commands.setTextSelection(5)
    e.commands.enter()
    const at = e.state.selection.from
    e.view.someProp('handleTextInput', (f) => f(e.view, at, at, 'Two.', () => e.state.tr))
    expect(paras(e)).toEqual(['One.', 'Two.', 'Three.'])
    expect(resolveAll(e.view, false)).toBe(1)
    expect(paras(e)).toEqual(['One.', 'Three.'])
    e.destroy()
  })

  it('in suggesting mode, typing adds and deleting strikes through', () => {
    const e = make('One two.\n', true)
    e.commands.setTextSelection(4)
    e.view.someProp('handleTextInput', (f) => f(e.view, 4, 4, ' and', () => e.state.tr))
    expect(editorMarkdown(e)).toBe('One{++ and++} two.\n')
    e.commands.setTextSelection({ from: 9, to: 13 })
    e.view.someProp('handleKeyDown', (f) =>
      f(e.view, new KeyboardEvent('keydown', { key: 'Backspace' })),
    )
    expect(editorMarkdown(e)).toBe('One{++ and++} {--two.--}\n')
    e.destroy()
  })
})

describe('suggesting with a phone keyboard', () => {
  type Input = { composing: boolean; domChangeCount: number }
  const input = (e: ReturnType<typeof make>) => (e.view as unknown as { input: Input }).input
  /** Where some text ends in the scene. */
  const after = (e: ReturnType<typeof make>, text: string) => {
    let at = -1
    e.state.doc.descendants((n, pos) => {
      if (at < 0 && n.isText && n.text!.includes(text))
        at = pos + n.text!.indexOf(text) + text.length
      return at < 0
    })
    return at
  }
  /** A keyboard writing a word the way Android's and the iPhone's predictions do: composing it. */
  const compose = (e: ReturnType<typeof make>, from: number, to: number, word: string) => {
    input(e).composing = true
    for (let i = 1; i <= word.length; i++) {
      const tr = e.state.tr.insertText(word.slice(0, i), from, i === 1 ? to : from + i - 1)
      e.view.dispatch(tr.setMeta('composition', 1))
    }
    input(e).composing = false
    e.view.dispatch(e.state.tr.setMeta('composition', 1))
  }
  /** A change the keyboard made in the page with no key the editor saw. */
  const keyboard = (e: ReturnType<typeof make>, tr: ReturnType<typeof make>['state']['tr']) => {
    input(e).domChangeCount++
    e.view.dispatch(tr)
  }

  it('leaves a word alone while it is being composed, then marks it as added', () => {
    const e = make('Words.\n\nThe end.\n', true)
    input(e).composing = true
    e.view.dispatch(e.state.tr.insertText(' Thank', 7).setMeta('composition', 1))
    expect(editorMarkdown(e)).toBe('Words. Thank\n\nThe end.\n')
    input(e).composing = false
    e.view.dispatch(e.state.tr.insertText(' you', 13).setMeta('composition', 1))
    expect(editorMarkdown(e)).toBe('Words.{++ Thank you++}\n\nThe end.\n')
    e.destroy()
  })

  it('marks a word composed in an empty paragraph', () => {
    const e = make('Words.\n', true)
    e.commands.setTextSelection(7)
    e.commands.splitBlock()
    compose(e, 9, 9, 'Thank')
    expect(editorMarkdown(e)).toBe('Words.\n\n{++Thank++}\n')
    e.destroy()
  })

  it('marks only the letters added to a word the keyboard composed again', () => {
    const e = make('It goes on.\n', true)
    const end = after(e, 'goes')
    compose(e, end - 4, end, 'goesx')
    expect(editorMarkdown(e)).toBe('It goes{++x++} on.\n')
    e.destroy()
  })

  it('shows an autocorrected word as the old word removed and the new one added', () => {
    const e = make('I saw teh cat.\n', true)
    const end = after(e, 'teh')
    keyboard(e, e.state.tr.insertText('the', end - 3, end))
    expect(editorMarkdown(e)).toBe('I saw {--teh--}{++the++} cat.\n')
    e.destroy()
  })

  it('strikes through a word deleted with no key, the caret before it', () => {
    const e = make('One two three.\n', true)
    const end = after(e, 'two ')
    keyboard(e, e.state.tr.delete(end - 4, end))
    expect(editorMarkdown(e)).toBe('One {--two --}three.\n')
    expect(e.state.selection.from).toBe(end - 4)
    e.destroy()
  })

  it('really deletes the writer’s own suggested words', () => {
    const e = make('One {++two ++}three.\n', true)
    const end = after(e, 'two ')
    keyboard(e, e.state.tr.delete(end - 4, end))
    expect(editorMarkdown(e)).toBe('One three.\n')
    e.destroy()
  })

  it('leaves the keyboard’s changes alone when not suggesting, and other changes always', () => {
    const off = make('One two.\n')
    keyboard(off, off.state.tr.delete(4, 8))
    expect(editorMarkdown(off)).toBe('One.\n')
    off.destroy()
    const on = make('One two.\n', true)
    on.view.dispatch(on.state.tr.insertText(' Shiro', 8))
    expect(editorMarkdown(on)).toBe('One two Shiro.\n')
    on.destroy()
  })
})

describe('CriticMarkup that the editing left in halves', () => {
  const rt = (md: string) => docToMarkdown(markdownToDoc(md))
  const plain = (markdown: string) =>
    createSceneEditor({
      element: document.createElement('div'),
      markdown,
      lang: 'en',
      typography: false,
    })
  const after = (e: ReturnType<typeof plain>, text: string) => {
    let at = -1
    e.state.doc.descendants((n, pos) => {
      if (at < 0 && n.isText && n.text!.includes(text))
        at = pos + n.text!.indexOf(text) + text.length
      return at < 0
    })
    return at
  }
  /** The text of a scene as the editor shows it once the file is read again. */
  const reread = (md: string) => {
    const e = plain(md)
    const text = e.getText()
    e.destroy()
    return text
  }

  it('writes a substitution whose new words were deleted by hand as a deletion', () => {
    const e = plain('The {~~quick~>slow~~} fox.\n')
    const end = after(e, 'slow')
    e.view.dispatch(e.state.tr.delete(end - 4, end))
    const md = editorMarkdown(e)
    expect(md).toBe('The {--quick--} fox.\n')
    expect(reread(md)).not.toContain('{~~')
    e.destroy()
  })

  it('writes one whose old words were deleted as an addition', () => {
    const e = plain('The {~~quick~>slow~~} fox.\n')
    const end = after(e, 'quick')
    e.view.dispatch(e.state.tr.delete(end - 5, end))
    expect(editorMarkdown(e)).toBe('The {++slow++} fox.\n')
    e.destroy()
  })

  it('keeps the markup whole when a paragraph is split inside a substitution', () => {
    const e = plain('The {~~quick brown~>slow~~} fox.\n')
    e.chain().setTextSelection(after(e, 'quick')).splitBlock().run()
    const md = editorMarkdown(e)
    expect(md).toBe('The {--quick--}\n\n{~~ brown~>slow~~} fox.\n')
    expect(reread(md)).not.toMatch(/\{~~|~>/)
    e.destroy()
  })

  it('does not grow a nested or line-broken suggestion on each save', () => {
    for (const src of ['{++{++a++}++}\n', '{~~a\\\nb~>c~~}\n', '{--{--a--}--} b\n'])
      expect(rt(rt(src)), src).toBe(rt(src))
    expect(rt('{~~a\\\nb~>c~~}\n')).toBe('{--a--}\\\n{~~b~>c~~}\n')
    // An ordinary substitution is written as it was.
    expect(rt('The {~~quick~>slow~~} fox.\n')).toBe('The {~~quick~>slow~~} fox.\n')
  })

  it('keeps the link and the emphasis of a reviewer’s comment', () => {
    const src = '{>>see [the guide](http://example.com/x) *urgent*, then `a|b`<<}\n'
    expect(rt(src)).toBe(src)
    expect(rt('Text.{>>one\ntwo<<}\n')).toBe('Text.{>>one two<<}\n')
  })
})
