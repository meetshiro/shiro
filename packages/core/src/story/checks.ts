import { linkTarget, sceneInfo } from '../meta'
import { findingId } from '../continuity'
import { isPerBook } from '../world/facts'
import {
  displayValue,
  factsOf,
  heldAt,
  lookups,
  meansDead,
  normalizeValue,
  timeOf,
  type Fact,
  type StoryData,
  type StoryEntry,
  type StoryScene,
} from './data'
import { factTypeOf, isProgression } from './facts'
import { exemptAt, marksIn, outOfTime } from './marks'
import { SEVERITIES, type Finding, type Severity } from './findings'
import type { OrderKind } from './order'
import { parsePosition } from './position'
import { tooFar } from './travel'
import { formatDistance, readTravel } from '../world/maps'
import { holds, runQuery, valueAt, type Item } from './query/eval'
import { parseCondition, readQuery, type ParseOptions } from './query/parse'
import type { Cond, Query } from './query/types'

/**
 * Checks (docs/analysis section 13): templates and queries that need no model, run on every
 * change in milliseconds. Today's continuity kinds are templates and keep today's finding ids, so
 * dismissals still hold: `place` is `one-place`, `death` is `not-after-death`, `age` is `only-up`
 * on `age`.
 */

export interface CheckDef {
  id: string
  title: string
  titleFr?: string
  titleDe?: string
  titleEs?: string
  titleHi?: string
  titleJa?: string
  severity: Severity
  /** A template and its parameters. */
  template?: string
  params?: Record<string, unknown>
  /** Or a query check: `for` the items, `expect` of each (or `count <op> n` over all). */
  for?: Query
  expect?: Cond | { count: { op: string; n: number } }
  message?: string
  messageFr?: string
  messageDe?: string
  messageEs?: string
  messageHi?: string
  messageJa?: string
  order?: OrderKind
  /** The books it applies to (4.3); every book when absent. */
  books?: string[]
  /** Where it was declared. */
  from?: string
  /** Shiro's own. */
  builtin?: boolean
  /**
   * Run by a plugin's script (20.2): the plugin's id and the id it registered, a script check or,
   * with `template`, a template the check fills in. Rule runs leave these to the app.
   */
  script?: { plugin: string; id: string; template?: boolean }
}

export interface CheckContext {
  d: StoryData
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  check: CheckDef
}

type Raw = Omit<Finding, 'check' | 'severity' | 'by' | 'message'> & {
  vars: Record<string, string>
  en: string
  fr: string
  de: string
  es: string
  hi: string
  ja: string
}

/** A check's own title in a language, else its English one. */
export const checkTitle = (def: CheckDef, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string =>
  ({
    en: undefined,
    fr: def.titleFr,
    de: def.titleDe,
    es: def.titleEs,
    hi: def.titleHi,
    ja: def.titleJa,
  })[lang] ?? def.title

/** A check's own message in a language, else its English one; none for a template's own words. */
const checkMessage = (
  def: CheckDef,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string | undefined =>
  ({
    en: undefined,
    fr: def.messageFr,
    de: def.messageDe,
    es: def.messageEs,
    hi: def.messageHi,
    ja: def.messageJa,
  })[lang] ?? def.message

export interface ParamDef {
  id: string
  type: 'fact' | 'query' | 'number' | 'entry' | 'text' | 'speeds'
  optional?: boolean
}

export interface CheckTemplate {
  id: string
  params: ParamDef[]
  run(c: CheckContext): Raw[]
}

// ---------------------------------------------------------------- helpers

const fill = (t: string, vars: Record<string, string>) =>
  t.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k: string) => vars[k] ?? '')
const passage = (s: StoryScene, quote?: string) => ({
  scene: s.id,
  title: s.title,
  ...(quote ? { quote } : {}),
})
const scenesOf = (d: StoryData) => lookups(d).scenes
const sceneOf = (d: StoryData, id: string | undefined) =>
  id ? lookups(d).scene.get(id) : undefined
const clean = (s: string) => s.replace(/\[\[|\]\]/g, '').trim()

/** Today's name resolution: an entry by its exact name or an alias, else the name as written. */
function exactName(d: StoryData, raw: string): string {
  const n = clean(linkTarget(raw) ?? raw).toLowerCase()
  const e = d.entries.find(
    (x) => x.name.toLowerCase() === n || x.aliases.some((a) => a.toLowerCase() === n),
  )
  return e?.name ?? clean(linkTarget(raw) ?? raw)
}

function factParam(c: CheckContext, key = 'fact'): string {
  const v = c.check.params?.[key]
  return typeof v === 'string' ? v : ''
}

function queryParam(c: CheckContext, key: string): Query | null {
  const v = c.check.params?.[key]
  return v === undefined ? null : readQuery(v, entryIds(c.d))
}

export function entryIds(d: StoryData): ParseOptions {
  return {
    entryId: (n) => {
      const e = lookups(d).byName(n)
      return e ? `entry:${e.id}` : null
    },
  }
}

const nameOf = (d: StoryData, id: string) => lookups(d).entry.get(id)?.name ?? id

