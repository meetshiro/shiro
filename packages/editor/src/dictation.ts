import { ACCENTS } from '@shiro/core'
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import {
  applyRules,
  typographyRules,
  type TypographyLang,
  type TypographyOptions,
  type TypographyRule,
} from './typography'

/**
 * Dictation into the manuscript: what a recogniser heard, made into the writer's text at the
 * caret. Spoken punctuation and "new paragraph" become what they say, near misses of the book's
 * names are put right, the words join the sentence with the right space and capital, and the
 * language's typography applies as if typed. Nothing here listens; the app picks the recogniser.
 */

/** A piece of what was heard: words, a paragraph break, or "scratch that". */
export type Spoken = { kind: 'text'; text: string } | { kind: 'paragraph' } | { kind: 'scratch' }

interface Command {
  words: string[]
  /** Punctuation it stands for, a paragraph break, or undoing the last words. */
  does: string | 'paragraph' | 'scratch'
}

const APOS = "['’]"
const COMMANDS: Record<TypographyLang, Command[]> = {
  en: [
    { words: ['new paragraph', 'new line'], does: 'paragraph' },
    { words: ['scratch that', 'delete that'], does: 'scratch' },
    { words: ['full stop', 'period'], does: '.' },
    { words: ['comma'], does: ',' },
    { words: ['question mark'], does: '?' },
    { words: ['exclamation mark', 'exclamation point'], does: '!' },
    { words: ['semicolon', 'semi-colon'], does: ';' },
    { words: ['colon'], does: ':' },
    { words: ['ellipsis', 'dot dot dot'], does: '…' },
    { words: ['open quotes?', 'begin quotes?', 'close quotes?', 'end quotes?'], does: '"' },
    { words: ['em dash'], does: '—' },
  ],
  // A bare "point" is too common a word in French ("au point", "point de vue"): "point final".
  fr: [
    { words: ['nouveau paragraphe', 'à la ligne', 'nouvelle ligne'], does: 'paragraph' },
    { words: [`efface ça`, `annule ça`], does: 'scratch' },
    { words: [`point d${APOS}interrogation`], does: '?' },
    { words: [`point d${APOS}exclamation`], does: '!' },
    { words: ['points de suspension'], does: '…' },
    { words: ['point[- ]virgule'], does: ';' },
    { words: ['deux[- ]points'], does: ':' },
    { words: ['point final'], does: '.' },
    { words: ['virgule'], does: ',' },
    {
      words: [
        'ouvre[rz]? les guillemets',
        'ouvre[rz]? guillemets',
        'ferme[rz]? les guillemets',
        'ferme[rz]? guillemets',
      ],
      does: '"',
    },
    { words: ['tiret'], does: '—' },
  ],
  de: [
    { words: ['neuer absatz', 'neue zeile'], does: 'paragraph' },
    { words: ['lösch das', 'das löschen', 'streich das'], does: 'scratch' },
    { words: ['fragezeichen'], does: '?' },
    { words: ['ausrufezeichen'], does: '!' },
    { words: ['auslassungspunkte', 'punkt punkt punkt'], does: '…' },
    { words: ['semikolon', 'strichpunkt'], does: ';' },
    { words: ['doppelpunkt'], does: ':' },
    // "Punkt" alone, as German dictation software has it: "auf den Punkt" is rare in prose.
    { words: ['punkt'], does: '.' },
    { words: ['komma'], does: ',' },
    {
      words: [
        'anführungszeichen (?:auf|oben|unten|zu)?',
        'anführungsstriche (?:auf|zu)?',
        'zitat (?:anfang|ende)',
      ],
      does: '"',
    },
    { words: ['gedankenstrich'], does: '—' },
  ],
  es: [
    { words: ['nuevo párrafo', 'punto y aparte', 'nueva línea'], does: 'paragraph' },
    { words: ['borra eso', 'borrar eso', 'elimina eso'], does: 'scratch' },
    { words: ['signo de interrogación', 'interrogación'], does: '?' },
    { words: ['signo de exclamación', 'exclamación'], does: '!' },
    { words: ['puntos suspensivos'], does: '…' },
    { words: ['punto y coma'], does: ';' },
    { words: ['dos puntos'], does: ':' },
    // A bare "punto" is too common ("a punto de", "punto de vista"): "punto final", "punto y seguido".
    { words: ['punto final', 'punto y seguido'], does: '.' },
    { words: ['coma'], does: ',' },
    {
      words: ['abre comillas', 'abrir comillas', 'cierra comillas', 'cerrar comillas'],
      does: '"',
    },
    { words: ['raya'], does: '—' },
  ],
  // Hindi: the danda for a full stop, as Hindi voice typing has it ("पूर्ण विराम").
  hi: [
    {
      words: ['नया पैराग्राफ़', 'नया पैराग्राफ', 'नया अनुच्छेद', 'नई लाइन', 'नई पंक्ति'],
      does: 'paragraph',
    },
    { words: ['इसे मिटाओ', 'इसे मिटाएँ', 'इसे मिटाएं', 'इसे हटाओ'], does: 'scratch' },
    { words: ['प्रश्नवाचक चिह्न', 'प्रश्नवाचक चिन्ह', 'प्रश्न चिह्न', 'प्रश्न चिन्ह'], does: '?' },
    { words: ['विस्मयादिबोधक चिह्न', 'विस्मयादिबोधक चिन्ह', 'विस्मय चिह्न'], does: '!' },
    { words: ['तीन बिंदु', 'डॉट डॉट डॉट'], does: '…' },
    { words: ['अर्धविराम', 'अर्ध विराम'], does: ';' },
    { words: ['कोलन'], does: ':' },
    { words: ['पूर्ण विराम', 'पूर्णविराम', 'फ़ुल स्टॉप', 'फुल स्टॉप'], does: '।' },
    { words: ['अल्पविराम', 'अल्प विराम', 'कॉमा'], does: ',' },
    {
      words: ['उद्धरण चिह्न (?:शुरू|बंद)', 'उद्धरण चिन्ह (?:शुरू|बंद)', 'कोट (?:शुरू|बंद)'],
      does: '"',
    },
    { words: ['डैश'], does: '—' },
  ],
  // Japanese: the words Japanese dictation uses. "まる" and "てん" alone are too common in prose.
  // A longer command comes before a shorter one it starts with ("かぎかっこ閉じ", "かぎかっこ").
  ja: [
    { words: ['改行', '新しい段落'], does: 'paragraph' },
    { words: ['今のを消して', '今のを取り消し'], does: 'scratch' },
    { words: ['疑問符', 'はてなマーク', 'クエスチョンマーク'], does: '？' },
    { words: ['感嘆符', 'びっくりマーク', 'エクスクラメーションマーク'], does: '！' },
    { words: ['三点リーダー'], does: '…' },
    { words: ['句点'], does: '。' },
    { words: ['読点'], does: '、' },
    {
      words: ['かぎかっこ閉じ', 'かぎ括弧閉じ', 'かぎかっこ', 'かぎ括弧'],
      does: '"',
    },
    { words: ['ダッシュ'], does: '—' },
  ],
}

