/**
 * Scripts in Fountain (docs/script). A screenplay or stage-play scene keeps its body as plain
 * Fountain inside its Markdown file (front matter on top), so any Fountain app reads it. Nothing
 * stores what a line is: its role comes from Fountain's own rules (capitals, a blank line before,
 * a forcing mark), here, once, for the editor, compile, counting and the agent alike.
 *
 * The reading is line by line: each line of the body gets a role, blank lines included, so the
 * editor can decorate the paragraph that holds it and compile can gather lines into elements.
 * See https://fountain.io/syntax.
 */

export type ScriptRole =
  | 'heading'
  | 'action'
  | 'character'
  | 'parenthetical'
  | 'dialogue'
  | 'transition'
  | 'centered'
  | 'lyric'
  | 'section'
  | 'synopsis'
  | 'note'
  | 'boneyard'
  | 'break'
  | 'blank'

export const SCRIPT_ROLES: readonly ScriptRole[] = [
  'heading',
  'action',
  'character',
  'parenthetical',
  'dialogue',
  'transition',
  'centered',
  'lyric',
  'section',
  'synopsis',
  'note',
  'boneyard',
  'break',
  'blank',
]

/** One line of a script body and what it is. */
export interface ScriptLine {
  role: ScriptRole
  /** The line as written in the file. */
  raw: string
  /** The words as printed: forcing marks, the dual mark and a scene number taken off. */
  text: string
  /** Dual dialogue: the speech's side, on its cue and every line of it. */
  dual?: 'left' | 'right'
  /** A section's depth (`#` act, `##` sequence). */
  depth?: number
  /** A scene heading's own number (`INT. HOUSE - DAY #12#`). */
  number?: string
  /** The character a speech line belongs to (the cue's name, without extension). */
  speaker?: string
}

export interface ReadOptions {
  /**
   * The line being written (its index), read as not blank when a cue looks ahead: a name typed and
   * Enter pressed is a cue while its first line of dialogue is still empty.
   */
  open?: number
  /** A stage play: `ACT ONE`, `SCENE 2`, `ACTE I`, `SCÈNE 3` alone in capitals are headings. */
  stage?: boolean
}

/** How a script is set (docs/script, "Presets"): one Fountain text, three ways to lay it out. */
export type ScriptStyle = 'screenplay' | 'stage' | 'theatre'

/**
 * The preset for a script format in a book's language: a screenplay is a screenplay; a stage play
 * follows the French theatre's conventions in French (names centred, didascalies in italics), the
 * American stage's elsewhere.
 */
export function scriptStyle(format: string, lang = ''): ScriptStyle {
  if (format !== 'stage-play') return 'screenplay'
  return /^fr\b/i.test(lang) ? 'theatre' : 'stage'
}

/** Acts and scenes of a play, in English and French. */
const STAGE_HEADING =
  /^(?:ACT|ACTE|SCENE|SCÈNE|PROLOGUE|EPILOGUE|ÉPILOGUE|TABLEAU|INTERMISSION|ENTRACTE)\b/u

/** INT., EXT., EST., INT./EXT., I/E, and French INT. / EXT. (the same words). */
const HEADING = /^(?:INT|EXT|EST|INT\.?\/EXT|EXT\.?\/INT|I\/E|E\/I)[.\s]/i
const SCENE_NUMBER = /\s*#([\w.-]+)#\s*$/
const CENTERED = /^\s*>\s*(.*?)\s*<\s*$/
const PAREN = /^\s*\(.*\)\s*$/
const NOTE_ALONE = /^\s*\[\[[\s\S]*\]\]\s*$/

const isBlank = (s: string | undefined) => s === undefined || s.trim() === ''

/** Letters all in capitals, at least one of them (`MARY (V.O.)`, `R2-D2`, `JEAN-LUC`). */
function capitals(s: string): boolean {
  const name = s.replace(/\(.*?\)/g, '').replace(/\^\s*$/, '')
  return /\p{L}/u.test(name) && name === name.toUpperCase()
}

/** A cue's name: no `@`, no extension in brackets, no dual mark. */
export function cueName(raw: string): string {
  return raw
    .trim()
    .replace(/^@/, '')
    .replace(/\s*\^\s*$/, '')
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .trim()
}

