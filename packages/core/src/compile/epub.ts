// EPUB 3, written in-house (handoff section 3): XHTML per section, a navigation document with
// landmarks, an NCX for older readers, semantic headings and DPUB-ARIA roles, and no fixed fonts
// or colours, as Amazon's Kindle Publishing Guidelines ask.
import { langOf } from '../language'
import { strToU8, zipSync, type Zippable } from 'fflate'
import type { Block, Book, Note, Run, Section } from './ast'
import { japaneseCss, japaneseHtml } from '../japanese/book'
import { bookString } from './book'
import { breakHtml, designCss, fontFileName, headingInner } from './design'
import type { FontFiles } from './fonts'
import type { BookImages } from './images'
import { printable } from './markdown'
import type { CompileSettings } from './presets'
import { chapterOpening, lastLetter, htmlTable, lines } from './runs'
import { SCRIPT_CSS, scriptHtml } from './script'
import { hasScreens, hasTexts, screenCss, screenHtml, TEXTS_CSS } from './screens-html'

export interface EpubCover {
  data: Uint8Array
  type: 'image/jpeg' | 'image/png'
}

// Without the characters XML 1.0 forbids: one of them, in a title or a name, makes the file one
// that strict readers refuse.
const esc = (s: string) =>
  printable(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const EPUB_TYPE: Partial<Record<Section['kind'], [string, string | null]>> = {
  title: ['titlepage', null],
  copyright: ['copyright-page', null],
  dedication: ['dedication', 'doc-dedication'],
  epigraph: ['epigraph', 'doc-epigraph'],
  part: ['part', 'doc-part'],
  chapter: ['chapter', 'doc-chapter'],
  notes: ['endnotes', 'doc-endnotes'],
  bibliography: ['bibliography', 'doc-bibliography'],
  about: ['appendix', 'doc-appendix'],
  'also-by': ['appendix', 'doc-appendix'],
  'reading-order': ['appendix', 'doc-appendix'],
  teaser: ['appendix', 'doc-appendix'],
  newsletter: ['appendix', 'doc-appendix'],
}

const CSS = `
body { margin: 0; text-align: justify; hyphens: auto; -webkit-hyphens: auto; }
p { margin: 0; text-indent: 1.2em; }
p.first, p.center, .matter p { text-indent: 0; }
h1, h2 { text-align: center; font-weight: normal; page-break-after: avoid; break-after: avoid; }
h1 { margin: 3em 0 2em; font-size: 1.5em; line-height: 1.3; }
h1 .label { display: block; font-size: 0.75em; letter-spacing: 0.08em; }
h1 .title { display: block; margin-top: 0.4em; }
h2 { margin: 1.5em 0 1em; font-size: 1.2em; }
.part h1 { margin-top: 30%; }
.break { margin: 1em 0; text-align: center; text-indent: 0; }
hr.space { border: 0; margin: 0.75em 0; }
.center { text-align: center; text-indent: 0; }
.title-page { text-align: center; margin-top: 20%; }
.title-page .title { font-size: 2em; line-height: 1.2; margin: 0 0 0.4em; }
.title-page .subtitle { font-size: 1.2em; font-style: italic; margin: 0 0 2em; }
.title-page .large { font-size: 1.25em; margin: 1em 0; }
.small { font-size: 0.85em; }
.copyright { margin-top: 30%; font-size: 0.85em; }
.copyright p { margin-bottom: 0.6em; }
.dedication, .epigraph { margin: 30% 2em 0; text-align: center; font-style: italic; }
.epigraph em { font-style: normal; }
blockquote { margin: 1em 2em; }
blockquote p { text-indent: 0; }
blockquote p + p { text-indent: 1.2em; }
p.by { margin-top: 0.4em; text-align: right; text-indent: 0; font-style: italic; }
.callout { margin: 1em 0; padding: 0.6em 0.9em; border: 1px solid; border-left-width: 4px; text-align: left; }
.callout p { text-indent: 0; margin: 0 0 0.5em; }
.callout p.callout-title { font-weight: bold; }
.callout.warning { border-width: 2px 2px 2px 6px; }
${SCRIPT_CSS}.verse { margin: 1em 0 1em 2em; text-align: left; hyphens: none; -webkit-hyphens: none; }
.verse p { text-indent: 0; margin: 0 0 1em; }
.verse .line { display: block; padding-left: 1.5em; text-indent: -1.5em; }
.letter { margin: 1em 1.5em; text-align: left; }
.letter p { text-indent: 0; margin: 0 0 0.75em; }
.texts { margin: 1em 0; overflow: hidden; text-align: left; }
.texts p { text-indent: 0; }
.texts .sender { clear: both; margin: 0.6em 0 0.1em; font-size: 0.75em; letter-spacing: 0.04em; }
.texts .msg { float: left; clear: both; max-width: 75%; margin: 0.2em 0; padding: 0.35em 0.75em; border: 1px solid; border-radius: 1em; }
.texts .msg.me { float: right; }
table { margin: 1em auto; border-collapse: collapse; text-align: left; }
th, td { padding: 0.3em 0.6em; border: 1px solid; vertical-align: top; }
th { font-weight: bold; }
.sc { font-variant: small-caps; }
.dropcap { float: left; font-size: 3.2em; line-height: 0.85; margin: 0.05em 0.08em 0 0; }
.u { text-decoration: underline; }
a.noteref { text-decoration: none; }
section.notes { margin-top: 2em; font-size: 0.9em; }
section.notes li { margin-bottom: 0.5em; }
section.notes p { text-indent: 0; }
nav ol { list-style: none; padding: 0; }
nav li { margin: 0.4em 0; }
figure { margin: 1.2em auto; text-align: center; text-indent: 0; page-break-inside: avoid; break-inside: avoid; }
figure img { max-width: 100%; height: auto; }
figure.sized img, .chapter-image img { width: 100%; }
figcaption { margin-top: 0.5em; font-size: 0.85em; font-style: italic; text-align: center; text-indent: 0; }
figure.full-page { margin: 0 auto; page-break-before: always; break-before: page; page-break-after: always; break-after: page; }
figure.full-page img { max-height: 92vh; }
figure.full-page.captioned img { max-height: 82vh; }
.chapter-image { margin: 2em auto 0; text-align: center; text-indent: 0; }
.chapter-image + h1 { margin-top: 1.5em; }
`.trim()

/** Writes the EPUB as a .epub file's bytes. */
export function toEpub(
  book: Book,
  s: CompileSettings,
  opts: {
    cover?: EpubCover
    images?: BookImages
    /** The style's families, by name, for embedding. */
    fonts?: Map<string, FontFiles>
  } = {},
): Uint8Array {
  const images = opts.images ?? new Map()
  const design = book.design
  /** Images the book shows, and their alt texts, for the manifest and accessibility metadata. */
  const used = new Set<string>()
  const alts: string[] = []
  /** A decorative image (the style's chapter image) needs no alternative text. */
  const show = (name: string, alt: string, decorative = false) => {
    used.add(name)
    if (!decorative) alts.push(alt)
  }
  const { meta } = book
  const lang = meta.language
  const ja = langOf(lang) === 'ja'
  /** The precise tag (`en-GB`) for reading systems; `lang` picks the book's own words. */
  const tag = meta.tag
  const uid = /^[0-9X]{10,13}$/.test(meta.identifier)
    ? `urn:isbn:${meta.identifier}`
    : meta.identifier
  const files: Zippable = {}
  const fileOf = new Map<string, string>()
  book.sections.forEach((sec, i) =>
    fileOf.set(
      sec.id,
      sec.kind === 'toc' ? 'nav.xhtml' : `text/${String(i + 1).padStart(3, '0')}-${sec.kind}.xhtml`,
    ),
  )
  const notesFile = book.sections.find((x) => x.kind === 'notes')
  const noteHref = (sec: Section, n: number) =>
    book.notes === 'book' && notesFile
      ? `${rel(fileOf.get(sec.id)!, fileOf.get(notesFile.id)!)}#n${n}`
      : `#n${n}`

  const runs = (sec: Section, rs: Run[]): string =>
    rs
      .map((r) => {
        if (r.br) return '<br/>'
        if (r.note)
          return `<a class="noteref" id="r${r.note}" href="${noteHref(sec, r.note)}" epub:type="noteref" role="doc-noteref"><sup>${r.note}</sup></a>`
        let h =
          r.ruby || r.dots || book.vertical ? japaneseHtml(r, esc, !!book.vertical) : esc(r.text)
        if (r.code) h = `<code>${h}</code>`
        if (r.em) h = `<em>${h}</em>`
        if (r.strong) h = `<strong>${h}</strong>`
        if (r.u) h = `<span class="u">${h}</span>`
        if (r.s) h = `<s>${h}</s>`
        if (r.href) h = `<a href="${esc(r.href)}">${h}</a>`
        return h
      })
      .join('')

  const blocks = (sec: Section, bs: Block[], opening = false): string => {
    let open = opening
    return bs
      .map((b) => {
        switch (b.t) {
          case 'p': {
            if (open && !ja && (s.dropCaps || s.smallCaps)) {
              open = false
              const o = chapterOpening(b.runs)
              const letter = lastLetter(o.initial)
              const initial = s.dropCaps
                ? `${esc(o.initial.slice(0, o.initial.length - letter.length))}<span class="dropcap">${esc(letter)}</span>`
                : esc(o.initial)
              const lead = s.smallCaps
                ? `<span class="sc">${runs(sec, o.lead)}</span>`
                : runs(sec, o.lead)
              return `<p class="first">${initial}${lead}${runs(sec, o.rest)}</p>`
            }
            open = false
            return `<p${b.first ? ' class="first"' : ''}>${runs(sec, b.runs)}</p>`
          }
          case 'h':
            return `<h${Math.min(6, b.level + 1)}>${runs(sec, b.runs)}</h${Math.min(6, b.level + 1)}>`
          case 'break': {
            if (design) {
              const o = design.ornament
              const img = o && 'src' in o ? images.get(o.src) : undefined
              if (img) show(img.name, '', true)
              return (
                breakHtml(design, s.sceneBreak, img ? `../images/${img.name}` : undefined) ||
                '<hr class="space"/>'
              )
            }
            return s.sceneBreak.trim()
              ? `<p class="break" role="separator">${esc(s.sceneBreak)}</p>`
              : '<hr class="space"/>'
          }
          case 'quote':
            return `<blockquote>${blocks(sec, b.blocks)}${b.by ? `\n<p class="by">— ${runs(sec, b.by)}</p>` : ''}</blockquote>`
          case 'callout':
            return `<div class="callout ${esc(b.kind)}" role="note">${b.title ? `<p class="callout-title">${runs(sec, b.title)}</p>` : ''}${blocks(sec, b.blocks)}</div>`
          case 'script':
            return scriptHtml(b.els, (r) => runs(sec, r), b.style)
          case 'verse':
            return `<div class="verse">${b.blocks
              .map((x) =>
                x.t === 'p'
                  ? `<p>${lines(x.runs)
                      .map((l) => `<span class="line">${runs(sec, l)}</span>`)
                      .join('')}</p>`
                  : blocks(sec, [x]),
              )
              .join('')}</div>`
          case 'letter':
            return `<div class="letter">${blocks(sec, b.blocks)}</div>`
          case 'screen':
            return screenHtml(b, {
              runs: (rs) => runs(sec, rs),
              img: (src, alt) => {
                const img = images.get(src)
                if (!img) return null
                show(img.name, alt)
                return `../images/${img.name}`
              },
              lang,
            })
          case 'texts':
            return `<div class="texts t-${b.style ?? 'bubbles'}">${b.messages
              .map(
                (m) =>
                  `${m.head && m.from && !m.me ? `<p class="sender">${esc(m.from)}</p>` : ''}<p class="msg${m.me ? ' me' : ''}">${runs(sec, m.runs)}</p>`,
              )
              .join('')}</div>`
          case 'table':
            return htmlTable(b, (rs) => runs(sec, rs))
          case 'list': {
            const tag = b.ordered ? 'ol' : 'ul'
            const from = b.ordered && b.start !== undefined ? ` start="${b.start}"` : ''
            return `<${tag}${from}>${b.items.map((i) => `<li>${blocks(sec, i)}</li>`).join('')}</${tag}>`
          }
          case 'center': {
            const cls = ['center', b.size ?? ''].filter(Boolean).join(' ')
            return `<p class="${cls}">${runs(sec, b.runs)}</p>`
          }
          case 'space':
            return ''
          case 'image': {
            const img = images.get(b.src)
            if (!img) return ''
            show(img.name, b.alt)
            // An ebook shows one screen at a time: a spread takes a page of its own.
            const whole = b.page || b.spread
            const width = b.width && b.width < 100 && !whole ? b.width : 0
            const cls = [
              whole ? 'full-page' : '',
              whole && b.caption.length ? 'captioned' : '',
              width ? 'sized' : '',
            ]
              .filter(Boolean)
              .join(' ')
            const caption = b.caption.length
              ? `<figcaption>${runs(sec, b.caption)}</figcaption>`
              : ''
            return `<figure${cls ? ` class="${cls}"` : ''}${width ? ` style="width: ${width}%"` : ''}><img src="../images/${img.name}" alt="${esc(b.alt)}"/>${caption}</figure>`
          }
        }
      })
      .join('\n')
  }

  /** The image above a chapter's heading. */
  const headImage = (sec: Section) => {
    const img = sec.image && images.get(sec.image.src)
    if (!sec.image || !img) return ''
    const decorative = !!design && sec.image.src === design.headingImage
    show(img.name, sec.image.alt, decorative)
    const w = sec.image.width && sec.image.width < 100 ? ` style="width: ${sec.image.width}%"` : ''
    const band = design?.opening.band ? ' band' : ''
    return `<div class="chapter-image${band}"${w}><img src="../images/${img.name}" alt="${esc(sec.image.alt)}"/></div>\n`
  }

  const notesList = (sec: Section, notes: { sec: Section; note: Note }[]) =>
    `<ol>${notes
      .map(
        ({ sec: from, note }) =>
          `<li id="n${note.n}"><p>${runs(sec, note.runs)} <a href="${from === sec ? '' : rel(fileOf.get(sec.id)!, fileOf.get(from.id)!)}#r${note.n}" role="doc-backlink">${BACK[langOf(lang)]}</a></p></li>`,
      )
      .join('')}</ol>`

  const heading = (sec: Section) => {
    if (design && (sec.kind === 'chapter' || sec.kind === 'part')) {
      const inner = headingInner(sec, design)
      return inner ? `<h1 class="heading">${inner}</h1>` : ''
    }
    if (!sec.label && !sec.title) return ''
    const parts = [
      sec.label ? `<span class="label">${esc(sec.label)}</span>` : '',
      sec.title ? `<span class="title">${esc(sec.title)}</span>` : '',
    ].join('')
    return `<h1>${parts}</h1>`
  }

  const page = (title: string, body: string, bodyClass = '') =>
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${tag}" xml:lang="${tag}">
<head>
<meta charset="UTF-8"/>
<title>${esc(title)}</title>
<link rel="stylesheet" type="text/css" href="${bodyClass === 'nav' ? '' : '../'}style.css"/>
</head>
<body${bodyClass && bodyClass !== 'nav' ? ` class="${bodyClass}"` : ''}>
${body}
</body>
</html>
`

  /** A section's notes under its text, unless the book prints all its notes at the end. */
  const ownNotes = (sec: Section) =>
    book.notes !== 'book' && sec.notes.length
      ? `\n<section class="notes" epub:type="endnotes" role="doc-endnotes" aria-label="${esc(bookString(lang, 'notes'))}">\n${notesList(
          sec,
          sec.notes.map((note) => ({ sec, note })),
        )}\n</section>`
      : ''

  const tocEntries = book.sections.filter((x) => x.toc)
  for (const sec of book.sections) {
    if (sec.kind === 'toc') continue
    const [type, role] = EPUB_TYPE[sec.kind] ?? [null, null]
    const attrs = `${type ? ` epub:type="${type}"` : ''}${role ? ` role="${role}"` : ''}${sec.label || sec.title ? ` aria-labelledby="h-${sec.id}"` : ''}`
    let body: string
    switch (sec.kind) {
      case 'title':
        body = `<section class="title-page"${attrs}>
<h1 class="title">${esc(book.meta.title)}</h1>
${book.meta.subtitle ? `<p class="center subtitle">${esc(book.meta.subtitle)}</p>` : ''}
${blocks(
  sec,
  sec.blocks.filter((b) => !(b.t === 'center' && (b.size === 'title' || b.size === 'subtitle'))),
)}
</section>`
        break
      case 'copyright':
      case 'dedication':
      case 'epigraph':
        body = `<section class="matter ${sec.kind}"${attrs}>\n${blocks(sec, sec.blocks)}${ownNotes(sec)}\n</section>`
        break
      case 'notes': {
        const all = book.sections.flatMap((x) => x.notes.map((note) => ({ sec: x, note })))
        body = `<section class="notes"${attrs}>\n<h1 id="h-${sec.id}">${esc(sec.title ?? '')}</h1>\n${notesList(sec, all)}\n</section>`
        break
      }
      default: {
        const h = heading(sec).replace(/^<h1/, `<h1 id="h-${sec.id}"`)
        body = `<section class="${sec.kind}"${attrs}>\n${headImage(sec)}${h}\n${blocks(sec, sec.blocks, sec.kind === 'chapter')}${ownNotes(sec)}\n</section>`
      }
    }
    files[`OEBPS/${fileOf.get(sec.id)!}`] = strToU8(
      page(sec.toc ?? sec.title ?? book.meta.title, body, ''),
    )
  }

  // Navigation document: the contents, and landmarks.
  const tocSec = book.sections.find((x) => x.kind === 'toc')
  const firstBody = book.sections.find((x) => x.role === 'body')
  const contents = bookString(lang, 'contents')
  const navBody = `<nav epub:type="toc" role="doc-toc" id="toc" aria-labelledby="toc-title">
<h1 id="toc-title">${esc(contents)}</h1>
<ol>
${tocEntries.map((x) => `<li><a href="${fileOf.get(x.id)!}">${esc(x.toc!)}</a></li>`).join('\n')}
</ol>
</nav>
<nav epub:type="landmarks" id="landmarks" hidden="">
<h2>Landmarks</h2>
<ol>
${tocSec ? `<li><a epub:type="toc" href="nav.xhtml#toc">${esc(contents)}</a></li>` : ''}
${firstBody ? `<li><a epub:type="bodymatter" href="${fileOf.get(firstBody.id)!}">${esc(firstBody.toc ?? book.meta.title)}</a></li>` : ''}
</ol>
</nav>`
  files['OEBPS/nav.xhtml'] = strToU8(page(contents, navBody, 'nav'))
  // The style's fonts go in the package, when their licence allows it (checked before export).
  const fonts = design ? (opts.fonts ?? new Map<string, FontFiles>()) : new Map<string, FontFiles>()
  const fontItems: string[] = []
  for (const [family, files_] of fonts)
    for (const [face, f] of Object.entries(files_))
      if (f) {
        const name = fontFileName(family, face as keyof FontFiles, f.format)
        files[`OEBPS/fonts/${name}`] = [f.data, { level: 0 }]
        fontItems.push(
          `<item id="font-${fontItems.length + 1}" href="fonts/${name}" media-type="${f.format === 'otf' ? 'font/otf' : 'font/ttf'}"/>`,
        )
      }
  const styleCss = [
    CSS,
    ...(design
      ? [
          designCss(
            design,
            fonts,
            (family, face, format) => `fonts/${fontFileName(family, face, format)}`,
            ja,
          ),
        ]
      : []),
    ...(hasScreens(book) ? [screenCss(book.screens === 'plain')] : []),
    ...(book.screens !== 'plain' && hasTexts(book) ? [TEXTS_CSS] : []),
    ...(ja ? [japaneseCss(!!book.vertical, true, !design)] : []),
    // Letters of Devanagari hang from one line, which spacing would cut.
    ...(langOf(book.meta.language) === 'hi'
      ? ['h1 .label, .texts .sender { letter-spacing: 0; }']
      : []),
  ].join('\n')
  files['OEBPS/style.css'] = strToU8(`${styleCss}\n`)

  // NCX, for readers that predate EPUB 3.
  files['OEBPS/toc.ncx'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${tag}">
<head><meta name="dtb:uid" content="${esc(uid)}"/></head>
<docTitle><text>${esc(book.meta.title)}</text></docTitle>
<navMap>
${tocEntries.map((x, i) => `<navPoint id="np${i + 1}" playOrder="${i + 1}"><navLabel><text>${esc(x.toc!)}</text></navLabel><content src="${fileOf.get(x.id)!}"/></navPoint>`).join('\n')}
</navMap>
</ncx>
`)

  // Cover.
  let coverItems = ''
  if (opts.cover) {
    const ext = opts.cover.type === 'image/png' ? 'png' : 'jpg'
    files[`OEBPS/images/cover.${ext}`] = [opts.cover.data, { level: 0 }]
    coverItems = `<item id="cover-image" href="images/cover.${ext}" media-type="${opts.cover.type}" properties="cover-image"/>`
  }
  // Images in the text, those the book shows.
  const shown = [...images.values()].filter((img) => used.has(img.name))
  for (const img of shown) files[`OEBPS/images/${img.name}`] = [img.data, { level: 0 }]
  const imageItems = shown
    .map(
      (img, i) => `<item id="image-${i + 1}" href="images/${img.name}" media-type="${img.type}"/>`,
    )
    .join('\n')
  const allAlt = alts.every((a) => a.trim())

  const items = book.sections
    .filter((x) => x.kind !== 'toc')
    .map(
      (x) => `<item id="${x.id}" href="${fileOf.get(x.id)!}" media-type="application/xhtml+xml"/>`,
    )
    .join('\n')
  const spine = book.sections
    .map((x) => `<itemref idref="${x.kind === 'toc' ? 'nav' : x.id}"/>`)
    .join('\n')
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${tag}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${esc(uid)}</dc:identifier>
<dc:title id="title">${esc(book.meta.title)}</dc:title>
${book.meta.subtitle ? `<dc:title id="subtitle">${esc(book.meta.subtitle)}</dc:title>\n<meta refines="#subtitle" property="title-type">subtitle</meta>` : ''}
<meta refines="#title" property="title-type">main</meta>
${book.meta.author ? `<dc:creator id="author">${esc(book.meta.author)}</dc:creator>\n<meta refines="#author" property="role" scheme="marc:relators">aut</meta>\n<meta refines="#author" property="file-as">${esc(book.meta.authorSort || book.meta.author)}</meta>` : ''}
<dc:language>${tag}</dc:language>
${book.meta.publisher ? `<dc:publisher>${esc(book.meta.publisher)}</dc:publisher>` : ''}
<dc:date>${esc(book.meta.year)}</dc:date>
<dc:rights>${esc(book.meta.copyright ? bookString(lang, 'copyright', { year: book.meta.year, author: book.meta.copyright }) : book.meta.year)}</dc:rights>
${book.meta.description ? `<dc:description>${esc(book.meta.description)}</dc:description>` : ''}
${(book.meta.keywords ?? []).map((k) => `<dc:subject>${esc(k)}</dc:subject>`).join('\n')}
${book.meta.series ? `<meta property="belongs-to-collection" id="series">${esc(book.meta.series.name)}</meta>\n<meta refines="#series" property="collection-type">series</meta>${book.meta.series.number ? `\n<meta refines="#series" property="group-position">${book.meta.series.number}</meta>` : ''}` : ''}
<meta property="dcterms:modified">${book.meta.modified}</meta>
<meta property="schema:accessMode">textual</meta>
${shown.length ? '<meta property="schema:accessMode">visual</meta>' : ''}
<meta property="schema:accessModeSufficient">textual</meta>
${shown.length && !allAlt ? '<meta property="schema:accessModeSufficient">textual,visual</meta>' : ''}
<meta property="schema:accessibilityFeature">structuralNavigation</meta>
${shown.length && allAlt ? '<meta property="schema:accessibilityFeature">alternativeText</meta>' : ''}
<meta property="schema:accessibilityFeature">tableOfContents</meta>
<meta property="schema:accessibilityFeature">readingOrder</meta>
<meta property="schema:accessibilityFeature">displayTransformability</meta>
<meta property="schema:accessibilityHazard">none</meta>
<meta property="schema:accessibilitySummary">${esc(accessSummary(langOf(lang), shown.length > 0, allAlt, !!book.meta.easyRead))}</meta>
${book.meta.typicalAgeRange ? `<meta property="schema:typicalAgeRange">${esc(book.meta.typicalAgeRange)}</meta>` : ''}
${allAlt ? `<meta property="dcterms:conformsTo">EPUB Accessibility 1.1 - WCAG 2.1 Level AA</meta>\n<meta property="a11y:certifiedBy">${esc(book.meta.publisher || book.meta.author || 'Shiro')}</meta>` : ''}
${opts.cover ? '<meta name="cover" content="cover-image"/>' : ''}
${book.vertical ? '<meta name="primary-writing-mode" content="vertical-rl"/>' : ''}
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
${coverItems}
${imageItems}
${fontItems.join('\n')}
${items}
</manifest>
<spine toc="ncx"${book.vertical ? ' page-progression-direction="rtl"' : ''}>
${spine}
${tocSec ? '' : '<itemref idref="nav" linear="no"/>'}
</spine>
</package>
`
  files['OEBPS/content.opf'] = strToU8(opf.replace(/\n{2,}/g, '\n'))
  files['META-INF/container.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`)
  // The mimetype comes first and is stored, uncompressed.
  return zipSync(
    { mimetype: [strToU8('application/epub+zip'), { level: 0 }], ...files },
    { level: 9, mtime: new Date(book.meta.modified) },
  )
}

