import type { Book } from '@shiro/core'
import { libraryFonts } from './library-fonts'
import { typstPages, typstPdf } from './print'

export { typstPages, typstPdf, libraryFonts }
export { libraryFontUrl } from './library-fonts'
export { bookFor, MIME, readCover, type CompileInput, type Compiled } from '@shiro/core'
export { csv, outlineCsv, vaultZip, worldCsv, worldJson } from '@shiro/core'

/**
 * A shorter book for the live preview: the front matter and the first chapters, so a change
 * re-renders within a second however long the book is.
 */
export function previewBook(book: Book, chapters = 3): Book {
  let body = 0
  const sections = book.sections.filter((x) => {
    if (x.role !== 'body') return x.role === 'front'
    return x.kind === 'part' ? body < chapters : body++ < chapters
  })
  return { ...book, sections }
}

/** Saves bytes as a download in the browser. */
export function download(name: string, data: Uint8Array, mime: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
