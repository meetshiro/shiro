import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { isChapterLine } from '../src/import/plan'
import { openDocumentText, planRtf, rtfToMarkdown, unicodeToKruti } from '../src'
import { planText } from '../src/import/folder'
import { planWord } from '../src/import/word'

const kd = unicodeToKruti('हिंदी में स्थिति')
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const run = (text: string, pr = '') =>
  `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
const KRUTI = '<w:rFonts w:ascii="Kruti Dev 010" w:hAnsi="Kruti Dev 010"/>'
const word = (body: string, styles = '') =>
  zipSync({
    'word/document.xml': strToU8(`<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`),
    'word/styles.xml': strToU8(`<w:styles xmlns:w="w">${styles}</w:styles>`),
  })
const bodies = async (data: Uint8Array) => {
  const p = await planWord('k.docx', data)
  return {
    text: p.manuscript.map((n) => n.body).join('\n'),
    report: p.report,
    language: p.language,
  }
}

describe('Hindi typed in a font from before Unicode', () => {
  it('is read from Word by the font of the run, split anywhere', async () => {
    const half = Math.floor(kd.length / 2)
    const r = await bodies(
      word(
        `<w:p>${run(kd.slice(0, half), KRUTI)}${run(kd.slice(half), KRUTI)}${run(' KDP 2')}</w:p>`,
      ),
    )
    expect(r.text).toBe('हिंदी में स्थिति KDP 2')
    expect(r.report).toEqual([{ key: 'legacyHindi', count: 1 }])
    expect(r.language).toBe('hi')
  })
  it('is read by the paragraph style, its base and the document', async () => {
    const styles = `<w:docDefaults><w:rPrDefault><w:rPr>${KRUTI}</w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:styleId="E"><w:rPr><w:rFonts w:ascii="Arial"/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="E2"><w:basedOn w:val="E"/></w:style>`
    const r = await bodies(
      word(
        `<w:p>${run(kd)}</w:p><w:p><w:pPr><w:pStyle w:val="E2"/></w:pPr>${run('Plain.')}</w:p>`,
        styles,
      ),
    )
    expect(r.text).toBe('हिंदी में स्थिति\n\nPlain.')
  })
  it('is read from RTF by its font table', () => {
    const rtf = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fnil Times New Roman;}{\\f1\\fnil\\fcharset0 Kruti Dev 010;}}\\f0 One \\f1 ${[
      ...kd,
    ]
      .map((c) => (c.charCodeAt(0) < 128 ? c.replace(/[\\{}]/, '\\$&') : `\\u${c.charCodeAt(0)}?`))
      .join('')}\\f0  two.\\par}`
    expect(rtfToMarkdown(rtf).markdown).toBe('One हिंदी में स्थिति two.')
    expect(planRtf('a.rtf', strToU8(rtf)).report).toEqual([{ key: 'legacyHindi', count: 1 }])
  })
  it('is read from OpenDocument by its styles', () => {
    const odt = zipSync({
      'content.xml': strToU8(
        `<office:document-content><office:automatic-styles><style:style style:name="T1"><style:text-properties style:font-name="Kruti Dev 010"/></style:style></office:automatic-styles><office:body><office:text><text:p>A <text:span text:style-name="T1">${esc(kd)}</text:span></text:p></office:text></office:body></office:document-content>`,
      ),
    })
    expect(openDocumentText(odt)).toBe('A हिंदी में स्थिति')
  })
  it('is told in a text file by its commonest words', async () => {
    const said = 'वह घर में है। राम ने कहा कि वह नहीं आएगा और मैं भी नहीं जाऊँगा। यह उसके लिए था।'
    const p = await planText('k.txt', strToU8(unicodeToKruti(said)))
    expect(p.manuscript[0]!.body).toContain('राम ने कहा कि वह नहीं आएगा')
    expect(p.report[0]!.key).toBe('legacyHindi')
    const en = await planText(
      'k.txt',
      strToU8('He was in the house and she said that it is not so.'),
    )
    expect(en.report).toEqual([])
  })
})

it('knows a Hindi chapter line', () => {
  for (const l of ['अध्याय 1', 'भाग दो: वापसी', 'अध्याय - ३']) expect(isChapterLine(l)).toBe(true)
  for (const l of ['भाग दौड़ में दिन गया।', 'अध्याय दोबारा लिखा'])
    expect(isChapterLine(l)).toBe(false)
})
