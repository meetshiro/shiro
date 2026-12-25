import { findingId } from '../continuity'
import { normalizeQuote } from './ledger'
import { displayValue, factsOf, lookups, type Fact, type StoryData } from './data'
import type { Finding } from './findings'
import type { OrderKind } from './order'

/**
 * Who knows what (docs/analysis section 8): read from `knows` facts, kept and found, in story order
 * by default; the reader always in reading order, since the reader learns by turning pages.
 */

export interface Known {
  value: unknown
  stance: string
  how?: string
  /** The scene it was learned in. */
  from?: string
  quote?: string
  state: Fact['state']
  reading?: string
}

/** The position order a holder's knowledge follows: the reader's is always reading order. */
const orderFor = (subject: string, order: OrderKind) => (subject === 'reader' ? 'reading' : order)

/**
 * What each holder knows as of a scene: every `knows` at or before it (the latest stance of an
 * item wins) that no `until` has ended. `before: true` stops just before the scene, as Knowledge's
 * review reads a chapter "at its start".
 */
export function knowledgeAt(
  d: StoryData,
  scene: string,
  opts: { order?: OrderKind; before?: boolean; subjects?: string[] } = {},
): Map<string, Known[]> {
  const out = new Map<string, Known[]>()
  const want = opts.subjects ? new Set(opts.subjects) : null
  const facts = factsOf(d, 'knows').filter((f) => !want || want.has(f.subject))
  const ranked = new Map<string, ReturnType<ReturnType<typeof lookups>['order']>>()
  const orderOf = (k: OrderKind) => {
    let o = ranked.get(k)
    if (!o) ranked.set(k, (o = lookups(d).order(k)))
    return o
  }
  const latest = new Map<string, { f: Fact; r: number }>()
  for (const f of facts) {
    const o = orderOf(orderFor(f.subject, opts.order ?? 'story'))
    const here = o.rank(scene)
    if (here === null) continue
    const r = f.from ? o.rank(f.from) : -Infinity
    if (r === null || (opts.before ? r >= here : r > here)) continue
    if (f.until) {
      const u = o.rank(f.until)
      if (u !== null && u <= here) continue
    }
    const key = `${f.subject}\u0000${JSON.stringify(f.value)}`
    const was = latest.get(key)
    if (!was || r >= was.r) latest.set(key, { f, r })
  }
  for (const { f } of [...latest.values()].sort((a, b) => a.r - b.r)) {
    const list = out.get(f.subject) ?? []
    list.push({
      value: f.value,
      stance: f.stance ?? 'knows',
      ...(f.how ? { how: f.how } : {}),
      ...(f.from ? { from: f.from } : {}),
      ...(f.quote ? { quote: f.quote } : {}),
      state: f.state,
      ...(f.reading ? { reading: f.reading } : {}),
    })
    out.set(f.subject, list)
  }
  return out
}

/** What each character of a chapter knows at its start, as Knowledge's review reads it (8.3). */
export function knownAtStart(
  d: StoryData,
  scene: string,
  subjects: string[],
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): string {
  const k = knowledgeAt(d, scene, { before: true, subjects })
  const l = lookups(d)
  const lines: string[] = []
  for (const [subject, list] of k) {
    if (subject === 'reader') continue
    const name = l.entry.get(subject)?.name ?? subject
    const items = list
      .filter((x) => x.stance !== 'believes')
      .map((x) => {
        const where = x.from ? l.scene.get(x.from)?.title : undefined
        const stance = x.stance === 'knows' ? '' : ` (${x.stance})`
        return `${displayValue(d, x.value)}${stance}${where ? LEARNED[lang].replace('{where}', where) : ''}`
      })
    if (items.length) lines.push(`- ${name}: ${items.join('; ')}`)
  }
  return lines.join('\n') || NOTHING_YET[lang]
}

/** Where a character learned something, after it: ", learned in “The Harbour”". */
const LEARNED = {
  en: ', learned in "{where}"',
  fr: ', appris dans « {where} »',
  de: ', erfahren in „{where}“',
  es: ', descubierto en “{where}”',
  hi: ', “{where}” में पता चला',
  ja: '（「{where}」で知る）',
} as const
const NOTHING_YET = {
  en: 'nothing yet',
  fr: 'rien encore',
  de: 'noch nichts',
  es: 'nada todavía',
  hi: 'अभी कुछ नहीं',
  ja: 'まだ何もない',
}

/** The reader, as a row of who knows what. */
const READER = {
  en: 'The reader',
  fr: 'Le lecteur',
  de: 'Die Leser',
  es: 'El lector',
  hi: 'पाठक',
  ja: '読者',
}

