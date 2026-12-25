/**
 * Names Shiro finds in the text without a model, for the empty relationship map
 * (docs/world/relationship-map.md): a capitalised word or two that recurs in the middle of
 * sentences, is not an entry's name or alias, and is not a common word, a day or a month. Words at
 * the start of a sentence are capitalised anyway, so they only count once the name has been seen
 * in the middle of one.
 */

export interface NameCandidate {
  name: string
  /** The documents that name it, in the order given. */
  scenes: string[]
  /** Times it is named in the middle of a sentence. */
  count: number
}

/** Capitalised words that are not names, in English, French, German and Spanish. */
const COMMON = new Set(
  (
    'i a an the and but or if so then when where while what who why how this that these those ' +
    'he she it we they you his her its our their my your me him us them there here yes no not ' +
    'mr mrs ms miss sir madam dr captain lord lady saint st god oh ah ok ' +
    'monday tuesday wednesday thursday friday saturday sunday ' +
    'january february march april may june july august september october november december ' +
    'le la les un une des de du et ou mais si donc quand où que qui quoi comment ce cet cette ces ' +
    'il elle on nous vous ils elles je tu mon ma mes ton ta tes son sa ses notre votre leur leurs ' +
    'oui non pas monsieur madame mademoiselle dieu ' +
    'lundi mardi mercredi jeudi vendredi samedi dimanche ' +
    'janvier février mars avril mai juin juillet août septembre octobre novembre décembre ' +
    'der die das den dem des ein eine einen einem einer und aber oder wenn dann als wie wo was ' +
    'wer warum ich du er sie es wir ihr mein dein sein unser euer ja nein nicht herr frau gott ' +
    'montag dienstag mittwoch donnerstag freitag samstag sonntag ' +
    'januar februar märz juni juli oktober dezember ' +
    'el los las una unos unas y pero o cuando donde qué quién cómo este esta estos estas yo tú él ' +
    'ella nosotros ellos ellas mi tu su sí señor señora señorita don doña dios ' +
    'lunes martes miércoles jueves viernes sábado domingo ' +
    'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'
  ).split(' '),
)

/** German words before a noun: a capitalised word after one is a noun, not a name. */
const ARTICLES_DE = new Set(
  (
    'der die das den dem des ein eine einen einem einer eines kein keine keinen keinem keiner ' +
    'mein meine meinen meinem meiner dein deine seine seinen seinem seiner ihre ihren ihrem ' +
    'ihrer unser unsere diese dieser diesen diesem dieses jede jeder jedes im am zum zur vom beim'
  ).split(' '),
)

const NAME = /\p{Lu}[\p{Ll}\p{Lm}'’-]+(?:[ \u00a0]\p{Lu}[\p{Ll}\p{Lm}'’-]+){0,2}/gu

/** Markdown and markup that is not prose: links' targets, comments, CriticMarkup marks. */
function prose(body: string): string {
  return body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a: string, b?: string) => b ?? a)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>`~]/g, ' ')
}

export function nameCandidates(
  docs: { id: string; body: string }[],
  known: string[],
  opts: { minCount?: number; minScenes?: number; max?: number; lang?: string } = {},
): NameCandidate[] {
  const minCount = opts.minCount ?? 3
  const minScenes = opts.minScenes ?? 2
  const max = opts.max ?? 12
  const knownWords = new Set<string>()
  const knownNames = new Set<string>()
  for (const k of known) {
    const t = k.trim().toLowerCase()
    if (!t) continue
    knownNames.add(t)
    for (const w of t.split(/\s+/)) knownWords.add(w)
  }
  const strip = (s: string) => s.replace(/['’]s$/u, '').replace(/['’-]+$/u, '')
  const mid = new Map<string, number>()
  // German capitalises every noun: one seen after an article ("der Hafen") is not a name.
  const german = opts.lang?.toLowerCase().startsWith('de') ?? false
  const nouns = new Set<string>()
  const where = new Map<string, Set<string>>()
  const seenAt = (name: string, doc: string) => {
    const s = where.get(name) ?? new Set<string>()
    s.add(doc)
    where.set(name, s)
  }
  for (const d of docs) {
    for (const sentence of prose(d.body).split(/(?<=[.!?…:;])\s+|\n+|[«»“”"]/u)) {
      const text = sentence.trimStart()
      for (const m of text.matchAll(NAME)) {
        let name = strip(m[0].replace(/\u00a0/g, ' '))
        // A leading common word is the sentence's, not the name's: "The Harbour" stays out.
        const words = name.split(' ')
        while (words.length && COMMON.has(words[0]!.toLowerCase())) words.shift()
        name = words.join(' ')
        if (name.length < 2) continue
        const lower = name.toLowerCase()
        if (COMMON.has(lower) || knownNames.has(lower)) continue
        if (lower.split(' ').every((w) => knownWords.has(w))) continue
        if (german) {
          const before = /(\p{L}+)\s+$/u.exec(text.slice(0, m.index))?.[1]?.toLowerCase()
          if (before && ARTICLES_DE.has(before)) nouns.add(name.split(' ')[0]!)
        }
        const first = m.index === 0 && words.length === m[0].split(' ').length
        if (!first) mid.set(name, (mid.get(name) ?? 0) + 1)
        seenAt(name, d.id)
      }
    }
  }
  // A one-word name that is part of a longer candidate goes into it: "Aurèle" and "Aurèle Danz".
  const all = [...mid.keys()]
  const out: NameCandidate[] = []
  for (const name of all) {
    const count = mid.get(name)!
    if (nouns.has(name.split(' ')[0]!)) continue
    const scenes = docs.filter((d) => where.get(name)?.has(d.id)).map((d) => d.id)
    if (count < minCount || scenes.length < minScenes) continue
    const longer = all.find(
      (o) => o !== name && o.split(' ').includes(name) && (mid.get(o) ?? 0) >= minCount,
    )
    if (longer) continue
    out.push({ name, scenes, count })
  }
  return out
    .sort(
      (a, b) =>
        b.scenes.length - a.scenes.length || b.count - a.count || a.name.localeCompare(b.name),
    )
    .slice(0, max)
}
