// Moments: named breaks inside a scene, for the writer only. A scene in three movements stays one
// file; each moment names where the next movement starts, shows in the outline under the open
// scene, and can be moved there with the text that follows it. In the file a moment is a line of
// its own holding a private note, `%%moment: Name%%`, so word counts, Compile, every export,
// read-aloud and Shiro's analysis skip it as they skip every private note: it is never in the book.

/** A line that is only a moment: `%%moment: Name%%`. The name may be empty. */
export const MOMENT_LINE = /^[ \t]*%%moment:[ \t]*([^\n]*?)[ \t]*%%[ \t]*$/

/** A moment's line for a name: no line breaks, and no `%%` that would end the note early. */
export function momentLine(name: string): string {
  const clean = name.replace(/\s+/g, ' ').replace(/%%/g, '%').trim()
  return clean ? `%%moment: ${clean}%%` : '%%moment:%%'
}

/** The moment a line names, or null when the line is not a moment. */
export function momentName(line: string): string | null {
  const m = MOMENT_LINE.exec(line)
  return m ? m[1]! : null
}