/** Each entry's facts of one type in the check's order, numbers only. */
function numberSteps(c: CheckContext, fact: string) {
  const d = c.d
  const order = lookups(d).order(c.check.order ?? factTypeOf(d.types, fact).order)
  const out: {
    e: StoryEntry
    steps: { value: number; from?: string; book?: number; scene?: string; quote?: string }[]
  }[] = []
  // The facts are gathered once and sorted by entry: gathered again for each entry, the check
  // cost entries x entries x scenes.
  const bySubject = new Map<string, Fact[]>()
  for (const f of factsOf(d, fact)) {
    if (f.derived) continue
    const list = bySubject.get(f.subject)
    if (list) list.push(f)
    else bySubject.set(f.subject, [f])
  }
  for (const e of d.entries) {
    const raw = e.data[fact]
    const facts = bySubject.get(e.id) ?? []
    const steps = facts
      .map((f) => ({ f, n: Number.parseFloat(String(f.value)) }))
      .filter((x) => Number.isFinite(x.n))
      .map((x) => ({
        value: x.n,
        ...(x.f.from ? { from: x.f.from } : {}),
        ...(isPerBook(raw) ? { book: bookNo(d, x.f.from) } : {}),
        ...(x.f.scene ? { scene: x.f.scene } : {}),
        ...(x.f.quote ? { quote: x.f.quote } : {}),
      }))
      .map((s, i) => ({ s, i, r: s.from ? (order.rank(s.from) ?? Infinity) : -Infinity }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .map((x) => x.s)
    if (steps.length > 1) out.push({ e, steps })
  }
  return out
}

function bookNo(d: StoryData, from: string | undefined): number {
  if (!from) return 1
  const p = parsePosition(from)
  if (p?.kind === 'book') return (d.books.findIndex((b) => b.id === p.book) ?? 0) + 1
  const s = p?.kind === 'scene' ? sceneOf(d, p.scene) : undefined
  return s ? d.books.findIndex((b) => b.id === s.book) + 1 : 1
}

function castOf(d: StoryData, s: StoryScene): StoryEntry[] {
  const info = sceneInfo({ meta: s.meta })
  const l = lookups(d)
  return info.cast.map((n) => l.byName(n)).filter((e): e is StoryEntry => !!e)
}

// ---------------------------------------------------------------- templates

const onePlace: CheckTemplate = {
  id: 'one-place',
  params: [{ id: 'who', type: 'query', optional: true }],
  run({ d }) {
    const out: Raw[] = []
    // Within each book, in reading order, as today: the pair of scenes and the story time as written.
    for (const b of d.books) {
      const seen = new Map<string, { place: string; scene: StoryScene }>()
      for (const s of b.scenes) {
        const info = sceneInfo({ meta: s.meta })
        const time = info.storyTime?.trim()
        const place = info.location ? exactName(d, info.location) : ''
        if (!time || !place) continue
        for (const c of info.cast) {
          const who = exactName(d, c)
          const k = `${who.toLowerCase()}@${time.toLowerCase()}`
          const prev = seen.get(k)
          if (prev && prev.place !== place) {
            const e = lookups(d).byName(who)
            out.push({
              id: findingId('place', who, time, prev.scene.id, s.id),
              passages: [passage(prev.scene), passage(s)],
              ...(e ? { subjects: [e.id] } : {}),
              vars: { subject: who, a: prev.place, b: place, time },
              en: '{{subject}} is in {{a}} and in {{b}} at {{time}}.',
              fr: '{{subject}} est à {{a}} et à {{b}} à {{time}}.',
              de: '{{subject}} ist zugleich in {{a}} und in {{b}} ({{time}}).',
              es: '{{subject}} está a la vez en {{a}} y en {{b}} ({{time}}).',
              hi: '{{subject}} {{time}} पर {{a}} में भी है और {{b}} में भी।',
              ja: '{{subject}}は{{time}}に{{a}}と{{b}}の両方にいます。',
            })
          } else seen.set(k, { place, scene: s })
        }
      }
    }
    return out
  },
}

const notAfterDeath: CheckTemplate = {
  id: 'not-after-death',
  params: [],
  run({ d }) {
    const out: Raw[] = []
    for (const e of d.entries) {
      const names = [e.name, ...e.aliases].map((n) => n.toLowerCase())
      const inCast = (s: StoryScene) =>
        sceneInfo({ meta: s.meta }).cast.some((c) => names.includes(clean(c).toLowerCase()))
      // From a book on (today's): on stage in a later book than the one the death is in.
      for (const field of ['life', 'died']) {
        const v = e.data[field]
        if (!isPerBook(v)) continue
        const died = Object.entries(v)
          .map(([k, x]) => ({ book: Number(k), x }))
          .sort((a, b) => a.book - b.book)
          .find((s) =>
            field === 'died'
              ? s.x !== null && s.x !== '' && s.x !== false
              : meansDead(String(s.x ?? '')),
          )
        if (!died) continue
        d.books.forEach((b, i) => {
          if (i + 1 <= died.book) return
          const on = b.scenes.filter(inCast)
          if (on.length)
            out.push({
              id: findingId('death', e.id, i + 1),
              passages: on.map((s) => passage(s)),
              subjects: [e.id],
              vars: { subject: e.name, book: String(died.book) },
              en: '{{subject}} died in book {{book}} but is on stage here.',
              fr: '{{subject}} est mort·e dans le livre {{book}} mais est en scène ici.',
              de: '{{subject}} ist in Band {{book}} gestorben, kommt hier aber vor.',
              es: '{{subject}} murió en el libro {{book}}, pero aparece aquí.',
              hi: '{{subject}} की मृत्यु किताब {{book}} में हो चुकी है, फिर भी यहाँ दृश्य में मौजूद है।',
              ja: '{{subject}}は第{{book}}巻で死亡していますが、ここに登場しています。',
            })
        })
        break
      }
      // From a scene on (new): in the cast after the scene where `life` means dead.
      const status = e.data.life
      if (isProgression(status)) {
        const step = status.find((s) => meansDead(String(s.value ?? '')) && s.from)
        const order = lookups(d).order('story')
        const r = step?.from ? order.rank(step.from) : null
        if (step && r !== null) {
          const on = order.scenes
            .map((id) => sceneOf(d, id)!)
            .filter((s) => s && (order.rank(s.id) ?? -1) > r && inCast(s))
          const where = sceneOf(
            d,
            parsePosition(step.from!)?.kind === 'scene' ? step.from : undefined,
          )
          if (on.length)
            out.push({
              id: findingId('death', e.id, step.from!),
              passages: on.map((s) => passage(s)),
              subjects: [e.id],
              vars: { subject: e.name, scene: where?.title ?? '' },
              en: '{{subject}} dies in {{scene}} but is on stage later.',
              fr: '{{subject}} meurt dans {{scene}} mais est en scène plus tard.',
              de: '{{subject}} stirbt in {{scene}}, kommt später aber noch vor.',
              es: '{{subject}} muere en {{scene}}, pero aparece más adelante.',
              hi: '{{subject}} की मृत्यु {{scene}} में होती है, फिर भी बाद के दृश्यों में मौजूद है।',
              ja: '{{subject}}は「{{scene}}」で死亡しますが、その後も登場しています。',
            })
        }
      }
      // A death at a story time: on stage at a later story time.
      const died = e.data.died
      const dt = timeOf(d, died)
      if (dt) {
        const on = scenesOf(d).filter((s) => {
          const t = lookups(d).time(s.id)
          return t && t.kind === dt.kind && t.start > dt.start && inCast(s)
        })
        if (on.length)
          out.push({
            id: findingId('death', e.id, String(died)),
            passages: on.map((s) => passage(s)),
            subjects: [e.id],
            vars: { subject: e.name, time: String(died) },
            en: '{{subject}} dies at {{time}} but is on stage later.',
            fr: '{{subject}} meurt à {{time}} mais est en scène plus tard.',
            de: '{{subject}} stirbt ({{time}}), kommt später aber noch vor.',
            es: '{{subject}} muere ({{time}}), pero aparece más adelante.',
            hi: '{{subject}} की मृत्यु {{time}} पर होती है, फिर भी बाद के दृश्यों में मौजूद है।',
            ja: '{{subject}}は{{time}}に死亡しますが、その後も登場しています。',
          })
      }
    }
    return out
  },
}

function monotone(id: 'only-up' | 'only-down'): CheckTemplate {
  return {
    id,
    params: [{ id: 'fact', type: 'fact' }],
    run(c) {
      const fact = factParam(c) || 'age'
      const out: Raw[] = []
      for (const { e, steps } of numberSteps(c, fact))
        for (let i = 1; i < steps.length; i++) {
          const a = steps[i - 1]!
          const b = steps[i]!
          const wrong = id === 'only-up' ? b.value < a.value : b.value > a.value
          if (!wrong) continue
          const perBook = a.book !== undefined && b.book !== undefined
          // Today's age finding: the two books, as before.
          const fid =
            perBook && fact === 'age' && id === 'only-up'
              ? findingId('age', e.id, a.book!, b.book!)
              : findingId(id, fact, e.id, a.from ?? '', b.from ?? '')
          const sa = sceneOf(c.d, a.scene)
          const sb = sceneOf(c.d, b.scene)
          out.push({
            id: fid,
            passages: [
              ...(sa ? [passage(sa, a.quote)] : []),
              ...(sb ? [passage(sb, b.quote)] : []),
            ],
            subjects: [e.id],
            vars: {
              subject: e.name,
              fact,
              a: String(a.value),
              b: String(b.value),
              x: String(a.book ?? sa?.title ?? ''),
              y: String(b.book ?? sb?.title ?? ''),
            },
            en:
              perBook && fact === 'age'
                ? '{{subject}} is {{a}} in book {{x}} and {{b}} in book {{y}}.'
                : id === 'only-up'
                  ? '{{subject}}’s {{fact}} goes down from {{a}} to {{b}}.'
                  : '{{subject}}’s {{fact}} goes up from {{a}} to {{b}}.',
            fr:
              perBook && fact === 'age'
                ? '{{subject}} a {{a}} ans dans le livre {{x}} et {{b}} dans le livre {{y}}.'
                : id === 'only-up'
                  ? '{{fact}} de {{subject}} baisse de {{a}} à {{b}}.'
                  : '{{fact}} de {{subject}} monte de {{a}} à {{b}}.',
            de:
              perBook && fact === 'age'
                ? '{{subject}} ist in Band {{x}} {{a}} und in Band {{y}} {{b}}.'
                : id === 'only-up'
                  ? '{{fact}} von {{subject}} sinkt von {{a}} auf {{b}}.'
                  : '{{fact}} von {{subject}} steigt von {{a}} auf {{b}}.',
            es:
              perBook && fact === 'age'
                ? '{{subject}} tiene {{a}} años en el libro {{x}} y {{b}} en el libro {{y}}.'
                : id === 'only-up'
                  ? '{{fact}} de {{subject}} baja de {{a}} a {{b}}.'
                  : '{{fact}} de {{subject}} sube de {{a}} a {{b}}.',
            hi:
              perBook && fact === 'age'
                ? 'किताब {{x}} में {{subject}} की आयु {{a}} है और किताब {{y}} में {{b}}।'
                : id === 'only-up'
                  ? '{{subject}} के {{fact}} का मान {{a}} से घटकर {{b}} हो जाता है।'
                  : '{{subject}} के {{fact}} का मान {{a}} से बढ़कर {{b}} हो जाता है।',
            ja:
              perBook && fact === 'age'
                ? '{{subject}}は第{{x}}巻で{{a}}歳、第{{y}}巻で{{b}}歳です。'
                : id === 'only-up'
                  ? '{{subject}}の{{fact}}が{{a}}から{{b}}に下がっています。'
                  : '{{subject}}の{{fact}}が{{a}}から{{b}}に上がっています。',
          })
        }
      return out
    },
  }
}

const neverChanges: CheckTemplate = {
  id: 'never-changes',
  params: [{ id: 'fact', type: 'fact' }],
  run(c) {
    const fact = factParam(c)
    const out: Raw[] = []
    const by = new Map<string, Fact[]>()
    for (const f of factsOf(c.d, fact)) by.set(f.subject, [...(by.get(f.subject) ?? []), f])
    for (const [subject, list] of by) {
      const values = [
        ...new Map(
          list.map((f) => [JSON.stringify(normalizeValue(c.d, f.value)).toLowerCase(), f]),
        ).values(),
      ]
      if (values.length < 2) continue
      const [a, b] = values as [Fact, Fact]
      const sa = sceneOf(c.d, a.scene)
      const sb = sceneOf(c.d, b.scene)
      out.push({
        id: findingId('never-changes', fact, subject, String(a.value), String(b.value)),
        passages: [...(sa ? [passage(sa, a.quote)] : []), ...(sb ? [passage(sb, b.quote)] : [])],
        subjects: [subject],
        restsOn: values.filter((f) => f.state === 'found' && f.reading).map((f) => f.reading!),
        vars: {
          subject: nameOf(c.d, subject),
          fact,
          a: displayValue(c.d, a.value),
          b: displayValue(c.d, b.value),
        },
        en: '{{subject}}’s {{fact}} is {{a}} and also {{b}}.',
        fr: '{{fact}} de {{subject}} est {{a}} et aussi {{b}}.',
        de: '{{fact}} von {{subject}} ist {{a}} und auch {{b}}.',
        es: '{{fact}} de {{subject}} es {{a}} y también {{b}}.',
        hi: '{{subject}} के {{fact}} का मान {{a}} भी है और {{b}} भी।',
        ja: '{{subject}}の{{fact}}が{{a}}にも{{b}}にもなっています。',
      })
    }
    return out
  },
}

const within: CheckTemplate = {
  id: 'within',
  params: [
    { id: 'fact', type: 'fact' },
    { id: 'min', type: 'number', optional: true },
    { id: 'max', type: 'number', optional: true },
  ],
  run(c) {
    const fact = factParam(c)
    const min = typeof c.check.params?.min === 'number' ? c.check.params.min : null
    const max = typeof c.check.params?.max === 'number' ? c.check.params.max : null
    const out: Raw[] = []
    for (const f of factsOf(c.d, fact)) {
      const n = Number.parseFloat(String(f.value))
      if (!Number.isFinite(n) || ((min === null || n >= min) && (max === null || n <= max)))
        continue
      const s = sceneOf(c.d, f.scene)
      out.push({
        id: findingId('within', fact, f.subject, f.from ?? '', n),
        passages: s ? [passage(s, f.quote)] : [],
        subjects: [f.subject],
        ...(f.state === 'found' && f.reading ? { restsOn: [f.reading] } : {}),
        vars: {
          subject: nameOf(c.d, f.subject),
          fact,
          value: String(n),
          min: String(min ?? ''),
          max: String(max ?? ''),
        },
        en:
          min !== null && n < min
            ? '{{subject}}’s {{fact}} is {{value}}, below {{min}}.'
            : '{{subject}}’s {{fact}} is {{value}}, above {{max}}.',
        fr:
          min !== null && n < min
            ? '{{fact}} de {{subject}} vaut {{value}}, sous {{min}}.'
            : '{{fact}} de {{subject}} vaut {{value}}, au-dessus de {{max}}.',
        de:
          min !== null && n < min
            ? '{{fact}} von {{subject}} ist {{value}}, unter {{min}}.'
            : '{{fact}} von {{subject}} ist {{value}}, über {{max}}.',
        es:
          min !== null && n < min
            ? '{{fact}} de {{subject}} es {{value}}, por debajo de {{min}}.'
            : '{{fact}} de {{subject}} es {{value}}, por encima de {{max}}.',
        hi:
          min !== null && n < min
            ? '{{subject}} के {{fact}} का मान {{value}} है, {{min}} से कम।'
            : '{{subject}} के {{fact}} का मान {{value}} है, {{max}} से ज़्यादा।',
        ja:
          min !== null && n < min
            ? '{{subject}}の{{fact}}は{{value}}で、{{min}}を下回っています。'
            : '{{subject}}の{{fact}}は{{value}}で、{{max}}を上回っています。',
      })
    }
    return out
  },
}

const stillHolds: CheckTemplate = {
  id: 'still-holds',
  params: [
    { id: 'fact', type: 'fact' },
    { id: 'where', type: 'query' },
  ],
  run(c) {
    const fact = factParam(c)
    const where = queryParam(c, 'where')
    if (!fact || !where) return []
    const out: Raw[] = []
    for (const it of runQuery(c.d, where).items) {
      if (it.source !== 'scenes') continue
      const info = sceneInfo({ meta: it.scene.meta })
      const who = [...castOf(c.d, it.scene), ...(info.pov ? [lookups(c.d).byName(info.pov)] : [])]
      const seen = new Set<string>()
      for (const e of who) {
        if (!e || seen.has(e.id)) continue
        seen.add(e.id)
        // Kept steps and facts found in earlier scenes, until a reading ends them (12).
        const held = heldAt(c.d, fact, e.id, it.scene.id, c.check.order)
        const vals = held.flatMap((f) => (Array.isArray(f.value) ? f.value : [f.value]))
        for (const v of [...new Set(vals.map((x) => JSON.stringify(x)))].map(
          (x) => JSON.parse(x) as unknown,
        ))
          out.push({
            id: findingId('still-holds', c.check.id, e.id, it.scene.id, String(v)),
            passages: [passage(it.scene)],
            subjects: [e.id],
            ...(held.some((f) => f.state === 'found' && f.reading)
              ? {
                  restsOn: held
                    .filter((f) => f.state === 'found' && f.reading)
                    .map((f) => f.reading!),
                }
              : {}),
            vars: { subject: e.name, value: displayValue(c.d, v), fact },
            en: '{{subject}} still has {{value}} here.',
            fr: '{{subject}} a encore {{value}} ici.',
            de: '{{subject}} hat hier noch {{value}}.',
            es: '{{subject}} todavía tiene {{value}} aquí.',
            hi: '{{subject}} के पास यहाँ अब भी {{value}} है।',
            ja: '{{subject}}はここでまだ{{value}}を持っています。',
          })
      }
    }
    return out
  },
}

const knownBeforeUsed: CheckTemplate = {
  id: 'known-before-used',
  params: [
    { id: 'learn', type: 'fact', optional: true },
    { id: 'use', type: 'fact', optional: true },
  ],
  run(c) {
    const learn = factParam(c, 'learn') || 'knows'
    const use = factParam(c, 'use') || 'uses'
    const order = lookups(c.d).order(c.check.order ?? 'story')
    // Knowing is `knows` or `suspects`; one who `pretends` knows too. A belief is not knowing.
    const known = factsOf(c.d, learn).filter((f) => f.stance !== 'believes')
    const out: Raw[] = []
    for (const u of factsOf(c.d, use)) {
      if (u.stance === 'believes' || u.stance === 'pretends') continue
      const ok = known.some(
        (k) =>
          k.subject === u.subject &&
          JSON.stringify(k.value) === JSON.stringify(u.value) &&
          (!k.from || !u.from || (order.compare(k.from, u.from) ?? 1) <= 0),
      )
      if (ok) continue
      const s = sceneOf(c.d, u.scene)
      out.push({
        id: findingId('known-before-used', u.subject, String(u.value), u.from ?? ''),
        passages: s ? [passage(s, u.quote)] : [],
        subjects: [u.subject],
        ...(u.state === 'found' && u.reading ? { restsOn: [u.reading] } : {}),
        vars: { subject: nameOf(c.d, u.subject), value: displayValue(c.d, u.value) },
        en: '{{subject}} uses {{value}} before learning it.',
        fr: '{{subject}} se sert de {{value}} avant de l’apprendre.',
        de: '{{subject}} nutzt {{value}}, ohne es schon zu wissen.',
        es: '{{subject}} usa {{value}} antes de saberlo.',
        hi: '{{subject}} के जानने से पहले ही {{value}} का उपयोग हो जाता है।',
        ja: '{{subject}}は{{value}}を知る前に使っています。',
      })
    }
    return out
  },
}

const revealOrder: CheckTemplate = {
  id: 'reveal-order',
  params: [
    { id: 'first', type: 'entry' },
    { id: 'then', type: 'entry' },
  ],
  run(c) {
    const ref = (k: string) => {
      const v = c.check.params?.[k]
      return typeof v === 'string'
        ? (normalizeValue(
            c.d,
            v.startsWith('[[') || v.startsWith('entry:') ? v : `[[${v}]]`,
          ) as string)
        : ''
    }
    const first = ref('first')
    const then = ref('then')
    if (!first || !then) return []
    const order = lookups(c.d).order('reading')
    const reader = factsOf(c.d, 'knows').filter((f) => f.subject === 'reader')
    const when = (v: string) => reader.find((f) => f.value === v)?.from
    const a = when(first)
    const b = when(then)
    if (!b || (a && (order.compare(a, b) ?? 0) <= 0)) return []
    const s = sceneOf(c.d, b)
    return [
      {
        id: findingId('reveal-order', first, then),
        passages: s ? [passage(s)] : [],
        vars: { first: displayValue(c.d, first), then: displayValue(c.d, then) },
        en: 'The reader learns {{then}} before {{first}}.',
        fr: 'Le lecteur apprend {{then}} avant {{first}}.',
        de: 'Die Leser erfahren {{then}} vor {{first}}.',
        es: 'El lector descubre {{then}} antes que {{first}}.',
        hi: 'पाठक को {{first}} से पहले {{then}} का पता चलता है।',
        ja: '読者は{{first}}より先に{{then}}を知ります。',
      },
    ]
  },
}

function pair(id: 'apart' | 'together'): CheckTemplate {
  return {
    id,
    params: [
      { id: 'a', type: 'entry' },
      { id: 'b', type: 'entry' },
      { id: 'where', type: 'query', optional: true },
    ],
    run(c) {
      const l = lookups(c.d)
      const ea =
        typeof c.check.params?.a === 'string'
          ? (l.byName(String(c.check.params.a).replace(/^entry:/, '')) ??
            l.entry.get(String(c.check.params.a).replace(/^entry:/, '')))
          : null
      const eb =
        typeof c.check.params?.b === 'string'
          ? (l.byName(String(c.check.params.b).replace(/^entry:/, '')) ??
            l.entry.get(String(c.check.params.b).replace(/^entry:/, '')))
          : null
      if (!ea || !eb) return []
      const where = queryParam(c, 'where')
      const scenes = where
        ? runQuery(c.d, where).items.flatMap((i) => (i.source === 'scenes' ? [i.scene] : []))
        : scenesOf(c.d)
      const out: Raw[] = []
      for (const s of scenes) {
        const cast = castOf(c.d, s).map((e) => e.id)
        const hasA = cast.includes(ea.id)
        const hasB = cast.includes(eb.id)
        const wrong = id === 'apart' ? hasA && hasB : hasA !== hasB
        if (!wrong) continue
        out.push({
          id: findingId(id, c.check.id, s.id),
          passages: [passage(s)],
          subjects: [ea.id, eb.id],
          vars: { a: ea.name, b: eb.name },
          en:
            id === 'apart'
              ? '{{a}} and {{b}} are in the same scene.'
              : '{{a}} and {{b}} are apart here.',
          fr:
            id === 'apart'
              ? '{{a}} et {{b}} sont dans la même scène.'
              : '{{a}} et {{b}} sont séparés ici.',
          de:
            id === 'apart'
              ? '{{a}} und {{b}} sind in derselben Szene.'
              : '{{a}} und {{b}} sind hier getrennt.',
          es:
            id === 'apart'
              ? '{{a}} y {{b}} están en la misma escena.'
              : '{{a}} y {{b}} están separados aquí.',
          hi:
            id === 'apart'
              ? '{{a}} और {{b}} एक ही दृश्य में हैं।'
              : '{{a}} और {{b}} यहाँ अलग-अलग हैं।',
          ja:
            id === 'apart'
              ? '{{a}}と{{b}}が同じシーンにいます。'
              : '{{a}}と{{b}}がここでは離れています。',
        })
      }
      return out
    },
  }
}

const timeForward: CheckTemplate = {
  id: 'time-forward',
  params: [{ id: 'where', type: 'query', optional: true }],
  run(c) {
    const out: Raw[] = []
    const where = queryParam(c, 'where')
    const only = where ? new Set(runQuery(c.d, where).items.map((i) => i.id)) : null
    for (const b of c.d.books) {
      let prev: { s: StoryScene; t: number; kind: string } | null = null
      for (const s of b.scenes) {
        const t = lookups(c.d).time(s.id)
        if (!t) continue
        // A scene whose frame exempts time (a flashback, a flash-forward) is out of the story's
        // order on purpose: it is not found, and the scenes around it are read as if it were
        // not between them.
        const framed = outOfTime(s.meta)
        if (
          prev &&
          t.kind === prev.kind &&
          t.start < prev.t &&
          !framed &&
          (!only || only.has(s.id))
        )
          out.push({
            id: findingId('time-forward', prev.s.id, s.id),
            passages: [passage(prev.s), passage(s)],
            vars: { a: prev.s.title, b: s.title },
            en: 'Story time goes back from {{a}} to {{b}}.',
            fr: 'Le temps du récit recule de {{a}} à {{b}}.',
            de: 'Die Erzählzeit springt von {{a}} zurück zu {{b}}.',
            es: 'El tiempo de la historia retrocede de {{a}} a {{b}}.',
            hi: 'कहानी का समय {{a}} से {{b}} पर पीछे चला जाता है।',
            ja: '作中時間が「{{a}}」から「{{b}}」へ戻っています。',
          })
        if (!framed) prev = { s, t: t.start, kind: t.kind }
      }
    }
    return out
  },
}

/** Days as a finding says them: "1 day", "7.5 days", hours below a day. */
function daysText(n: number, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  // Hindi and Japanese write a decimal point, as English does.
  const num = (v: number) =>
    lang === 'en' || lang === 'hi' || lang === 'ja' ? String(v) : String(v).replace('.', ',')
  if (n < 1) {
    const h = Math.max(1, Math.round(n * 24))
    if (lang === 'fr') return `${h}\u00a0h`
    if (lang === 'de') return `${h} ${h === 1 ? 'Stunde' : 'Stunden'}`
    if (lang === 'es') return `${h} ${h === 1 ? 'hora' : 'horas'}`
    if (lang === 'hi') return `${h} ${h === 1 ? 'घंटा' : 'घंटे'}`
    if (lang === 'ja') return `${h}時間`
    return `${h} hour${h === 1 ? '' : 's'}`
  }
  const v = Math.round(n * 10) / 10
  if (lang === 'fr') return `${num(v)} jour${v >= 2 ? 's' : ''}`
  if (lang === 'de') return `${num(v)} ${v === 1 ? 'Tag' : 'Tage'}`
  if (lang === 'es') return `${num(v)} ${v === 1 ? 'día' : 'días'}`
  if (lang === 'hi') return `${num(v)} दिन`
  if (lang === 'ja') return `${num(v)}日`
  return `${num(v)} day${v === 1 ? '' : 's'}`
}

/** Shiro's route modes as French says them after « par ». The writer's own stay as written. */
const MODES_FR: Record<string, string> = {
  road: 'la route',
  sea: 'mer',
  river: 'le fleuve',
  rail: 'le train',
  air: 'les airs',
  trail: 'le sentier',
}
/**
 * In German, in brackets after the distance; in Spanish, after « por »; in Hindi, before « से »;
 * in Japanese, before 「で」.
 */
const MODES: Record<'fr' | 'de' | 'es' | 'hi' | 'ja', Record<string, string>> = {
  fr: MODES_FR,
  de: {
    road: 'Straße',
    sea: 'Seeweg',
    river: 'Fluss',
    rail: 'Bahn',
    air: 'Luftweg',
    trail: 'Pfad',
  },
  es: {
    road: 'carretera',
    sea: 'mar',
    river: 'el río',
    rail: 'ferrocarril',
    air: 'aire',
    trail: 'el sendero',
  },
  hi: {
    road: 'सड़क',
    sea: 'समुद्र',
    river: 'नदी',
    rail: 'रेल',
    air: 'हवाई मार्ग',
    trail: 'पगडंडी',
  },
  ja: {
    road: '道路',
    sea: '海路',
    river: '川',
    rail: '鉄道',
    air: '空路',
    trail: '小道',
  },
}

const travelTime: CheckTemplate = {
  id: 'travel-time',
  params: [{ id: 'speed', type: 'speeds', optional: true }],
  run(c) {
    const own = readTravel(c.check.params?.speed)
    const speeds = Object.keys(own).length ? own : (c.d.travel ?? {})
    const lang = c.lang
    return tooFar(c.d, speeds).map((x) => {
      const dist = formatDistance(x.leg.distance, x.leg.unit, lang)
      const speed = x.leg.speed ? formatDistance(x.leg.speed, x.leg.unit, lang) : ''
      const vars = {
        subject: nameOf(c.d, x.who),
        a: nameOf(c.d, x.a.place),
        b: nameOf(c.d, x.b.place),
        time: daysText(x.days, lang),
        distance: dist,
        speed,
        need: daysText(x.leg.days, lang),
        mode: [...new Set(x.leg.modes)]
          .map((m) => (lang === 'en' ? m : (MODES[lang][m] ?? m)))
          .join(lang === 'ja' ? '、' : ', '),
      }
      const line = x.leg.by === 'line'
      return {
        id: findingId('travel-time', x.who, x.a.scene.id, x.b.scene.id),
        passages: [passage(x.a.scene), passage(x.b.scene)],
        subjects: [x.who],
        vars,
        en: line
          ? '{{subject}} gets from {{a}} to {{b}} in {{time}}. {{distance}} as the crow flies, at {{speed}} a day, takes {{need}}.'
          : speed
            ? '{{subject}} gets from {{a}} to {{b}} in {{time}}. {{distance}} by {{mode}}, at {{speed}} a day, takes {{need}}.'
            : '{{subject}} gets from {{a}} to {{b}} in {{time}}. {{distance}} by {{mode}} takes {{need}}.',
        fr: line
          ? '{{subject}} va de {{a}} à {{b}} en {{time}}. {{distance}} à vol d’oiseau, à {{speed}} par jour, prennent {{need}}.'
          : speed
            ? '{{subject}} va de {{a}} à {{b}} en {{time}}. {{distance}} par {{mode}}, à {{speed}} par jour, prennent {{need}}.'
            : '{{subject}} va de {{a}} à {{b}} en {{time}}. {{distance}} par {{mode}} prennent {{need}}.',
        de: line
          ? '{{subject}} kommt in {{time}} von {{a}} nach {{b}}. Für {{distance}} Luftlinie braucht man bei {{speed}} am Tag {{need}}.'
          : speed
            ? '{{subject}} kommt in {{time}} von {{a}} nach {{b}}. Für {{distance}} ({{mode}}) braucht man bei {{speed}} am Tag {{need}}.'
            : '{{subject}} kommt in {{time}} von {{a}} nach {{b}}. Für {{distance}} ({{mode}}) braucht man {{need}}.',
        es: line
          ? '{{subject}} va de {{a}} a {{b}} en {{time}}. {{distance}} en línea recta, a {{speed}} por día, llevan {{need}}.'
          : speed
            ? '{{subject}} va de {{a}} a {{b}} en {{time}}. {{distance}} por {{mode}}, a {{speed}} por día, llevan {{need}}.'
            : '{{subject}} va de {{a}} a {{b}} en {{time}}. {{distance}} por {{mode}} llevan {{need}}.',
        hi: line
          ? '{{subject}} का {{a}} से {{b}} तक का सफ़र {{time}} में होता है। {{distance}} की सीधी दूरी {{speed}} प्रतिदिन की रफ़्तार से तय करने में {{need}} लगते हैं।'
          : speed
            ? '{{subject}} का {{a}} से {{b}} तक का सफ़र {{time}} में होता है। {{mode}} से {{distance}}, {{speed}} प्रतिदिन की रफ़्तार से, तय करने में {{need}} लगते हैं।'
            : '{{subject}} का {{a}} से {{b}} तक का सफ़र {{time}} में होता है। {{mode}} से {{distance}} तय करने में {{need}} लगते हैं।',
        ja: line
          ? '{{subject}}は{{a}}から{{b}}まで{{time}}で移動しています。直線距離で{{distance}}を1日{{speed}}で進むと、{{need}}かかります。'
          : speed
            ? '{{subject}}は{{a}}から{{b}}まで{{time}}で移動しています。{{mode}}で{{distance}}を1日{{speed}}で進むと、{{need}}かかります。'
            : '{{subject}}は{{a}}から{{b}}まで{{time}}で移動しています。{{mode}}で{{distance}}には{{need}}かかります。',
      }
    })
  },
}

const atMost: CheckTemplate = {
  id: 'at-most',
  params: [
    { id: 'query', type: 'query' },
    { id: 'n', type: 'number' },
    { id: 'per', type: 'text', optional: true },
  ],
  run(c) {
    const q = queryParam(c, 'query')
    const n = typeof c.check.params?.n === 'number' ? c.check.params.n : null
    if (!q || n === null) return []
    const per = c.check.params?.per === 'book' ? 'book' : 'chapter'
    const r = runQuery(c.d, q, { by: per })
    const out: Raw[] = []
    for (const g of r.groups ?? []) {
      // What is counted: distinct values of the query's `show` path, else its items.
      const count = q.show?.path
        ? new Set(
            g.items
              .flatMap((it) => [valueAt(c.d, it, q.show!.path!)].flat())
              .map((x) => JSON.stringify(x)),
          ).size
        : g.items.length
      if (count <= n) continue
      const first = g.items[0]
      const s = first && first.source === 'scenes' ? first.scene : undefined
      out.push({
        id: findingId('at-most', c.check.id, g.key),
        passages: s ? [passage(s)] : [],
        vars: { n: String(count), max: String(n), where: g.label },
        en: '{{where}} has {{n}}, more than {{max}}.',
        fr: '{{where}} en a {{n}}, plus de {{max}}.',
        de: '{{where}} hat {{n}}, mehr als {{max}}.',
        es: '{{where}} tiene {{n}}, más de {{max}}.',
        hi: '{{where}} में {{n}} हैं, {{max}} से ज़्यादा।',
        ja: '{{where}}には{{n}}件あり、{{max}}件を超えています。',
      })
    }
    return out
  },
}

const required: CheckTemplate = {
  id: 'required',
  params: [
    { id: 'query', type: 'query' },
    { id: 'field', type: 'text' },
  ],
  run(c) {
    const q = queryParam(c, 'query')
    const field = typeof c.check.params?.field === 'string' ? c.check.params.field : ''
    if (!q || !field) return []
    const out: Raw[] = []
    for (const it of runQuery(c.d, q).items) {
      if (it.source !== 'scenes') continue
      const v = it.scene.meta[field]
      if (!(v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length))) continue
      out.push({
        id: findingId('required', c.check.id, it.scene.id),
        passages: [passage(it.scene)],
        vars: { title: it.scene.title, field },
        en: '{{title}} has no {{field}}.',
        fr: '{{title}} n’a pas de {{field}}.',
        de: '{{title}}: {{field}} fehlt.',
        es: '{{title}} no tiene {{field}}.',
        hi: '{{title}} में {{field}} नहीं है।',
        ja: '「{{title}}」に{{field}}がありません。',
      })
    }
    return out
  },
}

export const TEMPLATES: readonly CheckTemplate[] = [
  onePlace,
  notAfterDeath,
  monotone('only-up'),
  monotone('only-down'),
  neverChanges,
  within,
  stillHolds,
  knownBeforeUsed,
  revealOrder,
  pair('apart'),
  pair('together'),
  timeForward,
  travelTime,
  atMost,
  required,
]

export const templateOf = (id: string) => TEMPLATES.find((t) => t.id === id)

/** Shiro's own checks: today's three continuity checks, on by default. */
export const BUILTIN_CHECKS: readonly CheckDef[] = [
  {
    id: 'one-place',
    title: 'One place at a time',
    titleFr: 'Un seul lieu à la fois',
    titleDe: 'Immer nur an einem Ort',
    titleEs: 'Un solo lugar a la vez',
    titleHi: 'एक समय में एक ही जगह',
    titleJa: '同時に一か所だけ',
    severity: 'error',
    template: 'one-place',
    builtin: true,
  },
  {
    id: 'not-after-death',
    title: 'Not on stage after death',
    titleFr: 'Pas en scène après la mort',
    titleDe: 'Nach dem Tod nicht mehr in Szenen',
    titleEs: 'No aparece tras su muerte',
    titleHi: 'मृत्यु के बाद दृश्य में नहीं',
    titleJa: '死亡後は登場しない',
    severity: 'error',
    template: 'not-after-death',
    builtin: true,
  },
  {
    id: 'only-up',
    title: 'Ages only go up',
    titleFr: 'Les âges ne font que monter',
    titleDe: 'Das Alter steigt nur',
    titleEs: 'La edad solo aumenta',
    titleHi: 'आयु सिर्फ़ बढ़ती है',
    titleJa: '年齢は増えるだけ',
    severity: 'warning',
    template: 'only-up',
    params: { fact: 'age' },
    builtin: true,
  },
  // Maps' own check (19.2): it finds nothing until a map has a scale and `travel` its speeds.
  {
    id: 'travel-time',
    title: 'Time enough to travel',
    titleFr: 'Le temps de faire le trajet',
    titleDe: 'Genug Zeit für den Weg',
    titleEs: 'Tiempo para el viaje',
    titleHi: 'सफ़र के लिए पूरा समय',
    titleJa: '移動に足りる時間',
    severity: 'warning',
    template: 'travel-time',
    builtin: true,
  },
  // Knowledge's own check (8.4): it needs no model.
  {
    id: 'known-before-used',
    title: 'Known before used',
    titleFr: 'Su avant d’être utilisé',
    titleDe: 'Gewusst, bevor genutzt',
    titleEs: 'Se sabe antes de usarse',
    titleHi: 'उपयोग से पहले जानकारी',
    titleJa: '使う前に知っている',
    severity: 'warning',
    template: 'known-before-used',
    builtin: true,
  },
]

// ---------------------------------------------------------------- query checks and running

function runQueryCheck(c: CheckContext): Raw[] {
  const def = c.check
  if (!def.for || !def.expect) return []
  const r = runQuery(c.d, def.for)
  const tmpl = (it: Item | null): Record<string, string> => {
    const vars: Record<string, string> = {}
    const text = checkMessage(def, c.lang) ?? ''
    for (const m of text.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) {
      const k = m[1]!
      vars[k] = it ? displayValue(c.d, valueAt(c.d, it, k)) : ''
    }
    return vars
  }
  if ('count' in def.expect) {
    const n = r.items.length
    const { op, n: want } = def.expect.count
    const ok =
      op === '<'
        ? n < want
        : op === '<='
          ? n <= want
          : op === '>'
            ? n > want
            : op === '>='
              ? n >= want
              : op === '!='
                ? n !== want
                : n === want
    if (ok) return []
    return [
      {
        id: findingId(def.id, 'count'),
        passages: [],
        vars: { count: String(n), ...tmpl(null) },
        en: def.title,
        fr: checkTitle(def, 'fr'),
        de: checkTitle(def, 'de'),
        es: checkTitle(def, 'es'),
        hi: checkTitle(def, 'hi'),
        ja: checkTitle(def, 'ja'),
      },
    ]
  }
  const out: Raw[] = []
  for (const it of r.items) {
    if (holds(c.d, def.expect, it, { order: def.order ?? 'story' })) continue
    const pos =
      it.source === 'scenes' ? it.scene.id : it.source === 'facts' ? it.fact.scene : undefined
    const s = sceneOf(c.d, pos)
    const quote = it.source === 'facts' ? it.fact.quote : undefined
    out.push({
      id: findingId(def.id, it.id),
      passages: s ? [passage(s, quote)] : [],
      ...(it.source === 'facts' && it.fact.subject !== 'reader'
        ? { subjects: [it.fact.subject] }
        : {}),
      ...(it.source === 'facts' && it.fact.state === 'found' && it.fact.reading
        ? { restsOn: [it.fact.reading] }
        : {}),
      vars: tmpl(it),
      en: def.title,
      fr: checkTitle(def, 'fr'),
      de: checkTitle(def, 'de'),
      es: checkTitle(def, 'es'),
      hi: checkTitle(def, 'hi'),
      ja: checkTitle(def, 'ja'),
    })
  }
  return out
}

/**
 * Runs checks over the story. Each finding takes the check's id and severity, and its message
 * in the project's language: the check's own `message` when it has one, else the template's.
 */
export function runChecks(
  d: StoryData,
  checks: readonly CheckDef[],
  opts: {
    lang?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    book?: string
    prefs?: Record<string, { on?: boolean; severity?: Severity }>
  } = {},
): Finding[] {
  const lang = opts.lang ?? 'en'
  const out: Finding[] = []
  for (const check of checks) {
    const p = opts.prefs?.[check.id]
    if (p?.on === false) continue
    if (opts.book && check.books?.length && !check.books.includes(opts.book)) continue
    const c: CheckContext = { d, lang, check }
    let raws: Raw[]
    try {
      raws = check.template ? (templateOf(check.template)?.run(c) ?? []) : runQueryCheck(c)
    } catch {
      raws = []
    }
    const own = checkMessage(check, lang)
    const area = checkArea(check)
    for (const r of raws) {
      if (isExempt(d, r.passages, area, check.id)) continue
      const { vars, en, fr, de, es, hi, ja, ...rest } = r
      out.push({
        ...rest,
        check: check.id,
        severity: p?.severity ?? check.severity,
        message: fill(own ?? { en, fr, de, es, hi, ja }[lang], vars),
        by: 'rule',
      })
    }
  }
  return out
}

/** What a check is about, for the marks and frames that exempt it (14): knowledge, facts, time. */
const AREAS: Record<string, 'knowledge' | 'facts' | 'time'> = {
  'known-before-used': 'knowledge',
  'reveal-order': 'knowledge',
  'one-place': 'facts',
  'not-after-death': 'facts',
  'only-up': 'facts',
  'only-down': 'facts',
  'never-changes': 'facts',
  within: 'facts',
  'still-holds': 'facts',
  'time-forward': 'time',
  'travel-time': 'time',
}

export function checkArea(
  check: Pick<CheckDef, 'id' | 'template' | 'for'>,
): 'knowledge' | 'facts' | 'time' | null {
  if (check.template) return AREAS[check.template] ?? null
  if (check.id === 'knowledge-review' || check.id.endsWith('/knowledge-review')) return 'knowledge'
  if (check.id === 'world-rules') return 'facts'
  const f = check.for as { source?: string; type?: string } | undefined
  if (f?.source === 'facts') return f.type === 'knows' || f.type === 'uses' ? 'knowledge' : 'facts'
  return null
}

/**
 * A finding the writer has kept off with a mark on its passage or the scene's frame (14): any of
 * its passages being exempt is enough, since the writer said not to check it there.
 */
export function isExempt(
  d: StoryData,
  passages: readonly { scene: string; quote?: string }[],
  area: string | null,
  check: string,
): boolean {
  for (const p of passages) {
    const s = sceneOf(d, p.scene)
    if (!s) continue
    const at = {
      meta: s.meta,
      marks: marksIn(d.readings(s.id)),
      ...(p.quote ? { quote: p.quote } : {}),
    }
    if (exemptAt(at, d.marks, area, check)) return true
  }
  return false
}

/**
 * Reads a check as an action file (`kind: check`) or a tracker's `checks` hold it (13.2). Null
 * when it is neither a template nor a query check.
 */
export function parseCheck(
  x: unknown,
  opts: { from?: string; idPrefix?: string; d?: StoryData } = {},
): CheckDef | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const template = typeof o.template === 'string' ? o.template : undefined
  const forQ = o.for !== undefined ? readQuery(o.for, opts.d ? entryIds(opts.d) : {}) : null
  // A plugin's template is named `<plugin id>/<template id>` and run by its script (20.2).
  const pluginTemplate = template
    ? /^([a-z0-9.-]+\.[a-z0-9.-]+)\/([a-z][a-z0-9-]*)$/.exec(template)
    : null
  if (template && !templateOf(template) && !pluginTemplate) return null
  if (!template && !forQ) return null
  let expect: CheckDef['expect']
  if (typeof o.expect === 'string') {
    const m = /^\s*count\s*(=|!=|<=|>=|<|>)\s*(\d+)\s*$/.exec(o.expect)
    if (m) expect = { count: { op: m[1]!, n: Number(m[2]) } }
    else
      try {
        expect = parseCondition(o.expect, opts.d ? entryIds(opts.d) : {})
      } catch {
        return null
      }
  } else if (o.expect && typeof o.expect === 'object') expect = o.expect as CheckDef['expect']
  if (!template && !expect) return null
  const params: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o))
    if (
      ![
        'id',
        'kind',
        'title',
        'title_fr',
        'title_de',
        'title_es',
        'title_hi',
        'title_ja',
        'severity',
        'template',
        'for',
        'expect',
        'message',
        'message_fr',
        'message_de',
        'message_es',
        'message_hi',
        'message_ja',
        'order',
        'books',
        'version',
        'icon',
        'description',
        'description_fr',
        'description_de',
        'description_es',
        'description_hi',
        'description_ja',
      ].includes(k)
    )
      params[k] = v
  const base = typeof o.id === 'string' && o.id ? o.id : (template ?? '')
  const id = opts.idPrefix ? `${opts.idPrefix}/${base}` : base
  if (!id) return null
  return {
    id,
    title: typeof o.title === 'string' && o.title ? o.title : id,
    ...(typeof o.title_fr === 'string' ? { titleFr: o.title_fr } : {}),
    ...(typeof o.title_de === 'string' ? { titleDe: o.title_de } : {}),
    ...(typeof o.title_es === 'string' ? { titleEs: o.title_es } : {}),
    ...(typeof o.title_hi === 'string' ? { titleHi: o.title_hi } : {}),
    ...(typeof o.title_ja === 'string' ? { titleJa: o.title_ja } : {}),
    severity: SEVERITIES.includes(o.severity as Severity) ? (o.severity as Severity) : 'warning',
    ...(template ? { template, params } : {}),
    ...(pluginTemplate
      ? { script: { plugin: pluginTemplate[1]!, id: pluginTemplate[2]!, template: true } }
      : {}),
    ...(forQ ? { for: forQ } : {}),
    ...(expect ? { expect } : {}),
    ...(typeof o.message === 'string' ? { message: o.message } : {}),
    ...(typeof o.message_fr === 'string' ? { messageFr: o.message_fr } : {}),
    ...(typeof o.message_de === 'string' ? { messageDe: o.message_de } : {}),
    ...(typeof o.message_es === 'string' ? { messageEs: o.message_es } : {}),
    ...(typeof o.message_hi === 'string' ? { messageHi: o.message_hi } : {}),
    ...(typeof o.message_ja === 'string' ? { messageJa: o.message_ja } : {}),
    ...(typeof o.order === 'string' ? { order: o.order as OrderKind } : {}),
    ...(Array.isArray(o.books) ? { books: o.books.map(String) } : {}),
    ...(opts.from ? { from: opts.from } : {}),
  }
}
