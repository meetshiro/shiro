import {
  ACCENTS,
  TEMPLATE_DIRS,
  ownTemplatePaths,
  defaultIn,
  duplicateOf,
  listTrash,
  removeOwnTemplate,
  restoreTrashed,
  setFolderTemplate,
  setTemplateDefault,
  templateGroups,
  writeOwnTemplate,
  type AvailableTemplate,
  type CastRole,
  type DefaultFor,
  type ItemTemplate,
  type RemovedTemplate,
  type TemplateDefaults,
  type Vault,
} from '@shiro/core'

/**
 * Settings › Book › Templates (docs/templates/README.md, “Templates in Settings”): what the page
 * shows and does, kept apart from the page so it can be tested. The page lists the book's own
 * templates by kind, each with its default switches, and the library's the book does not have.
 */

/** The kinds the page lists, in order: a book's chapters, then what goes in them. */
export const SETTINGS_KINDS = ['chapter', 'scene', 'entry', 'note'] as const
export type SettingsKind = (typeof SETTINGS_KINDS)[number]

/** The roles a cast has, in `CastRole` order, for an entry template's role defaults. */
const ROLE_ORDER: readonly CastRole[] = ['lead', 'supporting', 'mentioned', 'new']

/** A key for a default's target, for test ids and Vue keys: `scene`, `entry-place`, `role-lead`. */
export function targetKey(at: DefaultFor): string {
  if (at.kind === 'entry') return `entry-${at.entryKind}`
  if (at.kind === 'role') return `role-${at.role}`
  return at.kind
}

/**
 * What a template can be the default for: a chapter template New chapter's, a scene template New
 * scene's, a note template New note's, an entry template New entry's in its kind, and a character template the default for each
 * role in `roles` (the roles of the book's cast, and those that already have a default).
 */
export function defaultTargets(t: ItemTemplate, roles: readonly CastRole[]): DefaultFor[] {
  if (t.kind !== 'entry') return [{ kind: t.kind }]
  const out: DefaultFor[] = [{ kind: 'entry', entryKind: t.entryKind }]
  if (t.entryKind === 'character')
    for (const role of ROLE_ORDER) if (roles.includes(role)) out.push({ kind: 'role', role })
  return out
}

/** The roles to offer a default for: those of the book's cast, and those with a default already. */
export function rolesFor(cast: readonly { role: CastRole }[], d: TemplateDefaults): CastRole[] {
  const have = new Set<CastRole>([
    ...cast.map((c) => c.role),
    ...(Object.keys(d.role ?? {}) as CastRole[]),
  ])
  return ROLE_ORDER.filter((r) => have.has(r))
}

export interface DefaultSwitch {
  at: DefaultFor
  key: string
  /** This template is the default for `at`. */
  on: boolean
}

export interface TemplateRow {
  template: AvailableTemplate<ItemTemplate>
  switches: DefaultSwitch[]
}

export interface KindGroup {
  kind: SettingsKind
  rows: TemplateRow[]
}

/**
 * The book's own templates by kind, each with its default switches: a switch is on when the
 * book's default for that target names this template. One default per target, so turning one on
 * turns the other off without anything else to do.
 */
export function templateRows(
  available: readonly AvailableTemplate[],
  d: TemplateDefaults,
  roles: readonly CastRole[],
): KindGroup[] {
  const own = available.filter(
    (t): t is AvailableTemplate<ItemTemplate> => t.where === 'own' && t.kind !== 'book',
  )
  return SETTINGS_KINDS.map((kind) => ({
    kind,
    rows: own
      .filter((t) => t.kind === kind)
      .map((template) => ({
        template,
        switches: defaultTargets(template, roles).map((at) => ({
          at,
          key: targetKey(at),
          on: defaultIn(d, at) === template.id,
        })),
      })),
  })).filter((g) => g.rows.length)
}

/**
 * A switch turned on sets the default to this template; turned off it clears it, so the next
 * rule decides (a folder's, the kind's for a role, or the plain item), whatever the book template
 * had said for it before, a plain item included.
 */
export function defaultChange(id: string, on: boolean): { set: string } | { clear: true } {
  return on ? { set: id } : { clear: true }
}

