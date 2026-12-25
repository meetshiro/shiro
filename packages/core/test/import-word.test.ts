// Word import from hand-written document XML: what Word itself writes and the `docx` library
// (import.test.ts) has no way to make, such as moved text, split runs and section breaks.
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { parseBody, planImport, type ImportNode, type ImportSource } from '../src'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'

function docx(body: string, extra: Record<string, string> = {}): Uint8Array {
  return zipSync({
    'word/document.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}</w:body></w:document>`,
    ),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, strToU8(v)])),
  })
}
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rels = (targets: Record<string, string>) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Object.entries(
    targets,
  )
    .map(([id, to]) => `<Relationship Id="${id}" Target="${to}" TargetMode="External"/>`)
    .join('')}</Relationships>`
const p = (inner: string) => `<w:p>${inner}</w:p>`
const r = (text: string, rpr = '') =>
  `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`

async function plan(bytes: Uint8Array) {
  const source: ImportSource = { name: 'Book.docx', files: ['Book.docx'], read: async () => bytes }
  return planImport(source)
}
/** The text of every scene, in order. */
async function scenes(bytes: Uint8Array): Promise<string[]> {
  const out: string[] = []
  const walk = (nodes: ImportNode[]) =>
    nodes.forEach((n) => (n.kind === 'folder' ? walk(n.children) : out.push(n.body ?? '')))
  walk((await plan(bytes)).manuscript)
  return out
}

describe('word import, from the XML Word writes', () => {
  it('keeps text moved with Track Changes on, as a deletion where it was and an insertion where it went', async () => {
    const moved = r('The moved sentence.')
    const change = 'w:author="Ed" w:date="2024-01-01T00:00:00Z"'
    const text = await scenes(
      docx(
        p(r('Start.')) +
          p(`<w:moveFrom w:id="1" ${change}>${moved}</w:moveFrom>`) +
          p(r('Middle.')) +
          p(`<w:moveTo w:id="2" ${change}>${moved}</w:moveTo>`) +
          p(r('End.')),
      ),
    )
    expect(text).toEqual([
      'Start.\n\n{--The moved sentence.--}\n\nMiddle.\n\n{++The moved sentence.++}\n\nEnd.',
    ])
  })

  it('reads a word that Word split over several runs as one: no asterisks inside it', async () => {
    // Word cuts runs at spelling marks and revision ids: "Hello" in italics as "Hel" and "lo".
    const text = await scenes(
      docx(
        p(
          r('She said ') +
            r('Hel', '<w:i/>') +
            r('lo', '<w:i/>') +
            r(' to ') +
            r('h', '<w:b/>') +
            r('im', '<w:b/>') +
            r('.'),
        ),
      ),
    )
    expect(text).toEqual(['She said *Hello* to **him**.'])
  })

  it('keeps non-breaking hyphens, carriage returns and symbols, and leaves soft hyphens out', async () => {
    const text = await scenes(
      docx(
        p(
          '<w:r><w:t>porte</w:t><w:noBreakHyphen/><w:t>monnaie, co</w:t><w:softHyphen/><w:t>operate,</w:t>' +
            '<w:cr/><w:t>a line, 20</w:t><w:sym w:font="Symbol" w:char="00B0"/><w:t> and </w:t>' +
            '<w:sym w:font="Wingdings" w:char="F04A"/><w:t>.</w:t></w:r>',
        ),
      ),
    )
    // A symbol from a symbol font's private range has no character of its own: it is left out.
    expect(text).toEqual(['porte\u2011monnaie, cooperate,\\\na line, 20° and .'])
  })

  it('reads a footnote or a comment that holds a picture', async () => {
    const bytes = docx(
      p(r('Text.') + '<w:r><w:footnoteReference w:id="2"/></w:r>') +
        p('<w:commentRangeStart w:id="0"/>' + r('More.') + '<w:commentRangeEnd w:id="0"/>'),
      {
        'word/footnotes.xml': `<?xml version="1.0"?><w:footnotes ${W}><w:footnote w:id="2">${p(
          r('See ') +
            `<w:hyperlink r:id="rId1" xmlns:r="${R}">${r('the map')}</w:hyperlink>` +
            r('.') +
            '<w:r><w:drawing/></w:r>',
        )}</w:footnote></w:footnotes>`,
        // A footnote's links are in the footnotes' own relationships, not the document's.
        'word/_rels/footnotes.xml.rels': rels({ rId1: 'https://example.com/map' }),
        'word/_rels/document.xml.rels': rels({ rId1: 'https://example.com/other' }),
        'word/comments.xml': `<?xml version="1.0"?><w:comments ${W}><w:comment w:id="0">${p(
          r('Cut?') + '<w:r><w:pict/></w:r>',
        )}</w:comment></w:comments>`,
      },
    )
    expect(await scenes(bytes)).toEqual([
      'Text.[^1]\n\n{==More.==}{>>Cut?<<}\n\n[^1]: See [the map](https://example.com/map).',
    ])
    expect((await plan(bytes)).report).toContainEqual({ key: 'textBoxes', count: 2 })
  })

  it('ends a chapter after the paragraph that carries a section break, not before it', async () => {
    // Word puts a section's break on the section's last paragraph.
    const last = (text: string, type: string) =>
      `<w:p><w:pPr><w:sectPr><w:type w:val="${type}"/></w:sectPr></w:pPr>${r(text)}</w:p>`
    const made = await plan(
      docx(
        p(r('Chapter one opens.')) +
          last('Chapter one ends.', 'nextPage') +
          p(r('Chapter two opens.')) +
          // A continuous section break (columns, margins) starts no new page.
          last('Still chapter two.', 'continuous') +
          p(r('Chapter two ends.')),
      ),
    )
    const shape = made.manuscript.map((n) =>
      n.kind === 'folder' ? n.children.map((c) => c.body) : n.body,
    )
    expect(shape).toEqual([
      'Chapter one opens.\n\nChapter one ends.',
      ['Chapter two opens.\n\nStill chapter two.\n\nChapter two ends.'],
    ])
  })

  it('keeps a comment that runs over two paragraphs, on its part of each', async () => {
    const text = await scenes(
      docx(
        p(r('Before ') + '<w:commentRangeStart w:id="0"/>' + r('first part')) +
          p(
            r('second part') +
              '<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>' +
              r(' after.'),
          ) +
          // A range that never ends leaves no mark behind.
          p('<w:commentRangeStart w:id="7"/>' + r('Plain.')),
        {
          'word/comments.xml': `<?xml version="1.0"?><w:comments ${W}><w:comment w:id="0" w:author="Ed">${p(
            r('Cut this?'),
          )}</w:comment></w:comments>`,
        },
      ),
    )
    expect(text).toEqual([
      'Before {==first part==}\n\n{==second part==}{>>Cut this?<<} after.\n\nPlain.',
    ])
  })
})

describe('Word paragraphs that start like Markdown', () => {
  it('stay paragraphs: dialogue with a dash, a year, a "#"', async () => {
    const [text] = await scenes(
      docx(
        p(r('- Tu viens ? demanda-t-elle.')) +
          p(r('- Non.')) +
          p(r('1984. The year it began.')) +
          p(r('# of items: 3')),
      ),
    )
    expect(parseBody(text!, { noteCount: 0, notes: [] }).map((b) => b.t)).toEqual([
      'p',
      'p',
      'p',
      'p',
    ])
    expect(text).toBe(
      '\\- Tu viens ? demanda-t-elle.\n\n\\- Non.\n\n1984\\. The year it began.\n\n\\# of items: 3',
    )
  })
})

describe('Word chapters written as plain paragraphs', () => {
  it('open chapters at "CHAPTER I." lines, and take the lone line before them as the title', async () => {
    const big = '<w:b/><w:sz w:val="48"/>'
    const made = await plan(
      docx(
        p(r('The Mysterious Affair at Styles', big)) +
          p(r('CHAPTER I. I GO TO STYLES')) +
          p(r('The intense interest aroused in the public.')) +
          p(r('“Your mother keeps well?” I asked.')) +
          p(r('CHAPTER II. THE 16TH AND 17TH OF JULY')) +
          p(r('I had arrived at Styles on the 5th of July.')),
      ),
    )
    expect(made.title).toBe('The Mysterious Affair at Styles')
    expect(made.manuscript.map((c) => [c.kind, c.title])).toEqual([
      ['folder', 'CHAPTER I. I GO TO STYLES'],
      ['folder', 'CHAPTER II. THE 16TH AND 17TH OF JULY'],
    ])
    expect(made.manuscript[0]!.children.map((s) => s.body)).toEqual([
      'The intense interest aroused in the public.\n\n“Your mother keeps well?” I asked.',
    ])
    expect(made.manuscript[1]!.children.map((s) => s.title)).toEqual(['1'])
  })

  it('keep paragraphs that start with the word as prose', async () => {
    const made = await plan(
      docx(
        p(r('Chapter one was the hard part.')) +
          p(r('Then the rest came.')) +
          p(r('Chapter two was easier, she said.')),
      ),
    )
    expect(made.manuscript.map((n) => n.kind)).toEqual(['scene'])
    expect(made.manuscript[0]!.body).toContain('Chapter one was the hard part.')
  })

  it('open chapters at bare "Chapter 3." lines too', async () => {
    const made = await plan(
      docx(p(r('Chapter 1.')) + p(r('Text.')) + p(r('Chapter 2.')) + p(r('More.'))),
    )
    expect(made.manuscript.map((c) => c.title)).toEqual(['Chapter 1.', 'Chapter 2.'])
  })

  it('leave a document with heading styles to its headings', async () => {
    const h = (t: string) => `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${r(t)}</w:p>`
    const styles = `<?xml version="1.0"?><w:styles ${W}><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`
    const made = await plan(
      docx(h('Part one') + p(r('Chapter 1')) + p(r('Text.')) + p(r('Chapter 2')) + p(r('More.')), {
        'word/styles.xml': styles,
      }),
    )
    expect(made.manuscript.map((c) => c.title)).toEqual(['Part one'])
  })
})
