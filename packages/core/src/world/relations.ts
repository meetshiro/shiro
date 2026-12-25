import { join } from '../vault/fs'
import type { World } from './world'

/**
 * Relation types (docs/analysis 17.1). Relations stay free labels ("mother of", "sworn to"); a
 * vocabulary kept per World in `<World>/.relations.json` gives each label a type and an inverse,
 * so the family tree reads parents and spouses, and the map draws "mother of" on one side and
 * "child of" on the other as one edge.
 */
export const RELATION_TYPES = [
  'parent',
  'child',
  'spouse',
  'partner',
  'sibling',
  'ally',
  'enemy',
  'member',
  'leads',
  'serves',
  'other',
] as const
export type RelationType = (typeof RELATION_TYPES)[number]

export interface RelationLabel {
  label: string
  type: RelationType
  inverse?: string
  /** The language of one of Shiro's own labels, so a form can offer the writer's own first. */
  lang?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

export interface RelationVocab {
  v: 1
  labels: RelationLabel[]
}

const L = (label: string, type: RelationType, inverse?: string): RelationLabel => ({
  label,
  type,
  ...(inverse ? { inverse } : {}),
})
const inLang = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', labels: RelationLabel[]) =>
  labels.map((l) => ({ ...l, lang }))

/** The common labels Shiro knows, in English, French, German and Spanish. The World's own labels come first. */
export const BUILTIN_LABELS: readonly RelationLabel[] = [
  ...inLang('en', [
    L('parent of', 'parent', 'child of'),
    L('mother of', 'parent', 'child of'),
    L('father of', 'parent', 'child of'),
    L('child of', 'child', 'parent of'),
    L('son of', 'child', 'parent of'),
    L('daughter of', 'child', 'parent of'),
    L('married to', 'spouse', 'married to'),
    L('husband of', 'spouse', 'wife of'),
    L('wife of', 'spouse', 'husband of'),
    L('spouse of', 'spouse', 'spouse of'),
    L('partner of', 'partner', 'partner of'),
    L('engaged to', 'partner', 'engaged to'),
    L('love interest of', 'partner', 'love interest of'),
    L('ex of', 'other', 'ex of'),
    L('suitor of', 'other', 'courted by'),
    L('courted by', 'other', 'suitor of'),
    L('family of', 'other', 'family of'),
    L('fooled by', 'other', 'fools'),
    L('fools', 'other', 'fooled by'),
    L('sibling of', 'sibling', 'sibling of'),
    L('brother of', 'sibling', 'sibling of'),
    L('sister of', 'sibling', 'sibling of'),
    L('twin of', 'sibling', 'twin of'),
    L('ally of', 'ally', 'ally of'),
    L('friend of', 'ally', 'friend of'),
    L('enemy of', 'enemy', 'enemy of'),
    L('rival of', 'enemy', 'rival of'),
    L('member of', 'member', 'has member'),
    L('leads', 'leads', 'led by'),
    L('leader of', 'leads', 'led by'),
    L('serves', 'serves', 'served by'),
    L('sworn to', 'serves', 'holds the oath of'),
  ]),
  ...inLang('fr', [
    L('parent de', 'parent', 'enfant de'),
    L('mère de', 'parent', 'enfant de'),
    L('père de', 'parent', 'enfant de'),
    L('enfant de', 'child', 'parent de'),
    L('fils de', 'child', 'parent de'),
    L('fille de', 'child', 'parent de'),
    L('marié à', 'spouse', 'marié à'),
    L('mariée à', 'spouse', 'marié à'),
    L('époux de', 'spouse', 'épouse de'),
    L('épouse de', 'spouse', 'époux de'),
    L('partenaire de', 'partner', 'partenaire de'),
    L('compagnon de', 'partner', 'compagne de'),
    L('compagne de', 'partner', 'compagnon de'),
    L('amoureux de', 'partner', 'amoureux de'),
    L('amoureuse de', 'partner', 'amoureux de'),
    // Said of anyone, whatever their gender (docs/templates/README.md, “French”): the templates'
    // own.
    L('amour de', 'partner', 'amour de'),
    L('ex de', 'other', 'ex de'),
    L('prétendant de', 'other', 'courtisé par'),
    L('courtisé par', 'other', 'prétendant de'),
    L('courtise', 'other', 'objet des avances de'),
    L('objet des avances de', 'other', 'courtise'),
    L('famille de', 'other', 'famille de'),
    L('dupé par', 'other', 'dupe'),
    L('dupe', 'other', 'dupé par'),
    L('cible de', 'other', 'trompe'),
    L('trompe', 'other', 'cible de'),
    L('frère de', 'sibling', 'frère ou sœur de'),
    L('sœur de', 'sibling', 'frère ou sœur de'),
    L('frère ou sœur de', 'sibling', 'frère ou sœur de'),
    L('jumeau de', 'sibling', 'jumeau de'),
    L('jumelle de', 'sibling', 'jumelle de'),
    L('allié de', 'ally', 'allié de'),
    L('ami de', 'ally', 'ami de'),
    L('amie de', 'ally', 'amie de'),
    L('proche de', 'ally', 'proche de'),
    L('ennemi de', 'enemy', 'ennemi de'),
    L('rival de', 'enemy', 'rival de'),
    L('membre de', 'member', 'compte parmi ses membres'),
    L('dirige', 'leads', 'dirigé par'),
    L('chef de', 'leads', 'dirigé par'),
    L('sert', 'serves', 'servi par'),
    L('au service de', 'serves', 'servi par'),
  ]),
  ...inLang('de', [
    L('Elternteil von', 'parent', 'Kind von'),
    L('Mutter von', 'parent', 'Kind von'),
    L('Vater von', 'parent', 'Kind von'),
    L('Kind von', 'child', 'Elternteil von'),
    L('Sohn von', 'child', 'Elternteil von'),
    L('Tochter von', 'child', 'Elternteil von'),
    L('verheiratet mit', 'spouse', 'verheiratet mit'),
    L('Ehemann von', 'spouse', 'Ehefrau von'),
    L('Ehefrau von', 'spouse', 'Ehemann von'),
    L('Ehepartner von', 'spouse', 'Ehepartner von'),
    L('Partner von', 'partner', 'Partner von'),
    L('Partnerin von', 'partner', 'Partner von'),
    L('verlobt mit', 'partner', 'verlobt mit'),
    L('verliebt in', 'partner', 'verliebt in'),
    L('Ex von', 'other', 'Ex von'),
    L('umwirbt', 'other', 'umworben von'),
    L('umworben von', 'other', 'umwirbt'),
    L('Familie von', 'other', 'Familie von'),
    L('getäuscht von', 'other', 'täuscht'),
    L('täuscht', 'other', 'getäuscht von'),
    L('Geschwister von', 'sibling', 'Geschwister von'),
    L('Bruder von', 'sibling', 'Geschwister von'),
    L('Schwester von', 'sibling', 'Geschwister von'),
    L('Zwilling von', 'sibling', 'Zwilling von'),
    L('verbündet mit', 'ally', 'verbündet mit'),
    L('befreundet mit', 'ally', 'befreundet mit'),
    L('Feind von', 'enemy', 'Feind von'),
    L('Rivale von', 'enemy', 'Rivale von'),
    L('Mitglied von', 'member', 'hat als Mitglied'),
    L('leitet', 'leads', 'geleitet von'),
    L('Anführer von', 'leads', 'angeführt von'),
    L('dient', 'serves', 'hat im Dienst'),
    L('im Dienst von', 'serves', 'hat im Dienst'),
  ]),
  // "ex de" and "rival de" are the French labels' own words.
  ...inLang('es', [
    L('padre de', 'parent', 'hijo de'),
    L('madre de', 'parent', 'hijo de'),
    L('hijo de', 'child', 'padre de'),
    L('hija de', 'child', 'padre de'),
    L('casado con', 'spouse', 'casado con'),
    L('casada con', 'spouse', 'casado con'),
    L('esposo de', 'spouse', 'esposa de'),
    L('esposa de', 'spouse', 'esposo de'),
    L('cónyuge de', 'spouse', 'cónyuge de'),
    L('pareja de', 'partner', 'pareja de'),
    L('prometido de', 'partner', 'prometida de'),
    L('prometida de', 'partner', 'prometido de'),
    L('enamorado de', 'partner', 'enamorado de'),
    L('enamorada de', 'partner', 'enamorado de'),
    L('pretendiente de', 'other', 'cortejado por'),
    L('cortejado por', 'other', 'pretendiente de'),
    L('familia de', 'other', 'familia de'),
    L('engañado por', 'other', 'engaña a'),
    L('engaña a', 'other', 'engañado por'),
    L('hermano de', 'sibling', 'hermano de'),
    L('hermana de', 'sibling', 'hermano de'),
    L('gemelo de', 'sibling', 'gemelo de'),
    L('gemela de', 'sibling', 'gemela de'),
    L('aliado de', 'ally', 'aliado de'),
    L('amigo de', 'ally', 'amigo de'),
    L('amiga de', 'ally', 'amiga de'),
    L('enemigo de', 'enemy', 'enemigo de'),
    L('miembro de', 'member', 'tiene como miembro a'),
    L('dirige', 'leads', 'dirigido por'),
    L('líder de', 'leads', 'dirigido por'),
    L('sirve a', 'serves', 'servido por'),
    L('al servicio de', 'serves', 'servido por'),
  ]),
]

const key = (s: string) => s.trim().toLowerCase()

/** The World's labels first, then Shiro's; a label the World redefines replaces Shiro's. */
export function allLabels(vocab: RelationVocab | null): RelationLabel[] {
  const own = vocab?.labels ?? []
  const seen = new Set(own.map((l) => key(l.label)))
  return [...own, ...BUILTIN_LABELS.filter((l) => !seen.has(key(l.label)))]
}

export function labelOf(vocab: RelationVocab | null, label: string): RelationLabel | null {
  const k = key(label)
  if (!k) return null
  return allLabels(vocab).find((l) => key(l.label) === k) ?? null
}

/** A label's type; a label nobody typed is `other`. */
export function relationTypeOf(vocab: RelationVocab | null, label: string): RelationType {
  return labelOf(vocab, label)?.type ?? 'other'
}

/** Whether Shiro knows the label's type, so a new label asks for it once (17.1). */
export const knowsLabel = (vocab: RelationVocab | null, label: string) => !!labelOf(vocab, label)

/** The label the other side of a relation reads, when the vocabulary gives one. */
export function inverseOf(vocab: RelationVocab | null, label: string): string | null {
  return labelOf(vocab, label)?.inverse ?? null
}

/** Whether `a` from one side and `b` from the other are the same relation. */
export function sameRelation(vocab: RelationVocab | null, a: string, b: string): boolean {
  if (key(a) === key(b)) return true
  const ia = inverseOf(vocab, a)
  const ib = inverseOf(vocab, b)
  return (!!ia && key(ia) === key(b)) || (!!ib && key(ib) === key(a))
}

const file = (w: World) => join(w.root, '.relations.json')

const isType = (v: unknown): v is RelationType =>
  typeof v === 'string' && (RELATION_TYPES as readonly string[]).includes(v)

/** Reads the vocabulary; an absent or unreadable file is an empty one. */
export async function readRelationVocab(w: World): Promise<RelationVocab> {
  try {
    if (!(await w.fs.exists(file(w)))) return { v: 1, labels: [] }
    return parseRelationVocab(JSON.parse(await w.fs.read(file(w))))
  } catch {
    return { v: 1, labels: [] }
  }
}

export function parseRelationVocab(raw: unknown): RelationVocab {
  const labels = Array.isArray((raw as { labels?: unknown })?.labels)
    ? ((raw as { labels: unknown[] }).labels
        .map((x) => {
          const o = (x ?? {}) as Record<string, unknown>
          const label = typeof o.label === 'string' ? o.label.trim() : ''
          if (!label) return null
          return L(
            label,
            isType(o.type) ? o.type : 'other',
            typeof o.inverse === 'string' && o.inverse.trim() ? o.inverse.trim() : undefined,
          )
        })
        .filter(Boolean) as RelationLabel[])
    : []
  return { v: 1, labels }
}

/** Adds or replaces a label of the World's vocabulary, by label. */
export async function saveRelationLabel(w: World, l: RelationLabel): Promise<RelationVocab> {
  const vocab = await readRelationVocab(w)
  const labels = vocab.labels.filter((x) => key(x.label) !== key(l.label))
  labels.push(L(l.label.trim(), l.type, l.inverse?.trim() || undefined))
  const next: RelationVocab = { v: 1, labels }
  await w.fs.write(file(w), `${JSON.stringify(next, null, 2)}\n`)
  return next
}
