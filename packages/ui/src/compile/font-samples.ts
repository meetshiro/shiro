// Samples of the export styles' fonts for the Design tab: each library family under its own name,
// loaded by the browser only when a sample shows it, and the writer's imported fonts from the book.
import { FONT_LIBRARY, type ProjectFont } from '@shiro/core'
import { libraryFontUrl } from './library-fonts'

const ID = 'shiro-font-samples'
const PREFIX = 'Shiro sample '

/** The CSS font-family that shows a family's sample. */
export const sampleFamily = (family: string, fallback = 'serif') =>
  `'${PREFIX}${family.replace(/'/g, '')}', ${fallback}`

function faces(family: string, url: string, weight: number, italic: boolean) {
  return `@font-face{font-family:'${PREFIX}${family.replace(/'/g, '')}';src:url(${url});font-weight:${weight};font-style:${italic ? 'italic' : 'normal'};font-display:swap}`
}

let own: string[] = []
let libraryCss = ''

/** Puts the library's faces in the page once, and the book's imported ones each time they change. */
export function useFontSamples(
  imported: ProjectFont[] = [],
  read?: (path: string) => Promise<Uint8Array>,
) {
  let el = document.getElementById(ID) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = ID
    libraryCss = FONT_LIBRARY.flatMap((f) => {
      const out: string[] = []
      const r = libraryFontUrl(f.family, 'regular')
      const i = libraryFontUrl(f.family, 'italic')
      const b = libraryFontUrl(f.family, 'bold')
      if (r) out.push(faces(f.family, r, 400, false))
      if (i) out.push(faces(f.family, i, 400, true))
      if (b) out.push(faces(f.family, b, 700, false))
      return out
    }).join('\n')
    el.textContent = libraryCss
    document.head.append(el)
  }
  if (!read) return
  const style = el
  void (async () => {
    for (const u of own) URL.revokeObjectURL(u)
    own = []
    const rules: string[] = []
    for (const f of imported) {
      try {
        const data = await read(f.path)
        const url = URL.createObjectURL(new Blob([data as BlobPart], { type: `font/${f.format}` }))
        own.push(url)
        rules.push(faces(f.family, url, f.weight, f.italic))
      } catch {
        // Unreadable: the sample falls back.
      }
    }
    style.textContent = `${libraryCss}\n${rules.join('\n')}`
  })()
}
