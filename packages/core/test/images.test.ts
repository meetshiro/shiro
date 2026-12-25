import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  buildBook,
  countWords,
  imageInfo,
  imageReport,
  kdpChecklist,
  imageMarkdown,
  parseBody,
  presetSettings,
  printDpi,
  readBookImages,
  readImageAttrs,
  toDocx,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  toTypst,
  typstFiles,
  type Block,
} from '../src'
import { sampleVault } from './fixtures/book'
import { PNG } from './fixtures/images'

const NOW = new Date('2027-03-01T10:00:00Z')

const ctx = () => ({ noteCount: 0, notes: [] })

describe('images in scenes', () => {
  it('reads an image on its own line, with its caption, width and placement', () => {
    const [b] = parseBody(
      '![The harbour at dawn](assets/images/harbour.jpg "Port Laurent, *1952*"){width=50% .full-page}',
      ctx(),
    )
    expect(b).toEqual({
      t: 'image',
      src: 'assets/images/harbour.jpg',
      alt: 'The harbour at dawn',
      caption: [{ text: 'Port Laurent, ' }, { text: '1952', em: true }],
      width: 50,
      page: true,
    })
  })

  it('cuts a paragraph around an image', () => {
    const blocks = parseBody('Before the map. ![Map](assets/images/map.png) After it.', ctx())
    expect(blocks.map((b) => b.t)).toEqual(['p', 'image', 'p'])
    expect((blocks[0] as Extract<Block, { t: 'p' }>).runs[0]!.text).toBe('Before the map.')
    expect((blocks[2] as Extract<Block, { t: 'p' }>).runs[0]!.text).toBe('After it.')
  })

  it('keeps paths with spaces and accents as written', () => {
    const [b] = parseBody('![](<assets/images/phare été.jpg>)', ctx())
    expect(b).toMatchObject({ t: 'image', src: 'assets/images/phare été.jpg', alt: '' })
  })

  it('numbers a note in a caption with the others', () => {
    const c = ctx()
    const [p, img] = parseBody(
      'One.[^a]\n\n![Map](m.png "The coast.[^b]")\n\n[^a]: First.\n[^b]: Second.',
      c,
    )
    expect(p).toMatchObject({ t: 'p' })
    expect((img as Extract<Block, { t: 'image' }>).caption).toEqual([
      { text: 'The coast.' },
      { text: '', note: 2 },
    ])
    expect(c.notes).toHaveLength(2)
  })

  it('writes and reads the attributes back', () => {
    const md = imageMarkdown({
      src: 'assets/images/a b.png',
      alt: 'A [bracket]',
      caption: 'She said "no"',
      width: 75,
      placement: 'chapter',
    })
    expect(md).toBe(
      '![A \\[bracket\\]](<assets/images/a b.png> "She said \\"no\\""){width=75% .chapter-heading}',
    )
    const [b] = parseBody(md, ctx())
    expect(b).toMatchObject({
      t: 'image',
      src: 'assets/images/a b.png',
      alt: 'A [bracket]',
      caption: [{ text: 'She said "no"' }],
      width: 75,
      chapter: true,
    })
    expect(readImageAttrs('{width=200% .unknown}')).toEqual({
      width: 100,
      placement: 'inline',
      length: 21,
    })
    expect(readImageAttrs('no')).toBeNull()
  })

  it('reads a two-page spread', () => {
    const [b] = parseBody('![Bay](bay.jpg){.spread}', ctx())
    expect(b).toMatchObject({ t: 'image', spread: true })
    expect(
      imageMarkdown({ src: 'bay.jpg', alt: 'Bay', caption: '', width: 100, placement: 'spread' }),
    ).toBe('![Bay](bay.jpg){.spread}')
  })

  it('works out the resolution an image prints at', () => {
    const s = { trim: '6x9' as const }
    // A 6 × 9 in page with KDP's margins leaves a text column of about 4.6 in.
    const full = printDpi({ width: 1800, height: 1200 }, { width: 100, placement: 'inline' }, s)
    expect(full).toBeGreaterThan(350)
    expect(full).toBeLessThan(420)
    expect(printDpi({ width: 1800, height: 1200 }, { width: 50, placement: 'inline' }, s)).toBe(
      full * 2,
    )
    // Across two 6 in pages, 3,000 px wide is 250 dpi.
    expect(printDpi({ width: 3000, height: 2700 }, { width: 100, placement: 'spread' }, s)).toBe(
      250,
    )
  })

  it('leaves images, their alt text and captions out of word counts', () => {
    expect(countWords('She ran. ![A long alt text](a.png "A caption here"){width=50%} Home.')).toBe(
      3,
    )
  })

  it('reads the type and size of PNG, GIF and JPEG files', () => {
    expect(imageInfo(PNG)).toEqual({ type: 'image/png', width: 4, height: 3 })
    const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x20, 0x01, 0x10, 0x00])
    expect(imageInfo(gif)).toEqual({ type: 'image/gif', width: 288, height: 16 })
    // SOI, an APP0 segment, then a baseline frame of 640 × 480.
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0,
      0x02, 0x80, 0x03, 0x00, 0x00, 0x00, 0x00,
    ])
    expect(imageInfo(jpeg)).toEqual({ type: 'image/jpeg', width: 640, height: 480 })
    expect(imageInfo(new TextEncoder().encode('<svg/>'))).toBeNull()
  })
})

