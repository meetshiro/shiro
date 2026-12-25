// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createFieldEditor, fieldDoc, fieldHolds, fieldMarkdown } from '../src/editor'

describe('field editor', () => {
  it('reads and writes back formatted Markdown', () => {
    const md = [
      '## The island',
      '',
      'Maëlle finds **maps** of an *island* that does not exist.',
      '',
      '- Quiet',
      '- A bit eerie',
      '',
      '> Yann drew it every winter.',
    ].join('\n')
    const e = createFieldEditor({ markdown: md, lang: 'en' })
    expect(fieldMarkdown(e)).toBe(md)
    e.destroy()
  })

  it('is empty when nothing is written', () => {
    const e = createFieldEditor({ markdown: '', lang: 'en' })
    expect(e.isEmpty).toBe(true)
    expect(fieldMarkdown(e)).toBe('')
    e.destroy()
  })

  it('makes text bold with the command and reports it as Markdown', () => {
    let out = ''
    const e = createFieldEditor({
      markdown: 'A lighthouse',
      lang: 'en',
      onChange: (m) => (out = m),
    })
    e.chain().selectAll().toggleBold().run()
    expect(out).toBe('**A lighthouse**')
    e.destroy()
  })

  it('keeps the text of blocks it does not hold', () => {
    const doc = fieldDoc('| Who | What |\n| --- | --- |\n| Maëlle | maps |\n\n```\ncode here\n```')
    const kinds = new Set((doc.content ?? []).map((n) => n.type))
    expect([...kinds]).toEqual(['paragraph'])
    const e = createFieldEditor({
      markdown: '| Who | What |\n| --- | --- |\n| Maëlle | maps |\n\n```\ncode here\n```',
      lang: 'en',
    })
    const text = e.getText()
    expect(text).toContain('Maëlle')
    expect(text).toContain('code here')
    e.destroy()
  })

  it('flattens a footnote into its sentence rather than nesting a paragraph', () => {
    const e = createFieldEditor({
      markdown: 'See Ekirch.[^1]\n\n[^1]: At Day’s Close.',
      lang: 'en',
    })
    expect(e.getText()).toContain('See Ekirch.')
    e.destroy()
  })
  it('says which Markdown it holds as it is', () => {
    expect(fieldHolds('**Bold**, *italic*, [[The Harbour]] and a [link](https://a.b)')).toBe(true)
    expect(fieldHolds('## A heading\n\n- one\n- two\n\n> quoted')).toBe(true)
    expect(fieldHolds('')).toBe(true)
    expect(fieldHolds('| a | b |\n| --- | --- |\n| 1 | 2 |')).toBe(false)
    expect(fieldHolds('See this.[^1]\n\n[^1]: A note.')).toBe(false)
    expect(fieldHolds('![A map](map.png)')).toBe(false)
    expect(fieldHolds('```\ncode\n```')).toBe(false)
  })

  it('keeps task boxes as they are written', () => {
    const md = '- [ ] Buy ink\n- [x] Draft'
    const e = createFieldEditor({ markdown: md, lang: 'en' })
    expect(fieldMarkdown(e)).toBe(md)
    e.destroy()
  })

  it('keeps wikilinks as they are written', () => {
    const md = 'Meets [[Mara Vey|her]] at [[The_Harbour]].'
    const e = createFieldEditor({ markdown: md, lang: 'en' })
    expect(fieldMarkdown(e)).toBe(md)
    e.destroy()
  })

  it('keeps a line break as one, in a paragraph, a list and a quote', () => {
    // What text boxes kept with one newline (a quote and its "— Name", lines of verse) comes
    // back as it was written, and a line typed with Shift+Enter is written the same way.
    for (const md of [
      'All that we see is a dream.\n— Poe',
      '- First line\n  second line\n- Another',
      '> One line\n> and the next',
      'Ends here.\n\n- one',
    ]) {
      expect(fieldHolds(md)).toBe(true)
      const e = createFieldEditor({ markdown: md, lang: 'en' })
      expect(fieldMarkdown(e)).toBe(md)
      e.destroy()
    }
    let out = ''
    const e = createFieldEditor({ markdown: 'A quote.', lang: 'en', onChange: (m) => (out = m) })
    e.chain()
      .setTextSelection(e.state.doc.content.size - 1)
      .setHardBreak()
      .insertContent('— Ada')
      .run()
    expect(out).toBe('A quote.\n— Ada')
    e.destroy()
  })

  it('writes a line that would read as a list as text', () => {
    const e = createFieldEditor({ markdown: 'Two things:', lang: 'en' })
    e.chain()
      .setTextSelection(e.state.doc.content.size - 1)
      .setHardBreak()
      .insertContent('- not a list')
      .run()
    expect(fieldMarkdown(e)).toBe('Two things:\n\\- not a list')
    e.destroy()
  })
})