/** Words of a statement as compared across scenes. */
const statementKey = (s: string) =>
  normalizeQuote(s)
    .replace(/[.!?;:,«»"“”。、！？「」『』।]+/g, '')
    .trim()

/**
 * Knowledge's review proposes a secret for each statement found in two scenes (8.1): a `knows`
 * or `uses` whose value names no secret or entry. Each proposal is a note-level finding of the
 * review, with the statement to make a secret of.
 */
export function statementProposals(
  d: StoryData,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): Finding[] {
  const scenes = new Map<string, { text: string; scenes: Set<string> }>()
  for (const f of [...factsOf(d, 'knows'), ...factsOf(d, 'uses')]) {
    if (typeof f.value !== 'string' || f.value.startsWith('entry:') || !f.scene) continue
    const key = statementKey(f.value)
    if (!key) continue
    const s = scenes.get(key) ?? { text: f.value, scenes: new Set<string>() }
    s.scenes.add(f.scene)
    scenes.set(key, s)
  }
  const l = lookups(d)
  const out: Finding[] = []
  for (const [key, s] of scenes) {
    if (s.scenes.size < 2) continue
    const passages = [...s.scenes].slice(0, 4).map((id) => ({
      scene: id,
      title: l.scene.get(id)?.title ?? id,
    }))
    out.push({
      id: findingId('knowledge-review', 'secret', key),
      check: 'knowledge-review',
      severity: 'note',
      message:
        lang === 'fr'
          ? `« ${s.text} » revient dans ${s.scenes.size} scènes. En faire un secret ?`
          : lang === 'de'
            ? `„${s.text}“ kommt in ${s.scenes.size} Szenen vor. Ein Geheimnis daraus machen?`
            : lang === 'es'
              ? `“${s.text}” aparece en ${s.scenes.size} escenas. ¿Convertirlo en un secreto?`
              : lang === 'hi'
                ? `“${s.text}” ${s.scenes.size} दृश्यों में आता है। इसे राज़ बनाएँ?`
                : lang === 'ja'
                  ? `「${s.text}」が${s.scenes.size}つのシーンに出てきます。秘密にしますか？`
                  : `“${s.text}” comes up in ${s.scenes.size} scenes. Make it a secret?`,
      passages,
      data: { secret: s.text },
      by: 'ai',
    })
  }
  return out
}

// ---------------------------------------------------------------- Who knows what (16.2)

export interface WhoKnowsCell {
  /** Where the holder first knows it, in the holder's order. */
  scene: string
  title: string
  stance: string
  how?: string
}

export interface WhoKnowsData {
  /** Secrets, by entry id. */
  columns: { id: string; label: string; truth?: string }[]
  /** Characters who know at least one, then the reader. */
  rows: { id: string; label: string }[]
  cells: Record<string, Record<string, WhoKnowsCell>>
  /** Where the reader knows more than the cast (dramatic irony), or less, per secret. */
  irony: Record<string, 'more' | 'less' | null>
}

/** The Who knows what matrix: characters and the reader by secret, where each learns it. */
export function whoKnows(
  d: StoryData,
  opts: { book?: string; lang?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' } = {},
): WhoKnowsData {
  const l = lookups(d)
  const secrets = d.entries.filter((e) => e.kind === 'secret')
  const columns = secrets.map((e) => ({
    id: e.id,
    label: e.name,
    ...(typeof e.data.truth === 'string' ? { truth: e.data.truth } : {}),
  }))
  const cells: WhoKnowsData['cells'] = {}
  const story = l.order('story')
  const reading = l.order('reading')
  const inBook = (scene: string) => !opts.book || l.scene.get(scene)?.book === opts.book
  for (const f of factsOf(d, 'knows')) {
    if (typeof f.value !== 'string' || !f.value.startsWith('entry:') || !f.scene) continue
    const secret = f.value.slice(6)
    if (!secrets.some((s) => s.id === secret) || !inBook(f.scene)) continue
    const o = f.subject === 'reader' ? reading : story
    const row = (cells[f.subject] ??= {})
    const was = row[secret]
    const r = o.rank(f.scene) ?? Infinity
    if (was && (o.rank(was.scene) ?? Infinity) <= r) continue
    row[secret] = {
      scene: f.scene,
      title: l.scene.get(f.scene)?.title ?? f.scene,
      stance: f.stance ?? 'knows',
      ...(f.how ? { how: f.how } : {}),
    }
  }
  const people = Object.keys(cells)
    .filter((s) => s !== 'reader')
    .map((id) => ({ id, label: l.entry.get(id)?.name ?? id }))
    .sort((a, b) => a.label.localeCompare(b.label))
  const rows = [...people, { id: 'reader', label: READER[opts.lang ?? 'en'] }]
  const irony: WhoKnowsData['irony'] = {}
  for (const c of columns) {
    const reader = cells.reader?.[c.id]
    const first = people
      .map((p) => cells[p.id]?.[c.id])
      .filter((x): x is WhoKnowsCell => !!x && x.stance !== 'believes')
      .map((x) => reading.rank(x.scene) ?? Infinity)
      .sort((a, b) => a - b)[0]
    const rr = reader ? (reading.rank(reader.scene) ?? Infinity) : Infinity
    irony[c.id] =
      first === undefined && rr === Infinity
        ? null
        : rr < (first ?? Infinity)
          ? 'more'
          : rr > (first ?? Infinity)
            ? 'less'
            : null
  }
  return { columns, rows, cells, irony }
}
