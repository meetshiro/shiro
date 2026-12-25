// The marks a long card's copy uses so the writer can scan it, as the website's home page does:
// words between ** and ** in bold ink, words between
// * and * in italics, and the phrase that matters most between == and ==, highlighted the way the
// app highlights a passage (bold inside it is drawn as the highlight alone). Marked.vue draws them;
// `plainMarks` drops them where the words go out as text.

export type MarkRun = { part: string; as: 'strong' | 'em' | 'mark' | null }

const MARKS = /(\*\*[^*]+\*\*|==[^=]+==|\*[^*\s][^*]*\*)/

/** A string cut into its plain, bold, italic and highlighted runs, in order. */
export const markRuns = (s: string): MarkRun[] =>
  s
    .split(MARKS)
    .filter(Boolean)
    .map((part) =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4
        ? { part: part.slice(2, -2), as: 'strong' }
        : part.startsWith('==') && part.endsWith('==') && part.length > 4
          ? { part: part.slice(2, -2).replace(/\*\*/g, ''), as: 'mark' }
          : part.startsWith('*') && part.endsWith('*') && part.length > 2
            ? { part: part.slice(1, -1), as: 'em' }
            : { part, as: null },
    )

/** The same string with its marks taken out. */
export const plainMarks = (s: string) =>
  markRuns(s)
    .map((r) => r.part)
    .join('')