/** Reads every line of a script body. */
export function readScript(body: string | readonly string[], opts: ReadOptions = {}): ScriptLine[] {
  const L = typeof body === 'string' ? body.split(/\r?\n/) : body
  const out: ScriptLine[] = []
  let bone = false
  const blankAt = (i: number) => i !== opts.open && isBlank(L[i])
  for (let i = 0; i < L.length; i++) {
    const raw = L[i]!
    const t = raw.trim()
    const prev = out[i - 1]
    const afterBlank = i === 0 || isBlank(L[i - 1])
    const put = (role: ScriptRole, text = t, more: Partial<ScriptLine> = {}) =>
      out.push({ role, raw, text, ...more })

    // The boneyard: hidden text between /* and */, over any number of lines.
    if (bone || t.startsWith('/*')) {
      bone = !t.endsWith('*/') || (t === '/*' && !bone)
      if (t.startsWith('/*') && t.endsWith('*/') && t.length >= 4) bone = false
      put('boneyard')
      continue
    }
    if (!t) {
      // A blank line inside a speech, written as two spaces, keeps the speech going.
      if (raw.length >= 2 && prev && (prev.role === 'dialogue' || prev.role === 'parenthetical'))
        put('dialogue', '', { ...speechOf(prev) })
      else put('blank', '')
      continue
    }
    if (/^={3,}$/.test(t)) {
      put('break', '')
      continue
    }
    const speaking =
      !afterBlank &&
      prev &&
      (prev.role === 'character' || prev.role === 'parenthetical' || prev.role === 'dialogue')
    if (speaking) {
      if (PAREN.test(t)) put('parenthetical', t, speechOf(prev))
      else put('dialogue', t.replace(/^!(?!!)/, ''), speechOf(prev))
      continue
    }
    if (t.startsWith('#')) {
      const depth = /^#+/.exec(t)![0].length
      put('section', t.slice(depth).trim(), { depth })
      continue
    }
    if (/^=(?!=)/.test(t)) {
      put('synopsis', t.slice(1).trim())
      continue
    }
    if (t.startsWith('~')) {
      put('lyric', t.slice(1).trim())
      continue
    }
    if (NOTE_ALONE.test(t)) {
      put('note', t.replace(/^\s*\[\[\s*|\s*\]\]\s*$/g, ''))
      continue
    }
    const centered = CENTERED.exec(t)
    if (centered) {
      put('centered', centered[1]!)
      continue
    }
    if (t.startsWith('!')) {
      put('action', t.slice(1))
      continue
    }
    if (afterBlank && t.startsWith('.') && !t.startsWith('..')) {
      put('heading', ...heading(t.slice(1)))
      continue
    }
    if (afterBlank && HEADING.test(t)) {
      put('heading', ...heading(t))
      continue
    }
    if (opts.stage && afterBlank && capitals(t) && STAGE_HEADING.test(t)) {
      put('heading', ...heading(t))
      continue
    }
    if (t.startsWith('>')) {
      put('transition', t.slice(1).trim())
      continue
    }
    if (afterBlank && t.startsWith('@')) {
      put('character', cueName(t), cue(t))
      continue
    }
    // The end of the text reads as blank, except for the line being written: a name typed in
    // capitals there is a cue waiting for its speech.
    const nextBlank = i + 1 < L.length ? blankAt(i + 1) : opts.open !== i
    if (afterBlank && capitals(t) && /TO:$/.test(t) && nextBlank) {
      put('transition', t)
      continue
    }
    if (afterBlank && capitals(t) && !nextBlank) {
      put('character', cueName(t), cue(t))
      continue
    }
    put('action', raw.replace(/^\s+$/, ''))
  }
  markDual(out)
  return out
}

function heading(t: string): [string, Partial<ScriptLine>] {
  const n = SCENE_NUMBER.exec(t)
  return n ? [t.slice(0, n.index).trim(), { number: n[1]! }] : [t.trim(), {}]
}

function cue(t: string): Partial<ScriptLine> {
  const more: Partial<ScriptLine> = { speaker: cueName(t) }
  if (/\^\s*$/.test(t)) more.dual = 'right'
  return more
}

function speechOf(prev: ScriptLine): Partial<ScriptLine> {
  return {
    ...(prev.speaker ? { speaker: prev.speaker } : {}),
    ...(prev.dual ? { dual: prev.dual } : {}),
  }
}

/** A cue with `^` speaks with the speech before it: that one goes left, this one right. */
function markDual(lines: ScriptLine[]) {
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!
    if (l.role !== 'character' || l.dual !== 'right') continue
    // The speech before: back over blank lines to its last line, then up to its cue.
    let j = i - 1
    while (j >= 0 && lines[j]!.role === 'blank') j--
    let k = j
    while (k >= 0 && (lines[k]!.role === 'dialogue' || lines[k]!.role === 'parenthetical')) k--
    if (k < 0 || k === j || lines[k]!.role !== 'character') {
      delete l.dual
      for (let m = i + 1; m < lines.length && isSpeech(lines[m]!); m++) delete lines[m]!.dual
      continue
    }
    for (let m = k; m <= j; m++) lines[m]!.dual = 'left'
  }
}

