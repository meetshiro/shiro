import { strFromU8, unzipSync } from 'fflate'
import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  buildBook,
  MemoryFs,
  presetSettings,
  toDocx,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  toTypst,
  Vault,
  type Book,
  type PresetId,
} from '../src'
import { verticalColumns } from '../src/compile/typst-vertical'
import { penOf } from './fixtures/book'

const NOW = new Date('2027-03-01T10:00:00Z')
/** Set to a folder to look at what the tests write. */
const DUMP = process.env.JA_DUMP
const dump = (name: string, data: Uint8Array | string) =>
  DUMP && writeFileSync(`${DUMP}/${name}`, data)

const buildIndex = (b: Book) => b.sections.find((x) => x.kind === 'index')?.index ?? []

const LONG =
  '　どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。吾輩はここで始めて人間というものを見た。'
async function book(preset: PresetId, scene?: string) {
  const v = await Vault.create(new MemoryFs(), { title: '猫の海', type: 'novel', language: 'ja' })
  const c1 = await v.createFolder(v.manuscript.id, '海辺の町')
  const a = await v.createScene(c1.id, '嵐')
  await v.saveScene(
    a.id,
    scene ??
      `\u3000｜吾輩《わがはい》は猫である。名前は《《まだ無い》》。12月の夜！?\n\n「本当に!?」\n\n${LONG}\n\n${LONG.repeat(6)}\n\n***\n\n\u3000翌朝、ABCホテルで｜珈琲《コーヒー》を飲んだ。`,
  )
  const c2 = await v.createFolder(v.manuscript.id, '港')
  const b = await v.createScene(c2.id, '朝')
  await v.saveScene(b.id, scene ?? `${LONG.repeat(20)}`)
  const s = {
    ...presetSettings(preset, 'ja'),
    ...(scene?.includes('%%index:') ? { index: true } : {}),
  }
  return {
    s,
    b: buildBook({ vault: v, settings: s, publish: { penName: penOf('夏目 薫') }, now: NOW }),
  }
}

describe('a Japanese book', () => {
  it('is an EPUB of vertical lines, turning from right to left', async () => {
    const { s, b } = await book('ebook')
    const data = toEpub(b, s)
    dump('ja.epub', data)
    const files = unzipSync(data)
    const text = (n: string) => strFromU8(files[`OEBPS/${n}`]!)
    expect(text('content.opf')).toContain('page-progression-direction="rtl"')
    expect(text('content.opf')).toContain('content="vertical-rl"')
    expect(text('style.css')).toContain('writing-mode: vertical-rl')
    const chapter = Object.keys(files).find((n) => n.includes('-chapter'))!
    const x = strFromU8(files[chapter]!)
    expect(x).toContain('<ruby>吾輩<rp>（</rp><rt>わがはい</rt><rp>）</rp></ruby>')
    expect(x).toContain('<em class="dots">まだ無い</em>')
    expect(x).toContain('<span class="tcy">12</span>')
    expect(x).toContain('<p>　<ruby>')
    expect(x).toContain('<p>「本当に')
  })

  it('indents what the writer never indented, speech aside', async () => {
    const { s, b } = await book('ebook', '猫である。\n\n「はい」\n\n名前は無い。')
    const x = strFromU8(
      Object.entries(unzipSync(toEpub(b, s))).find(([n]) => n.includes('-chapter'))![1],
    )
    expect(x).toContain('<p>　猫である。</p>\n<p>「はい」</p>\n<p>　名前は無い。</p>')
  })

  it('runs across the page when the writer asks', async () => {
    const { s, b } = await book('ebook')
    const data = unzipSync(toEpub({ ...b, vertical: false }, { ...s, vertical: false }))
    expect(strFromU8(data['OEBPS/content.opf']!)).not.toContain('rtl')
    expect(strFromU8(data['OEBPS/style.css']!)).not.toContain('vertical-rl')
  })

  it('is a manuscript on the grid a prize asks for', async () => {
    const { s, b } = await book('manuscript')
    expect(s.grid).toEqual({ chars: 40, lines: 40 })
    const data = await toDocx(b, s)
    dump('ja.docx', data)
    const x = strFromU8(unzipSync(data)['word/document.xml']!)
    expect(x).toContain('<w:textDirection w:val="tbRl"/>')
    expect(x).toMatch(/<w:docGrid w:type="linesAndChars"/)
    expect(x).toMatch(/<w:pgSz w:w="16834" w:h="11909" w:orient="landscape"/)
    expect(x).toContain('<w:rt>')
    expect(x).toContain('<w:em w:val="comma"/>')
    expect(x).toContain('w:vert="1"')
    expect(x).toMatch(/400字詰原稿用紙換算\d+枚/)
  })

  it('keeps readings in text files, and prints them', async () => {
    const { s, b } = await book('markdown')
    expect(toMarkdown(b, s)).toContain('　｜吾輩《わがはい》は猫である。名前は《《まだ無い》》。')
    expect(toPlainText(b, s)).toContain('｜吾輩《わがはい》は猫である。')
    const html = await book('ebook')
    dump('ja.html', toHtml(html.b, html.s))
    const print = await book('kdp-paperback')
    const t = toTypst({ ...print.b, vertical: false }, print.s, 100)
    dump('ja.typ', t)
    expect(t).toContain('#ruby("わがはい")[吾輩];')
  })
})

describe('vertical print', () => {
  it('sets columns from right to left, with readings, dots and upright figures', async () => {
    const { s, b } = await book('kdp-paperback')
    expect(b.vertical).toBe(true)
    const t = toTypst(b, s, 40)
    dump('ja-vertical.typ', t)
    expect(t).toContain('binding: right')
    expect(t).toContain('"Shippori Mincho"')
    expect(t).toContain('#upright[12]')
    expect(t).toContain('﹅')
    expect(t).toContain('吾\\\n輩\\\nは')
  })

  it('never starts a column with a full stop, nor ends one with a bracket', () => {
    const cut = (text: string, room: number) =>
      verticalColumns([{ text }], room).map((c) => c.cells.map((k) => k.text).join(''))
    expect(cut('あいうえおか。きく', 6)).toEqual(['あいうえおか。', 'きく'])
    expect(cut('あいうえお「かき」', 6)).toEqual(['あいうえお', '「かき」'])
    expect(cut('あいうえお……か', 6)).toEqual(['あいうえお', '……か'])
    expect(cut('あいうえおかっき', 6)).toEqual(['あいうえお', 'かっき'])
    expect(cut('、'.repeat(9), 4).join('')).toBe('、'.repeat(9))
  })

  it('prints the index with the pages its terms fall on, filed by reading', async () => {
    const filler = LONG.repeat(40)
    const { s, b } = await book(
      'kdp-paperback',
      `\u3000進化の話。%%index: ｜進化《しんか》; ダーウィン; 猫 -> ダーウィン; 海%%続く。\n\n${filler}\n\n\u3000また進化。%%index: ｜進化《しんか》 > 自然選択%%`,
    )
    const index = buildIndex(b)
    // Two chapters hold the same scene: a term is on a page of each.
    expect(index.map((g) => g.letter)).toEqual(['さ', 'た', '漢字'])
    const t = toTypst(b, { ...s, index: true }, 40)
    dump('ja-index.typ', t)
    const last = t.slice(t.lastIndexOf('#mark[索引]'))
    expect(last).toContain('自\\\n然\\\n選\\\n択')
    // Page numbers stand upright after the term; none is left empty.
    expect(last.match(/#upright\[\d+\]/g)?.length).toBeGreaterThanOrEqual(5)
    expect(last).toContain('→')
  })
})