/** The sample novel with a heading image, an image in the text and one on a page of its own. */
async function illustrated() {
  const v = await sampleVault()
  await v.fs.mkdir('assets/images')
  await v.fs.writeBytes('assets/images/crest.png', PNG)
  await v.fs.writeBytes('assets/images/harbour.png', PNG)
  const storm = v.scenes().find((n) => n.title === 'Storm')!
  await v.saveScene(
    storm.id,
    `![A crest](assets/images/crest.png){width=30% .chapter-heading}\n\n${v.bodyOf(storm.id)}\n\n![The harbour](assets/images/harbour.png "The harbour, 1952"){width=60%}\n\n![Missing](assets/images/gone.png)`,
  )
  const sea = v.scenes().find((n) => n.title === 'Sea')!
  await v.saveScene(
    sea.id,
    `${v.bodyOf(sea.id)}\n\n![The open sea](assets/images/harbour.png){.full-page}`,
  )
  return v
}

describe('images in the compiled book', () => {
  it('moves a heading image above its chapter and keeps the others in the text', async () => {
    const v = await illustrated()
    const s = presetSettings('kdp-ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {}, now: NOW })
    const ch = book.sections.find((x) => x.kind === 'chapter')!
    expect(ch.image).toEqual({ src: 'assets/images/crest.png', alt: 'A crest', width: 30 })
    expect(ch.blocks[0]).toMatchObject({ t: 'p', first: true })
    expect(ch.blocks.filter((b) => b.t === 'image')).toHaveLength(2)
    const images = await readBookImages(book, v.fs)
    // The missing file is left out; the same file shown twice is carried once.
    expect([...images.keys()]).toEqual(['assets/images/crest.png', 'assets/images/harbour.png'])
    expect(images.get('assets/images/crest.png')!.name).toBe('img1.png')
  })

  it('carries images in the EPUB, with alt text and captions', async () => {
    const v = await illustrated()
    const s = presetSettings('kdp-ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {}, now: NOW })
    const files = unzipSync(toEpub(book, s, { images: await readBookImages(book, v.fs) }))
    expect(files['OEBPS/images/img1.png']).toEqual(PNG)
    expect(files['OEBPS/images/img2.png']).toEqual(PNG)
    const opf = strFromU8(files['OEBPS/content.opf']!)
    expect(opf).toContain('href="images/img1.png" media-type="image/png"')
    expect(opf).toContain('<meta property="schema:accessMode">visual</meta>')
    expect(opf).toContain('alternativeText')
    const chapters = Object.entries(files)
      .filter(([k]) => k.includes('chapter'))
      .map(([, f]) => strFromU8(f))
    const first = chapters[0]!
    expect(first).toMatch(
      /<div class="chapter-image" style="width: 30%"><img src="..\/images\/img1.png" alt="A crest"\/><\/div>\n<h1/,
    )
    expect(first).toContain(
      '<figure class="sized" style="width: 60%"><img src="../images/img2.png" alt="The harbour"/><figcaption>The harbour, 1952</figcaption></figure>',
    )
    expect(first).not.toContain('Missing')
    expect(chapters.join('')).toContain('<figure class="full-page"><img src="../images/img2.png"')
  })

  it('carries images in Word, HTML, and names them in Markdown and text', async () => {
    const v = await illustrated()
    const s = presetSettings('manuscript', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {}, now: NOW })
    const images = await readBookImages(book, v.fs)
    const docx = unzipSync(await toDocx(book, s, images))
    expect(Object.keys(docx).filter((k) => k.startsWith('word/media/')).length).toBeGreaterThan(0)
    const xml = strFromU8(docx['word/document.xml']!)
    expect(xml).toContain('descr="The harbour"')
    expect(xml).toContain('The harbour, 1952')
    const html = toHtml(book, s, images)
    expect(html).toContain('<img src="data:image/png;base64,iVBORw0KGgo')
    expect(html).toContain('<figcaption>The harbour, 1952</figcaption>')
    const md = toMarkdown(book, s)
    expect(md).toContain('![A crest](assets/images/crest.png){width=30% .chapter-heading}')
    expect(md).toContain('![The harbour](assets/images/harbour.png "The harbour, 1952"){width=60%}')
    expect(toPlainText(book, s)).toContain('[Image: The harbour · The harbour, 1952]')
  })

  it('refers to images in the Typst source by their path in the Typst project', async () => {
    const v = await illustrated()
    const s = presetSettings('kdp-paperback', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {}, now: NOW })
    const images = await readBookImages(book, v.fs)
    const source = toTypst(book, s, 30, images)
    expect(source).toContain(
      '#align(center, image("/images/img1.png", width: 30%, alt: "A crest"))',
    )
    expect(source).toContain(
      '#figure(image("/images/img2.png", width: 60%, alt: "The harbour"), supplement: none, numbering: none, caption: [The harbour, 1952])',
    )
    expect(source).toContain('#layout(size => {')
    expect(Object.keys(typstFiles(images))).toEqual(['/images/img1.png', '/images/img2.png'])
  })
})

