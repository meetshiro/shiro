// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
for (const s of [
  'Hello `x` world.\n',
  'Para one.\n\n```\ncode\n```\n\nPara two.\n',
  'First para.\n\n    Indented second para.\n',
  '<div>hi</div>\n',
  '<!-- c -->\n\nText <span class="x">in</span> here.\n',
  'Use ``a`b`` here.\n',
  '```js\nlet a = 1\n```\n',
]) {
  it(JSON.stringify(s), () => {
    const e = createSceneEditor({ markdown: s, lang: 'en' })
    expect(editorMarkdown(e)).toBe(s)
    e.destroy()
  })
}
import { replaceMarkdown } from '../src/editor'
it('puts new text in place and keeps the caret and undo', () => {
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown: 'One two.\n\nThree four.\n\nFive.\n',
    lang: 'en',
  })
  e.commands.setTextSelection(2)
  e.commands.insertContent('X')
  replaceMarkdown(e, 'OXne two.\n\nThree changed four.\n\nFive.\n')
  expect(editorMarkdown(e)).toBe('OXne two.\n\nThree changed four.\n\nFive.\n')
  expect(e.state.selection.from).toBe(3)
  e.commands.undo()
  expect(editorMarkdown(e)).toBe('One two.\n\nThree changed four.\n\nFive.\n')
  e.destroy()
})

it('keeps a footnote with several paragraphs', () => {
  const s = 'Text[^1] here.\n\n[^1]: First para.\n\n    Second para.\n'
  const e = createSceneEditor({ markdown: s, lang: 'en' })
  expect(editorMarkdown(e)).toBe(s)
  e.destroy()
})

it('keeps a passage marked as another language', () => {
  const s = 'She said <span lang="fr">*bonjour* à tous</span> and left.\n'
  const e = createSceneEditor({ markdown: s, lang: 'en' })
  expect(editorMarkdown(e)).toBe(s)
  e.destroy()
})
