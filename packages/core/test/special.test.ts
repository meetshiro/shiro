import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  buildBook,
  messageSides,
  parseBody,
  plain,
  presetSettings,
  reviewBlocks,
  specialFamily,
  specialMarker,
  toDocx,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  type Block,
} from '../src'
import { penOf, SPECIAL_SCENE, specialVault } from './fixtures/book'

const NOW = new Date('2027-03-01T10:00:00Z')
const parse = (md: string) => parseBody(md, { noteCount: 0, notes: [] })
const of = <T extends Block['t']>(bs: Block[], t: T) =>
  bs.find((b): b is Extract<Block, { t: T }> => b.t === t)!

describe('special blocks in Markdown', () => {
  it('reads the kind and title on a quote’s first line', () => {
    expect(specialMarker('[!note] Before you start')).toEqual({
      kind: 'note',
      title: 'Before you start',
    })
    expect(specialMarker('[!Warning]-')).toEqual({ kind: 'warning', title: '' })
    expect(specialMarker('[note]')).toBeNull()
    expect(specialFamily('poem')).toBe('verse')
    expect(specialFamily('info')).toBe('callout')
  })

  it('parses each kind of block, notes numbered in reading order', () => {
    const ctx = { noteCount: 0, notes: [] }
    const bs = parseBody(SPECIAL_SCENE, ctx)
    expect(bs.map((b) => b.t)).toEqual([
      'p',
      'callout',
      'verse',
      'letter',
      'texts',
      'quote',
      'table',
      'p',
    ])
    const callout = of(bs, 'callout')
    expect(callout.kind).toBe('tip')
    expect(plain(callout.title!)).toBe('Before you sail')
    expect(callout.title!.find((r) => r.em)?.text).toBe('sail')
    expect(callout.blocks[0]).toMatchObject({ t: 'p' })
    expect(ctx.notes).toHaveLength(1)
  })

  it('keeps the lines of verse and letters as written', () => {
    const verse = of(parse(SPECIAL_SCENE), 'verse')
    expect(verse.blocks).toHaveLength(2)
    expect((verse.blocks[0] as Extract<Block, { t: 'p' }>).runs.filter((r) => r.br)).toHaveLength(1)
    const letter = of(parse(SPECIAL_SCENE), 'letter')
    for (const p of letter.blocks.slice(1) as Extract<Block, { t: 'p' }>[])
      expect(p.runs.filter((r) => r.br)).toHaveLength(1)
    // A plain quote still joins its lines.
    const q = parse('> one\n> two')[0] as Extract<Block, { t: 'quote' }>
    expect(plain((q.blocks[0] as Extract<Block, { t: 'p' }>).runs)).toBe('one two')
  })

  it('keeps the indent of each line of verse', () => {
    const NB = '\u00a0'
    const lines = (md: string) =>
      (parse(md)[0] as Extract<Block, { t: 'verse' }>).blocks.map((p) =>
        plain((p as Extract<Block, { t: 'p' }>).runs),
      )
    expect(lines(`> [!verse]\n> One\n>   two\n> ${NB.repeat(4)}*three*`)).toEqual([
      `One ${NB.repeat(2)}two ${NB.repeat(4)}three`,
    ])
    // Four spaces at a stanza's start are its indent, not code.
    const v = parse('> [!verse]\n> One\n>\n>     Two\n>       three')[0] as Extract<
      Block,
      { t: 'verse' }
    >
    const second = (v.blocks[1] as Extract<Block, { t: 'p' }>).runs
    expect(second.some((r) => r.code)).toBe(false)
    expect(plain(second)).toBe(`${NB.repeat(4)}Two ${NB.repeat(6)}three`)
    expect(of(parse(SPECIAL_SCENE), 'verse').blocks[1]).toMatchObject({
      runs: [{ text: `${NB.repeat(4)}Nobody answers it.` }],
    })
  })

  it('reads text messages: senders, sides and messages split by line', () => {
    const texts = of(parse(SPECIAL_SCENE), 'texts')
    expect(texts.messages.map((m) => [m.from, m.me, m.head, plain(m.runs)])).toEqual([
      ['Joss', false, true, 'Where are you?'],
      ['Mara', true, true, 'At the harbour.'],
      ['Mara', true, false, 'The ferry is gone.'],
    ])
  })

  it('puts the first sender on the left when no phone owner is named', () => {
    expect(messageSides(['Maya', undefined, 'Sam', 'Maya'])).toEqual([
      { from: 'Maya', me: false, head: true },
      { from: 'Maya', me: false, head: false },
      { from: 'Sam', me: true, head: true },
      { from: 'Maya', me: false, head: true },
    ])
    expect(messageSides([undefined, 'sam'], 'Sam').map((m) => m.me)).toEqual([false, true])
  })

  it('takes a quote’s attribution from its last line, or its title', () => {
    const q = of(parse(SPECIAL_SCENE), 'quote')
    expect(plain(q.by!)).toBe('Joss Tamberlane, Logbook')
    expect(q.blocks).toHaveLength(1)
    const titled = parse('> [!quote] Mary Shelley\n> Beware.')[0] as Extract<Block, { t: 'quote' }>
    expect(plain(titled.by!)).toBe('Mary Shelley')
    // In a plain block quote, a dash line stays text: it may be dialogue.
    const plainQuote = parse('> One.\n>\n> — Two.')[0] as Extract<Block, { t: 'quote' }>
    expect(plainQuote.by).toBeUndefined()
  })

  it('reads tables with their alignment and escaped pipes', () => {
    const t = of(parse(SPECIAL_SCENE), 'table')
    expect(t.align).toEqual(['left', 'center', 'right'])
    expect(t.head.map(plain)).toEqual(['Port', 'Ferries', 'Fare'])
    expect(t.rows.map((r) => r.map(plain))).toEqual([
      ['Port Laurent', '2', '£4'],
      ['Saint-Mer | east', '1', '£6'],
    ])
  })

  it('shows every block’s words on the review page', () => {
    const text = reviewBlocks(SPECIAL_SCENE)
      .map((b) => (b.t === 'p' ? b.runs.map((r) => r.text).join('') : '*'))
      .join('\n')
    for (const s of [
      'Before you sail',
      'grey at dawn',
      'Joss: Where are you?',
      '— Joss',
      'Port | Ferries',
    ])
      expect(text).toContain(s)
  })
})

