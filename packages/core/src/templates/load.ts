import type { VaultFs } from '../vault/fs'
import type { KindId } from '../world/customkinds'
import { BUILTIN_TEMPLATE_FILES } from './builtin-templates'
import {
  builtinItemLibrary,
  itemTemplatesFromFiles,
  parseBookTemplate,
  TEMPLATE_VERSION,
  variantProblems,
  type ItemTemplate,
  type BookTemplate,
  type Template,
} from './parse'

/**
 * Where templates come from (docs/templates), highest precedence first on an id clash: the
 * project's `Templates/` folder (chapter, scene, entry and note templates), plugins (in the project or in
 * My library, which is where the writer's own book templates live), then Shiro's own.
 */
export type TemplateWhere = 'own' | 'plugin' | 'builtin'

export type AvailableTemplate<T extends Template = Template> = T & {
  where: TemplateWhere
  /** From a plugin: shown with the plugin's name. */
  plugin?: { id: string; name: string }
}

/**
 * A template the parser read but found a problem in, such as a variable Shiro does not know: it is
 * never offered (New scene, the slash menu, New note, World, New project), as the gallery's check
 * refuses it, and is kept with its problems for the writer to see what to fix.
 */
export interface RefusedTemplate<T extends Template = Template> {
  template: AvailableTemplate<T>
  path: string
  problems: string[]
}

/** What a set of template files offers, and what it refuses. */
export interface TemplateLoad<T extends Template = Template> {
  templates: AvailableTemplate<T>[]
  refused: RefusedTemplate<T>[]
}

/** The project folders that hold its own templates, by kind. */
export const TEMPLATE_DIRS = {
  chapter: 'Templates/Chapters',
  scene: 'Templates/Scenes',
  entry: 'Templates/World',
  note: 'Templates/Notes',
} as const

/**
 * Templates from a set of files by path: every folder holding a `template.md` is a project
 * template (its id is the folder's name), and every other `<id>.md` is a chapter, scene, entry
 * or note template, in the book's language when it has a French version. A template with a problem is in
 * `refused`, not `templates`: every problem is an error to `shiro plugin check`, and the app keeps
 * the same rule.
 */
