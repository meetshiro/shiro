/**
 * An export style for ebooks and web pages (docs/export-styles): the CSS for its fonts and elements,
 * and the markup of a chapter opening and a scene break. EPUB and HTML share it.
 */
import type { Section } from './ast'
import { JAPANESE_FONTS } from '../japanese/book'
import { libraryFont, type FontFace, type FontFiles } from './fonts'
import { ornamentSvgInline } from './ornaments'
import { hasSmallCaps, familyOf, type Design, type ElementId, type ElementStyle } from './styles'

const css = (s: string) => `"${s.replace(/["\\]/g, '')}"`

/** A family with fallbacks for readers that turn publisher fonts off. */
function stack(family: string) {
  const sans = /sans|josefin|raleway|montserrat|oswald|lato/i.test(family)
  return `${css(family)}, ${sans ? 'sans-serif' : 'serif'}`
}

/**
 * A style's fonts for a Japanese book. The library's have no kanji: words in two faces sit unevenly
 * and, in vertical lines, over each other, so a Japanese face takes their place. A font the writer
 * added stays first.
 */
function japaneseFonts(css: string): string {
  return css.replace(
    /font-family: ("[^"]+"), (serif|sans-serif)/g,
    (_all, family: string, kind: 'serif' | 'sans-serif') => {
      const faces = kind === 'serif' ? JAPANESE_FONTS.mincho : JAPANESE_FONTS.gothic
      const own = libraryFont(family.slice(1, -1)) ? '' : `${family}, `
      return `font-family: ${own}${faces}, ${kind}`
    },
  )
}

/** One line of body text, for spacing in lines. */
const LINE = 1.3

/** An element's settings as CSS declarations. */
export function elementCss(d: Design, e: ElementStyle, opts: { size?: boolean } = {}): string {
  const out: string[] = [`font-family: ${stack(familyOf(d, e))}`]
  if (opts.size !== false && e.size !== undefined) out.push(`font-size: ${e.size}em`)
  if (e.align) out.push(`text-align: ${e.align}`)
  out.push(`font-style: ${e.italic ? 'italic' : 'normal'}`)
  out.push(`font-weight: ${e.bold ? 'bold' : 'normal'}`)
  if (e.case === 'upper') out.push('text-transform: uppercase', 'font-variant: normal')
  else if (e.case === 'small-caps') out.push('text-transform: none', 'font-variant: small-caps')
  else if (e.case === 'normal') out.push('text-transform: none', 'font-variant: normal')
  if (e.tracking !== undefined) out.push(`letter-spacing: ${e.tracking}em`)
  if (e.above !== undefined) out.push(`margin-top: ${(e.above * LINE) / (e.size ?? 1)}em`)
  if (e.below !== undefined) out.push(`margin-bottom: ${(e.below * LINE) / (e.size ?? 1)}em`)
  return out.join('; ')
}

const FACE_CSS: Record<FontFace, string> = {
  regular: 'font-weight: normal; font-style: normal',
  italic: 'font-weight: normal; font-style: italic',
  bold: 'font-weight: bold; font-style: normal',
  boldItalic: 'font-weight: bold; font-style: italic',
}

/** The file name a family's face has in a package. */
export const fontFileName = (family: string, face: FontFace, format: 'ttf' | 'otf') =>
  `${family.replace(/[^A-Za-z0-9]+/g, '')}-${face}.${format}`

/**
 * The style as CSS. `url` says where each embedded font file is (in the EPUB, or as data in a page);
 * families with no files fall back to the reader's own.
 */
