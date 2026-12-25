import {
  PRESETS,
  additionItems,
  setTemplateDefault,
  type CastRole,
  type DefaultFor,
  type TemplateAdditions,
  type Vault,
  type WhatsNewItem,
} from '@shiro/core'
import { targetKey } from './templateSettings'

type T = (key: string, values?: Record<string, unknown>) => string

/** Where each group's label is: Add from a template's, Set up again's cards, What's new's. */
const GROUP_LABEL: Record<WhatsNewItem['group'], string> = {
  cast: 'templates.addFromTemplate.cast',
  notes: 'templates.addFromTemplate.notes',
  labels: 'templates.addFromTemplate.labels',
  extensions: 'templates.addFromTemplate.extensions',
  kinds: 'templates.addFromTemplate.kinds',
  templates: 'templates.addFromTemplate.templates',
  fields: 'templates.addFromTemplate.fields',
  lanes: 'templates.addFromTemplate.lanes',
  statuses: 'templates.addFromTemplate.statuses',
  keywords: 'templates.addFromTemplate.keywords',
  compile: 'templates.addFromTemplate.compile',
  editions: 'templates.addFromTemplate.editions',
  styles: 'templates.addFromTemplate.styles',
  target: 'templates.addFromTemplate.target',
  cards: 'templates.setupAgain.cards',
  updates: 'templates.whatsNew.updates',
  copies: 'templates.whatsNew.copies',
}

/** One line of what a template brings: a group, and its items by id with the name the writer reads. */
export interface ItemLine {
  id: string
  label: string
  items: { id: string; name: string }[]
}

/**
 * A template's items (`additionItems`, What's new's `items`) as lines, one for each group in the
 * order given: an extension's and a compile preset's names in words (an edition with no name of
 * its own is its preset's), the target in words.
 */
export function itemLines(
  items: readonly WhatsNewItem[],
  t: T,
  n: (x: number) => string,
): ItemLine[] {
  const out: ItemLine[] = []
  for (const i of items) {
    const name =
      i.group === 'extensions'
        ? t(`extensions.${i.name}`)
        : i.group === 'compile' ||
            (i.group === 'editions' && (PRESETS as readonly string[]).includes(i.name))
          ? t(`publish.presets.${i.name.replace(/\./g, '_')}`)
          : i.group === 'target'
            ? t('templates.addFromTemplate.targetWords', { n: n(Number(i.name)) })
            : i.name
    const line = out.find((l) => l.id === i.group)
    if (line) line.items.push({ id: i.id, name })
    else out.push({ id: i.group, label: t(GROUP_LABEL[i.group]), items: [{ id: i.id, name }] })
  }
  return out
}

/** The groups `additionLines` shows: what Add from a template and Set up again list besides. */
const SHARED: readonly WhatsNewItem['group'][] = [
  'kinds',
  'templates',
  'fields',
  'lanes',
  'statuses',
  'keywords',
  'compile',
  'editions',
  'styles',
  'target',
]

/**
 * The lines Add from a template and Set up again share for what a template brings besides its cast and notes:
 * its kinds, subtemplates, scene fields and properties, lanes, statuses, compile settings,
 * editions and export styles, and the target, each only what the book doesn't have yet. What's new reads the same (`itemLines`).
 */
export function additionLines(
  a: TemplateAdditions,
  t: T,
  n: (x: number) => string,
): { id: string; label: string; items: string[] }[] {
  return itemLines(
    additionItems(a).filter((i) => SHARED.includes(i.group)),
    t,
    n,
  ).map((l) => ({ ...l, items: l.items.map((x) => x.name) }))
}

/**
 * A default Add from a template and Set up again offer, with its checkbox
 * (docs/templates/README.md, “Add from a template”).
 */
export interface DefaultOffer {
  /** `targetKey`: `scene`, `entry-character`, `role-lead`. */
  key: string
  at: DefaultFor
  /** The template's id, or null for the plain item. */
  id: string | null
  label: string
}

/**
 * The template's defaults the book has none of (`TemplateAdditions.defaults`), one line each, to
 * be applied with `setTemplateDefault` once the writer confirms, those left ticked only. A
 * default naming a template neither the template brings nor the book has is left out, as New
 * scene would not find it. `name` gives a
 * template's name by kind and id, from what the template adds and what the book has.
 */
export function defaultOffers(
  a: Pick<TemplateAdditions, 'defaults'> & Partial<Pick<TemplateAdditions, 'kinds'>>,
  name: (kind: 'chapter' | 'scene' | 'entry' | 'note', id: string) => string | undefined,
  t: T,
  /** The book's own kinds, by id: a default for one is named after it, as one the template brings. */
  own: readonly { id: string; name: string }[] = [],
): DefaultOffer[] {
  const kindName = (k: string) =>
    [...(a.kinds ?? []), ...own].find((x) => x.id === k)?.name ?? t(`world.kinds.${k}`)
  const out: DefaultOffer[] = []
  const add = (
    at: DefaultFor,
    kind: 'chapter' | 'scene' | 'entry' | 'note',
    id: string | null | undefined,
    target: string,
  ) => {
    if (id === undefined) return
    const shown = id === null ? t('templates.addFromTemplate.plain') : name(kind, id)
    if (shown === undefined) return
    out.push({
      key: targetKey(at),
      at,
      id,
      label: t('templates.addFromTemplate.defaultLine', { target, name: shown }),
    })
  }
  const d = a.defaults
  add(
    { kind: 'chapter' },
    'chapter',
    d.chapter,
    t('templates.addFromTemplate.defaultTargets.chapter'),
  )
  add({ kind: 'scene' }, 'scene', d.scene, t('templates.addFromTemplate.defaultTargets.scene'))
  for (const [k, id] of Object.entries(d.entry ?? {}))
    add(
      { kind: 'entry', entryKind: k },
      'entry',
      id,
      t('templates.addFromTemplate.defaultTargets.entry', { kind: kindName(k) }),
    )
  for (const [r, id] of Object.entries(d.role ?? {}))
    add(
      { kind: 'role', role: r as CastRole },
      'entry',
      id,
      t(`templates.addFromTemplate.defaultTargets.role.${r}`),
    )
  add({ kind: 'note' }, 'note', d.note, t('templates.addFromTemplate.defaultTargets.note'))
  return out
}

/** A template's name by kind and id, among `lists` (the first that has it wins). */
export function namesIn(
  ...lists: readonly { kind: string; id: string; name: string; where?: string }[][]
): (kind: string, id: string) => string | undefined {
  return (kind, id) => lists.flat().find((x) => x.kind === kind && x.id === id)?.name
}

/** Saves the offered defaults the writer left ticked, once the template's additions are in. */
export async function applyOffers(
  v: Vault,
  offers: readonly DefaultOffer[],
  declined: readonly string[],
): Promise<void> {
  for (const o of offers) if (!declined.includes(o.key)) await setTemplateDefault(v, o.at, o.id)
}
