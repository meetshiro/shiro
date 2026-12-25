// RTF to Markdown, for Scrivener's documents. Keeps paragraphs, italics, bold, underline,
// strikethrough, links and footnotes; keeps comments and inline annotations as notes in the text
// ({==anchor==}{>>note<<}, as Word import does); drops fonts, colours and pictures (they are
// listed in the import report).

import { legacyFont, legacyToUnicode, type LegacyFont } from '../hindi/legacy'

interface State {
  i: boolean
  b: boolean
  u: boolean
  s: boolean
  /** Skipping a destination we do not read. */
  skip: boolean
  /** Characters to skip after a \u escape. */
  uc: number
  /** The font from before Unicode this text is typed in (Kruti Dev), if it is. */
  font?: LegacyFont | null
}

export interface RtfSpan {
  text: string
  i: boolean
  b: boolean
  u: boolean
  s: boolean
  /** Already Markdown (a link). */
  raw?: boolean
  /** The font from before Unicode it is typed in. */
  font?: LegacyFont | null
}

/** Text typed in a font from before Unicode, as real letters; how many stretches were. */
export function readLegacy(spans: RtfSpan[]): number {
  let n = 0
  for (const s of spans)
    if (s.font && !s.raw) {
      const t = legacyToUnicode(s.text, s.font)
      if (t !== s.text) n++
      s.text = t
      s.font = null
    }
  return n
}

export interface RtfResult {
  markdown: string
  /** Comments and inline annotations, kept as notes in the text. */
  comments: number
  pictures: number
  /** Stretches typed in a font from before Unicode (Kruti Dev), read as real letters. */
  legacy: number
}

/** A Scrivener linked comment or footnote, from the document's .comments file. */
export interface LinkedNote {
  /** The note's text, already Markdown. */
  text: string
  footnote: boolean
}

export interface RtfOptions {
  /**
   * Scrivener's linked comments and footnotes by id. The text anchors them with a link to
   * scrivcmt://<id>; their own text lives in content.comments (see readLinkedNotes).
   */
  linked?: Map<string, LinkedNote>
}

const SKIP = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'header',
  'footer',
  'headerl',
  'headerr',
  'footerl',
  'footerr',
  'xmlnstbl',
  'listtable',
  'listoverridetable',
  'rsidtbl',
  'generator',
  'expandedcolortbl',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'datastore',
  'object',
  'nonshppict',
  'shppict',
  'fldinst',
  'NeXTGraphic',
  'listtext',
  'pntext',
])

const CHARS: Record<string, string> = {
  emdash: '—',
  endash: '–',
  lquote: '‘',
  rquote: '’',
  ldblquote: '“',
  rdblquote: '”',
  bullet: '•',
  tab: '\t',
  emspace: '\u2003',
  enspace: '\u2002',
  qmspace: '\u2005',
}

