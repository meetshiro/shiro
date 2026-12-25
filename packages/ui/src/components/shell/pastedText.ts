/**
 * A long text pasted into the chat's message box goes with the message as a text file, like any
 * other file the writer adds, so the box keeps the question and the conversation stays readable.
 * A sentence or a paragraph stays text.
 */

/** Past this many characters, or lines, a paste becomes a file. */
export const LONG_PASTE_CHARS = 2000
export const LONG_PASTE_LINES = 25

export function isLongPaste(text: string): boolean {
  if (!text.trim()) return false
  return text.length > LONG_PASTE_CHARS || text.split(/\r\n|\r|\n/).length > LONG_PASTE_LINES
}

/**
 * The file's name: the label, then the paste's first words, so two pastes are told apart on the
 * message and on the Uploads board. "Pasted text (The flats ran white).txt"
 */
export function pasteName(text: string, label: string): string {
  const first =
    text
      .split(/\r\n|\r|\n/)
      .find((l) => l.trim())
      ?.trim() ?? ''
  // Characters no file system takes, then spaces run together.
  const clean = first
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  let words = ''
  for (const w of clean.split(' ')) {
    const next = words ? `${words} ${w}` : w
    if (next.length > 32) break
    words = next
  }
  const cut = words.length < clean.length
  if (!words && clean) words = clean.slice(0, 32).trim()
  words = words.replace(/[.,;!?]+$/, '')
  if (words && cut) words = `${words}…`
  return words ? `${label} (${words}).txt` : `${label}.txt`
}