/** The link back from a note to where it is called. */
const BACK = {
  en: 'Back',
  fr: 'Retour',
  de: 'Zurück',
  es: 'Volver',
  hi: 'वापस',
  ja: '戻る',
} as const

function accessSummary(
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  images: boolean,
  allAlt: boolean,
  easyRead: boolean,
): string {
  if (lang === 'de') {
    const base = !images
      ? 'Nur Text, mit ausgezeichneten Überschriften, Inhaltsverzeichnis und Lesereihenfolge.'
      : `Text und Bilder, mit ausgezeichneten Überschriften, Inhaltsverzeichnis und Lesereihenfolge. ${allAlt ? 'Jedes Bild hat einen Alternativtext.' : 'Einige Bilder haben keinen Alternativtext.'}`
    return easyRead ? `${base} Der Text folgt den Regeln der Leichten Sprache.` : base
  }
  if (lang === 'es') {
    const base = !images
      ? 'Solo texto, con títulos, índice y orden de lectura etiquetados.'
      : `Texto e imágenes, con títulos, índice y orden de lectura etiquetados. ${allAlt ? 'Cada imagen tiene texto alternativo.' : 'Algunas imágenes no tienen texto alternativo.'}`
    return easyRead ? `${base} El texto sigue las pautas de Lectura Fácil.` : base
  }
  if (lang === 'hi') {
    const base = !images
      ? 'केवल पाठ, जिसमें शीर्षक, विषय-सूची और पढ़ने का क्रम चिह्नित हैं।'
      : `पाठ और चित्र, जिनमें शीर्षक, विषय-सूची और पढ़ने का क्रम चिह्नित हैं। ${allAlt ? 'हर चित्र का वैकल्पिक पाठ है।' : 'कुछ चित्रों का वैकल्पिक पाठ नहीं है।'}`
    return easyRead ? `${base} पाठ आसान पठन (Easy Read) के नियमों का पालन करता है।` : base
  }
  if (lang === 'ja') {
    // No space between Japanese sentences.
    const base = !images
      ? 'テキストのみ。見出し、目次、読む順序がマークアップされています。'
      : `テキストと画像。見出し、目次、読む順序がマークアップされています。${allAlt ? 'すべての画像に代替テキストがあります。' : '代替テキストのない画像があります。'}`
    return easyRead ? `${base}本文はLLブック（やさしく読める本）の指針に沿っています。` : base
  }
  if (lang === 'fr') {
    const base = !images
      ? 'Texte seul, avec titres, table des matières et ordre de lecture balisés.'
      : `Texte et images, avec titres, table des matières et ordre de lecture balisés. ${allAlt ? 'Chaque image a un texte de remplacement.' : 'Certaines images n’ont pas de texte de remplacement.'}`
    return easyRead
      ? `${base} Le texte suit les règles du FALC (facile à lire et à comprendre).`
      : base
  }
  const base = !images
    ? 'Text only, with marked-up headings, table of contents and reading order.'
    : `Text and images, with marked-up headings, table of contents and reading order. ${allAlt ? 'Every image has alternative text.' : 'Some images have no alternative text.'}`
  return easyRead ? `${base} The text follows the Easy Read rules.` : base
}

/** A relative link from one file in OEBPS to another. */
function rel(from: string, to: string): string {
  const a = from.split('/').slice(0, -1)
  const b = to.split('/')
  while (a.length && b.length > 1 && a[0] === b[0]) {
    a.shift()
    b.shift()
  }
  return `${'../'.repeat(a.length)}${b.join('/')}`
}