/** Converts RTF to Markdown paragraphs. */
export function rtfToMarkdown(rtf: string, options: RtfOptions = {}): RtfResult {
  let codepage = 'windows-1252'
  const cp = /\\ansicpg(\d+)/.exec(rtf)
  // The code pages of Japanese and Chinese are known to decoders under other names.
  const named: Record<string, string> = {
    '10000': 'macintosh',
    '932': 'shift_jis',
    '936': 'gbk',
    '950': 'big5',
  }
  if (cp) codepage = named[cp[1]!] ?? `windows-${cp[1]}`
  else if (/\\mac\b/.test(rtf)) codepage = 'macintosh'
  let decoder: TextDecoder
  try {
    decoder = new TextDecoder(codepage)
  } catch {
    decoder = new TextDecoder('windows-1252')
  }

  const fonts = legacyFonts(rtf)
  let legacy = 0
  const paragraphs: RtfSpan[][] = []
  let para: RtfSpan[] = []
  const footnotes: RtfSpan[][][] = []
  let comments = 0
  let pictures = 0
  const stack: State[] = []
  const first = Number(/\\deff(\d+)/.exec(rtf.slice(0, 400))?.[1] ?? 0)
  let st: State = {
    i: false,
    b: false,
    u: false,
    s: false,
    skip: false,
    uc: 1,
    font: fonts.get(first) ?? null,
  }
  let pendingSkip = 0
  // Footnote capture: the group depth at which a footnote started, and its paragraphs.
  let noteDepth = -1
  let notePara: RtfSpan[] = []
  let noteParas: RtfSpan[][] = []
  // Hyperlinks: the URL from \fldinst and the depth of \fldrslt.
  let fieldUrl: string | null = null
  let linkDepth = -1
  let linkStart = 0
  let hex: number[] = []
  // An inline comment or annotation destination: its depth and its text.
  let annotDepth = -1
  let annotSpans: RtfSpan[] = []

  const outer = () => (noteDepth >= 0 ? notePara : para)
  const target = () => (annotDepth >= 0 ? annotSpans : outer())
  const raw = (text: string): RtfSpan => ({
    text,
    i: false,
    b: false,
    u: false,
    s: false,
    raw: true,
  })
  const flushHex = () => {
    if (!hex.length) return
    const text = decoder.decode(Uint8Array.from(hex))
    hex = []
    emit(text)
  }
  const emit = (text: string) => {
    if (st.skip || !text) return
    if (pendingSkip > 0) {
      const n = Math.min(pendingSkip, text.length)
      pendingSkip -= n
      text = text.slice(n)
      if (!text) return
    }
    const t = target()
    // A link's text starts its own span, so it can be taken out when the link ends.
    const last = linkDepth >= 0 && t.length === linkStart ? undefined : t[t.length - 1]
    const font = st.font ?? null
    if (
      last &&
      last.i === st.i &&
      last.b === st.b &&
      last.u === st.u &&
      last.s === st.s &&
      (last.font ?? null) === font
    )
      last.text += text
    else t.push({ text, i: st.i, b: st.b, u: st.u, s: st.s, ...(font ? { font } : {}) })
  }
  const endPara = () => {
    if (annotDepth >= 0) emit(' ')
    else if (noteDepth >= 0) {
      noteParas.push(notePara)
      notePara = []
    } else {
      paragraphs.push(para)
      para = []
    }
  }

  let i = 0
  const n = rtf.length
  while (i < n) {
    const c = rtf[i]!
    if (c === '{') {
      flushHex()
      stack.push({ ...st })
      i++
      // {\*\destination ...}: skip unless we know it.
      if (rtf.startsWith('\\*', i)) {
        const m = /^\\\*\\([a-zA-Z_]+)/.exec(rtf.slice(i, i + 64))
        const word = m?.[1] ?? ''
        if (word === 'fldinst') {
          // Read the field instruction for HYPERLINK.
          const end = matchingBrace(rtf, i - 1)
          const inst = rtf.slice(i, end)
          const u = /HYPERLINK\s+"([^"]+)"/.exec(inst)
          fieldUrl = u ? u[1]! : null
          i = end + 1
          st = stack.pop()!
          continue
        }
        if (/annot|comment|Scrv_cmt/i.test(word) && annotDepth < 0 && !st.skip) {
          // Keep its text, as a note in the text where it sat.
          annotDepth = stack.length
          annotSpans = []
          i += m![0].length
        } else st.skip = true
      }
      continue
    }
    if (c === '}') {
      flushHex()
      const depth = stack.length
      if (annotDepth >= 0 && depth === annotDepth) {
        const text = noteText(spansToMarkdown(annotSpans))
        annotDepth = -1
        annotSpans = []
        if (text) {
          outer().push(raw(`{>>${text}<<}`))
          comments++
        }
      }
      if (noteDepth >= 0 && depth === noteDepth) {
        if (notePara.length) noteParas.push(notePara)
        footnotes.push(noteParas)
        noteParas = []
        notePara = []
        noteDepth = -1
        para.push(raw(`[^${footnotes.length}]`))
      }
      if (linkDepth >= 0 && depth === linkDepth) {
        const t = target()
        const spans = t.splice(linkStart)
        const text = spans.map((s) => s.text).join('')
        const id = /^scrivcmt:\/\/(.+)$/i.exec(fieldUrl ?? '')?.[1]
        const linked = id ? options.linked?.get(id) : undefined
        if (linked?.footnote) {
          // A linked footnote: the anchor stays, followed by its note mark.
          t.push(...spans)
          footnotes.push([[raw(linked.text)]])
          t.push(raw(`[^${footnotes.length}]`))
        } else if (linked) {
          // A linked comment: its anchor highlighted, the comment after it.
          const [, lead, anchor, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(spansToMarkdown(spans))!
          const note = `{>>${noteText(linked.text)}<<}`
          t.push(raw(anchor ? `${lead}{==${anchor}==}${note}${trail}` : note))
          comments++
        } else if (fieldUrl && !/^scriv/i.test(fieldUrl) && text)
          t.push({
            text: `[${text}](${fieldUrl})`,
            i: false,
            b: false,
            u: false,
            s: false,
            raw: true,
          })
        else if (text) t.push({ text, i: st.i, b: st.b, u: st.u, s: st.s })
        linkDepth = -1
        fieldUrl = null
      }
      st = stack.pop() ?? st
      i++
      continue
    }
    if (c === '\\') {
      const next = rtf[i + 1] ?? ''
      if (next === "'") {
        // After `\uN` come `\uc` units to skip, for readers without Unicode: each `\'hh` is one
        // unit. Counted after decoding, two bytes that make one character also ate the next one.
        if (pendingSkip > 0 && !st.skip) pendingSkip--
        else hex.push(parseInt(rtf.slice(i + 2, i + 4), 16))
        i += 4
        continue
      }
      flushHex()
      if (next === '\\' || next === '{' || next === '}') {
        emit(next)
        i += 2
        continue
      }
      if (next === '~') {
        emit('\u00a0')
        i += 2
        continue
      }
      if (next === '_') {
        emit('\u2011')
        i += 2
        continue
      }
      if (next === '-') {
        i += 2
        continue
      }
      if (next === '\n' || next === '\r') {
        if (!st.skip) endPara()
        i += 2
        continue
      }
      // Scrivener's own marks in the text: an inline annotation and an inline footnote. Their
      // names hold an underscore, which RTF's control words do not, so read as RTF they left
      // "\_annot =check this\_Scrv\_annot" in the prose. An annotation becomes a comment, an
      // inline footnote a footnote.
      const scrv = /^\\Scrv_(annot|fn)/.exec(rtf.slice(i, i + 16))?.[1]
      const scrvEnd = scrv ? rtf.indexOf(`\\end_Scrv_${scrv}`, i) : -1
      if (scrv && scrvEnd > 0) {
        const inner = rtf.slice(i + `\\Scrv_${scrv}`.length, scrvEnd)
        const written =
          scrv === 'fn' ? inner.replace(/^=/, '') : (/\\text=([\s\S]*)$/.exec(inner)?.[1] ?? '')
        const text = rtfToMarkdown(`{\\rtf1${cp ? cp[0] : ''} ${written}}`).markdown.trim()
        if (!st.skip && text) {
          flushHex()
          if (scrv === 'fn') {
            footnotes.push([[raw(text)]])
            target().push(raw(`[^${footnotes.length}]`))
          } else {
            target().push(raw(`{>>${noteText(text)}<<}`))
            comments++
          }
        }
        i = scrvEnd + `\\end_Scrv_${scrv}`.length
        continue
      }
      const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40))
      if (!m) {
        i += 2
        continue
      }
      i += m[0].length
      const word = m[1]!
      const arg = m[2] === undefined ? null : Number(m[2])
      if (word === 'fldinst') {
        const u = /^[^}]*?HYPERLINK\s+"([^"]+)"/.exec(rtf.slice(i, i + 500))
        fieldUrl = u ? u[1]! : null
      }
      if (SKIP.has(word)) {
        st.skip = true
        if (word === 'pict' || word === 'NeXTGraphic') pictures++
        continue
      }
      if (st.skip) continue
      switch (word) {
        case 'par':
        case 'sect':
          endPara()
          break
        case 'line':
          emit('\n')
          break
        case 'page':
          endPara()
          break
        // A table: its cells apart, each row a paragraph. Without these, the words of a row and
        // of the paragraph after it were joined with nothing between them.
        case 'cell':
        case 'nestcell':
          emit('\t')
          break
        case 'row':
        case 'nestrow':
          endPara()
          break
        case 'i':
          st.i = arg !== 0
          break
        case 'b':
          st.b = arg !== 0
          break
        case 'ul':
        case 'uld':
        case 'uldb':
          st.u = arg !== 0
          break
        case 'ulnone':
          st.u = false
          break
        case 'strike':
        case 'striked':
          st.s = arg !== 0
          break
        case 'plain':
          st.i = st.b = st.u = st.s = false
          st.font = fonts.get(first) ?? null
          break
        case 'f':
          flushHex()
          st.font = fonts.get(arg ?? 0) ?? null
          break
        case 'uc':
          st.uc = arg ?? 1
          break
        case 'u': {
          const code = (arg ?? 0) < 0 ? (arg ?? 0) + 65536 : (arg ?? 0)
          emit(String.fromCharCode(code))
          pendingSkip = st.uc
          break
        }
        case 'footnote':
          noteDepth = stack.length
          notePara = []
          noteParas = []
          break
        case 'chftn':
          break
        case 'fldrslt':
          linkDepth = stack.length
          linkStart = target().length
          break
        default:
          if (CHARS[word]) emit(CHARS[word])
      }
      continue
    }
    if (c === '\r' || c === '\n') {
      i++
      continue
    }
    flushHex()
    // Plain text up to the next control character.
    let j = i
    while (j < n && !'\\{}\r\n'.includes(rtf[j]!)) j++
    emit(rtf.slice(i, j))
    i = j
  }
  flushHex()
  if (para.length) paragraphs.push(para)
  for (const p of paragraphs) legacy += readLegacy(p)
  for (const p of footnotes.flat()) legacy += readLegacy(p)

  const md = paragraphs
    .map((p) => spansToMarkdown(p).trim())
    .filter((p, k, all) => p || (k > 0 && all[k - 1]))
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const notes = footnotes.map(
    (paras, k) =>
      `[^${k + 1}]: ${paras
        .map((p) => spansToMarkdown(p).trim())
        .filter(Boolean)
        .join(' ')}`,
  )
  return {
    markdown: notes.length ? `${md}\n\n${notes.join('\n')}` : md,
    comments,
    pictures,
    legacy,
  }
}

