import type { CoverTypeface } from '@shiro/ai'
import { libraryFontUrl } from '../../compile/library-fonts'

/**
 * The type on a cover Shiro made (docs/ai, "Make a cover"; docs/start-with-ai, "The cover"): the
 * art never carries letters, and Shiro sets the title, the subtitle and the author's name over it.
 * One layout, measured here on a canvas at the cover's own size, is what the screen shows in HTML
 * and CSS (`CoverArt.vue`) and what is drawn into the file, so the cover kept is the one seen. The
 * file is an ebook front cover at KDP's ideal size, 1600 × 2560.
 */
export const COVER_W = 1600
export const COVER_H = 2560

export type CoverFace = CoverTypeface

export interface CoverText {
  title: string
  subtitle?: string
  author?: string
  face: CoverFace
}

/** A typeface as a cover sets it: its family, the weights used, capitals and tracking. */
interface Typeface {
  family: string
  /** In the bundled font library (loaded on first use), not one of the app's own fonts. */
  library?: boolean
  /** The title's weight: the library's bold face is registered as 700. */
  weight: number
  /** The subtitle's and the author's weight. */
  small: number
  upper: boolean
  /** Letter spacing of the title, in em. */
  track: number
  /** The title's largest size, in pixels of the 1600-wide cover. */
  size: number
}

export const TYPEFACES: Record<CoverFace, Typeface> = {
  serif: { family: 'EB Garamond', weight: 500, small: 400, upper: false, track: 0, size: 240 },
  sans: { family: 'Figtree', weight: 600, small: 500, upper: true, track: 0.06, size: 200 },
  playfair: {
    family: 'Playfair Display',
    library: true,
    weight: 700,
    small: 400,
    upper: false,
    track: 0,
    size: 230,
  },
  cormorant: {
    family: 'Cormorant Garamond',
    library: true,
    weight: 700,
    small: 400,
    upper: false,
    track: 0,
    size: 260,
  },
  cinzel: {
    family: 'Cinzel',
    library: true,
    weight: 700,
    small: 400,
    upper: true,
    track: 0.05,
    size: 190,
  },
  fell: {
    family: 'IM FELL English',
    library: true,
    weight: 400,
    small: 400,
    upper: false,
    track: 0,
    size: 240,
  },
  josefin: {
    family: 'Josefin Sans',
    library: true,
    weight: 700,
    small: 400,
    upper: true,
    track: 0.1,
    size: 180,
  },
  oswald: {
    family: 'Oswald',
    library: true,
    weight: 700,
    small: 400,
    upper: true,
    track: 0.03,
    size: 240,
  },
  montserrat: {
    family: 'Montserrat',
    library: true,
    weight: 700,
    small: 400,
    upper: false,
    track: 0,
    size: 200,
  },
}

/** The CSS family a typeface is set in: a library font under a name of its own. */
export function coverFamily(face: CoverFace): string {
  const f = TYPEFACES[face] ?? TYPEFACES.serif
  const generic = /sans|oswald|montserrat|josefin|figtree/i.test(f.family) ? 'sans-serif' : 'serif'
  return `"${f.library ? `Shiro Cover ${f.family}` : f.family}", ${generic}`
}

const loading = new Map<CoverFace, Promise<void>>()
/** Makes a typeface ready to draw and show: a library family is fetched once, then kept. */
export function loadTypeface(face: CoverFace): Promise<void> {
  let p = loading.get(face)
  if (p) return p
  const f = TYPEFACES[face] ?? TYPEFACES.serif
  p = (async () => {
    if (typeof document === 'undefined' || !document.fonts) return
    if (f.library && typeof FontFace !== 'undefined') {
      const name = `Shiro Cover ${f.family}`
      const faces: [string, string | undefined][] = [
        ['400', libraryFontUrl(f.family, 'regular')],
        ['700', libraryFontUrl(f.family, 'bold')],
      ]
      await Promise.all(
        faces.map(async ([weight, url]) => {
          if (!url) return
          const ff = new FontFace(name, `url(${url})`, { weight })
          document.fonts.add(await ff.load())
        }),
      )
    }
    const family = coverFamily(face)
    await Promise.all([
      document.fonts.load(`${f.weight} 100px ${family}`),
      document.fonts.load(`${f.small} 40px ${family}`),
    ])
  })().catch(() => undefined)
  loading.set(face, p)
  return p
}

/** Where everything goes, in pixels of the 1600 × 2560 cover. Each block is a stack of lines. */
export interface CoverLayout {
  family: string
  margin: number
  title: CoverBlock
  subtitle?: CoverBlock
  author?: CoverBlock
}
export interface CoverBlock {
  lines: string[]
  /** The top of the first line's box. */
  top: number
  size: number
  /** Each line's box: the line height. */
  line: number
  weight: number
  /** Letter spacing in pixels. */
  track: number
}

const MARGIN = 130

/** How wide a line is at a font, with `track` pixels after each character, as CSS spaces them. */
export type Measure = (text: string, track: number) => number

/** Whether the canvas spaces letters itself (older WebKit does not). */
const canSpace = (c: object): boolean => 'letterSpacing' in c