/** The library's templates the book lacks, as the menus order them, filtered by a search. */
export interface LibraryList {
  /** This book's genre first, then those for any book (`TemplateGroups.more`). */
  more: AvailableTemplate<ItemTemplate>[]
  /** For other genres (`TemplateGroups.elsewhere`). */
  elsewhere: AvailableTemplate<ItemTemplate>[]
}

const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLocaleLowerCase()

/** Whether a template matches a search, by name or description, accents and case aside. */
export function matches(t: { name: string; description: string }, q: string): boolean {
  const words = fold(q).split(/\s+/).filter(Boolean)
  const hay = fold(`${t.name} ${t.description}`)
  return words.every((w) => hay.includes(w))
}

/** Add from the library: every kind's `more`, then every kind's `elsewhere`, in `SETTINGS_KINDS`. */
export function libraryList(
  available: readonly AvailableTemplate[],
  genre: string | null,
  q = '',
): LibraryList {
  const out: LibraryList = { more: [], elsewhere: [] }
  for (const kind of SETTINGS_KINDS) {
    const g = templateGroups<ItemTemplate>(available, { kind, genre })
    out.more.push(...g.more)
    out.elsewhere.push(...g.elsewhere)
  }
  if (!q.trim()) return out
  return {
    more: out.more.filter((t) => matches(t, q)),
    elsewhere: out.elsewhere.filter((t) => matches(t, q)),
  }
}

// ------------------------------------------------------------------------------------- Duplicate

// The copy's id and names are worked out in core, where What's new makes its copies too.
export { duplicateOf, freeId, renamedSource } from '@shiro/core'

/** The ids a copy must not take: every template of that kind the book or its library has. */
export function takenIds(
  kind: ItemTemplate['kind'],
  ...lists: readonly { kind: string; id: string }[][]
): Set<string> {
  return new Set(lists.flat().flatMap((t) => (t.kind === kind ? [t.id] : [])))
}

/** Writes a duplicate into the book's `Templates/`, both languages. */
export async function duplicateTemplate<T extends ItemTemplate>(
  v: Vault,
  t: T,
  taken: ReadonlySet<string>,
  copyName: (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => string,
): Promise<T> {
  const copy = duplicateOf(t, taken, copyName)
  await writeOwnTemplate(v, copy)
  return copy
}

// ------------------------------------------------------------------------------------------- Edit

/**
 * The file of the book's own template in the language it is read in: in its kind's folder, or
 * in `Templates/` itself, where older books keep them. Null when neither is there.
 */
export async function ownTemplateFile(
  v: Vault,
  t: { kind: ItemTemplate['kind']; id: string; language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' },
): Promise<string | null> {
  const name = `${t.id}${t.language === 'en' ? '' : `.${t.language}`}.md`
  for (const dir of [TEMPLATE_DIRS[t.kind], 'Templates']) {
    const path = `${dir}/${name}`
    if (await v.fs.exists(path)) return path
  }
  return null
}

// ----------------------------------------------------------------------------------------- Remove

/**
 * Remove from this book: the template's files go to the trash and its defaults are cleared
 * (`removeOwnTemplate`). It can come back, so it is done at once, with Undo
 * (docs/design/README.md, "Removing, deleting"): `undo` puts the files back from the trash and
 * the defaults and folder defaults as they were.
 */
export async function removeTemplate(
  v: Vault,
  t: { kind: ItemTemplate['kind']; id: string },
): Promise<{ removed: RemovedTemplate; undo: () => Promise<void> }> {
  const froms = Object.values(ownTemplatePaths(t.kind, t.id))
  const before = new Set((await listTrash(v.fs)).map((i) => i.path))
  const removed = await removeOwnTemplate(v, t.kind, t.id)
  const undo = async () => {
    const items = (await listTrash(v.fs)).filter(
      (i) => !before.has(i.path) && froms.includes(i.from),
    )
    for (const i of items) await restoreTrashed(v.fs, i)
    for (const at of removed.defaults) await setTemplateDefault(v, at, t.id)
    for (const f of removed.folders)
      await setFolderTemplate(v, f, t.kind === 'chapter' ? 'chapter' : 'scene', t.id)
  }
  return { removed, undo }
}
