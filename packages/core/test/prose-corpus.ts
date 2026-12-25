import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { analyzeProse, type ProseLang, type ProseOptions, type ProseRule } from '../src'

/** The checks a person has to judge; the others count by definition and have their own tests. */
export const JUDGED = ['adverb', 'passive', 'filler', 'simpler', 'cliche', 'tag'] as const

export interface Score {
  hits: number
  falseAlarms: string[]
  misses: string[]
  precision: number
  recall: number
}

interface Expected {
  rule: ProseRule
  from: number
  to: number
}

/** A corpus file: its text without the marks, and the passages the marks expect. */
export function readCorpus(name: string): { text: string; lines: string[]; expected: Expected[] } {
  const raw = readFileSync(join(__dirname, 'fixtures', name), 'utf8')
  const lines: string[] = []
  const expected: Expected[] = []
  let offset = 0
  for (const line of raw.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue
    // Marks nest, and one mark can name several checks: [passive|was [adverb|quickly] seen].
    let out = ''
    const open: { rules: ProseRule[]; from: number }[] = []
    for (let i = 0; i < line.length; i++) {
      const head = line[i] === '[' ? /^\[([\w,]+)\|/.exec(line.slice(i)) : null
      if (head) {
        open.push({ rules: head[1]!.split(',') as ProseRule[], from: offset + out.length })
        i += head[0].length - 1
      } else if (line[i] === ']' && open.length) {
        const m = open.pop()!
        for (const rule of m.rules) expected.push({ rule, from: m.from, to: offset + out.length })
      } else out += line[i]
    }
    lines.push(out)
    offset += out.length + 1
  }
  return { text: lines.join('\n'), lines, expected }
}

/** Precision and recall of each judged check on a corpus: a hit is the same check on overlapping words. */
export function scoreCorpus(
  name: string,
  lang: ProseLang,
  opts: Partial<ProseOptions> = {},
): Record<string, Score> {
  const { text, expected } = readCorpus(name)
  const found = analyzeProse(text, { lang, ...opts }).findings.filter((f) =>
    (JUDGED as readonly ProseRule[]).includes(f.rule),
  )
  const lineOf = (at: number) => text.slice(text.lastIndexOf('\n', at - 1) + 1).split('\n')[0]
  const show = (r: { from: number; to: number }) =>
    `${text.slice(r.from, r.to)}  ·  ${lineOf(r.from)}`
  const overlap = (a: Expected, b: Expected) => a.rule === b.rule && a.from < b.to && b.from < a.to
  const out: Record<string, Score> = {}
  for (const rule of JUDGED) {
    const want = expected.filter((e) => e.rule === rule)
    const got = found.filter((f) => f.rule === rule)
    const hits = want.filter((w) => got.some((g) => overlap(w, g))).length
    const falseAlarms = got.filter((g) => !want.some((w) => overlap(w, g))).map(show)
    const misses = want.filter((w) => !got.some((g) => overlap(w, g))).map(show)
    out[rule] = {
      hits,
      falseAlarms,
      misses,
      precision: got.length ? (got.length - falseAlarms.length) / got.length : 1,
      recall: want.length ? hits / want.length : 1,
    }
  }
  return out
}

/** One line per check: "adverb  P 0.92  R 0.88  (22 found right, 2 false, 3 missed)". */
export function scoreTable(scores: Record<string, Score>): string {
  return Object.entries(scores)
    .map(
      ([rule, s]) =>
        `${rule.padEnd(8)} P ${s.precision.toFixed(2)}  R ${s.recall.toFixed(2)}  (${s.hits} hits, ${s.falseAlarms.length} false alarms, ${s.misses.length} misses)`,
    )
    .join('\n')
}