const isSpeech = (l: ScriptLine) => l.role === 'dialogue' || l.role === 'parenthetical'

// ---------------------------------------------------------------- elements

/** Lines gathered into what prints: an action paragraph, a speech, a heading. */
export interface ScriptElement {
  role: Exclude<ScriptRole, 'blank' | 'boneyard'>
  /** Its lines, as printed (an action paragraph or a speech keeps its line breaks). */
  lines: string[]
  dual?: 'left' | 'right'
  depth?: number
  number?: string
  speaker?: string
}

/**
 * The elements of a script body, in order: consecutive lines of one action paragraph, one
 * dialogue or one lyric are one element. Boneyard and blank lines are gone; notes stay (compile
 * drops them where the writer asks).
 */
export function scriptElements(lines: readonly ScriptLine[]): ScriptElement[] {
  const out: ScriptElement[] = []
  let prev: ScriptLine | null = null
  for (const l of lines) {
    if (l.role === 'blank' || l.role === 'boneyard') {
      prev = l
      continue
    }
    const last = out[out.length - 1]
    const joins =
      last &&
      prev &&
      prev.role === l.role &&
      (l.role === 'action' || l.role === 'dialogue' || l.role === 'lyric') &&
      last.role === l.role
    if (joins) last.lines.push(l.text)
    else {
      const e: ScriptElement = { role: l.role as ScriptElement['role'], lines: [l.text] }
      if (l.dual) e.dual = l.dual
      if (l.depth) e.depth = l.depth
      if (l.number) e.number = l.number
      if (l.speaker) e.speaker = l.speaker
      out.push(e)
    }
    prev = l
  }
  return out
}

// ---------------------------------------------------------------- writing

/**
 * Writes elements back as Fountain, adding a forcing mark only where the plain text would read
 * as something else (an action line in capitals gets `!`, a cue in lower case `@`, a heading
 * that doesn't start with INT or EXT `.`, a transition not ending in TO: `>`).
 */
export function writeFountain(elements: readonly ScriptElement[]): string {
  const parts: string[] = []
  for (let i = 0; i < elements.length; i++) {
    const e = elements[i]!
    const next = elements[i + 1]
    const text = e.lines.join('\n')
    switch (e.role) {
      case 'heading': {
        const h = HEADING.test(text) ? text : `.${text}`
        parts.push(e.number ? `${h} #${e.number}#` : h)
        break
      }
      case 'character': {
        const name = capitals(text) ? text : `@${text}`
        // A cue and its speech are one block: no blank line between them.
        let speech = `${name}${e.dual === 'right' ? ' ^' : ''}`
        while (
          next &&
          elements[i + 1] &&
          (elements[i + 1]!.role === 'dialogue' || elements[i + 1]!.role === 'parenthetical')
        ) {
          i++
          speech += `\n${elements[i]!.lines.join('\n')}`
        }
        parts.push(speech)
        break
      }
      case 'dialogue':
      case 'parenthetical':
        parts.push(text)
        break
      case 'transition':
        parts.push(capitals(text) && /TO:$/.test(text) ? text : `> ${text}`)
        break
      case 'centered':
        parts.push(`> ${text} <`)
        break
      case 'lyric':
        parts.push(e.lines.map((l) => `~${l}`).join('\n'))
        break
      case 'section':
        parts.push(`${'#'.repeat(e.depth ?? 1)} ${text}`)
        break
      case 'synopsis':
        parts.push(`= ${text}`)
        break
      case 'note':
        parts.push(`[[${text}]]`)
        break
      case 'break':
        parts.push('===')
        break
      case 'action': {
        const lines = e.lines.map((l, x) => {
          const alone = readScript(x === 0 ? ['', l, e.lines[1] ?? ''] : ['x', l])[1]!
          return alone.role === 'action' ? l : `!${l}`
        })
        parts.push(lines.join('\n'))
        break
      }
    }
  }
  return parts.join('\n\n') + (parts.length ? '\n' : '')
}

// ---------------------------------------------------------------- pages

/** How a page is laid out, in characters and lines of a monospaced 12 point face. */
export interface PageLayout {
  /** Lines of text on a page. */
  lines: number
  /** Widths in characters, by role. */
  width: Partial<Record<ScriptRole, number>>
  /** Blank lines before an element of this role (1 when absent). */
  before?: Partial<Record<ScriptRole, number>>
}