/** The numbers of the document's fonts that are from before Unicode. */
function legacyFonts(rtf: string): Map<number, LegacyFont> {
  const out = new Map<number, LegacyFont>()
  const at = rtf.indexOf('{\\fonttbl')
  if (at < 0) return out
  const table = rtf.slice(at, matchingBrace(rtf, at))
  for (const m of table.matchAll(/\\f(\d+)\b([^;]*);/g)) {
    const name = m[2]!
      .replace(/\{[^{}]*\}/g, '')
      .replace(/\\[a-z]+-?\d* ?/g, '')
      .replace(/[{}*]/g, '')
      .trim()
    const font = legacyFont(name)
    if (font) out.set(Number(m[1]), font)
  }
  return out
}

/** A note's text on one line, safe inside {>> <<}. */
const noteText = (md: string) =>
  md.replace(/\\\n/g, ' ').replace(/\s+/g, ' ').replace(/<<\}/g, '').trim()

/**
 * Reads a Scrivener 3 .comments file: an XML list of the document's linked comments and
 * footnotes, each with an ID and its text as RTF. Unknown shapes give an empty map.
 */
export function readLinkedNotes(xml: string): Map<string, LinkedNote> {
  const out = new Map<string, LinkedNote>()
  for (const m of xml.matchAll(/<(Comment|Footnote)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const attrs = m[2]!
    const id = /\bI[Dd]="([^"]+)"/.exec(attrs)?.[1]
    if (!id) continue
    let body = m[3]!.trim()
    const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(body)
    body = cdata
      ? cdata[1]!
      : body
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&amp;/g, '&')
    const text = (/^\s*\{\\rtf/.test(body) ? rtfToMarkdown(body).markdown : body)
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .join(' ')
    out.set(id, {
      text,
      footnote: m[1] === 'Footnote' || /\bFootnote="(Yes|true|1)"/i.test(attrs),
    })
  }
  return out
}