export function designCss(
  d: Design,
  fonts: Map<string, FontFiles>,
  url: (family: string, face: FontFace, format: 'ttf' | 'otf') => string,
  japanese = false,
): string {
  const faces: string[] = []
  for (const [family, files] of fonts)
    for (const [face, f] of Object.entries(files) as [FontFace, FontFiles[FontFace]][])
      if (f)
        faces.push(
          `@font-face { font-family: ${css(family)}; ${FACE_CSS[face]}; src: url(${url(family, face, f.format)}); }`,
        )
  const el = (id: ElementId, opts?: { size?: boolean }) => elementCss(d, d.elements[id], opts)
  const body = d.elements.body
  const label = d.elements.label
  const title = d.elements.title
  const opening = d.elements.opening
  const drop = (d.opening.drop * 18).toFixed(1)
  const sc = (e: ElementStyle) =>
    e.case === 'small-caps' && !hasSmallCaps(familyOf(d, e))
      ? // No true small capitals: capitals set smaller.
        'text-transform: uppercase; font-variant: normal; font-size: 0.8em; letter-spacing: 0.04em'
      : ''
  const out = [
    ...faces,
    `body { font-family: ${stack(d.fonts.body)}; text-align: ${body.align ?? 'justify'}; }`,
    body.size && body.size !== 1 ? `body { font-size: ${body.size}em; }` : '',
    `p { text-indent: ${body.indent ?? 1.2}em; }`,
    `.heading { font-size: 1em; margin: ${drop}em 0 0; text-align: center; }`,
    `.heading .label { display: block; ${el('label')}; ${sc(label)} }`,
    `.heading .title { display: block; ${el('title')}; ${sc(title)} }`,
    `.heading .numeral { font-variant-numeric: lining-nums; }`,
    `.heading .rule { display: block; width: 3em; height: 0; margin: 0 auto ${(label.below ?? 0.4) * LINE}em; border-top: 1px solid; }`,
    `.heading .label + .title { margin-top: 0; }`,
    `.heading .ornament { display: block; margin: 0 auto 0.8em; width: 2.6em; height: auto; }`,
    `.part .heading .title, .part .heading .label { ${el('part')}; }`,
    `.chapter-image.band { margin: 0 0 1em; width: 100%; }`,
    `.chapter-image.band img { width: 100%; }`,
    `.sc { ${elementCss(d, opening, { size: false })}; ${sc(opening)} }`,
    `.dropcap { font-family: ${stack(d.fonts.heading)}; }`,
    `.break { ${el('break')}; text-indent: 0; }`,
    `.break svg, .break img { height: 0.9em; width: auto; vertical-align: middle; }`,
    `blockquote { ${el('quote')}; }`,
    `.chapter h2, .chapter h3, .chapter h4 { ${el('subhead')}; }`,
  ]
    .filter(Boolean)
    .join('\n')
  return japanese ? japaneseFonts(out) : out
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The label an opening prints: the chapter's label, its figure, or nothing. */
export function openingLabel(sec: Section, d: Design | undefined): string {
  if (!d || sec.kind !== 'chapter') return sec.label ?? ''
  if (d.opening.labelText === 'none') return ''
  if (d.opening.labelText === 'number' && sec.n) {
    const roman = /^[IVXLCDM]+$/.test(sec.label ?? '')
    return roman ? sec.label! : String(sec.n)
  }
  return sec.label ?? ''
}

/** A chapter's or part's heading, its inside: ornament, number, rule and title. */
export function headingInner(sec: Section, d: Design | undefined): string {
  const label = openingLabel(sec, d)
  const ornament =
    d && sec.kind === 'chapter' && d.opening.ornament && d.ornament && !('src' in d.ornament)
      ? ornamentSvgInline(d.ornament, 'ornament')
      : ''
  const numeral = d?.opening.labelText === 'number' && label && /^\d+$/.test(label)
  return [
    ornament,
    label ? `<span class="label${numeral ? ' numeral' : ''}">${esc(label)}</span>` : '',
    d && sec.kind === 'chapter' && d.opening.rule && label && sec.title
      ? '<span class="rule" aria-hidden="true"></span>'
      : '',
    sec.title ? `<span class="title">${esc(sec.title)}</span>` : '',
  ].join('')
}

/** The line between scenes, with the style's ornament. `img` is the image's address. */
export function breakHtml(d: Design | undefined, text: string, img?: string): string {
  const o = d?.ornament
  if (o && !('src' in o)) return `<p class="break" role="separator">${ornamentSvgInline(o)}</p>`
  if (o && 'src' in o && img)
    return `<p class="break" role="separator"><img src="${img}" alt=""/></p>`
  return text.trim() ? `<p class="break" role="separator">${esc(text)}</p>` : ''
}
