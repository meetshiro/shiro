import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createTypstCompiler, initOptions, loadFonts } from '@myriaddreamin/typst.ts'
import { strFromU8, unzipSync } from 'fflate'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  BUILTIN_STYLES,
  builtinStyle,
  bookFonts,
  bookFor,
  designOf,
  fontInfo,
  FONT_LIBRARY,
  FONT_PAIRINGS,
  libraryFont,
  MemoryFs,
  presetSettings,
  readStyle,
  readStyles,
  styleId,
  toDocx,
  toEpub,
  toHtml,
  toTypst,
  typstFiles,
  withProjectFonts,
  withStyle,
  writeStyle,
  type ExportStyle,
  type FontSource,
} from '../src'
import { sampleVault } from './fixtures/book'

const require = createRequire(import.meta.url)
const fontFile = (pkg: string, file: string) =>
  new Uint8Array(readFileSync(require.resolve(`@expo-google-fonts/${pkg}/${file}`)))

/** The library as the CLI has it: the two families these tests installed. */
const library: FontSource = async (family) => {
  const f = libraryFont(family)
  if (!f || !['eb-garamond', 'cinzel', 'alegreya'].includes(f.pkg)) return null
  const out: Awaited<ReturnType<FontSource>> = {}
  for (const [face, file] of Object.entries(f.files))
    out![face as 'regular'] = { data: fontFile(f.pkg, file), format: 'ttf' }
  return out
}

const fantasy = builtinStyle('fantasy')!

async function build(
  style: ExportStyle | null,
  preset: 'kdp-ebook' | 'kdp-paperback' = 'kdp-ebook',
) {
  const v = await sampleVault()
  const settings = presetSettings(preset, 'en')
  return {
    v,
    settings: withStyle(settings, style),
    book: bookFor({ vault: v, world: null, settings, publish: {}, series: null, style }),
  }
}

describe('export styles', () => {
  it('Classic changes nothing: no design, the book prints as before', async () => {
    expect(designOf(builtinStyle('classic'))).toBeUndefined()
    const { book } = await build(builtinStyle('classic')!)
    expect(book.design).toBeUndefined()
  })

  it('every shipped style and pairing names fonts in the library', () => {
    for (const s of BUILTIN_STYLES) {
      expect(libraryFont(s.fonts.heading), s.id).toBeTruthy()
      expect(libraryFont(s.fonts.body), s.id).toBeTruthy()
    }
    for (const p of FONT_PAIRINGS) {
      expect(libraryFont(p.heading), p.id).toBeTruthy()
      expect(libraryFont(p.body), p.id).toBeTruthy()
    }
    expect(FONT_LIBRARY.length).toBeGreaterThanOrEqual(20)
  })

  it('a style decides drop caps, small capitals and the scene break', () => {
    const s = withStyle(presetSettings('kdp-ebook', 'en'), fantasy)
    expect(s.dropCaps).toBe(true)
    expect(s.style).toBe('fantasy')
    // Text formats keep the ornament's character.
    expect(s.sceneBreak).toBe('◆')
  })

  it('reads a style from its file, dropping what is unknown or out of range', () => {
    const s = readStyle({
      id: 'mine',
      name: 'Mine',
      fonts: { heading: 'Cinzel', body: 'Lora' },
      opening: 'nope',
      elements: { title: { size: 99, align: 'middle', italic: true }, wrong: { size: 2 } },
    })!
    expect(s.opening).toBe('classic')
    expect(s.elements).toEqual({ title: { size: 6, italic: true } })
    expect(readStyle({ name: 'no id' })).toBeNull()
  })

  it('saves the writer’s styles in the project and never overwrites a shipped one', async () => {
    const fs = new MemoryFs()
    const mine = { ...fantasy, id: styleId('My Fantasy', []), name: 'My Fantasy' }
    expect(mine.id).toBe('my-fantasy')
    await writeStyle(fs, mine)
    expect((await readStyles(fs)).map((s) => s.name)).toEqual(['My Fantasy'])
    await expect(writeStyle(fs, fantasy)).rejects.toThrow()
    expect(styleId('Fantasy', [])).toBe('fantasy-2')
  })

  it('dresses the EPUB: fonts inside, the ornament as a drawing, the opening in the style', async () => {
    const { book, settings, v } = await build(fantasy)
    const fonts = await bookFonts(book, v.fs, 'epub', library)
    expect([...fonts.keys()].sort()).toEqual(['Alegreya', 'Cinzel'])
    const files = unzipSync(toEpub(book, settings, { fonts }))
    const css = strFromU8(files['OEBPS/style.css']!)
    expect(css).toContain('@font-face { font-family: "Cinzel"')
    expect(css).toContain('src: url(fonts/Cinzel-regular.ttf)')
    expect(files['OEBPS/fonts/Alegreya-italic.ttf']).toBeTruthy()
    const opf = strFromU8(files['OEBPS/content.opf']!)
    expect(opf).toContain('href="fonts/Cinzel-regular.ttf" media-type="font/ttf"')
    const chapter = Object.entries(files).find(([k]) => k.endsWith('-chapter.xhtml'))![1]
    const xhtml = strFromU8(chapter)
    // The rule opening: number, line, title.
    expect(xhtml).toContain('<h1 id="')
    expect(xhtml).toMatch(
      /class="heading"><span class="label">Chapter One<\/span><span class="rule"/,
    )
    // The scene break is the style's ornament, in the text's colour.
    const second = Object.entries(files)
      .filter(([k]) => k.endsWith('-chapter.xhtml'))
      .map(([, x]) => strFromU8(x))
      .find((x) => x.includes('role="separator"'))!
    expect(second).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 16"')
    expect(second).toContain('fill="currentColor"')
  })

  it('accessibility: the conformance claim when every image has its text', async () => {
    const { book, settings } = await build(null)
    const opf = strFromU8(unzipSync(toEpub(book, settings))['OEBPS/content.opf']!)
    expect(opf).toContain('displayTransformability')
    expect(opf).toContain('EPUB Accessibility 1.1 - WCAG 2.1 Level AA')
  })

  it('prints a figure for the number opening, in Word and on a page', async () => {
    const modern = builtinStyle('modern')!
    const { book, settings } = await build(modern)
    const html = toHtml(book, settings)
    expect(html).toContain('<span class="label numeral">1</span>')
    expect(html).toContain('font-family: "Josefin Sans"')
    const docx = unzipSync(await toDocx(book, settings))
    const doc = strFromU8(docx['word/document.xml']!)
    expect(doc).toContain('w:ascii="Josefin Sans"')
    expect(strFromU8(docx['word/styles.xml']!)).toContain('Libre Baskerville')
  })

  it('reads imported fonts from the project, with their names and licence', async () => {
    const fs = new MemoryFs()
    await fs.mkdir('assets/fonts')
    await fs.writeBytes(
      'assets/fonts/Cinzel.ttf',
      fontFile('cinzel', '400Regular/Cinzel_400Regular.ttf'),
    )
    const info = fontInfo(fontFile('cinzel', '400Regular/Cinzel_400Regular.ttf'))!
    expect(info).toMatchObject({
      family: 'Cinzel',
      weight: 400,
      italic: false,
      embedding: 'installable',
    })
    const files = await withProjectFonts(fs)('Cinzel')
    expect(files?.regular?.format).toBe('ttf')
    expect(await withProjectFonts(fs)('Nothing')).toBeNull()
  })
})

