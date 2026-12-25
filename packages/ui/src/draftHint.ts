import { countWords, documentText, fileExtension, type ImportSource } from '@shiro/core'

/** A file read as a draft (docs/start-with-ai, "Spark"): this many words at least… */
export const DRAFT_WORDS = 10_000
/** …and this many headings that read as chapters. */
export const DRAFT_HEADINGS = 3

/** The files a draft is likely written in: Word, Markdown and plain text. */
const DRAFT_KINDS = ['docx', 'md', 'markdown', 'txt', 'text']

/**
 * A line that heads a chapter: a Markdown heading (a Word file's headings come as those), or a
 * short line that says Chapter, Part, Prologue or Epilogue in one of the app's languages.
 */
const HEADING =
  /^(?:#{1,3}\s+\S.*|(?:chapter|chapitre|kapitel|cap[ií]tulo|part|partie|teil|parte|prologue|prolog|pr[oó]logo|[ée]pilogue|epilog|ep[ií]logo)\b.{0,60})$/i

/** Text that reads like chapters of prose: long, with chapter-like headings. */
export function readsLikeDraft(text: string): boolean {
  if (countWords(text) < DRAFT_WORDS) return false
  let headings = 0
  for (const line of text.split('\n'))
    if (HEADING.test(line.trim()) && ++headings >= DRAFT_HEADINGS) return true
  return false
}

/**
 * A file given to the idea that looks like a manuscript, which the import would make a book of
 * where Reading would only cut it to the model's window. Never throws: a file it cannot read is
 * not a draft.
 */
export async function looksLikeDraft(file: File): Promise<boolean> {
  if (!DRAFT_KINDS.includes(fileExtension(file.name))) return false
  try {
    const d = await documentText(file.name, new Uint8Array(await file.arrayBuffer()))
    return !!d && readsLikeDraft(d.text)
  } catch {
    return false
  }
}

/** The file as From a file or folder reads one just picked. */
export function draftSource(f: File): ImportSource {
  return { name: f.name, files: [f.name], read: async () => new Uint8Array(await f.arrayBuffer()) }
}
