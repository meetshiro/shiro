import { describe, expect, it } from 'vitest'
import { docToMarkdown, markdownToDoc, type PMNode } from '../src/markdown'

const round = (s: string) => docToMarkdown(markdownToDoc(s))

describe('markdown', () => {
  it('round-trips a scene unchanged', () => {
    const scene = [
      'Mara reached the *harbour* as the **storm** broke.',
      '',
      '“You’re late,” he said. She thought of [[Joss]] and the [[Port Laurent|port]].',
      '',
      '***',
      '',
      '> A letter, quoted.',
      '',
      '- one',
      '- two',
      '',
      'With <u>underline</u> and <s>strike</s>, a %%private note%% and {++an insertion++}{>>a comment<<}.',
      '',
      'Citation [@ekirch2005, p. 301] and a [link](https://meetshiro.com).',
      '',
    ].join('\n')
    expect(round(scene)).toBe(scene)
  })

  it('keeps index marks as written, subentries and cross-references too', () => {
    const s =
      'Sleep came in two parts.%%index: Segmented sleep; Sleep > first sleep%% Darwin%%index: Darwin, Charles%% never says so.\n\n%%index: Biphasic sleep -> Segmented sleep%%\n'
    expect(round(s)).toBe(s)
  })

  it('keeps CriticMarkup substitutions as text', () => {
    const s = 'She {~~looked~>stared~~} at the sea.\n'
    expect(round(s)).toBe(s)
  })

  it('escapes characters that would change meaning', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '# not a heading, 2 * 3 and snake_case' }],
        },
      ],
    }
    const md = docToMarkdown(doc)
    expect(md).toBe('\\# not a heading, 2 \\* 3 and snake\\_case\n')
    expect(markdownToDoc(md)).toEqual(doc)
  })

  it('keeps spaces outside emphasis', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a ' },
            { type: 'text', text: 'bold ', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'b' },
          ],
        },
      ],
    }
    expect(docToMarkdown(doc)).toBe('a **bold** b\n')
  })

  it('reads an empty scene as one empty paragraph', () => {
    expect(markdownToDoc('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
    expect(docToMarkdown(markdownToDoc(''))).toBe('')
  })
})

describe('a line that reads as a link definition', () => {
  const rt = (src: string) => docToMarkdown(markdownToDoc(src))
  const text = (src: string) =>
    (markdownToDoc(src).content ?? [])
      .map((n) => (n.content ?? []).map((c) => c.text ?? '').join(''))
      .join('\n')

  it('typed as prose, is still there after a save and a reopen', () => {
    const typed = docToMarkdown({
      type: 'doc',
      content: ['One.', '[Maya]: No.', '[1]: https://example.com/source-one'].map((t) => ({
        type: 'paragraph',
        content: [{ type: 'text', text: t }],
      })),
    })
    expect(text(typed)).toBe('One.\n[Maya]: No.\n[1]: https://example.com/source-one')
    expect(rt(typed)).toBe(typed)
  })

  it('in a file from elsewhere, stays in the text when nothing refers to it', () => {
    const src = 'One.\n\n[Maya]: No.\n\n[//]: # (note to self)\n'
    expect(text(src)).toBe('One.\n[Maya]: No.\n[//]: # (note to self)')
    expect(text(rt(src))).toBe(text(src))
    expect(rt(rt(src))).toBe(rt(src))
  })

  it('still makes the link when a reference uses it, and is left alone in code', () => {
    const linked = markdownToDoc('See [the site][one].\n\n[One]: https://example.com\n')
    const marks = (linked.content![0]!.content ?? []).flatMap((c) => c.marks ?? [])
    expect(marks).toMatchObject([{ type: 'link', attrs: { href: 'https://example.com' } }])
    const code = '```\n[Maya]: No.\n```\n'
    expect(rt(code)).toBe(code)
  })
})

describe('what Markdown cannot hold as typed', () => {
  const para = (...content: PMNode[]): PMNode => ({ type: 'paragraph', content })
  const kinds = (md: string) => (markdownToDoc(md).content ?? []).map((n) => n.type)
  const words = (md: string) =>
    (markdownToDoc(md).content ?? [])
      .map((n) =>
        (n.content ?? []).map((c) => c.text ?? (c.type === 'hardBreak' ? '/' : '')).join(''),
      )
      .join('|')

  it('a line break at the end of a paragraph leaves no backslash', () => {
    const md = docToMarkdown({
      type: 'doc',
      content: [
        para({ type: 'text', text: 'One two three' }, { type: 'hardBreak' }),
        para({ type: 'text', text: 'Other.' }),
      ],
    })
    expect(md).toBe('One two three\n\nOther.\n')
    // A break between two lines of one paragraph is kept.
    const two = docToMarkdown({
      type: 'doc',
      content: [
        para({ type: 'text', text: 'a' }, { type: 'hardBreak' }, { type: 'text', text: 'b' }),
      ],
    })
    expect(words(two)).toBe('a/b')
  })

  it('a line break in a heading keeps the heading whole', () => {
    const md = docToMarkdown({
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [
            { type: 'text', text: 'Ti' },
            { type: 'hardBreak' },
            { type: 'text', text: 'tle' },
          ],
        },
        para({ type: 'text', text: 'Text' }),
      ],
    })
    expect(kinds(md)).toEqual(['heading', 'paragraph'])
    expect(words(md)).toBe('Ti/tle|Text')
  })

  it('paragraphs that start with a tab or four spaces are still paragraphs when reopened', () => {
    const md = docToMarkdown({
      type: 'doc',
      content: [
        para({ type: 'text', text: '\tThe rain had stopped.' }),
        para({ type: 'text', text: '\tMaya opened the door.' }),
        para({ type: 'text', text: '    Four spaces start this one.' }),
      ],
    })
    expect(kinds(md)).toEqual(['paragraph', 'paragraph', 'paragraph'])
    expect(words(md)).toBe(
      'The rain had stopped.|Maya opened the door.|Four spaces start this one.',
    )
  })
})