describe('special blocks in compiled books', () => {
  async function book(preset: Parameters<typeof presetSettings>[0]) {
    const v = await specialVault()
    const s = presetSettings(preset, 'en')
    return {
      s,
      book: buildBook({ vault: v, settings: s, publish: { penName: penOf('Ada Lark') }, now: NOW }),
    }
  }

  it('styles each block in the EPUB', async () => {
    const { s, book: b } = await book('kdp-ebook')
    const files = unzipSync(toEpub(b, s))
    const html = strFromU8(Object.entries(files).find(([k]) => k.includes('chapter'))![1])
    expect(html).toContain('<div class="callout tip" role="note"><p class="callout-title">')
    expect(html).toContain('<span class="line">grey at dawn and black at night.</span>')
    expect(html).toContain('<div class="letter">')
    expect(html).toContain('<p class="sender">Joss</p><p class="msg">Where are you?</p>')
    expect(html).toContain('<p class="msg me">At the harbour.</p>')
    expect(html).toContain('<p class="by">— Joss Tamberlane, <em>Logbook</em></p>')
    expect(html).toContain('<th scope="col" style="text-align: center">Ferries</th>')
    expect(html).toContain('<td style="text-align: left">Saint-Mer | east</td>')
    expect(strFromU8(files['OEBPS/style.css']!)).toContain('.texts .msg.me')
    // After a displayed block, the next paragraph starts flush left.
    expect(html).toContain('<p class="first">Nobody answered.</p>')
  })

  it('writes Word paragraphs and a real table', async () => {
    const { s, book: b } = await book('kdp-paperback')
    const doc = strFromU8(unzipSync(await toDocx(b, s))['word/document.xml']!)
    expect(doc).toContain('<w:tbl>')
    expect(doc).toContain('<w:tblHeader/>')
    expect(doc).toContain('Saint-Mer | east')
    expect(doc).toMatch(/<w:pBdr>/)
    expect(doc).toContain('w:fill="F2F2F2"')
    expect(doc).toContain('— ')
    expect(doc).toContain('w:hanging="360"')
  })

  it('writes Markdown that reads back the same, plain text and HTML', async () => {
    const { s, book: b } = await book('markdown')
    const md = toMarkdown(b, s)
    expect(md).toContain('> [!tip] Before you *sail*\n> Check the tide tables.[^')
    expect(md).toContain(
      '> [!texts] Mara\n> **Joss:** Where are you?\n>\n> **Mara:** At the harbour.',
    )
    expect(md).toContain('> [!quote]\n> The sea is the same everywhere.\n>\n> — Joss Tamberlane')
    expect(md).toContain('| :--- | :---: | ---: |\n| Port Laurent | 2 | £4 |')
    expect(md).toContain('| Saint-Mer \\| east |')
    const again = parse(md.slice(md.indexOf('The tide')))
    expect(again.map((x) => x.t)).toEqual(parse(SPECIAL_SCENE).map((x) => x.t))
    const txt = toPlainText(b, s)
    expect(txt).toContain('    Mara: At the harbour.')
    expect(txt).toContain('Port | Ferries | Fare')
    expect(txt).toContain('    — Joss Tamberlane, Logbook')
    const html = toHtml(b, s)
    expect(html).toContain('<p class="msg me">At the harbour.</p>')
    expect(html).toContain('<table>')
  })

  it('takes the epigraph’s attribution from its last line', async () => {
    const v = await specialVault()
    const s = presetSettings('kdp-ebook', 'en')
    const b = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark'), epigraph: 'The sea is the same everywhere.\n— Joss' },
      now: NOW,
    })
    const quote = b.sections.find((x) => x.kind === 'epigraph')!.blocks[1] as Extract<
      Block,
      { t: 'quote' }
    >
    expect(plain(quote.by!)).toBe('Joss')
    expect(plain((quote.blocks[0] as Extract<Block, { t: 'p' }>).runs)).toBe(
      'The sea is the same everywhere.',
    )
  })
})