/** US Letter, Courier 12: 6 inch action, 3.5 inch dialogue, about 55 lines to a page. */
export const SCREENPLAY_PAGE: PageLayout = {
  lines: 55,
  width: {
    heading: 61,
    action: 61,
    character: 38,
    parenthetical: 25,
    dialogue: 35,
    transition: 61,
    centered: 61,
    lyric: 35,
    section: 61,
    synopsis: 61,
  },
  before: { heading: 2 },
}

/** Stage plays: names and directions on their own lines, speech nearly full width. */
export const STAGE_PAGE: PageLayout = {
  lines: 55,
  width: {
    heading: 61,
    action: 45,
    character: 61,
    parenthetical: 45,
    dialogue: 55,
    transition: 61,
    centered: 61,
    lyric: 45,
    section: 61,
    synopsis: 61,
  },
  before: { heading: 2 },
}

/** The page a preset prints on. */
export const scriptPage = (style: ScriptStyle): PageLayout =>
  style === 'screenplay' ? SCREENPLAY_PAGE : STAGE_PAGE

/** How many lines a text takes at `width` characters, wrapped at spaces. */
export function wrapCount(text: string, width: number): number {
  if (!text) return 1
  let n = 0
  for (const para of text.split('\n')) {
    let line = 0
    n++
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const len = [...w].length
      if (line && line + 1 + len > width) {
        n++
        line = len
      } else line += (line ? 1 : 0) + len
      while (line > width) {
        n++
        line -= width
      }
    }
  }
  return n
}

/** The printed lines a script body takes, blank lines between elements included. */
export function scriptLineCount(body: string, page: PageLayout = SCREENPLAY_PAGE): number {
  const els = scriptElements(readScript(body, { stage: page !== SCREENPLAY_PAGE })).filter(
    (e) => e.role !== 'note' && e.role !== 'section' && e.role !== 'synopsis',
  )
  let n = 0
  els.forEach((e, i) => {
    const w = page.width[e.role] ?? 61
    const speechGoesOn =
      i > 0 &&
      (e.role === 'dialogue' || e.role === 'parenthetical') &&
      els[i - 1]!.role !== 'action'
    // A dual speech's right half sits beside the left one: only the taller counts.
    if (e.dual === 'right') return
    if (i > 0 && !speechGoesOn) n += page.before?.[e.role] ?? 1
    n += e.lines.reduce((s, l) => s + wrapCount(l, w), 0)
  })
  return n
}

/** A script body's length in pages (a fraction), and in eighths of a page, as productions count. */
export function scriptPages(
  body: string,
  page: PageLayout = SCREENPLAY_PAGE,
): { lines: number; pages: number; eighths: number } {
  const lines = scriptLineCount(body, page)
  const pages = lines / page.lines
  return { lines, pages, eighths: lines ? Math.max(1, Math.round(pages * 8)) : 0 }
}

/** Eighths as a production writes them: `5/8`, `1 3/8`, `2`. */
export function eighthsLabel(eighths: number): string {
  const whole = Math.floor(eighths / 8)
  const rest = eighths % 8
  if (!rest) return String(whole)
  return whole ? `${whole} ${rest}/8` : `${rest}/8`
}

/** Minutes on screen: a page is about a minute. */
export const scriptMinutes = (pages: number) => Math.round(pages)

// ---------------------------------------------------------------- inline

/** A run of script text: Fountain emphasis is `*italic*`, `**bold**`, `_underline_`. */
export interface ScriptRun {
  text: string
  em?: boolean
  strong?: boolean
  u?: boolean
}

/** Fountain's emphasis in a line, read into runs. `\*` is a plain star. */
export function scriptRuns(text: string): ScriptRun[] {
  const out: ScriptRun[] = []
  const state = { em: false, strong: false, u: false }
  let buf = ''
  const flush = () => {
    if (!buf) return
    const r: ScriptRun = { text: buf }
    if (state.em) r.em = true
    if (state.strong) r.strong = true
    if (state.u) r.u = true
    out.push(r)
    buf = ''
  }
  const closes = (from: number, mark: string) => text.indexOf(mark, from) > from
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (c === '\\' && i + 1 < text.length && /[*_\\]/.test(text[i + 1]!)) {
      buf += text[++i]
      continue
    }
    if (c === '*') {
      const n = text.startsWith('***', i) ? 3 : text.startsWith('**', i) ? 2 : 1
      const mark = '*'.repeat(n)
      const on = n === 3 ? state.em && state.strong : n === 2 ? state.strong : state.em
      if (on || closes(i + n, mark)) {
        flush()
        if (n !== 2) state.em = !on
        if (n !== 1) state.strong = !on
        i += n - 1
        continue
      }
    }
    if (c === '_' && (state.u || closes(i + 1, '_'))) {
      flush()
      state.u = !state.u
      continue
    }
    buf += c
  }
  flush()
  return out
}
