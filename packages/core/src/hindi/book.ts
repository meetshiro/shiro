// What a compiled Hindi book needs that a Latin one does not: Devanagari faces in place of the
// styles' Latin ones, and letters that hang from one unbroken line.
import { libraryFont } from '../compile/fonts'
import type { Design, ElementStyle } from '../compile/styles'

/** The face Hindi is set in when nothing else is chosen: drawn for literature, with an italic. */
export const HINDI_BODY = 'Tiro Devanagari Hindi'
/** Bold for the faces that have none. */
export const HINDI_BOLD = 'Noto Serif Devanagari'

/** The Devanagari face nearest in character to each Latin one of the shipped styles. */
const NEAREST: Record<string, string> = {
  Lora: 'Martel',
  Merriweather: 'Martel',
  'Source Serif 4': 'Noto Serif Devanagari',
  Literata: 'Noto Serif Devanagari',
  Alegreya: 'Eczar',
  Cinzel: 'Eczar',
  'Playfair Display': 'Rozha One',
  'IM FELL English': 'Yatra One',
}

/** The face a Hindi book uses for a style's: the writer's own font stays theirs. */
export function hindiFace(family: string): string {
  const f = libraryFont(family)
  if (!f || f.script === 'hi') return family
  return NEAREST[f.family] ?? (f.category === 'sans' ? 'Mukta' : HINDI_BODY)
}

/**
 * A style for a Hindi book. Space between letters would cut the line they hang from, and Devanagari
 * has no capitals, so both go.
 */
export function hindiDesign(d: Design): Design {
  const element = ({ tracking: _tracking, case: _case, ...e }: ElementStyle): ElementStyle =>
    e.font && e.font !== 'heading' && e.font !== 'body' ? { ...e, font: hindiFace(e.font) } : e
  return {
    ...d,
    fonts: { heading: hindiFace(d.fonts.heading), body: hindiFace(d.fonts.body) },
    elements: Object.fromEntries(
      Object.entries(d.elements).map(([id, e]) => [id, element(e)]),
    ) as Design['elements'],
    families: [...new Set(d.families.map(hindiFace))],
  }
}
