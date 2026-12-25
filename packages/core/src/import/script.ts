// Scripts in (docs/script, "Import"): a Fountain file, a Final Draft file, or a Scrivener project
// written in script mode. A script is cut into scenes at its scene headings, into chapters at its
// top sections (`# ACT ONE`); each scene keeps its heading and stays Fountain, and the names that
// speak are offered to the World as characters.
import type { BookFormat } from '../book'
import { readScript, writeFountain, type ScriptElement } from '../script/fountain'
import { readHeading } from '../script/report'
import {
  guessLanguage,
  plainTitle,
  type ImportEntry,
  type ImportNode,
  type ImportPlan,
} from './plan'
import { decodeText } from './decode'

const decode = decodeText

/** The keys a Fountain title page is written with. */
const TITLE_KEYS = new Set([
  'title',
  'credit',
  'author',
  'authors',
  'source',
  'draft date',
  'date',
  'contact',
  'copyright',
  'notes',
  'revision',
])

/** `Title: The Ferry` lines at the top of a Fountain file, and the text after them. */
export function fountainTitlePage(text: string): { keys: Record<string, string>; body: string } {
  const lines = text.split('\n')
  // A title page starts with one of its own keys. "FADE IN:" on the first line is the script.
  const first = /^([A-Za-z][\w ]*):/
    .exec(lines[0] ?? '')?.[1]
    ?.trim()
    .toLowerCase()
  if (!first || !TITLE_KEYS.has(first)) return { keys: {}, body: text }
  const keys: Record<string, string> = {}
  let key = ''
  let i = 0
  for (; i < lines.length && lines[i]!.trim(); i++) {
    const m = /^([A-Za-z][\w ]*):\s*(.*)$/.exec(lines[i]!)
    if (m) {
      key = m[1]!.trim().toLowerCase()
      keys[key] = m[2]!.trim()
    } else if (key) keys[key] = `${keys[key] ? `${keys[key]}\n` : ''}${lines[i]!.trim()}`
  }
  return { keys, body: lines.slice(i + 1).join('\n') }
}

/** A name in capitals as a name: `JEAN-LUC` is Jean-Luc. */
const nameCase = (s: string) =>
  s
    .toLocaleLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase())

/** A scene's title from its heading: `INT. RIVER LANDING - DAWN` is "River Landing". */
const titleOf = (heading: string) => nameCase(readHeading(heading).place || heading)

/**
 * A Fountain body cut into the binder: scenes at headings, chapters at top sections. A synopsis
 * right under a heading becomes the scene's synopsis.
 */
export function fountainNodes(body: string): { manuscript: ImportNode[]; cast: string[] } {
  const raw = body.split('\n')
  const lines = readScript(raw)
  const manuscript: ImportNode[] = []
  const cast = new Set<string>()
  let chapter: ImportNode | null = null
  let scene: { title: string; lines: string[]; synopsis: string[] } | null = null
  const flush = () => {
    if (!scene) return
    const text = scene.lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (text) {
      const into = chapter ? chapter.children : manuscript
      into.push({
        title: scene.title || `${into.length + 1}`,
        kind: 'scene',
        body: `${text}\n`,
        meta: scene.synopsis.length ? { synopsis: scene.synopsis.join(' ') } : {},
        children: [],
      })
    }
    scene = null
  }
  lines.forEach((l, i) => {
    if (l.role === 'section' && l.depth === 1) {
      flush()
      chapter = { title: nameCase(l.text) || l.text, kind: 'folder', meta: {}, children: [] }
      manuscript.push(chapter)
      return
    }
    if (l.role === 'heading') {
      flush()
      scene = { title: titleOf(l.text), lines: [], synopsis: [] }
    }
    scene ??= { title: '', lines: [], synopsis: [] }
    // A synopsis before anything but the heading is the scene's own.
    if (l.role === 'synopsis' && scene.lines.filter((x) => x.trim()).length <= 1) {
      scene.synopsis.push(l.text)
      return
    }
    if (l.role === 'character' && l.speaker) cast.add(l.speaker.toUpperCase())
    scene.lines.push(raw[i]!)
  })
  flush()
  return { manuscript, cast: [...cast] }
}

function scriptPlan(
  kind: 'fountain' | 'fdx',
  name: string,
  title: string,
  body: string,
  author?: string,
): ImportPlan {
  const { manuscript, cast } = fountainNodes(body)
  const entries: ImportEntry[] = cast.map((c) => ({
    kind: 'character',
    name: nameCase(c),
    body: '',
    data: {},
  }))
  return {
    kind,
    title: title || plainTitle(name),
    language: guessLanguage(body),
    type: 'novel',
    format: 'screenplay',
    ...(author ? { author } : {}),
    manuscript,
    notes: [],
    entries,
    files: [],
    labels: [],
    statuses: [],
    report: [],
  }
}

/** A Fountain file (`.fountain`, `.spmd`) as a screenplay. */
export function planFountain(name: string, data: Uint8Array): ImportPlan {
  const { keys, body } = fountainTitlePage(decode(data))
  return scriptPlan('fountain', name, (keys.title ?? '').replace(/[_*]/g, ''), body, keys.author)
}

// ---------------------------------------------------------------- Final Draft

const FDX_ROLE: Record<string, ScriptElement['role']> = {
  'scene heading': 'heading',
  shot: 'heading',
  action: 'action',
  general: 'action',
  'cast list': 'action',
  character: 'character',
  parenthetical: 'parenthetical',
  dialogue: 'dialogue',
  transition: 'transition',
  lyrics: 'lyric',
  'new act': 'section',
  'end of act': 'centered',
}

const entities = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_m, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')

const attr = (attrs: string, key: string) => new RegExp(`\\b${key}="([^"]*)"`).exec(attrs)?.[1]

