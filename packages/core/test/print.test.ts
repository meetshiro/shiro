import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createTypstCompiler, initOptions, loadFonts } from '@myriaddreamin/typst.ts'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  buildBook,
  marginsFor,
  MemoryFs,
  pdfPageCount,
  presetSettings,
  readBookImages,
  toTypst,
  typstFiles,
  Vault,
  type CompileSettings,
} from '../src'
import { penOf, sampleVault, specialVault } from './fixtures/book'
import { PNG } from './fixtures/images'

const require = createRequire(import.meta.url)
const compiler = createTypstCompiler()

beforeAll(async () => {
  const wasm = readFileSync(
    require.resolve('@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm'),
  )
  const font = (f: string) => readFileSync(require.resolve(`@expo-google-fonts/eb-garamond/${f}`))
  await compiler.init({
    getModule: () => wasm,
    beforeBuild: [
      initOptions.disableDefaultFontAssets(),
      loadFonts(
        [
          font('400Regular/EBGaramond_400Regular.ttf'),
          font('400Regular_Italic/EBGaramond_400Regular_Italic.ttf'),
          font('600SemiBold/EBGaramond_600SemiBold.ttf'),
        ],
        { assets: false },
      ),
    ],
  })
}, 30000)

async function pdf(source: string, files: Record<string, Uint8Array> = {}): Promise<Uint8Array> {
  compiler.resetShadow()
  for (const [path, data] of Object.entries(files)) compiler.mapShadow(path, data)
  compiler.addSource('/main.typ', source)
  const r = await compiler.compile({ mainFilePath: '/main.typ', format: 1, diagnostics: 'full' })
  if (!r.result) throw new Error(JSON.stringify(r.diagnostics))
  return r.result
}

function mediaBox(bytes: Uint8Array): number[] {
  const m = /MediaBox\s*\[([^\]]+)\]/.exec(new TextDecoder('latin1').decode(bytes))!
  return m[1]!.trim().split(/\s+/).map(Number)
}

describe('print PDF', () => {
  it('lays out the KDP paperback at its trim size, chapters on right-hand pages', async () => {
    const v = await sampleVault()
    const s: CompileSettings = { ...presetSettings('kdp-paperback', 'en'), dropCaps: true }
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark'), dedication: 'For M.' },
    })
    const bytes = await pdf(toTypst(book, s, 30))
    expect(mediaBox(bytes)).toEqual([0, 0, 396, 612])
    expect(pdfPageCount(bytes)).toBeGreaterThan(6)
  }, 30000)

  it('lays out images: a chapter heading, one in the text and one on a page of its own', async () => {
    const v = await sampleVault()
    await v.fs.writeBytes('assets/images/a.png', PNG)
    const storm = v.scenes().find((n) => n.title === 'Storm')!
    await v.saveScene(
      storm.id,
      `![Crest](assets/images/a.png){width=20% .chapter-heading}\n\n${v.bodyOf(storm.id)}\n\n![Map](assets/images/a.png "The coast"){width=50%}\n\n![Sea](assets/images/a.png "Open water"){.full-page}\n\n![Bay](assets/images/a.png "The bay"){.spread}\n\nAfter.`,
    )
    const s = presetSettings('kdp-paperback', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {} })
    const images = await readBookImages(book, v.fs)
    const plain = await pdf(toTypst(buildBook({ vault: v, settings: s, publish: {} }), s, 30))
    const bytes = await pdf(toTypst(book, s, 30, images), typstFiles(images))
    // The full-page image takes a page of its own, the spread two facing pages.
    expect(pdfPageCount(bytes)).toBeGreaterThan(pdfPageCount(plain))
    expect(new TextDecoder('latin1').decode(bytes)).toContain('/Subtype /Image')
  }, 30000)

  it('compiles a book with a regional spelling, its region passed to Typst', async () => {
    const v = await sampleVault()
    await v.saveProject({ spelling: 'en-GB' })
    const s = presetSettings('kdp-paperback', 'en')
    const source = toTypst(buildBook({ vault: v, settings: s, publish: {} }), s, 30)
    expect(source).toContain('region: "GB"')
    expect(pdfPageCount(await pdf(source))).toBeGreaterThan(1)
  }, 30000)

  it('adds bleed to the page and keeps French text', async () => {
    const v = await sampleVault('fr')
    const s: CompileSettings = { ...presetSettings('kdp-hardcover', 'fr'), bleed: true }
    const book = buildBook({ vault: v, settings: s, publish: { penName: penOf('Ada Lark') } })
    const source = toTypst(book, s, 100)
    expect(source).toContain('lang: "fr"')
    const bytes = await pdf(source)
    // 6 x 9 in plus 0.125 in outside and 0.125 in top and bottom.
    const box = mediaBox(bytes)
    expect(box[2]).toBeCloseTo(441, 0)
    expect(box[3]).toBeCloseTo(666, 0)
  }, 30000)

  it('uses the gutter KDP asks for at the page count', () => {
    const v = presetSettings('kdp-paperback', 'en')
    expect(marginsFor(v.trim, 600, false).inside).toBeGreaterThanOrEqual(0.75)
  })
})

describe('special blocks in print', () => {
  it('lays out callouts, verse, letters, messages, quotes and tables', async () => {
    const v = await specialVault()
    const s = presetSettings('kdp-paperback', 'en')
    const book = buildBook({ vault: v, settings: s, publish: { penName: penOf('Ada Lark') } })
    const source = toTypst(book, s, 30)
    expect(source).toContain('#table(columns: 3, align: (left, center, right,)')
    expect(source).toContain('#box(fill: luma(225)')
    expect(source).toContain('#emph[— Joss Tamberlane, #emph[Logbook];]')
    expect(pdfPageCount(await pdf(source))).toBeGreaterThan(1)
  }, 30000)
})

describe('print PDF: text right after italics, bold, a link or a raised initial', () => {
  const print = async (body: string, more: Partial<CompileSettings> = {}) => {
    const v = await Vault.create(new MemoryFs(), { title: 'Book', type: 'novel', language: 'en' })
    const c = await v.createFolder(v.manuscript.id, 'One')
    await v.saveScene((await v.createScene(c.id, 'S')).id, body)
    const s: CompileSettings = { ...presetSettings('kdp-paperback', 'en'), ...more }
    return pdf(toTypst(buildBook({ vault: v, settings: s, publish: {} }), s, 30))
  }
  const cases: [string, string, Partial<CompileSettings>?][] = [
    ['a bracket after italics', 'Take the function *f*(x) and its square, then **g**[y].'],
    ['a full stop and a letter after italics', 'See *example*.com for more, said *M*.Dupont.'],
    ['a bracket after a link', 'See [the site](https://example.com)(archived) for more.'],
    ['a bracket after a footnote', 'A claim[^1](see below) stands.\n\n[^1]: Its source.'],
    [
      'initials after a raised initial',
      'A.J. walked in and sat down by the window.',
      { dropCaps: true, smallCaps: false },
    ],
    ['a bracket after the small capitals', 'A (very) long day began.', { smallCaps: true }],
  ]
  for (const [name, body, more] of cases)
    it(`compiles with ${name}`, async () => {
      expect(pdfPageCount(await print(body, more))).toBeGreaterThan(0)
    }, 30000)
})