/**
 * A measure on a canvas. The spacing is added by hand, never with the canvas's `letterSpacing`,
 * which some engines lack (older WebKit): the width is the same either way.
 */
const measureOn =
  (c: CanvasRenderingContext2D): Measure =>
  (text, track) =>
    c.measureText(text).width + track * [...text].length

/** The characters of `word` in lines no wider than `width`: a word too long, or one with no spaces. */
function breakWord(word: string, width: number, track: number, m: Measure): string[] {
  const out: string[] = []
  let line = ''
  for (const ch of word) {
    if (line && m(line + ch, track) > width) {
      out.push(line)
      line = ch
    } else line += ch
  }
  if (line) out.push(line)
  return out
}

/**
 * Lines of `text` no wider than `width`, breaking between words, and inside a word that fits no
 * line (a long word, or a Japanese or Chinese title, which has no spaces).
 */
export function wrapText(text: string, width: number, track: number, m: Measure): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (m(next, track) <= width) {
      line = next
      continue
    }
    if (line) lines.push(line)
    if (m(word, track) <= width) line = word
    else {
      const parts = breakWord(word, width, track, m)
      line = parts.pop() ?? ''
      lines.push(...parts)
    }
  }
  if (line) lines.push(line)
  return lines
}

/** The title's smallest size: past it, the title is cut to three lines. */
const TITLE_MIN = 64

/**
 * The title as large as fits in three lines: the size and the lines. A title that fits at no size
 * keeps three lines at the smallest, the last ending in an ellipsis.
 */
export function fitTitle(
  title: string,
  o: { size: number; track: number; width: number },
  measureAt: (size: number) => Measure,
): { size: number; lines: string[] } {
  let size = o.size
  for (; ; size -= 8) {
    const m = measureAt(size)
    const track = Math.round(size * o.track)
    const lines = wrapText(title, o.width, track, m)
    if (lines.length <= 3 || size - 8 < TITLE_MIN) {
      if (lines.length <= 3) return { size, lines }
      const kept = lines.slice(0, 3)
      let last = `${kept[2]!.trimEnd()}…`
      while ([...last].length > 1 && m(last, track) > o.width)
        last = `${[...last].slice(0, -2).join('').trimEnd()}…`
      kept[2] = last
      return { size, lines: kept }
    }
  }
}

/** The pen name on one line: smaller until it fits, never under a third of its size. */
export function fitLine(
  text: string,
  o: { size: number; track: number; width: number },
  measureAt: (size: number) => Measure,
): number {
  let size = o.size
  const floor = Math.ceil(o.size / 3)
  while (size > floor && measureAt(size)(text, Math.round(size * o.track)) > o.width) size -= 2
  return size
}

let measurer: CanvasRenderingContext2D | null = null
function measure(): CanvasRenderingContext2D {
  if (!measurer) {
    const c = document.createElement('canvas')
    c.width = COVER_W
    c.height = 10
    measurer = c.getContext('2d')!
  }
  return measurer
}
const fontOf = (weight: number, size: number, family: string) =>
  `${weight} ${Math.round(size)}px ${family}`

/**
 * The faces of a typeface for these words: a font split by script (a Japanese title, Greek) loads
 * the parts its characters need, so the first measure is the right one.
 */
async function loadText(face: CoverFace, text: CoverText) {
  if (typeof document === 'undefined' || !document.fonts) return
  const f = TYPEFACES[face] ?? TYPEFACES.serif
  const family = coverFamily(face)
  const small = [text.subtitle, text.author].filter(Boolean).join(' ')
  await Promise.all([
    text.title.trim() && document.fonts.load(`${f.weight} 100px ${family}`, text.title),
    small.trim() && document.fonts.load(`${f.small} 40px ${family}`, small),
  ]).catch(() => undefined)
}

/**
 * The cover's type, laid out: the title as large as fits in three lines at the top, the subtitle
 * under it, the author's name in spaced capitals at the foot, smaller when it is long.
 */
export async function layoutCover(text: CoverText): Promise<CoverLayout> {
  const f = TYPEFACES[text.face] ?? TYPEFACES.serif
  await loadTypeface(text.face)
  await loadText(text.face, text)
  const family = coverFamily(text.face)
  const c = measure()
  if (canSpace(c)) c.letterSpacing = '0px'
  const at = (weight: number) => (size: number) => {
    c.font = fontOf(weight, size, family)
    return measureOn(c)
  }
  const width = COVER_W - MARGIN * 2
  const title = f.upper ? text.title.toUpperCase() : text.title
  const { size, lines } = fitTitle(title, { size: f.size, track: f.track, width }, at(f.weight))
  const top = 200
  const out: CoverLayout = {
    family,
    margin: MARGIN,
    title: {
      lines,
      top,
      size,
      line: Math.round(size * 1.08),
      weight: f.weight,
      track: Math.round(size * f.track),
    },
  }
  const y = top + out.title.line * lines.length
  const sub = text.subtitle?.trim()
  if (sub) {
    const s = 64
    const sl = wrapText(sub, width, 0, at(f.small)(s)).slice(0, 2)
    out.subtitle = {
      lines: sl,
      top: y + 24,
      size: s,
      line: Math.round(s * 1.3),
      weight: f.small,
      track: 0,
    }
  }
  const author = text.author?.trim().toUpperCase()
  if (author) {
    const full = f.upper ? 72 : 80
    const s = fitLine(author, { size: full, track: 0.14, width }, at(f.small))
    // The band stays where a name of full size puts it; a smaller one sits in its middle.
    const band = Math.round(full * 1.3)
    const line = Math.round(s * 1.3)
    out.author = {
      lines: [author],
      top: COVER_H - 170 - band + Math.round((band - line) / 2),
      size: s,
      line,
      weight: f.small,
      track: Math.round(s * 0.14),
    }
  }
  return out
}

