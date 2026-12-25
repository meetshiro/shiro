// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'

const SRC = 'Before.\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nAfter.\n'
const settle = () => new Promise((r) => setTimeout(r, 0))

describe('diagrams', () => {
  it('draws a mermaid block and writes the file back as it was', async () => {
    const element = document.createElement('div')
    const draw = vi.fn(async (code: string) => ({ svg: `<svg data-code="${code.length}"></svg>` }))
    const e = createSceneEditor({
      element,
      markdown: SRC,
      lang: 'en',
      diagram: { draw, label: 'Diagram' },
    })
    await settle()
    const block = element.querySelector('.diagram-block')!
    expect(!!block).toBe(true)
    expect(draw).toHaveBeenCalledWith('flowchart LR\n  A --> B')
    expect(!!block.querySelector('.diagram-drawing svg')).toBe(true)
    expect(block.querySelector('pre.diagram-code')!.textContent).toBe('flowchart LR\n  A --> B')
    expect(editorMarkdown(e)).toBe(SRC)
    e.destroy()
  })

  it('says when the code does not draw, and leaves other code blocks alone', async () => {
    const element = document.createElement('div')
    const e = createSceneEditor({
      element,
      markdown: '```mermaid\nnot a diagram\n```\n\n```js\nlet a = 1\n```\n',
      lang: 'en',
      diagram: { draw: async () => ({ error: 'Parse error' }), label: 'Diagram', broken: 'Broken' },
    })
    await settle()
    const blocks = element.querySelectorAll('.diagram-block')
    expect(blocks.length).toBe(1)
    expect(blocks[0]!.classList.contains('broken')).toBe(true)
    e.destroy()
  })

  it('stays plain code without a way to draw', () => {
    const element = document.createElement('div')
    const e = createSceneEditor({ element, markdown: SRC, lang: 'en' })
    expect(!!element.querySelector('.diagram-block')).toBe(false)
    expect(editorMarkdown(e)).toBe(SRC)
    e.destroy()
  })
})