/** Punctuation a command stands for: it takes no space before it and replaces a weaker one. */
const MARK = /^[.,;:!?…—।。、？！]$/
/** Scripts written without spaces between words: no space joins words to them. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々〆。、「」『』？！]/u
const unspaced = (a: string, b: string) => UNSPACED.test(a.slice(-1)) || UNSPACED.test(b.charAt(0))

const matchers = new Map<TypographyLang, { regex: RegExp; does: string[] }>()
function matcher(lang: TypographyLang) {
  let m = matchers.get(lang)
  if (!m) {
    const list = COMMANDS[lang]
    // Recognisers sometimes punctuate around a spoken command ("said, comma."): `lead` is what
    // came before it, kept unless the command is punctuation itself; what came after is eaten.
    const alts = list.map((c) => `(${c.words.map((w) => w.replace(/ /g, '\\s+')).join('|')})`)
    // Japanese has no spaces: a command stands among the words it was heard with. Elsewhere it is
    // a word of its own (a Devanagari vowel sign is part of the word, not after it).
    const [lb, la] =
      lang === 'ja' ? ['', ''] : ['(?<![\\p{L}\\p{M}\\p{N}])', '(?![\\p{L}\\p{M}\\p{N}])']
    const regex = new RegExp(
      `([\\s,.;:!?、。]*)${lb}(?:${alts.join('|')})${la}[.,;:!?、。]?`,
      'giu',
    )
    m = { regex, does: list.map((c) => c.does) }
    matchers.set(lang, m)
  }
  return m
}

const SENTENCE_END = /[.!?…।。？！]["”»’」』)\]\s\u00a0\u202f]*$/

/** Splits what was heard into words and commands; spoken punctuation joins the words before it. */
export function spokenCommands(heard: string, lang: TypographyLang): Spoken[] {
  const { regex, does } = matcher(lang)
  const out: Spoken[] = []
  let text = ''
  let at = 0
  // Quotes open and close in turn; the first one opens.
  let quoteOpen = false
  let capital = false
  /** Just after an opening quote: the next word follows it with no space. */
  let glue = false
  const words = (s: string) => {
    let t = s.replace(/\s+/g, ' ')
    if (!t.trim()) return
    if (glue) t = t.trimStart()
    let piece =
      text && !glue && !/\s$/.test(text) && !/^\s/.test(t) && !unspaced(text, t) ? ` ${t}` : t
    glue = false
    if (capital) piece = piece.replace(/\p{L}/u, (c) => c.toUpperCase())
    capital = false
    text += piece
  }
  const flush = () => {
    if (text.trim()) out.push({ kind: 'text', text: text.trim() })
    text = ''
  }
  for (const m of heard.matchAll(regex)) {
    words(heard.slice(at, m.index))
    at = m.index + m[0].length
    const lead = m[1]!.replace(/\s+/g, '')
    const d = does[m.slice(2).findIndex((g) => g !== undefined)]!
    if (d !== '"' && !MARK.test(d)) text += lead
    if (d === 'paragraph' || d === 'scratch') {
      flush()
      out.push({ kind: d })
      capital = d === 'paragraph'
      continue
    }
    text = text.replace(/\s+$/, '')
    if (d === '"') {
      text += lead + (quoteOpen ? '"' : `${text && !unspaced(text, '') ? ' ' : ''}"`)
      quoteOpen = !quoteOpen
      glue = quoteOpen
      continue
    }
    // Whisper already punctuated what the command says, or something weaker: the command wins.
    text = text.replace(/[,.;:।、。]$/, '') + d
    capital = /[.!?…]$/.test(d)
  }
  words(heard.slice(at))
  flush()
  return out
}