/** A Final Draft file's script as Fountain, with its title and author from the title page. */
export function fdxToFountain(xml: string): { title: string; author: string; text: string } {
  const titlePage = /<TitlePage>([\s\S]*?)<\/TitlePage>/.exec(xml)?.[1] ?? ''
  const script = xml.replace(/<TitlePage>[\s\S]*?<\/TitlePage>/g, '')
  const elements: ScriptElement[] = []
  let current: { role: ScriptElement['role']; text: string; number?: string } | null = null
  let style = ''
  let dual = 0
  let cues = 0
  const tags = /<(\/?)(Paragraph|DualDialogue|Text)\b([^>]*?)(\/?)>|([^<]+)/g
  for (const m of script.matchAll(tags)) {
    const [, close, tag, attrs = '', selfClose, text] = m
    if (text !== undefined) {
      if (current) {
        const t = entities(text)
        const on = style.split('+')
        const marks = [
          on.includes('Italic') && '*',
          on.includes('Bold') && '**',
          on.includes('Underline') && '_',
        ].filter((x): x is string => !!x)
        current.text +=
          t.trim() && marks.length ? `${marks.join('')}${t}${[...marks].reverse().join('')}` : t
      }
      continue
    }
    if (tag === 'DualDialogue') {
      dual = close ? 0 : 1
      cues = 0
      continue
    }
    if (tag === 'Text') {
      style = close ? '' : (attr(attrs, 'Style') ?? '')
      if (selfClose) style = ''
      continue
    }
    // A paragraph: one element; the wrapper of dual dialogue has no type.
    if (!close) {
      const type = (attr(attrs, 'Type') ?? '').toLowerCase()
      const role = FDX_ROLE[type] ?? (type ? 'action' : null)
      current = role
        ? { role, text: '', ...(attr(attrs, 'Number') ? { number: attr(attrs, 'Number')! } : {}) }
        : null
      if (selfClose && current) {
        elements.push({ role: current.role, lines: [''] })
        current = null
      }
      continue
    }
    if (current) {
      const e: ScriptElement = { role: current.role, lines: current.text.split('\n') }
      if (current.number) e.number = current.number
      if (dual && e.role === 'character') e.dual = cues++ === 0 ? 'left' : 'right'
      else if (dual && elements.length) {
        const last = elements[elements.length - 1]!
        if (last.dual) e.dual = last.dual
      }
      if (e.role === 'section') e.depth = 1
      if (e.lines.some((l) => l.trim()) || e.role === 'action') elements.push(e)
      current = null
    }
  }
  const pageText = [...titlePage.matchAll(/<Text\b[^>]*>([^<]*)<\/Text>/g)]
    .map((m) => entities(m[1]!).trim())
    .filter(Boolean)
  const by = pageText.findIndex((t) => /^(written by|by|écrit par|scénario de|de)$/i.test(t))
  return {
    title: pageText[0] ?? '',
    author: by >= 0 ? (pageText[by + 1] ?? '') : '',
    text: writeFountain(elements.filter((e) => e.lines.join('').trim() || e.role !== 'action')),
  }
}

/** A Final Draft file (`.fdx`) as a screenplay. */
export function planFdx(name: string, data: Uint8Array): ImportPlan {
  const { title, author, text } = fdxToFountain(decode(data))
  return scriptPlan('fdx', name, title, text, author || undefined)
}

// ---------------------------------------------------------------- Scrivener's script mode

const HEADING_START = /^(?:INT|EXT|EST|INT\.?\/EXT|EXT\.?\/INT|I\/E)[.\s]/i
const isCue = (p: string) => {
  const name = p
    .replace(/\(.*?\)/g, '')
    .replace(/\^\s*$/, '')
    .trim()
  return (
    !p.includes('\n') &&
    name.length > 0 &&
    name.length <= 40 &&
    /\p{L}/u.test(name) &&
    name === name.toUpperCase() &&
    !HEADING_START.test(name) &&
    !/TO:$/.test(name)
  )
}
const isParen = (p: string) => /^\(.*\)$/.test(p.trim())

/**
 * Whether a document's text reads as a script, as Scrivener's script mode writes one into RTF:
 * each element its own paragraph, a scene heading, and names in capitals before their speech.
 */
export function looksLikeScript(text: string): boolean {
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
  const heading = paras.some((p) => HEADING_START.test(p))
  const names: string[] = []
  paras.forEach((p, i) => {
    const next = paras[i + 1]
    if (isCue(p) && next && !isCue(next) && !HEADING_START.test(next)) names.push(p.trim())
  })
  // Without a scene heading (a stage play), someone must speak twice: three short lines in
  // capitals alone are also the days of a diary, or headlines, in a scene of prose.
  const again = new Set(names).size < names.length
  return (heading && names.length >= 1) || (names.length >= 3 && again)
}

/** A script written one element a paragraph, as Fountain: each speech joined to its cue. */
export function scriptFromParagraphs(text: string): string {
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i]!.replace(/\\([*_#>!~=.\-[\]()])/g, '$1')
    if (isCue(p) && paras[i + 1] && !isCue(paras[i + 1]!) && !HEADING_START.test(paras[i + 1]!)) {
      const speech = [p]
      while (paras[i + 1] && isParen(paras[i + 1]!)) speech.push(paras[++i]!)
      if (paras[i + 1] && !isCue(paras[i + 1]!) && !HEADING_START.test(paras[i + 1]!))
        speech.push(paras[++i]!.replace(/\\([*_#>!~=.\-[\]()])/g, '$1'))
      out.push(speech.join('\n'))
    } else out.push(p)
  }
  return `${out.join('\n\n')}\n`
}

/** The format of a book whose draft is all scripts. */
export const SCRIPT_FORMAT: BookFormat = 'screenplay'
