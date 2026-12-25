import type { Collection, FocusFont, FontFileFace, NookFont } from './collection'
import { libraryFontUrl } from '../compile/library-fonts'

// The page's fonts in focus (docs/focus/README.md): a standard set every nook offers, all bundled
// with Shiro, and a nook's own font. A font is fetched the first time it is shown; until then the
// text keeps its fallback, so nothing jumps while it loads.

interface Standard {
  /** The name the writer sees, which is the family's own. */
  label: string
  /** A family from the export library, fetched on first use; else a family the app already has. */
  library?: string
  css: string
}

const lib = (family: string, fallback: string): Standard => ({
  label: family,
  library: family,
  css: `"${family}", ${fallback}`,
})

export const STANDARD_FONTS: Record<FocusFont, Standard> = {
  serif: { label: 'EB Garamond', css: 'var(--font-serif)' },
  literata: lib('Literata', 'var(--font-serif)'),
  lora: lib('Lora', 'var(--font-serif)'),
  baskerville: lib('Libre Baskerville', 'var(--font-serif)'),
  crimson: lib('Crimson Pro', 'var(--font-serif)'),
  'source-serif': lib('Source Serif 4', 'var(--font-serif)'),
  cormorant: lib('Cormorant Garamond', 'var(--font-serif)'),
  sans: { label: 'Figtree', css: 'var(--font-sans)' },
  'source-sans': lib('Source Sans 3', 'var(--font-sans)'),
  lato: lib('Lato', 'var(--font-sans)'),
  mono: { label: 'JetBrains Mono', css: 'var(--font-mono)' },
  hyperlegible: { label: 'Atkinson Hyperlegible', css: 'var(--font-hyperlegible)' },
  dyslexic: { label: 'OpenDyslexic', css: 'var(--font-dyslexic)' },
}

const FACES: Record<FontFileFace, FontFaceDescriptors> = {
  regular: { weight: '400', style: 'normal' },
  italic: { weight: '400', style: 'italic' },
  bold: { weight: '700', style: 'normal' },
  boldItalic: { weight: '700', style: 'italic' },
}

const loaded = new Map<string, Promise<void>>()

/** Adds a family's faces to the document once; a face that fails is left to the fallback. */
function load(key: string, family: string, urls: Partial<Record<FontFileFace, string>>) {
  const fonts = globalThis.document?.fonts
  if (!fonts || typeof FontFace === 'undefined' || loaded.has(key)) return
  loaded.set(
    key,
    Promise.all(
      (Object.entries(urls) as [FontFileFace, string][]).map(async ([face, url]) => {
        try {
          const f = await new FontFace(family, `url("${url}")`, FACES[face]).load()
          fonts.add(f)
        } catch {
          // A file that does not load: the text stays in the fallback.
        }
      }),
    ).then(() => undefined),
  )
}

/** The font's name for the writer. */
export function fontLabel(f: NookFont | FocusFont): string {
  if (typeof f === 'string') return STANDARD_FONTS[f].label
  return f.kind === 'standard' ? STANDARD_FONTS[f.id].label : f.name
}

/** The CSS font-family for a font, starting its files' download when it needs any. */
export function fontCss(f: NookFont | FocusFont, nookId = ''): string {
  const id = typeof f === 'string' ? f : f.kind === 'standard' ? f.id : null
  if (id) {
    const s = STANDARD_FONTS[id]
    if (s.library) {
      const urls: Partial<Record<FontFileFace, string>> = {}
      for (const face of Object.keys(FACES) as FontFileFace[]) {
        const u = libraryFontUrl(s.library, face)
        if (u) urls[face] = u
      }
      load(`lib:${s.library}`, s.library, urls)
    }
    return s.css
  }
  const own = f as Extract<NookFont, { kind: 'files' }>
  // The nook's own family is named after the nook, so two nooks' "Mono"s never meet.
  const family = `Nook ${nookId} ${own.name}`.trim()
  load(`nook:${nookId}:${own.name}:${own.files.regular}`, family, own.files)
  return `"${family}", var(--font-serif)`
}

/** A standard font's family for showing its name in itself: only its plain face is fetched. */
export function fontPreviewCss(id: FocusFont): string {
  const s = STANDARD_FONTS[id]
  if (s.library) {
    const u = libraryFontUrl(s.library, 'regular')
    if (u) load(`lib:${s.library}:regular`, s.library, { regular: u })
  }
  return s.css
}

/** What the page's font choice comes to: the nook's own when none is picked, else the editor's. */
export function chosenFont(
  choice: FocusFont | 'nook' | 'editor' | null,
  nook: Pick<Collection, 'id' | 'font'> | null,
): FocusFont | 'nook' | 'editor' {
  if (choice === 'nook') return nook?.font ? 'nook' : 'editor'
  return choice ?? (nook?.font ? 'nook' : 'editor')
}

/** The page's CSS font-family, or null for the editor's own. */
export function pageFontCss(
  choice: FocusFont | 'nook' | 'editor' | null,
  nook: Pick<Collection, 'id' | 'font'> | null,
): string | null {
  const c = chosenFont(choice, nook)
  if (c === 'editor') return null
  if (c === 'nook') return fontCss(nook!.font!, nook!.id)
  return fontCss(c)
}
