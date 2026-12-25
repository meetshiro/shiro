// The checks a Japanese manuscript goes through before it is sent (原稿チェック): how lines open,
// what closes them, doubled dashes and ellipses, half-width signs, unmatched brackets, and one word
// written two ways (表記ゆれ). Every rule is a convention of fiction, so each finding says what it
// would become and the writer decides. Words are never judged against a dictionary of right forms:
// the form this book uses most is the book's own.

/** What a finding about notation is about: its own line in the report's tooltip. */
export type ProofKind =
  | 'indent'
  | 'noIndent'
  | 'closing'
  | 'space'
  | 'even'
  | 'ellipsis'
  | 'double'
  | 'width'
  | 'unmatched'

export interface ProofHit {
  from: number
  to: number
  rule: 'notation' | 'variant'
  kind?: ProofKind
  /** What the stretch would read once fixed; absent when only the writer can tell. */
  fix?: string
}

const JA = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}ー々〆ヶ、。」』）…―'
const OPENS = '「『（〔［【〈《“〝'
const CLOSES = '」』）〕］】〉》”〟'
/** A line that takes no indent: speech, a bracket, a list or break sign. */
const FLAT = new RegExp(`^[${OPENS}―—…※＊*◇◆■□●○▽▼△▲☆★#＃・]`, 'u')

interface Rule {
  re: RegExp
  kind: ProofKind
  fix: (m: string) => string
}
const FULL: Record<string, string> = { '!': '！', '?': '？', ',': '、', '.': '。' }
const RULES: Rule[] = [
  // 「そうだ。」 is schoolbook; in print the bracket closes the sentence.
  { re: /。(?=[」』])/gu, kind: 'closing', fix: () => '' },
  { re: /(?<=[！？])。/gu, kind: 'closing', fix: () => '' },
  {
    re: new RegExp(`(?<=[！？!?])[ \u3000]+(?=[${CLOSES}])`, 'gu'),
    kind: 'closing',
    fix: () => '',
  },
  // A full-width space after ！ or ？ when the line goes on.
  {
    re: new RegExp(`[！？]+(?![！？!?\u3000 。、…‥―—\\s${CLOSES}]|$)`, 'gmu'),
    kind: 'space',
    fix: (m) => `${m}\u3000`,
  },
  // Ellipses and dashes go by two.
  { re: /…+/gu, kind: 'even', fix: (m) => (m.length % 2 ? `${m}…` : m) },
  { re: /‥+/gu, kind: 'even', fix: (m) => (m.length % 2 ? `${m}‥` : m) },
  { re: /―+/gu, kind: 'even', fix: (m) => (m.length % 2 ? `${m}―` : m) },
  {
    re: new RegExp(`(?<=[${JA}])—+(?=[${JA}]|$)`, 'gmu'),
    kind: 'even',
    fix: (m) => (m.length % 2 ? `${m}—` : m),
  },
  { re: /・{3,}|。{3,}|、{3,}/gu, kind: 'ellipsis', fix: () => '……' },
  { re: new RegExp(`(?<=[${JA}])\\.{3,}`, 'gu'), kind: 'ellipsis', fix: () => '……' },
  {
    re: /(?<![。、])(?:。。|、、|。、|、。)(?![。、])/gu,
    kind: 'double',
    fix: (m) => (m.includes('。') ? '。' : '、'),
  },
  // One half-width sign after Japanese; !? together stand upright in one square, so they stay.
  { re: new RegExp(`(?<=[${JA}])[!?](?![!?])`, 'gu'), kind: 'width', fix: (m) => FULL[m]! },
  { re: new RegExp(`(?<=[${JA}])[,.](?![.\\d])`, 'gu'), kind: 'width', fix: (m) => FULL[m]! },
  { re: /[\uff61-\uff9f]+/gu, kind: 'width', fix: (m) => m.normalize('NFKC') },
]

/**
 * One word, its ways of being written. Each is found where it stands for that word and not inside
 * another (事 in 仕事, とき in ときめく), which is what the lookarounds are for.
 */