describe('images on the KDP checklist', () => {
  it('counts images left out of the book and those too soft for print', async () => {
    const v = await illustrated()
    const sea = v.scenes().find((n) => n.title === 'Sea')!
    await v.saveScene(sea.id, `${v.bodyOf(sea.id)}\n\n![Web](https://example.com/a.jpg)`)
    const s = presetSettings('kdp-paperback', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {}, now: NOW })
    const report = await imageReport(book, v.fs, s.trim)
    // The heading image, two in the text (one missing), the full-page one and the web one; the
    // 4 × 3 px files print far below 300 dpi.
    expect(report).toEqual({ count: 5, missing: 1, web: 1, low: 3, lowest: expect.any(Number) })
    const checks = kdpChecklist({
      title: 'T',
      language: 'en',
      publish: {},
      toc: true,
      images: report,
      print: { trim: s.trim, pages: 100, binding: 'paperback' },
    })
    expect(checks.find((c) => c.id === 'images')).toMatchObject({
      state: 'todo',
      vars: { missing: 1, web: 1, hint: 'imagesTodo' },
    })
    expect(checks.find((c) => c.id === 'imageResolution')).toMatchObject({
      state: 'todo',
      vars: { count: 3 },
    })
    const none = kdpChecklist({ title: 'T', language: 'en', publish: {}, toc: true, images: null })
    expect(none.some((c) => c.id === 'images')).toBe(false)
  })
})