function matchingBrace(s: string, open: number): number {
  let depth = 0
  for (let k = open; k < s.length; k++) {
    if (s[k] === '\\') {
      k++
      continue
    }
    if (s[k] === '{') depth++
    else if (s[k] === '}' && --depth === 0) return k
  }
  return s.length - 1
}

const escapeMd = (t: string) => t.replace(/([\\*_`[\]])/g, '\\$1').replace(/</g, '&lt;')

/**
 * A line of an imported text, as prose: what Markdown reads at the start of a line as a list, a
 * quote, a heading or a rule is escaped. Without this, French dialogue written with a dash became
 * a list, "1984. The year it began." a list numbered 1, and "# of items" a heading.
 */
export function proseLine(line: string): string {
  return line
    .replace(/^(\s*)([-+*])(\s)/, '$1\\$2$3')
    .replace(/^(\s*)(#{1,6})(\s|$)/, '$1\\$2$3')
    .replace(/^(\s*)>/, '$1\\>')
    .replace(/^(\s*)(\d{1,9})([.)])(\s|$)/, '$1$2\\$3$4')
    .replace(/^(\s*)(-{3,}|_{3,}|\*{3,}|=+)\s*$/, '$1\\$2')
}

/** Writes spans with Markdown marks; marks never wrap leading or trailing spaces. */
export function spansToMarkdown(spans: RtfSpan[]): string {
  let out = ''
  for (const sp of spans) {
    if (sp.raw) {
      out += sp.text
      continue
    }
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(sp.text)!
    let t = escapeMd(m[2]!)
    if (t) {
      if (sp.s) t = `<s>${t}</s>`
      if (sp.u) t = `<u>${t}</u>`
      if (sp.b) t = `**${t}**`
      if (sp.i) t = `*${t}*`
    }
    out += `${m[1]}${t}${m[3]}`
  }
  // Each line of the paragraph is prose, the first one and those after a line break.
  return out.split('\n').map(proseLine).join('\\\n')
}