export function templatesFromFiles(
  files: Record<string, string>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  /**
   * More templates the items' variants can name (docs/templates/README.md,
   * “Questions when an item is made”), after those beside them and before Shiro's own: a book's own
   * templates name its plugins'.
   */
  more: readonly ItemTemplate[] = [],
): {
  templates: Template[]
  refused: { template: Template; path: string; problems: string[] }[]
  problems: { path: string; problem: string }[]
} {
  const problems: { path: string; problem: string }[] = []
  const refused: { template: Template; path: string; problems: string[] }[] = []
  const projects = new Map<string, Record<string, string>>()
  for (const path of Object.keys(files)) {
    const m = /^(.*?)(?:^|\/)template(?:\.(?:fr|de|es|hi|ja))?\.md$/.exec(path)
    if (m) projects.set(m[1] ?? '', {})
  }
  const projectOf = (path: string) =>
    [...projects.keys()].find((dir) => dir === '' || path.startsWith(`${dir}/`))
  const itemFiles: Record<string, string> = {}
  for (const [path, text] of Object.entries(files)) {
    // Shiro's trope library is read by tropes questions (`tropesFor`), not as templates.
    if (/^tropes\//.test(path)) continue
    const dir = projectOf(path)
    if (dir !== undefined) projects.get(dir)![dir ? path.slice(dir.length + 1) : path] = text
    else itemFiles[path] = text
  }
  const items = itemTemplatesFromFiles(itemFiles, language)
  // A book template's library: the chapter, scene, entry and note templates beside it (its plugin's), then
  // Shiro's own. One with a problem is no subtemplate, as it is never offered.
  const library = [
    ...items.flatMap((x) => (x.template && !x.problems.length ? [x.template] : [])),
    ...builtinItemLibrary(language),
  ]
  const out: Template[] = []
  for (const [dir, pf] of [...projects].sort((a, b) => a[0].localeCompare(b[0]))) {
    const id = dir.split('/').pop() || 'template'
    const r = parseBookTemplate(pf, id, language, library)
    const path = dir || 'template.md'
    problems.push(...r.problems.map((problem) => ({ path, problem })))
    if (r.template && r.problems.length)
      refused.push({ template: r.template, path, problems: r.problems })
    else if (r.template) out.push(r.template)
  }
  // A variant resolves as a subtemplate does: beside it, then the library; else it is a problem.
  const variants = [...library, ...more]
  for (const { path, template, problems: read } of items) {
    const found = template ? [...read, ...variantProblems(template, variants)] : read
    problems.push(...found.map((problem) => ({ path, problem })))
    if (template && found.length) refused.push({ template, path, problems: found })
    else if (template) out.push(template)
  }
  return { templates: out, refused, problems }
}

const builtin = new Map<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', Template[]>()

/**
 * Shiro's own templates, from packages/core/templates. Read once for each language: the files
 * never change while Shiro runs, and there are hundreds of them.
 */
export function builtinTemplates(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): AvailableTemplate[] {
  let own = builtin.get(language)
  if (!own) {
    own = templatesFromFiles(BUILTIN_TEMPLATE_FILES, language).templates
    builtin.set(language, own)
  }
  return own.map((t) => ({ ...t, where: 'builtin' as const }))
}

/** Where each template of a set comes from, the ones offered and the ones refused alike. */
function placed(
  r: ReturnType<typeof templatesFromFiles>,
  where: TemplateWhere,
  plugin?: { id: string; name: string; version?: string },
): TemplateLoad {
  // A book template with no `version` of its own has its plugin's (docs/templates/README.md,
  // “What's new”).
  const version = plugin?.version && TEMPLATE_VERSION.test(plugin.version) ? plugin.version : null
  const at = <T extends Template>(t: T): AvailableTemplate<T> => ({
    ...t,
    ...(isBookTemplate(t) && !t.version && version ? { version } : {}),
    where,
    ...(plugin ? { plugin: { id: plugin.id, name: plugin.name } } : {}),
  })
  return {
    templates: r.templates.map(at),
    refused: r.refused.map((x) => ({ ...x, template: at(x.template) })),
  }
}

/**
 * A plugin's templates, offered and refused. `paths` are its manifest's `templates`: template
 * files, or folders that hold a book template; `files` are all of the plugin's files by path.
 * The plugin's `version` is its book templates' when they have none of their own.
 */
export function readPluginTemplates(
  files: Record<string, string>,
  paths: string[],
  plugin: { id: string; name: string; version?: string },
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): TemplateLoad {
  const roots = paths.map((p) => p.replace(/\/+$/, ''))
  const mine: Record<string, string> = {}
  for (const [path, text] of Object.entries(files))
    if (roots.some((r) => path === r || path.startsWith(`${r}/`))) mine[path] = text
    // A translation beside a listed file (`.fr.md`, `.de.md`…) belongs to it.
    else if (roots.some((r) => path.replace(/\.(?:fr|de|es|hi|ja)\.md$/, '.md') === r))
      mine[path] = text
  return placed(templatesFromFiles(mine, language), 'plugin', plugin)
}

/** A plugin's templates that it offers (`readPluginTemplates` for those it refuses too). */
export function pluginTemplates(
  files: Record<string, string>,
  paths: string[],
  plugin: { id: string; name: string; version?: string },
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): AvailableTemplate[] {
  return readPluginTemplates(files, paths, plugin, language).templates
}

/**
 * The chapter, scene, entry and note templates a project keeps in its `Templates/` folder,
 * offered and refused.
 */
export async function readOwnTemplates(
  fs: VaultFs,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  /** The book's plugins' templates, which its own templates' variants can name too. */
  more: readonly ItemTemplate[] = [],
): Promise<TemplateLoad<ItemTemplate>> {
  const files: Record<string, string> = {}
  for (const dir of ['Templates', ...Object.values(TEMPLATE_DIRS)]) {
    if (!(await fs.exists(dir))) continue
    for (const e of await fs.list(dir))
      if (e.kind === 'file' && /\.md$/i.test(e.name))
        files[`${dir}/${e.name}`] = await fs.read(`${dir}/${e.name}`)
  }
  // A book template cannot live in the project it would make.
  const r = placed(templatesFromFiles(files, language, more), 'own')
  return {
    templates: r.templates.filter((t): t is AvailableTemplate<ItemTemplate> => t.kind !== 'book'),
    refused: r.refused.filter(
      (x): x is RefusedTemplate<ItemTemplate> => x.template.kind !== 'book',
    ),
  }
}

/** The chapter, scene, entry and note templates a project keeps and offers. */
export async function ownTemplates(
  fs: VaultFs,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Promise<AvailableTemplate<ItemTemplate>[]> {
  return (await readOwnTemplates(fs, language)).templates
}

/** Every template once per kind and id: the project's, then plugins', then Shiro's own. */
export function mergeTemplates(...lists: AvailableTemplate[][]): AvailableTemplate[] {
  const seen = new Set<string>()
  const out: AvailableTemplate[] = []
  for (const t of lists.flat()) {
    const k = `${t.kind}:${t.id}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push(t)
  }
  return out
}

export const isBookTemplate = (t: Template): t is BookTemplate => t.kind === 'book'

/**
 * The two groups every place that offers templates shows (docs/templates/README.md,
 * “Template menus”), for one kind of template.
 */
export interface TemplateGroups<T extends ItemTemplate = ItemTemplate> {
  /** This book: the book's own `Templates/`, the default first. */
  book: AvailableTemplate<T>[]
  /** The default's id when it is in This book, to mark it Default; null otherwise. */
  defaultId: string | null
  /**
   * More templates: the plugins' and Shiro's own, those whose `for` names the book's genre
   * first, then those for any book. None the book has by id is here: its own copy is in This book.
   */
  more: AvailableTemplate<T>[]
  /**
   * The plugins' and Shiro's own for other genres: in neither group, for the search alone to find
   * (a blank book's, those that name any genre).
   */
  elsewhere: AvailableTemplate<T>[]
  /** Whether More templates starts unfolded: This book has none yet. */
  open: boolean
}

/**
 * What a book offers of one kind of template, in two groups (`TemplateGroups`). Pure: `available`
 * is every template the book can use, its own (`where: 'own'`), its plugins' and Shiro's own, in
 * any order (an own template wins over another of its kind and id, as in `mergeTemplates`);
 * `genre` is the book's (`bookOf(...).genre`), null for a book of none; `defaultId` the default
 * for this place (`defaultSceneTemplate` and the others), null or absent for none. `entryKind`
 * keeps the entry templates of one kind (World › New entry of a kind). Each group keeps the order
 * it was given in.
 */
export function templateGroups<T extends ItemTemplate>(
  available: readonly AvailableTemplate[],
  o: {
    kind: T['kind']
    genre: string | null
    defaultId?: string | null
    entryKind?: KindId
  },
): TemplateGroups<T> {
  const all = available.filter(
    (t) =>
      t.kind === o.kind && (!o.entryKind || (t.kind === 'entry' && t.entryKind === o.entryKind)),
  ) as AvailableTemplate<T>[]
  const book = all.filter((t) => t.where === 'own')
  const ownIds = new Set(book.map((t) => t.id))
  const seen = new Set<string>()
  const library = all.filter((t) => {
    if (t.where === 'own' || ownIds.has(t.id) || seen.has(t.id)) return false
    seen.add(t.id)
    return true
  })
  const mine = book.find((t) => t.id === o.defaultId)
  const forGenre = (t: AvailableTemplate<T>) => !!o.genre && t.for.includes(o.genre)
  const more = [...library.filter(forGenre), ...library.filter((t) => !t.for.length)]
  const elsewhere = library.filter((t) => t.for.length > 0 && !forGenre(t))
  // A book of no genre is offered every genre's when none is for any book (chapter templates all
  // have a genre): the menu never hides while the library has some (docs/templates/README.md,
  // “Template menus”).
  const emptyMore = !o.genre && !more.length
  return {
    book: mine ? [mine, ...book.filter((t) => t !== mine)] : book,
    defaultId: mine ? mine.id : null,
    more: emptyMore ? elsewhere : more,
    elsewhere: emptyMore ? [] : elsewhere,
    open: book.length === 0,
  }
}

/**
 * The genre template of a genre (docs/book, "Genres"): Shiro's book template for it, or for a
 * collection of stories of that genre. A book of no genre starts empty, its templates one Add from
 * a template away.
 */
export function genreTemplate(
  b: { fiction: boolean; genre: string | null; shape: 'book' | 'collection' },
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): AvailableTemplate<BookTemplate> | null {
  if (!b.genre) return null
  const books = builtinTemplates(language).filter(
    isBookTemplate,
  ) as AvailableTemplate<BookTemplate>[]
  if (b.shape === 'collection' && b.fiction)
    return books.find((k) => !k.genre && k.fiction && k.shape === 'collection') ?? null
  return books.find((k) => k.genre === b.genre) ?? null
}
