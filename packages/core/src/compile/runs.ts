import type { Block, Run } from './ast'

/**
 * An opening's letter as it is drawn: with its marks, and in Devanagari with the letters it joins
 * ("प्रि"), which would come apart alone.
 */
export const lastLetter = (s: string): string =>
  /[\p{L}\p{N}](?:[\p{M}\u200c\u200d]|(?<=\u094d\u200d?)\p{L})*$/u.exec(s)?.[0] ?? ''

/**
 * Splits off a chapter's opening for drop caps and small capitals: the first letter (with any
 * opening quote or dash before it), then the rest of the first few words.
 */
export function chapterOpening(
  runs: Run[],
  words = 4,
): { initial: string; lead: Run[]; rest: Run[] } {
  const out = { initial: '', lead: [] as Run[], rest: [] as Run[] }
  let i = 0
  // Index marks before the first letter go with the lead: they print nothing.
  const marks: Run[] = []
  // The initial: opening punctuation and the first letter.
  while (i < runs.length && !out.initial) {
    const r = runs[i]!
    if (r.index) {
      marks.push(r)
      i++
      continue
    }
    if (r.note || r.br) break
    const m =
      /^([\s«“‘"'—–\u00a0\u202f]*[\p{L}\p{N}](?:[\p{M}\u200c\u200d]|(?<=\u094d\u200d?)\p{L})*)/u.exec(
        r.text,
      )
    if (m) {
      out.initial = m[1]!.trimStart()
      const tail = r.text.slice(m[0].length)
      if (tail) runs = [...runs.slice(0, i), { ...r, text: tail }, ...runs.slice(i + 1)]
      else i++
    } else break
  }
  out.lead.push(...marks)
  // The lead: up to `words` words, ending at a word boundary.
  let count = 0
  for (; i < runs.length; i++) {
    const r = runs[i]!
    if (r.note || r.br || count >= words) break
    let cut = -1
    const re = /[\s\u00a0]+/g
    let m: RegExpExecArray | null
    while ((m = re.exec(r.text))) {
      if (m.index === 0) continue
      count++
      if (count >= words) {
        cut = m.index
        break
      }
    }
    if (cut >= 0) {
      out.lead.push({ ...r, text: r.text.slice(0, cut) })
      out.rest.push({ ...r, text: r.text.slice(cut) })
      i++
      break
    }
    out.lead.push(r)
  }
  out.rest.push(...runs.slice(i))
  return out
}

/** A paragraph's runs split at its line breaks: one list of runs per line. */
export function lines(runs: Run[]): Run[][] {
  const out: Run[][] = [[]]
  for (const r of runs) {
    if (r.br) out.push([])
    else out[out.length - 1]!.push(r)
  }
  return out
}

/** A table as HTML (EPUB's XHTML too): a header row, then the body. */
export function htmlTable(b: Extract<Block, { t: 'table' }>, runs: (rs: Run[]) => string): string {
  const cell = (tag: 'th' | 'td', rs: Run[], i: number) => {
    const align = b.align[i]
    return `<${tag}${tag === 'th' ? ' scope="col"' : ''}${align ? ` style="text-align: ${align}"` : ''}>${runs(rs)}</${tag}>`
  }
  const head = b.head.length
    ? `<thead><tr>${b.head.map((c, i) => cell('th', c, i)).join('')}</tr></thead>`
    : ''
  const body = b.rows.map((r) => `<tr>${r.map((c, i) => cell('td', c, i)).join('')}</tr>`).join('')
  return `<table>${head}<tbody>${body}</tbody></table>`
}