const HIRA = '\\p{sc=Hiragana}'
const w = (form: string, before = '', after = ''): [string, RegExp] => [
  form,
  new RegExp(`${before && `(?<=${before})`}${form}${after && `(?=${after})`}`, 'gu'),
]
const AFTER_NOUN = '[がをはにもでのだなと、。…」]'
const VARIANTS: [string, RegExp][][] = [
  [w('出来', '', '[るたてずなまれ]'), ['でき', /(?<!ま)でき(?=[るたてずなまれ])/gu]],
  [
    w('事', `[${HIRA}]`, AFTER_NOUN),
    ['こと', /(?<=\p{sc=Hiragana})(?<!ま|ひと|み)こと(?=[がをはにもでのだなと、。…」])/gu],
  ],
  [w('時', '[るたのいな]', '[にはがもの、]'), w('とき', '[るたのいな]', '[にはがもの、]')],
  [w('為', '[るたのな]', '[にのだで、。]'), w('ため', '[るたのな]', '[にのだで、。]')],
  [w('様', '[のるたい]', '[なにだで]'), w('よう', '[のるたい]', '[なにだで]')],
  [w('下さ', '', '[いっ]'), w('くださ', '', '[いっ]')],
  [w('頂', '', '[いくけきこ]'), w('いただ', '', '[いくけきこ]')],
  [w('致し', '', '[まてた]'), w('いたし', '', '[まてた]')],
  [w('更に'), w('さらに')],
  [w('全て'), w('すべて')],
  [w('全く'), w('まったく')],
  [w('既に'), w('すでに')],
  [w('殆ど'), w('ほとんど')],
  [w('何故'), w('なぜ')],
  [w('勿論'), w('もちろん')],
  [w('暫く'), w('しばらく')],
  [w('漸く'), w('ようやく')],
  [w('丁度'), w('ちょうど')],
  [w('多分'), w('たぶん')],
  [w('沢山'), w('たくさん')],
  [w('一緒'), w('いっしょ')],
  [w('一つ'), w('ひとつ')],
  [w('分か', '', '[らりるれっ]'), ['わか', /(?<![か変])わか(?=[らりるっ])/gu]],
  [w('気付', '', '[いかきくけこ]'), w('気づ', '', '[いかきくけこ]')],
  [w('行な', '', '[いうわえっ]'), ['行', /行(?=[うわえ])/gu]],
  [w('貴方'), w('あなた')],
  [w('子供'), w('子ども'), w('こども')],
  [w('綺麗'), w('奇麗'), w('きれい')],
  [w('煙草'), w('タバコ'), w('たばこ')],
  [w('眼鏡'), w('メガネ'), w('めがね')],
  [w('珈琲'), w('コーヒー')],
]
/** A katakana word of three signs or more, with or without its closing long mark. */
const KATA = /[\u30a1-\u30faー]{3,}/gu

const inside = (at: number, ranges: readonly { from: number; to: number }[]) => {
  let lo = 0
  let hi = ranges.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const r = ranges[mid]!
    if (at < r.from) hi = mid - 1
    else if (at >= r.to) lo = mid + 1
    else return true
  }
  return false
}

/** Each form of each word a text writes more than one way, with how often: added over a book. */
export type VariantCounts = Record<string, number>

function eachVariant(
  text: string,
  skip: readonly { from: number; to: number }[],
  found: (word: string, form: string, at: number) => void,
) {
  VARIANTS.forEach((forms, i) => {
    for (const [form, re] of forms)
      for (const m of text.matchAll(re)) if (!inside(m.index, skip)) found(`${i}`, form, m.index)
  })
  for (const m of text.matchAll(KATA))
    if (!inside(m.index, skip)) found(m[0].replace(/ー$/, ''), m[0], m.index)
}

/** How often a text writes each form, outside speech: a character may talk in their own way. */
export function variantCounts(
  text: string,
  speech: readonly { from: number; to: number }[] = [],
): VariantCounts {
  const out: VariantCounts = {}
  eachVariant(text, speech, (word, form) => {
    const k = `${word}\t${form}`
    out[k] = (out[k] ?? 0) + 1
  })
  return out
}

/** The speech in a text, one paragraph a line: what stands between 「 and 」, or 『 and 』. */
export function speechIn(text: string): { from: number; to: number }[] {
  return [...text.matchAll(/「[^」\n]*」?|『[^』\n]*』?/gu)].map((m) => ({
    from: m.index,
    to: m.index + m[0].length,
  }))
}

