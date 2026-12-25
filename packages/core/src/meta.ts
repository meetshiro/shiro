import type { Collection, SceneFilter } from './collections'
import type { BinderNode, ProjectFile, Vault } from './vault/vault'

/**
 * What Shiro sees of a scene or note, as World entries have it: `always` goes with every chat
 * message, `request` (the default, no key) only when Shiro or the writer reads it, `never` not at
 * all. Kept as `ai: always` or `ai: never` in the front matter.
 */
export type ShiroSees = 'always' | 'request' | 'never'
export const SHIRO_SEES: readonly ShiroSees[] = ['always', 'request', 'never']

export function shiroSees(n: Pick<BinderNode, 'meta'> | undefined): ShiroSees {
  const a = n?.meta.ai
  return a === 'always' || a === 'never' ? a : 'request'
}

/** The front matter for a setting: no key for the default. */
export function shiroSeesMeta(s: ShiroSees): { ai: ShiroSees | undefined } {
  return { ai: s === 'request' ? undefined : s }
}

/**
 * A scene or note the writer hid from Shiro (`ai: never`): no model, agent, search index or MCP
 * read may see its text or its details.
 */
export function hiddenFromShiro(n: Pick<BinderNode, 'meta'> | undefined): boolean {
  return n?.meta.ai === 'never'
}

/** The label palette from the design system; files store the name, never a colour value. */
export type LabelColor = 'vermilion' | 'ochre' | 'moss' | 'slate' | 'indigo' | 'plum'
export const LABEL_COLORS: readonly LabelColor[] = [
  'vermilion',
  'ochre',
  'moss',
  'slate',
  'indigo',
  'plum',
]

export interface LabelDef {
  name: string
  color: LabelColor
}

/**
 * The labels every project used to start with. A project now starts with none: these only show,
 * in `labelsFor`, for a project that never saved its own list and has scenes using them.
 */
const LEGACY_LABELS: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', LabelDef[]> = {
  en: [
    { name: 'Main plot', color: 'moss' },
    { name: 'Subplot', color: 'slate' },
    { name: 'Backstory', color: 'plum' },
    { name: 'Turning point', color: 'vermilion' },
  ],
  fr: [
    { name: 'Intrigue principale', color: 'moss' },
    { name: 'Intrigue secondaire', color: 'slate' },
    { name: 'Passé', color: 'plum' },
    { name: 'Tournant', color: 'vermilion' },
  ],
  de: [
    { name: 'Haupthandlung', color: 'moss' },
    { name: 'Nebenhandlung', color: 'slate' },
    { name: 'Vorgeschichte', color: 'plum' },
    { name: 'Wendepunkt', color: 'vermilion' },
  ],
  es: [
    { name: 'Trama principal', color: 'moss' },
    { name: 'Subtrama', color: 'slate' },
    { name: 'Trasfondo', color: 'plum' },
    { name: 'Punto de giro', color: 'vermilion' },
  ],
  // Hindi and Japanese came after projects stopped starting with labels: no project has these.
  hi: [],
  ja: [],
}

const DEFAULT_STATUSES: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', string[]> = {
  en: ['To do', 'First draft', 'Revised', 'Final'],
  fr: ['À faire', 'Premier jet', 'Révisé', 'Final'],
  de: ['Zu erledigen', 'Rohfassung', 'Überarbeitet', 'Final'],
  es: ['Pendiente', 'Primer borrador', 'Revisado', 'Final'],
  hi: ['करना है', 'पहला ड्राफ़्ट', 'संशोधित', 'अंतिम'],
  ja: ['未着手', '初稿', '改稿済み', '決定稿'],
}

/** The label names scenes use, such as `valueUse(v, 'label')` gives. */
export type LabelUse = Pick<ReadonlySet<string>, 'has'>

/**
 * The project's labels, in menu order. A saved list is the writer's own, empty included. A project
 * that never saved one (made before labels became the writer's own) gets the old default labels
 * its scenes use, with their old colours, so those scenes keep their colour. Nothing is written
 * here: the first edit saves an explicit list.
 */
export function labelsFor(
  p: Pick<ProjectFile, 'labels' | 'language'>,
  used: LabelUse = new Set<string>(),
): LabelDef[] {
  if (Array.isArray(p.labels)) return p.labels
  const own = LEGACY_LABELS[p.language] ?? LEGACY_LABELS.en
  const other = (Object.keys(LEGACY_LABELS) as (keyof typeof LEGACY_LABELS)[])
    .filter((l) => l !== p.language)
    .flatMap((l) => LEGACY_LABELS[l])
  return [...own, ...other].filter((l) => used.has(l.name))
}

/** The project's labels, with the scene use a project without a saved list needs. */
export const vaultLabels = (v: Vault): LabelDef[] => labelsFor(v.project, valueUse(v, 'label'))

/**
 * Adds labels a scene was given (by Shiro, or by hand in a file) to the project's list, each with
 * the next colour, so they show in the menus. Returns the list as saved.
 */
export async function addLabels(v: Vault, names: string[]): Promise<LabelDef[]> {
  const defs = vaultLabels(v)
  const fresh: string[] = []
  for (const raw of names) {
    const x = raw.trim()
    const same = (y: string) => y.toLowerCase() === x.toLowerCase()
    if (x && !defs.some((d) => same(d.name)) && !fresh.some(same)) fresh.push(x)
  }
  if (!fresh.length) return defs
  const next = [
    ...defs,
    ...fresh.map((name, i) => ({ name, color: nextLabelColor(defs.length + i) })),
  ]
  await v.saveProject({ labels: next })
  return next
}

