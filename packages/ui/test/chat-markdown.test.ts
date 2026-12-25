import { describe, expect, it } from 'vitest'
import { chatBlocks, type MdBlock, type MdLine } from '../src/chatMarkdown'

/** A line as its text with the marks that apply, for reading in tests. */
function show(text: string, line: MdLine): string {
  return line
    .map((s) => {
      let t = text.slice(s.from, s.to)
      if (s.code) t = `<code>${t}</code>`
      if (s.i) t = `<i>${t}</i>`
      if (s.b) t = `<b>${t}</b>`
      if (s.s) t = `<s>${t}</s>`
      if (s.href) t = `<a ${s.href}>${t}</a>`
      return t
    })
    .join('')
}

function read(text: string) {
  return chatBlocks(text).map((b: MdBlock) => {
    switch (b.kind) {
      case 'hr':
        return 'hr'
      case 'ul':
      case 'ol':
        return {
          [b.kind]: b.items.map(
            (it) =>
              `${'  '.repeat(it.depth)}${it.n ?? ''}${it.lines.map((l) => show(text, l)).join(' / ')}`,
          ),
        }
      case 'table':
        return {
          table: [b.head, ...b.rows].map((r) => r.map((c) => show(text, c)).join(' | ')),
        }
      case 'h':
        return { [`h${b.level}`]: b.lines.map((l) => show(text, l)) }
      default:
        return { [b.kind]: b.lines.map((l) => show(text, l)) }
    }
  })
}

describe('chat markdown', () => {
  it('reads the reply from the screenshot', () => {
    const text = [
      "Hi! I'm doing well.",
      '',
      'I can help you get started in a few ways:',
      '- Brainstorm ideas for *Intelligence On Tap* and how it opens.',
      '- Draft an opening section.',
      '',
      'Where would you like to begin?',
    ].join('\n')
    expect(read(text)).toEqual([
      { p: ["Hi! I'm doing well."] },
      { p: ['I can help you get started in a few ways:'] },
      {
        ul: [
          'Brainstorm ideas for <i>Intelligence On Tap</i> and how it opens.',
          'Draft an opening section.',
        ],
      },
      { p: ['Where would you like to begin?'] },
    ])
  })

  it('reads emphasis, code, links and wikilinks', () => {
    expect(
      read(
        '**Bold** and __also__, *it* _too_, ***both***, ~~gone~~, `a*b`, [site](https://x.io), [[Mara]] and [[The Harbour|harbour]]',
      ),
    ).toEqual([
      {
        p: [
          '<b>Bold</b> and <b>also</b>, <i>it</i> <i>too</i>, <b><i>both</i></b>, <s>gone</s>, <code>a*b</code>, <a https://x.io>site</a>, Mara and harbour',
        ],
      },
    ])
  })

  it('leaves marks that do not close, and underscores inside words', () => {
    expect(read('a * b, snake_case_name, **open, 2 * 3 = 6, \\*kept\\*')).toEqual([
      { p: ['a * b, snake_case_name, **open, 2 * 3 = 6, *kept*'] },
    ])
  })

  it('nests emphasis', () => {
    expect(read('**bold with *italic* inside**')).toEqual([
      { p: ['<b>bold with </b><b><i>italic</i></b><b> inside</b>'] },
    ])
  })

  it('reads headings, quotes, rules, ordered and nested lists', () => {
    const text = [
      '## A plan',
      '1. First',
      '2. Second',
      '   still second',
      '   - a detail',
      '---',
      '> quoted',
      '> on two lines',
    ].join('\n')
    expect(read(text)).toEqual([
      { h2: ['A plan'] },
      { ol: ['1First', '2Second / still second', '  a detail'] },
      'hr',
      { quote: ['quoted', 'on two lines'] },
    ])
  })

  it('keeps soft line breaks in a paragraph', () => {
    expect(read('one\ntwo')).toEqual([{ p: ['one', 'two'] }])
  })

  it('reads fenced code as written, closed or still streaming', () => {
    expect(read('```\n**not bold**\n```\nafter')).toEqual([
      { code: ['<code>**not bold**</code>'] },
      { p: ['after'] },
    ])
    expect(read('```js\nlet a')).toEqual([{ code: ['<code>let a</code>'] }])
  })

  it('reads tables', () => {
    const text = ['| Name | Role |', '| --- | :-: |', '| Mara | *lead* |', 'after'].join('\n')
    expect(read(text)).toEqual([{ table: ['Name | Role', 'Mara | <i>lead</i>'] }, { p: ['after'] }])
  })

  it('links bare web addresses, without the full stop after them', () => {
    expect(read('See https://meetshiro.com/guide.')).toEqual([
      { p: ['See <a https://meetshiro.com/guide>https://meetshiro.com/guide</a>.'] },
    ])
  })

  it('keeps only web links', () => {
    expect(read('[x](javascript:alert)')).toEqual([{ p: ['x'] }])
  })

  it('places every span on the reply text', () => {
    const text = '- **a** b\n\n> c `d`'
    for (const b of chatBlocks(text)) {
      const ls = b.kind === 'ul' ? b.items.flatMap((i) => i.lines) : 'lines' in b ? b.lines : []
      for (const l of ls) for (const s of l) expect(text.slice(s.from, s.to)).not.toMatch(/[*`>]/)
    }
  })
})
