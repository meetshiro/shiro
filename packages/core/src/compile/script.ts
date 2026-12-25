// A script block in a book's own type (docs/script, "In a prose book"): a screenplay or stage-play
// scene inside a novel, or a script passage, set the way a novel quotes a script. Scene headings
// and names in small capitals, speech indented, transitions to the right. Every format writes it
// from the same elements; a whole screenplay printed on industry pages is `screenplay.ts`.
import type { Run, ScriptEl } from './ast'
import { lines } from './runs'
import { writeFountain, type ScriptElement } from '../script/fountain'

/** The class of each element in HTML and EPUB. */
export const scriptClass = (e: ScriptEl) => `sc-${e.role}${e.dual ? ` sc-${e.dual}` : ''}`

export const SCRIPT_CSS = `.script { margin: 1.2em 0; text-align: left; hyphens: none; -webkit-hyphens: none; }
.script p { text-indent: 0; margin: 0 0 0.9em; }
.script .sc-heading { font-variant: small-caps; letter-spacing: 0.04em; margin-top: 1.4em; }
.script .sc-character { text-align: center; font-variant: small-caps; letter-spacing: 0.04em; margin: 0; }
.script .sc-parenthetical { text-align: center; font-style: italic; margin: 0; }
.script .sc-dialogue, .script .sc-lyric { margin-left: 15%; margin-right: 15%; }
.script .sc-lyric { font-style: italic; }
.script .sc-transition { text-align: right; font-variant: small-caps; letter-spacing: 0.04em; }
.script .sc-centered { text-align: center; }
.script.stage .sc-heading { text-align: center; }
.script.stage .sc-action { font-style: italic; }
.script.stage .sc-dialogue { margin-left: 0; margin-right: 0; }
`

/** A script block as HTML, its runs written by `runs`. Page breaks have no place in a book. */
export function scriptHtml(
  els: readonly ScriptEl[],
  runs: (r: Run[]) => string,
  style?: string,
): string {
  const ps = els
    .filter((e) => e.role !== 'break')
    .map((e) => `<p class="${scriptClass(e)}">${runs(e.runs)}</p>`)
  return `<div class="script${style ? ' stage' : ''}${style === 'theatre' ? ' theatre' : ''}">${ps.join('')}</div>`
}

/** A script block as plain text, laid out with spaces as a typed script is. */
export function scriptText(els: readonly ScriptEl[], text: (r: Run[]) => string): string[] {
  const pad = (s: string, n: number) =>
    s
      .split('\n')
      .map((l) => ' '.repeat(n) + l)
      .join('\n')
  const out: string[] = []
  for (const e of els) {
    const t = text(e.runs)
    const glued = e.role === 'parenthetical' || e.role === 'dialogue'
    const piece =
      e.role === 'heading'
        ? t.toUpperCase()
        : e.role === 'character'
          ? pad(t, 20)
          : e.role === 'parenthetical'
            ? pad(t, 15)
            : e.role === 'dialogue' || e.role === 'lyric'
              ? pad(t, 10)
              : e.role === 'transition'
                ? pad(t, Math.max(0, 60 - t.length))
                : e.role === 'centered'
                  ? pad(t, Math.max(0, Math.floor((60 - t.length) / 2)))
                  : e.role === 'break'
                    ? ''
                    : t
    if (glued && out.length) out[out.length - 1] += `\n${piece}`
    else if (piece) out.push(piece)
  }
  return out
}

/** A script block back as Fountain, its runs written by `md` (Fountain's emphasis is Markdown's). */
export function scriptFountain(els: readonly ScriptEl[], md: (r: Run[]) => string): string {
  const elements: ScriptElement[] = els.map((e) => ({
    role: e.role,
    lines: lines(e.runs).map(md),
    ...(e.dual ? { dual: e.dual } : {}),
    ...(e.number ? { number: e.number } : {}),
  }))
  return writeFountain(elements).trimEnd()
}