/** Each label colour as red, green and blue from 0 to 1, for the nearest to another app's. */
const LABEL_RGB: Record<LabelColor, [number, number, number]> = {
  vermilion: [0.89, 0.26, 0.2],
  ochre: [0.8, 0.6, 0.2],
  moss: [0.45, 0.6, 0.3],
  slate: [0.45, 0.5, 0.56],
  indigo: [0.25, 0.3, 0.7],
  plum: [0.56, 0.27, 0.52],
}

/** The label colour nearest another app's (Scrivener's), red, green and blue from 0 to 1. */
export function nearestLabelColor(rgb: readonly [number, number, number]): LabelColor {
  let best: LabelColor = LABEL_COLORS[0]!
  let gap = Infinity
  for (const c of LABEL_COLORS) {
    const d = LABEL_RGB[c].reduce((sum, x, i) => sum + (x - rgb[i]!) ** 2, 0)
    if (d < gap) [best, gap] = [c, d]
  }
  return best
}

/** The colour a new label takes: the palette in order, by place in the list. */
export const nextLabelColor = (place: number): LabelColor =>
  LABEL_COLORS[place % LABEL_COLORS.length]!

export function statusesFor(p: Pick<ProjectFile, 'statuses' | 'language'>): string[] {
  return p.statuses?.length ? p.statuses : DEFAULT_STATUSES[p.language]
}

/**
 * Where scenes using an old value go: a new name (renamed), another value, or `null` to clear the
 * field (deleted). Values not listed stay as they are.
 */
export type ValueMoves = Record<string, string | null>

/** Rewrites one front matter field in every document, and the smart collections that filter on it. */
async function moveValues(v: Vault, key: 'label' | 'status', moved: ValueMoves): Promise<number> {
  const from = Object.keys(moved).filter((k) => moved[k] !== k)
  if (!from.length) return 0
  let changed = 0
  for (const n of v.documents()) {
    const cur = n.meta[key]
    if (typeof cur !== 'string' || !from.includes(cur)) continue
    await v.updateMeta(n.id, { [key]: moved[cur] ?? undefined })
    changed++
  }
  const collections = await v.readCollections()
  let touched = false
  const next = collections.map((c): Collection => {
    if (c.kind !== 'smart' || !c.filter[key]?.some((x) => from.includes(x))) return c
    touched = true
    return { ...c, filter: moveInFilter(c.filter, key, moved) }
  })
  if (touched) await v.saveCollections(next)
  return changed
}

/** A filter with renamed values followed and deleted ones replaced (or dropped). */
export function moveInFilter(
  f: SceneFilter,
  key: 'label' | 'status' | 'keyword',
  moved: ValueMoves,
) {
  const list = f[key]
  if (!list) return f
  const out = [
    ...new Set(list.flatMap((x) => (x in moved ? (moved[x] === null ? [] : [moved[x]!]) : [x]))),
  ]
  return { ...f, [key]: out.length ? out : undefined }
}

/**
 * Saves the project's labels (added, recoloured, reordered) to `project.json`; an empty list
 * means no labels. Scenes using a label in `moved` follow it: renamed, moved to another label, or
 * left without one. Returns how many scenes changed.
 */
export async function saveLabels(v: Vault, next: LabelDef[], moved: ValueMoves = {}) {
  const changed = await moveValues(v, 'label', moved)
  await v.saveProject({ labels: next })
  return changed
}

/** Saves the project's statuses in workflow order; `moved` works as for `saveLabels`. */
export async function saveStatuses(v: Vault, next: string[], moved: ValueMoves = {}) {
  if (!next.length) throw new Error('A project keeps at least one status')
  const changed = await moveValues(v, 'status', moved)
  await v.saveProject({ statuses: next })
  return changed
}

/** How many documents use each value of a field, for the delete question. */
export function valueUse(v: Vault, key: 'label' | 'status'): Map<string, number> {
  const out = new Map<string, number>()
  for (const n of v.documents()) {
    const cur = n.meta[key]
    if (typeof cur === 'string' && cur) out.set(cur, (out.get(cur) ?? 0) + 1)
  }
  return out
}

/** `[[Mara]]` or `[[Mara|she]]` → `Mara`; plain text is returned trimmed. */
export function linkTarget(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const m = /^\s*\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]\s*$/.exec(v)
  const out = (m ? m[1]! : v).trim()
  return out || null
}

function list(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(linkTarget).filter((x): x is string => !!x)
  const one = linkTarget(v)
  return one ? [one] : []
}

/** What Board cards, the outline's scene card and filters read from a scene's front matter. */
export interface SceneInfo {
  synopsis: string
  status: string | null
  label: string | null
  pov: string | null
  /** Characters in the scene, the POV first. */
  cast: string[]
  /** Characters only mentioned. */
  mentioned: string[]
  location: string | null
  storyTime: string | null
  target: number | null
}

export function sceneInfo(n: Pick<BinderNode, 'meta'>): SceneInfo {
  const m = n.meta
  const pov = linkTarget(m.pov)
  const cast = list(m.cast)
  return {
    synopsis: typeof m.synopsis === 'string' ? m.synopsis : '',
    status: typeof m.status === 'string' && m.status ? m.status : null,
    label: typeof m.label === 'string' && m.label ? m.label : null,
    pov,
    cast: pov ? [pov, ...cast.filter((c) => c !== pov)] : cast,
    mentioned: list(m.mentioned),
    location: linkTarget(m.location),
    storyTime:
      typeof m.story_time === 'string'
        ? m.story_time
        : typeof m.story_date === 'string'
          ? m.story_date
          : m.story_date instanceof Date
            ? m.story_date.toISOString()
            : null,
    target: typeof m.target === 'number' ? m.target : null,
  }
}

/** Writes a name as a wikilink in front matter, the way the spec's scene files do. */
export const asLink = (name: string) => `[[${name}]]`
