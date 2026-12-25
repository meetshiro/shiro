import { JAPANESE_FONTS } from '@shiro/core'
import type { FocusFont } from '../focus/collection'
import { STANDARD_FONTS, fontCss, fontPreviewCss } from '../focus/fonts'
import type { EditorFont } from '../stores/ui'
import { ownFamily } from './own'

// The manuscript's fonts: the standard set Focus offers, grouped as a writer looks for them, and
// the writer's own. Each is shown in itself wherever it is picked.

export type FontGroup = 'serif' | 'sans' | 'mono' | 'easier'
export const FONT_GROUPS: { group: FontGroup; fonts: FocusFont[] }[] = [
  {
    group: 'serif',
    fonts: ['literata', 'serif', 'lora', 'baskerville', 'crimson', 'source-serif', 'cormorant'],
  },
  { group: 'sans', fonts: ['sans', 'source-sans', 'lato'] },
  { group: 'mono', fonts: ['mono'] },
  { group: 'easier', fonts: ['hyperlegible', 'dyslexic'] },
]

const ownId = (f: EditorFont) => (f.startsWith('own:') ? f.slice(4) : null)

/** The CSS font-family for the manuscript; a standard font is fetched the first time it is set. */
export function editorFontCss(f: EditorFont): string {
  const own = ownId(f)
  if (own) return `"${ownFamily(own)}", var(--font-serif)`
  return fontCss(f as FocusFont)
}

/**
 * The font Japanese text is set in: the device's own Mincho for a serif face, its Gothic for the
 * others, or a font of the writer's. The face chosen for other languages comes last.
 */
export function japaneseFontCss(f: EditorFont): string {
  const own = ownId(f)
  const serif = own || FONT_GROUPS[0]!.fonts.includes(f as FocusFont)
  const stack = serif ? JAPANESE_FONTS.mincho : JAPANESE_FONTS.gothic
  return `${own ? `"${ownFamily(own)}", ` : ''}${stack}, ${editorFontCss(own ? 'serif' : f)}`
}

/**
 * The font Hindi is set in: the chosen face for Latin words, and for Devanagari a device's own face
 * of the same kind, on whichever system the book is written.
 */
export function hindiFontCss(f: EditorFont): string {
  const own = ownId(f)
  const serif = own || FONT_GROUPS[0]!.fonts.includes(f as FocusFont)
  const stack = serif
    ? '"Tiro Devanagari Hindi", "Noto Serif Devanagari", "Kohinoor Devanagari", Kokila, "Nirmala UI"'
    : '"Noto Sans Devanagari", "Kohinoor Devanagari", "Nirmala UI", Mangal'
  const [first, ...rest] = editorFontCss(f).split(',')
  return `${first}, ${stack}${rest.length ? `,${rest.join(',')}` : ''}`
}

/** For a font's name in a list: only its plain face is fetched. */
export function editorFontPreview(f: EditorFont): string {
  const own = ownId(f)
  if (own) return `"${ownFamily(own)}", var(--font-serif)`
  return fontPreviewCss(f as FocusFont)
}

/** The font's own name; a font of the writer's not on this device has none. */
export function editorFontLabel(f: EditorFont, ownName: (id: string) => string | null): string {
  const own = ownId(f)
  if (own) return ownName(own) ?? STANDARD_FONTS.serif.label
  return STANDARD_FONTS[f as FocusFont].label
}