describe('export styles in print', () => {
  const compiler = createTypstCompiler()
  beforeAll(async () => {
    const wasm = readFileSync(
      require.resolve('@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm'),
    )
    await compiler.init({
      getModule: () => wasm,
      beforeBuild: [
        initOptions.disableDefaultFontAssets(),
        loadFonts(
          [
            fontFile('eb-garamond', '400Regular/EBGaramond_400Regular.ttf'),
            fontFile('eb-garamond', '400Regular_Italic/EBGaramond_400Regular_Italic.ttf'),
            fontFile('cinzel', '400Regular/Cinzel_400Regular.ttf'),
            fontFile('alegreya', '400Regular/Alegreya_400Regular.ttf'),
            fontFile('alegreya', '400Regular_Italic/Alegreya_400Regular_Italic.ttf'),
          ],
          { assets: false },
        ),
      ],
    })
  }, 30000)

  for (const style of BUILTIN_STYLES) {
    it(`lays out ${style.name} without an error`, async () => {
      const { book, settings } = await build(style, 'kdp-paperback')
      const source = toTypst(book, settings, 40)
      compiler.resetShadow()
      for (const [p, data] of Object.entries(typstFiles(new Map(), book)))
        compiler.mapShadow(p, data)
      compiler.addSource('/main.typ', source)
      const r = await compiler.compile({
        mainFilePath: '/main.typ',
        format: 1,
        diagnostics: 'full',
      })
      if (!r.result) throw new Error(`${style.id}: ${JSON.stringify(r.diagnostics)}`)
      expect(r.result.length).toBeGreaterThan(1000)
    })
  }

  it('sets the body in the style’s face and draws its ornament', async () => {
    const { book, settings } = await build(fantasy, 'kdp-paperback')
    const source = toTypst(book, settings, 40)
    expect(source).toContain('#set text(font: ("Alegreya", "EB Garamond")')
    expect(source).toContain('#image("/ornaments/diamonds.svg"')
    expect(Object.keys(typstFiles(new Map(), book))).toEqual(['/ornaments/diamonds.svg'])
  })
})