// ---------------------------------------------------------------- names

/** A rough sound of a word: accents, doubled letters and spellings of one sound folded together. */
export function soundKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(ACCENTS, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/ck|q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/y/g, 'i')
    .replace(/(?<=.)h/g, '')
    .replace(/(.)\1+/g, '$1')
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(
        prev[j]! + 1,
        row[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    prev = row
  }
  return prev[b.length]!
}

const VOWEL = /^[aeiou]/
function close(heard: string, name: string): boolean {
  const a = soundKey(heard)
  const b = soundKey(name)
  if (a.length < 3 || b.length < 4) return false
  if (a[0] !== b[0] && !(VOWEL.test(a) && VOWEL.test(b))) return false
  const allowed = b.length <= 5 ? 1 : b.length <= 9 ? 2 : 3
  return distance(a, b) <= allowed
}

const WORD = /[\p{L}][\p{L}\p{M}'’-]*/gu

/**
 * Puts the book's names back where the recogniser came close: "Ailith" or "a lith" for Aelith,
 * "morwen" for Morwen. Only words the dictionary does not know are changed (`isWord`), so "Mary"
 * stays Mary beside a Mara; without a dictionary, only words the recogniser capitalised.
 */
export function snapNames(
  text: string,
  names: string[],
  isWord?: (word: string) => boolean,
): string {
  const tokens = [...text.matchAll(WORD)].map((m) => ({
    text: m[0],
    from: m.index,
    to: m.index + m[0].length,
  }))
  if (!tokens.length || !names.length) return text
  const known = new Set(names.map((n) => n.toLowerCase()))
  const terms = [...names].sort((a, b) => b.length - a.length)
  const unknown = (w: string) => (isWord ? !isWord(w) : /^\p{Lu}/u.test(w))
  const edits: { from: number; to: number; text: string }[] = []
  for (let i = 0; i < tokens.length; i++) {
    let hit: { n: number; text: string } | null = null
    for (const term of terms) {
      const size = term.split(/\s+/).length
      for (const n of [size, size + 1]) {
        const win = tokens.slice(i, i + n)
        if (win.length < n) continue
        // Only words spoken together: nothing but a space between them.
        if (win.some((t, k) => k && text.slice(win[k - 1]!.to, t.from) !== ' ')) continue
        const heard = win.map((t) => t.text).join(' ')
        const lower = heard.toLowerCase()
        if (heard === term) {
          hit = { n, text: term }
          break
        }
        // Another of the book's names, spelled right: never turned into this one.
        if (known.has(lower) && lower !== term.toLowerCase()) continue
        if (!win.some((t) => unknown(t.text))) continue
        if (lower === term.toLowerCase() || close(heard, term)) {
          hit = { n, text: term }
          break
        }
      }
      if (hit) break
    }
    if (!hit) continue
    const from = tokens[i]!.from
    const to = tokens[i + hit.n - 1]!.to
    if (text.slice(from, to) !== hit.text) edits.push({ from, to, text: hit.text })
    i += hit.n - 1
  }
  let out = text
  for (const e of edits.reverse()) out = out.slice(0, e.from) + e.text + out.slice(e.to)
  return out
}

// ---------------------------------------------------------------- joining the text

const PRONOUN_I = /^I(?:['’](?:m|d|ll|ve|s))?$/
const OPENS = /[\s([{«“‘「『\u00a0\u202f—–]$/

/**
 * Fits words into the sentence they land in: a space after the word before (none before
 * punctuation), a capital at the start of a sentence, and none in the middle of one. A recogniser
 * capitalises every phrase it hears; a word the dictionary knows in lower case loses the capital
 * mid-sentence, names keep theirs.
 */
export function fitDictated(
  before: string,
  text: string,
  opts: { names?: string[]; isWord?: (word: string) => boolean } = {},
): string {
  let t = text.trim()
  if (!t) return ''
  const start = !before.trim() || SENTENCE_END.test(before)
  const first = t.match(/\p{L}[\p{L}'’-]*/u)
  if (first && first.index === t.search(/\S/)) {
    const w = first[0]
    if (start) t = t.replace(/\p{L}/u, (c) => c.toUpperCase())
    else if (
      /^\p{Lu}\p{Ll}/u.test(w) &&
      !PRONOUN_I.test(w) &&
      !(opts.names ?? []).some((n) => n.split(/\s+/)[0] === w) &&
      opts.isWord?.(w.toLowerCase())
    )
      t = t.replace(/\p{L}/u, (c) => c.toLowerCase())
  }
  const glued = /^[,.;:!?…)\]}»”’।、。？！」』]/.test(t)
  return before && !glued && !OPENS.test(before) && !unspaced(before, t) ? ` ${t}` : t
}

/**
 * Types `text` after `before` (the paragraph up to the caret) through the typography rules, as
 * the keyboard would. A rule may reach back into `before` (a space before "!" in French): `back`
 * says how many of its characters the new text replaces.
 */
export function typeAfter(
  before: string,
  text: string,
  rules: TypographyRule[],
): { back: number; text: string } {
  let out = before
  let min = before.length
  for (const ch of text) {
    out += ch
    const hit = applyRules(out, rules)
    if (hit) {
      out = out.slice(0, hit.from) + hit.text
      min = Math.min(min, hit.from)
    }
  }
  // A rule that rewrote characters as they were ("“" after a space) changed nothing there.
  while (min < before.length && out[min] === before[min]) min++
  return { back: before.length - min, text: out.slice(min) }
}

export interface DictateOptions extends TypographyOptions {
  lang: TypographyLang
  /** Typography as the writer types; off leaves plain quotes and spaces. */
  typography: boolean
  /** The book's names and words, as spelled. */
  names: string[]
  /** Whether the dictionary knows a word; names, aliases and the style sheet count as known. */
  isWord?: (word: string) => boolean
}

/**
 * Puts what was heard into the text at the caret (over the selection), in one undo step.
 * Returns the range written, or null when nothing was (a "scratch that" alone).
 */
export function insertDictated(
  view: EditorView,
  pieces: Spoken[],
  opts: DictateOptions,
): { from: number; to: number } | null {
  const text = pieces.filter((p) => p.kind !== 'scratch')
  if (!text.length) return null
  const rules = opts.typography ? typographyRules(opts.lang, opts) : []
  const tr = view.state.tr
  if (!tr.selection.empty) tr.deleteSelection()
  let start = tr.selection.from
  let pos = start
  for (const p of text) {
    if (p.kind === 'paragraph') {
      const steps = tr.steps.length
      tr.split(pos)
      pos = tr.mapping.slice(steps).map(pos)
      continue
    }
    if (p.kind !== 'text') continue
    const $pos = tr.doc.resolve(pos)
    const before = $pos.parent.textBetween(0, $pos.parentOffset, undefined, '￼')
    const named = snapNames(p.text, opts.names, opts.isWord)
    const fitted = fitDictated(before, named, { names: opts.names, isWord: opts.isWord })
    const typed = typeAfter(before, fitted, rules)
    tr.insertText(typed.text, pos - typed.back, pos)
    start = Math.min(start, pos - typed.back)
    pos = pos - typed.back + typed.text.length
  }
  tr.setSelection(TextSelection.create(tr.doc, pos))
  view.dispatch(tr.scrollIntoView())
  return { from: start, to: pos }
}

// ---------------------------------------------------------------- what is still being heard

interface Hearing {
  text: string
  decos: DecorationSet
}

export const dictationKey = new PluginKey<Hearing>('shiroDictation')

/**
 * The words the recogniser is still hearing, greyed at the caret, outside the text and its undo
 * history; they become text once the recogniser settles on them.
 */
export const Dictation = Extension.create({
  name: 'shiroDictation',
  addProseMirrorPlugins() {
    return [
      new Plugin<Hearing>({
        key: dictationKey,
        state: {
          init: () => ({ text: '', decos: DecorationSet.empty }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(dictationKey) as string | undefined
            const text = meta ?? old.text
            if (meta === undefined && !tr.docChanged && !tr.selectionSet) return old
            if (!text) return { text, decos: DecorationSet.empty }
            const at = state.selection.to
            const $at = state.doc.resolve(at)
            const before = $at.parent.textBetween(0, $at.parentOffset, undefined, '￼')
            const shown = fitDictated(before, text)
            const deco = Decoration.widget(
              at,
              () => {
                const el = document.createElement('span')
                el.className = 'dictation-interim'
                el.textContent = shown
                el.setAttribute('aria-hidden', 'true')
                return el
              },
              { side: 1, key: `dictation:${shown}`, ignoreSelection: true },
            )
            return { text, decos: DecorationSet.create(state.doc, [deco]) }
          },
        },
        props: { decorations: (state) => dictationKey.getState(state)?.decos },
      }),
    ]
  },
})

/** Shows what is still being heard at the caret; an empty string clears it. */
export function setHearing(view: EditorView, text: string) {
  view.dispatch(view.state.tr.setMeta(dictationKey, text).setMeta('addToHistory', false))
}
