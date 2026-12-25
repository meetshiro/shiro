// Documents kept in the World or Research: Word, OpenDocument, RTF, Markdown and plain text files.
// Shiro reads their text (documentText, in import/documents.ts) to show them and to fill an
// entry's notes from one. Any other file is kept as it is.

/** Files whose text becomes an entry's notes as it is. */
export const NOTE_EXTENSIONS = ['md', 'markdown', 'txt', 'text']
/** Files read as their own text. */
export const TEXT_EXTENSIONS = [
  ...NOTE_EXTENSIONS,
  'csv',
  'tsv',
  'json',
  'html',
  'htm',
  'xml',
  'yaml',
  'yml',
]
/** Word processor files Shiro turns into Markdown. */
export const WORD_EXTENSIONS = ['docx', 'odt', 'rtf']

/** A file's extension in lower case, '' when it has none. */
export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 || dot < name.lastIndexOf('/') ? '' : name.slice(dot + 1).toLowerCase()
}

/** Whether Shiro can read the text of a file of this name. */
export function isDocument(name: string): boolean {
  const ext = fileExtension(name)
  return TEXT_EXTENSIONS.includes(ext) || WORD_EXTENSIONS.includes(ext)
}

/** Whether a file is a word processor document (Word, OpenDocument, RTF). */
export function isWordDocument(name: string): boolean {
  return WORD_EXTENSIONS.includes(fileExtension(name))
}

/** Whether a file's text becomes notes as it is (Markdown or plain text). */
export function isNoteFile(name: string): boolean {
  return NOTE_EXTENSIONS.includes(fileExtension(name))
}
