import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  documentMarkdown,
  documentText,
  isDocument,
  isNoteFile,
  isWordDocument,
  mediaType,
  MemoryFs,
  sourceDocument,
  World,
} from '../src'

function docx(paragraphs: string[]): Uint8Array {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('')
  return zipSync({
    'word/document.xml': strToU8(
      `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    ),
  })
}

function odt(body: string): Uint8Array {
  return zipSync({
    mimetype: strToU8('application/vnd.oasis.opendocument.text'),
    'content.xml': strToU8(
      `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
    ),
  })
}

describe('what a World file is', () => {
  it('knows pictures, clips, recordings and PDFs, and calls anything else a file', () => {
    expect(mediaType('World/assets/Map.JPG')).toBe('image')
    expect(mediaType('a.svg')).toBe('image')
    expect(mediaType('a.mov')).toBe('video')
    expect(mediaType('a.flac')).toBe('audio')
    expect(mediaType('a.pdf')).toBe('pdf')
    expect(mediaType('Interview.docx')).toBe('file')
    expect(mediaType('Figures.xlsx')).toBe('file')
    expect(mediaType('Archive.zip')).toBe('file')
    expect(mediaType('README')).toBe('file')
    expect(mediaType('Old.Notes/README')).toBe('file')
  })

  it('reads documents and text, and leaves other files as they are', () => {
    for (const n of ['a.docx', 'a.odt', 'a.rtf', 'a.md', 'a.txt', 'a.csv', 'a.json', 'a.html'])
      expect(isDocument(n)).toBe(true)
    for (const n of ['a.pdf', 'a.png', 'a.xlsx', 'a.pages', 'a']) expect(isDocument(n)).toBe(false)
    expect(isWordDocument('Draft.DOCX')).toBe(true)
    expect(isWordDocument('notes.md')).toBe(false)
    expect(isNoteFile('notes.markdown')).toBe(true)
    expect(isNoteFile('table.csv')).toBe(false)
  })
})

describe('the text of a document', () => {
  it('reads a Word document as Markdown', async () => {
    const d = await documentText('Interview.docx', docx(['The keeper spoke first.', 'Then I did.']))
    expect(d?.format).toBe('markdown')
    expect(d?.text).toBe('The keeper spoke first.\n\nThen I did.')
  })

  it('reads an OpenDocument text, its headings, lists and tables kept', async () => {
    const d = await documentText(
      'Notes.odt',
      odt(
        '<text:h text:outline-level="2">Tides</text:h>' +
          '<text:p>High at <text:span>six</text:span>,<text:s text:c="2"/>low at noon.</text:p>' +
          '<text:list><text:list-item><text:p>Salt</text:p></text:list-item></text:list>' +
          '<table:table><table:table-row><table:table-cell><text:p>Day</text:p></table:table-cell><table:table-cell><text:p>Height</text:p></table:table-cell></table:table-row></table:table>',
      ),
    )
    expect(d?.text).toBe(
      '## Tides\n\nHigh at six,  low at noon.\n\n- Salt\n\n| Day | Height |\n| --- | --- |',
    )
  })

  it('reads RTF, Markdown, text and a web page', async () => {
    const rtf = await documentText('Letter.rtf', strToU8('{\\rtf1\\ansi Dear {\\i Mara},\\par}'))
    expect(rtf?.text).toContain('Dear *Mara*,')
    expect(await documentText('n.md', strToU8('\uFEFF# Hi\r\n'))).toEqual({
      text: '# Hi\n',
      format: 'markdown',
    })
    expect((await documentText('t.csv', strToU8('a,b\n1,2')))?.format).toBe('plain')
    const html = await documentText(
      'page.html',
      strToU8(
        '<html><head><title>x</title></head><body><p>Fish &amp; chips</p><script>bad()</script></body></html>',
      ),
    )
    expect(html?.text).toBe('Fish & chips')
    expect(await documentText('Figures.xlsx', new Uint8Array())).toBeNull()
  })

  it('escapes plain text so it reads as written', () => {
    expect(documentMarkdown({ text: '# not a heading\n1. not a list', format: 'plain' })).toBe(
      '\\# not a heading\\\n1\\. not a list',
    )
    expect(documentMarkdown({ text: '*kept*', format: 'markdown' })).toBe('*kept*')
  })
})

describe("a Source's document", () => {
  it('is its first Word, OpenDocument, RTF or text file, not a clipped page', async () => {
    const fs = new MemoryFs({ 'Research/.keep': '' })
    const w = await World.open(fs, 'Research')
    let e = await w.create('source', 'Interview')
    expect(sourceDocument(e)).toBeNull()
    e = await w.addMedia(e.id, 'Article.md', strToU8('# A'))
    expect(sourceDocument(e)).toBeNull()
    e = await w.addMedia(e.id, 'Transcript.docx', docx(['Hello']))
    expect(sourceDocument(e)).toBe('Research/Sources/assets/Transcript.docx')
  })
})
