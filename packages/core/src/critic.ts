// CriticMarkup, the suggestions a text carries: {++added++}, {--removed--}, {~~old~>new~~},
// {==highlighted==} and {>>comments<<}.

/** The text as it was before the suggestions: every one rejected, every comment gone. */
export function rejectCriticMarkup(text: string): string {
  return text
    .replace(/\{\+\+[\s\S]*?\+\+\}/g, '')
    .replace(/\{--([\s\S]*?)--\}/g, '$1')
    .replace(/\{~~([\s\S]*?)~>[\s\S]*?~~\}/g, '$1')
    .replace(/\{==([\s\S]*?)==\}/g, '$1')
    .replace(/\{>>[\s\S]*?<<\}/g, '')
}

/**
 * Whether `after` differs from `before` only by suggestions: rejecting them all gives the same
 * text. This is what a writer who may suggest, not edit, is allowed to change in a scene.
 */
export function onlySuggestions(before: string, after: string): boolean {
  return rejectCriticMarkup(before) === rejectCriticMarkup(after)
}

/** One CriticMarkup suggestion in a text, where it stands and what it does. */
export interface CriticSuggestion {
  /** A highlight carries the comment written right after it, as Word's comments arrive. */
  kind: 'add' | 'del' | 'sub' | 'highlight' | 'comment'
  /** The markup as it stands in the text. */
  raw: string
  from: number
  to: number
  /** The words added, removed, replaced or highlighted; a comment's own text. */
  text: string
  /** A substitution's new words. */
  with?: string
  /** The comment on a highlight, or a comment's text. */
  comment?: string
}

const SUGGESTION =
  /\{\+\+([\s\S]*?)\+\+\}|\{--([\s\S]*?)--\}|\{~~([\s\S]*?)~>([\s\S]*?)~~\}|\{==([\s\S]*?)==\}(?:\{>>([\s\S]*?)<<\})?|\{>>([\s\S]*?)<<\}/g

/** Every suggestion in a text, in reading order, as the editor lists them. */
export function criticSuggestions(text: string): CriticSuggestion[] {
  const out: CriticSuggestion[] = []
  for (const m of text.matchAll(SUGGESTION)) {
    const at = { raw: m[0], from: m.index, to: m.index + m[0].length }
    if (m[1] !== undefined) out.push({ kind: 'add', ...at, text: m[1] })
    else if (m[2] !== undefined) out.push({ kind: 'del', ...at, text: m[2] })
    else if (m[3] !== undefined) out.push({ kind: 'sub', ...at, text: m[3], with: m[4] ?? '' })
    else if (m[5] !== undefined)
      out.push({
        kind: 'highlight',
        ...at,
        text: m[5],
        ...(m[6] !== undefined ? { comment: m[6] } : {}),
      })
    else out.push({ kind: 'comment', ...at, text: m[7] ?? '', comment: m[7] ?? '' })
  }
  return out
}

/**
 * What a suggestion leaves in the text once accepted or rejected: an addition's words stay only
 * when accepted, a removal's only when rejected, a substitution keeps its new or its old words, and
 * a highlight keeps its words either way while its comment, like any comment, goes.
 */
export function resolvedSuggestion(s: CriticSuggestion, accept: boolean): string {
  switch (s.kind) {
    case 'add':
      return accept ? s.text : ''
    case 'del':
      return accept ? '' : s.text
    case 'sub':
      return accept ? (s.with ?? '') : s.text
    case 'highlight':
      return s.text
    case 'comment':
      return ''
  }
}

/** The text with its suggestions accepted or rejected: all of them, or those `which` picks. */
export function resolveCriticMarkup(
  text: string,
  accept: boolean,
  which: (s: CriticSuggestion, index: number) => boolean = () => true,
): string {
  let out = ''
  let at = 0
  criticSuggestions(text).forEach((s, i) => {
    if (!which(s, i)) return
    out += text.slice(at, s.from) + resolvedSuggestion(s, accept)
    at = s.to
  })
  return out + text.slice(at)
}