/** Whether the bands under the type are light: the title's at the top, the author's at the foot. */
export interface CoverTone {
  top: boolean
  foot: boolean
}

/** How light a band of the picture is, 0 to 1, from a few hundred samples. */
function lightness(c: CanvasRenderingContext2D, w: number, y: number, h: number): number {
  const { data } = c.getImageData(0, Math.round(y), w, Math.max(1, Math.round(h)))
  let sum = 0
  let n = 0
  for (let i = 0; i < data.length; i += 4 * 37) {
    sum += (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255
    n++
  }
  return n ? sum / n : 0.5
}

/** Draws `img` filling the cover, cropped from the centre. */
function drawArt(
  c: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  w = COVER_W,
  h = COVER_H,
) {
  const scale = Math.max(w / img.width, h / img.height)
  c.drawImage(
    img,
    (w - img.width * scale) / 2,
    (h - img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  )
}

/** The art's tone where the type goes, read from a small copy of it. */
export async function coverTone(art: Blob): Promise<CoverTone> {
  const img = await createImageBitmap(art)
  const w = 80
  const h = 128
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  drawArt(c, img, w, h)
  img.close()
  return {
    top: lightness(c, w, 0, h * 0.35) > 0.55,
    foot: lightness(c, w, h * 0.82, h * 0.18) > 0.55,
  }
}

/** The ink on a light band, and on a dark one. */
export const coverInk = (light: boolean) => (light ? '#141414' : '#fbfaf7')
/** The shade behind the type, so it reads on any picture: light behind dark type, dark behind light. */
export const coverVeil = (light: boolean) => (light ? '255,255,255' : '0,0,0')

function veil(
  c: CanvasRenderingContext2D,
  y0: number,
  y1: number,
  light: boolean,
  fromTop: boolean,
) {
  const g = c.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(fromTop ? 0 : 1, `rgba(${coverVeil(light)},0.42)`)
  g.addColorStop(fromTop ? 1 : 0, `rgba(${coverVeil(light)},0)`)
  c.fillStyle = g
  c.fillRect(0, y0, COVER_W, y1 - y0)
}

/**
 * A block's lines, centred, spaced as the screen spaces them: by the canvas where it can, else
 * character by character (older WebKit has no `letterSpacing` on a canvas).
 */
function drawBlock(c: CanvasRenderingContext2D, b: CoverBlock, family: string, ink: string) {
  c.font = fontOf(b.weight, b.size, family)
  c.fillStyle = ink
  const y = (i: number) => b.top + b.line * (i + 0.5)
  const native = canSpace(c)
  if (!b.track || native) {
    if (native) c.letterSpacing = `${b.track}px`
    b.lines.forEach((l, i) => c.fillText(l, COVER_W / 2, y(i)))
    if (native) c.letterSpacing = '0px'
    return
  }
  c.textAlign = 'left'
  const m = measureOn(c)
  b.lines.forEach((l, i) => {
    let x = (COVER_W - m(l, b.track)) / 2
    for (const ch of l) {
      c.fillText(ch, x, y(i))
      x += c.measureText(ch).width + b.track
    }
  })
  c.textAlign = 'center'
}

/** The cover as a file: the art, the shade behind the type, and the type, as `layoutCover` sets it. */
export async function setCoverType(
  art: Blob,
  text: CoverText,
  canvas: HTMLCanvasElement = document.createElement('canvas'),
): Promise<HTMLCanvasElement> {
  const [layout, tone] = await Promise.all([layoutCover(text), coverTone(art)])
  const img = await createImageBitmap(art)
  canvas.width = COVER_W
  canvas.height = COVER_H
  const c = canvas.getContext('2d')!
  drawArt(c, img)
  img.close()
  veil(c, 0, COVER_H * 0.45, tone.top, true)
  veil(c, COVER_H * 0.78, COVER_H, tone.foot, false)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.shadowBlur = 18
  c.shadowColor = tone.top ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)'
  drawBlock(c, layout.title, layout.family, coverInk(tone.top))
  if (layout.subtitle) drawBlock(c, layout.subtitle, layout.family, coverInk(tone.top))
  if (layout.author) {
    c.shadowColor = tone.foot ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)'
    drawBlock(c, layout.author, layout.family, coverInk(tone.foot))
  }
  return canvas
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, no) =>
    canvas.toBlob((b) => (b ? ok(b) : no(new Error('The cover could not be drawn.'))), 'image/png'),
  )
}