/**
 * What a Japanese text, one paragraph a line, would have corrected. `book` counts the whole book's
 * forms (`variantCounts`), so a scene is held to what the book does elsewhere.
 */
export function proofJapanese(text: string, book?: VariantCounts): ProofHit[] {
  const out: ProofHit[] = []
  const speech = speechIn(text)
  const note = (from: number, to: number, kind: ProofKind, fix?: string) =>
    out.push({ from, to, rule: 'notation', kind, ...(fix === undefined ? {} : { fix }) })

  // ---- how lines open: only when the text indents at all (a web serial may not), the odd ones.
  const lines: { from: number; line: string }[] = []
  for (let at = 0; at <= text.length;) {
    const end = text.indexOf('\n', at)
    const to = end < 0 ? text.length : end
    if (/[\p{L}\p{N}]/u.test(text.slice(at, to))) lines.push({ from: at, line: text.slice(at, to) })
    at = to + 1
  }
  const japanese = lines.filter((l) => new RegExp(`[${JA}]`, 'u').test(l.line))
  const told = japanese.filter((l) => !FLAT.test(l.line.trimStart()))
  const indented = told.filter((l) => l.line.startsWith('　'))
  if (indented.length * 2 > told.length)
    for (const l of told)
      if (!l.line.startsWith('\u3000')) note(l.from, l.from + 1, 'indent', `\u3000${l.line[0]}`)
  const spoken = japanese.filter((l) => /^\u3000*[「『]/u.test(l.line))
  const pushed = spoken.filter((l) => l.line.startsWith('　'))
  if (pushed.length * 2 <= spoken.length)
    for (const l of pushed) note(l.from, l.from + 1, 'noIndent', '')

  // ---- signs
  for (const { re, kind, fix } of RULES)
    for (const m of text.matchAll(re)) {
      const to = fix(m[0])
      if (to !== m[0]) note(m.index, m.index + m[0].length, kind, to)
    }

  // ---- brackets, paragraph by paragraph; speech may open again on a new line without closing.
  for (const { from, line } of lines) {
    const open: { c: string; at: number }[] = []
    for (const m of line.matchAll(new RegExp(`[${OPENS}${CLOSES}]`, 'gu'))) {
      const o = OPENS.indexOf(m[0])
      if (o >= 0) {
        open.push({ c: CLOSES[o]!, at: m.index })
        continue
      }
      if (open[open.length - 1]?.c === m[0]) open.pop()
      else if (open.some((x) => x.c === m[0])) {
        while (open[open.length - 1]!.c !== m[0]) {
          const x = open.pop()!
          note(from + x.at, from + x.at + 1, 'unmatched')
        }
        open.pop()
      } else note(from + m.index, from + m.index + 1, 'unmatched')
    }
    for (const x of open) note(from + x.at, from + x.at + 1, 'unmatched')
  }

  // ---- one word, two ways
  const words = new Map<string, Map<string, number[]>>()
  eachVariant(text, speech, (word, form, at) => {
    const forms = words.get(word) ?? new Map<string, number[]>()
    words.set(word, forms)
    forms.set(form, [...(forms.get(form) ?? []), at])
  })
  const elsewhere = new Map<string, Map<string, number>>()
  for (const [k, n] of Object.entries(book ?? {})) {
    const [word, form] = k.split('\t') as [string, string]
    if (!words.has(word)) continue
    const m = elsewhere.get(word) ?? new Map<string, number>()
    elsewhere.set(word, m.set(form, n))
  }
  for (const [word, forms] of words) {
    const totals = new Map<string, number>()
    for (const [f, ats] of forms) totals.set(f, ats.length)
    // The book's counts hold this scene too, as last saved: the larger figure stands.
    for (const [f, n] of elsewhere.get(word) ?? []) totals.set(f, Math.max(n, totals.get(f) ?? 0))
    if (totals.size < 2) continue
    const main = [...totals].reduce((a, b) => (b[1] > a[1] ? b : a))[0]
    for (const [form, ats] of forms)
      if (form !== main)
        for (const at of ats)
          out.push({ from: at, to: at + form.length, rule: 'variant', fix: main })
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to)
}