describe('a table', () => {
  const rt = (md: string) => docToMarkdown(markdownToDoc(md))
  it('keeps code with a pipe in its cell, and the cells after it', () => {
    const src = '| a | b |\n| --- | --- |\n| `x\\|y` | z |\n'
    expect(rt(src)).toBe(src)
    expect(rt(rt(src))).toBe(src)
  })
})

describe('marks and links that Markdown cannot write as they are given', () => {
  const rt = (md: string) => docToMarkdown(markdownToDoc(md))
  const t = (text: string, ...marks: string[]): PMNode => ({
    type: 'text',
    text,
    ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
  })
  const linked = (text: string, href: string, title: string | null = null): PMNode => ({
    type: 'text',
    text,
    marks: [{ type: 'link', attrs: { href, title } }],
  })
  const save = (...content: PMNode[]) =>
    docToMarkdown({ type: 'doc', content: [{ type: 'paragraph', content }] })
  /** The text as it reads, and its marks, once the file is read again. */
  const read = (md: string) =>
    (markdownToDoc(md).content?.[0]?.content ?? []).map(
      (n) => `${n.text ?? n.type}${(n.marks ?? []).map((m) => `<${m.type}>`).join('')}`,
    )

  it('leaves no asterisks for a bold or italic space', () => {
    expect(save(t('one'), t(' ', 'bold'), t('two'))).toBe('one two\n')
    expect(save(t('one'), t(' ', 'italic'), t('two'))).toBe('one two\n')
    // A space inside a bold run stays in it.
    expect(save(t('one', 'bold'), t(' ', 'bold', 'italic'), t('two', 'bold'))).toBe('**one two**\n')
  })

  it('writes punctuation at the edge of italics outside them, where a letter follows', () => {
    const md = save(t('suite—', 'italic'), t('mot'))
    expect(md).toBe('*suite*—mot\n')
    expect(read(md)).toEqual(['suite<italic>', '—mot'])
    expect(read(save(t('mot'), t('—suite', 'italic')))).toEqual(['mot—', 'suite<italic>'])
    expect(read(save(t('a'), t('.b.', 'strike'), t('c')))).toEqual(['a.', 'b<strike>', '.c'])
    // Where Markdown can write it, nothing moves.
    expect(save(t('Elle dit '), t('« oui ».', 'italic'), t(' Puis rien.'))).toBe(
      'Elle dit *« oui ».* Puis rien.\n',
    )
    expect(save(t('(', 'bold'), t('x'))).toBe('(x\n')
  })

  it('keeps a link whose title has a quote, or whose address has a space or a parenthesis', () => {
    const titled = rt('[x](http://x.y \'He said "hi"\')\n')
    expect(read(titled)).toEqual(['x<link>'])
    expect(markdownToDoc(titled).content![0]!.content![0]!.marks![0]!.attrs).toMatchObject({
      href: 'http://x.y',
      title: 'He said "hi"',
    })
    for (const href of ['notes/My Note.pdf', 'http://x.y/a)b', 'http://x.y/(a', 'a<b>c d']) {
      const md = save(linked('link', href))
      const mark = markdownToDoc(md).content![0]!.content![0]!.marks?.[0]
      expect(mark?.type, md).toBe('link')
      // Read again, the address may be written with its space as %20; it stays a link.
      expect(read(rt(md)), md).toEqual(['link<link>'])
      expect(rt(rt(md)), md).toBe(rt(md))
    }
    expect(save(linked('link', 'notes/My Note.pdf'))).toBe('[link](<notes/My Note.pdf>)\n')
    // An ordinary address is written as before, paired parentheses and all.
    expect(save(linked('wiki', 'https://en.wikipedia.org/wiki/Tide_(sea)'))).toBe(
      '[wiki](https://en.wikipedia.org/wiki/Tide_(sea))\n',
    )
  })

  it('keeps a link whose text has a bracket', () => {
    const md = save(linked('see [1] here', 'http://x.y'))
    expect(read(md)).toEqual(['see [1] here<link>'])
    expect(rt(md)).toBe(md)
  })
})
