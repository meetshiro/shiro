import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { decodeText, pageOfTitle, planImport, planOdt, planRtf, planText } from '../src'

// What Write's Upload reads beyond Word, Markdown and text (internal
// docs/specs/2026-11-22-write-new.md): UTF-16 text, RTF and OpenDocument, and headings that name a
// page the writer writes.

const utf16le = (s: string) => {
  const out = new Uint8Array(2 + s.length * 2)
  out[0] = 0xff
  out[1] = 0xfe
  for (let i = 0; i < s.length; i++) {
    out[2 + i * 2] = s.charCodeAt(i) & 0xff
    out[3 + i * 2] = s.charCodeAt(i) >> 8
  }
  return out
}
const utf16be = (s: string) => {
  const out = new Uint8Array(2 + s.length * 2)
  out[0] = 0xfe
  out[1] = 0xff
  for (let i = 0; i < s.length; i++) {
    out[2 + i * 2] = s.charCodeAt(i) >> 8
    out[3 + i * 2] = s.charCodeAt(i) & 0xff
  }
  return out
}

describe('decodeText', () => {
  it('reads UTF-16 both ways by its byte order mark, UTF-8, and Windows-1252', () => {
    expect(decodeText(utf16le('Île Basse\r\nla nuit'))).toBe('Île Basse\nla nuit')
    expect(decodeText(utf16be('Café'))).toBe('Café')
    expect(decodeText(new TextEncoder().encode('﻿Été'))).toBe('Été')
    expect(decodeText(new Uint8Array([0x45, 0x74, 0xe9]))).toBe('Eté')
  })

  it('lets a UTF-16 text file be split into scenes', async () => {
    const plan = await planText('Notepad.txt', utf16le('First.\n\n***\n\nSecond.'))
    expect(plan.manuscript.map((n) => n.body)).toEqual(['First.', 'Second.'])
  })
})

describe('RTF and OpenDocument', () => {
  it('reads an RTF letter, its scene breaks and a picture it leaves out', () => {
    const rtf =
      '{\\rtf1\\ansi\\ansicpg1252 {\\fonttbl\\f0 Times;}\\f0 Dear Mara,\\par \\i the tide\\i0  turned.\\par ***\\par Yours.{\\pict\\pngblip 89504e47}\\par}'
    const plan = planRtf('Letter.rtf', strToU8(rtf, true))
    expect(plan.kind).toBe('rtf')
    expect(plan.title).toBe('Letter')
    expect(plan.manuscript).toHaveLength(2)
    expect(plan.manuscript[0]!.body).toContain('*the tide*')
    expect(plan.report).toEqual([{ key: 'pictures', count: 1 }])
  })

  it('reads an OpenDocument text by its headings, through planImport', async () => {
    const content = `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text>
<text:h text:outline-level="1">The Crossing</text:h><text:h text:outline-level="2">Dawn</text:h><text:p>The ferry left at dawn.</text:p>
<text:h text:outline-level="2">Noon</text:h><text:p>By noon the coast was gone.</text:p></office:text></office:body></office:document-content>`
    const data = zipSync({ 'content.xml': strToU8(content) })
    const direct = planOdt('Draft.odt', data)
    expect(direct.manuscript.map((n) => n.title)).toEqual(['The Crossing'])
    expect(direct.manuscript[0]!.children.map((n) => n.title)).toEqual(['Dawn', 'Noon'])
    const plan = await planImport({
      name: 'Draft.odt',
      files: ['Draft.odt'],
      read: async () => data,
    })
    expect(plan.kind).toBe('odt')
    expect(plan.manuscript[0]!.children[1]!.body).toBe('By noon the coast was gone.')
  })

  it('splits on the scene break line asked for', () => {
    const rtf = '{\\rtf1\\ansi One.\\par ~\\par Two.\\par}'
    expect(planRtf('a.rtf', strToU8(rtf, true), { marker: '~' }).manuscript).toHaveLength(2)
  })
})

describe('pageOfTitle', () => {
  it('knows a heading that names a page the writer writes, in the book’s language or English', () => {
    expect(pageOfTitle('Dedication', 'en')).toBe('dedication')
    expect(pageOfTitle('ACKNOWLEDGMENTS', 'en')).toBe('acknowledgements')
    expect(pageOfTitle('Remerciements', 'fr')).toBe('acknowledgements')
    expect(pageOfTitle('remerciements', 'fr')).toBe('acknowledgements')
    expect(pageOfTitle('Acknowledgements', 'fr')).toBe('acknowledgements')
    expect(pageOfTitle('Glossary:', 'en')).toBe('glossary')
  })

  it('leaves chapters, and pages Shiro makes, alone', () => {
    expect(pageOfTitle('The Crossing', 'en')).toBeNull()
    expect(pageOfTitle('Contents', 'en')).toBeNull()
    expect(pageOfTitle('About the author', 'en')).toBeNull()
    expect(pageOfTitle('', 'en')).toBeNull()
  })
})
